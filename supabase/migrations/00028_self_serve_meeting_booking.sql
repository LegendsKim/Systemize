-- Self-serve discovery scheduling.
--
-- Until now the owner published candidate slots and the client picked one of them, which
-- is a round trip per meeting. The client now books directly against a fixed rule, and the
-- rule lives here because the browser is not allowed to be the authority on when SYSTEMIZE
-- is available:
--
--   * Sunday–Thursday, 16:00–22:00 Asia/Jerusalem, starts on the half hour.
--   * Friday and Saturday, any hour and any minute.
--   * At least two hours' notice, at most seven days ahead.
--   * Never on top of a meeting that already exists, for any project.
--
-- Booking inserts an already-booked slot, so Zoom and Google Calendar provisioning has to
-- be enqueued on INSERT as well as on the UPDATE path that produced it before.

CREATE OR REPLACE FUNCTION private.enqueue_meeting_integration()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'booked'
    AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    INSERT INTO public.meeting_integrations (meeting_slot_id, project_id)
    VALUES (NEW.id, NEW.project_id)
    ON CONFLICT (meeting_slot_id) DO NOTHING;

    INSERT INTO private.meeting_integration_outbox (meeting_slot_id)
    VALUES (NEW.id)
    ON CONFLICT (meeting_slot_id) DO UPDATE
    SET
      attempts = 0,
      next_attempt_at = now(),
      completed_at = NULL,
      last_error_code = NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.enqueue_meeting_integration()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enqueue_meeting_integration_after_insert
AFTER INSERT ON public.meeting_slots
FOR EACH ROW EXECUTE FUNCTION private.enqueue_meeting_integration();

-- The owner-published slots are gone as a concept. Leaving them 'available' would keep
-- them competing for the same calendar without any screen that offers them.
UPDATE public.meeting_slots
SET status = 'cancelled'
WHERE status = 'available';

DROP FUNCTION IF EXISTS public.create_meeting_slot(UUID, TIMESTAMPTZ, TIMESTAMPTZ, UUID);
DROP FUNCTION IF EXISTS public.book_meeting_slot(UUID, UUID, UUID);

/*
 * Everything already committed, with no hint of whose it is.
 *
 * A client has to see that Friday at 20:00 is taken in order to pick anything else, but
 * they have no business knowing which project took it. The function returns bare ranges,
 * and only to someone who is actually working with us on the project they are booking for.
 */
CREATE OR REPLACE FUNCTION public.list_meeting_busy_windows(p_project_id UUID)
RETURNS TABLE (starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT (
      private.is_systemize_owner()
      OR private.is_active_project_member(p_project_id)
    ) THEN
    RAISE EXCEPTION 'active_project_membership_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT slot.starts_at, slot.ends_at
  FROM public.meeting_slots slot
  WHERE slot.status IN ('booked', 'completed')
    AND slot.ends_at > now()
    AND slot.starts_at < now() + interval '8 days'
  ORDER BY slot.starts_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.book_discovery_meeting(
  p_project_id UUID,
  p_starts_at TIMESTAMPTZ,
  p_idempotency_key UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing private.workflow_mutations;
  v_slot public.meeting_slots;
  v_ends_at TIMESTAMPTZ;
  v_local TIMESTAMP;
  v_weekday INTEGER;
  v_minutes INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_active_project_member(p_project_id) THEN
    RAISE EXCEPTION 'active_project_membership_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM private.workflow_mutations mutation
  WHERE mutation.idempotency_key = p_idempotency_key;

  IF v_existing.idempotency_key IS NOT NULL THEN
    RETURN v_existing.result;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.client_intakes intake
    WHERE intake.project_id = p_project_id AND intake.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'approved_intake_required' USING ERRCODE = '55000';
  END IF;

  IF p_starts_at IS NULL OR date_trunc('minute', p_starts_at) <> p_starts_at THEN
    RAISE EXCEPTION 'invalid_meeting_time' USING ERRCODE = '22023';
  END IF;

  IF p_starts_at < now() + interval '120 minutes'
    OR p_starts_at > now() + interval '7 days' THEN
    RAISE EXCEPTION 'meeting_time_out_of_range' USING ERRCODE = '22023';
  END IF;

  -- Sunday is 0. Friday and Saturday are open around the clock; the rest are windowed.
  v_local := p_starts_at AT TIME ZONE 'Asia/Jerusalem';
  v_weekday := EXTRACT(DOW FROM v_local)::INTEGER;
  v_minutes := (EXTRACT(HOUR FROM v_local) * 60 + EXTRACT(MINUTE FROM v_local))::INTEGER;

  IF v_weekday NOT IN (5, 6) THEN
    IF v_minutes < 960 OR v_minutes + 30 > 1320 OR (v_minutes - 960) % 30 <> 0 THEN
      RAISE EXCEPTION 'meeting_time_outside_window' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_ends_at := p_starts_at + interval '30 minutes';

  IF EXISTS (
    SELECT 1 FROM public.meeting_slots slot
    WHERE slot.project_id = p_project_id
      AND slot.status IN ('booked', 'completed')
  ) THEN
    RAISE EXCEPTION 'project_meeting_already_booked' USING ERRCODE = '23505';
  END IF;

  /*
   * One booking at a time, globally.
   *
   * The overlap test below is read-then-write, and two clients reaching the same free
   * Tuesday within the same second would both read it as free. Serializing the whole
   * booking path costs nothing at this volume and is the only reason the test holds.
   */
  PERFORM pg_advisory_xact_lock(hashtext('systemize_meeting_booking'));

  IF EXISTS (
    SELECT 1 FROM public.meeting_slots slot
    WHERE slot.status IN ('booked', 'completed')
      AND tstzrange(slot.starts_at, slot.ends_at, '[)')
          && tstzrange(p_starts_at, v_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'meeting_time_taken' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.meeting_slots (
    project_id,
    starts_at,
    ends_at,
    status,
    booked_by,
    booked_at,
    created_by
  ) VALUES (
    p_project_id,
    p_starts_at,
    v_ends_at,
    'booked',
    auth.uid(),
    now(),
    auth.uid()
  )
  RETURNING * INTO v_slot;

  UPDATE public.projects
  SET stage = 'intro_call_scheduled'
  WHERE id = p_project_id;

  INSERT INTO public.project_events (
    project_id,
    event_type,
    actor_user_id,
    idempotency_key,
    payload
  ) VALUES (
    p_project_id,
    'meeting_booked',
    auth.uid(),
    'meeting-booked:' || p_idempotency_key::text,
    jsonb_build_object('slot_id', v_slot.id, 'starts_at', v_slot.starts_at)
  );

  PERFORM private.notify_systemize_owner(
    p_project_id,
    'meeting_booked',
    'הלקוח קבע פגישה',
    'נבחר מועד לפגישת המיקוד. הפרטים מופיעים בכרטיס הפרויקט.',
    '/admin/projects/' || p_project_id::text
  );

  INSERT INTO private.workflow_mutations (
    idempotency_key,
    actor_user_id,
    project_id,
    action,
    result
  ) VALUES (
    p_idempotency_key,
    auth.uid(),
    p_project_id,
    'book_discovery_meeting',
    jsonb_build_object(
      'slot_id', v_slot.id,
      'starts_at', v_slot.starts_at,
      'status', 'booked'
    )
  );

  RETURN jsonb_build_object(
    'slot_id', v_slot.id,
    'starts_at', v_slot.starts_at,
    'status', 'booked'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.book_discovery_meeting(UUID, TIMESTAMPTZ, UUID)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_meeting_busy_windows(UUID)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.book_discovery_meeting(UUID, TIMESTAMPTZ, UUID)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_meeting_busy_windows(UUID)
  TO authenticated;

COMMENT ON FUNCTION public.book_discovery_meeting(UUID, TIMESTAMPTZ, UUID) IS
  'Authoritative self-serve booking: availability window, notice, horizon and global '
  'overlap are all decided here, never in the browser.';
COMMENT ON FUNCTION public.list_meeting_busy_windows(UUID) IS
  'Anonymous busy ranges for the booking calendar. Never exposes which project owns them.';
