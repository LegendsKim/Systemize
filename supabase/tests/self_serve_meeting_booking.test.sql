-- The availability rule is enforced in the database, not in the screen that draws it.

BEGIN;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

SELECT has_function(
  'public',
  'book_discovery_meeting',
  ARRAY['uuid', 'timestamptz', 'uuid'],
  'clients book a discovery meeting through one transactional RPC'
);
SELECT has_function(
  'public',
  'list_meeting_busy_windows',
  ARRAY['uuid'],
  'the booking calendar reads busy ranges through an authorized function'
);
SELECT hasnt_function(
  'public',
  'create_meeting_slot',
  ARRAY['uuid', 'timestamptz', 'timestamptz', 'uuid'],
  'the owner no longer publishes candidate slots'
);
SELECT hasnt_function(
  'public',
  'book_meeting_slot',
  ARRAY['uuid', 'uuid', 'uuid'],
  'picking a published slot is gone rather than left as a second booking path'
);

SELECT is(
  (
    SELECT count(*)
    FROM information_schema.routine_privileges
    WHERE routine_schema = 'public'
      AND routine_name IN ('book_discovery_meeting', 'list_meeting_busy_windows')
      AND grantee = 'anon'
  ),
  0::bigint,
  'anonymous visitors cannot book or read the calendar'
);

-- Scheduling is only reachable behind an approved intake.
INSERT INTO public.client_intakes (
  project_id, submitted_by, status, submitted_at, reviewed_at, reviewed_by
) VALUES (
  'e4000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000002',
  'approved',
  now(),
  now(),
  'e1000000-0000-4000-8000-000000000001'
);

/*
 * Candidate times are derived from the current date so the suite does not rot, and are
 * pinned to a weekday or a weekend day explicitly, because the rule differs between them.
 */
SELECT set_config(
  'systemize.weekday_slot',
  (
    SELECT ((day_local + time '18:00') AT TIME ZONE 'Asia/Jerusalem')::text
    FROM generate_series(
      ((now() AT TIME ZONE 'Asia/Jerusalem')::date + 1)::timestamp,
      ((now() AT TIME ZONE 'Asia/Jerusalem')::date + 5)::timestamp,
      interval '1 day'
    ) AS series(day_local)
    WHERE EXTRACT(DOW FROM day_local) NOT IN (5, 6)
    ORDER BY day_local
    LIMIT 1
  ),
  true
);
SELECT set_config(
  'systemize.weekend_slot',
  (
    SELECT ((day_local + time '07:17') AT TIME ZONE 'Asia/Jerusalem')::text
    FROM generate_series(
      ((now() AT TIME ZONE 'Asia/Jerusalem')::date + 1)::timestamp,
      ((now() AT TIME ZONE 'Asia/Jerusalem')::date + 6)::timestamp,
      interval '1 day'
    ) AS series(day_local)
    WHERE EXTRACT(DOW FROM day_local) IN (5, 6)
    ORDER BY day_local
    LIMIT 1
  ),
  true
);

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000001'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz - interval '4 hours'
  ),
  '22023',
  'meeting_time_outside_window',
  'a weekday morning is refused even though the client asked for it'
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000002'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz + interval '10 minutes'
  ),
  '22023',
  'meeting_time_outside_window',
  'a weekday time off the half-hour grid is refused'
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000003'
      )$$,
    date_trunc('minute', now() + interval '30 minutes')
  ),
  '22023',
  'meeting_time_out_of_range',
  'a booking with less than two hours of notice is refused'
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000004'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz + interval '7 days'
  ),
  '22023',
  'meeting_time_out_of_range',
  'a booking beyond one week is refused'
);

SELECT lives_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000005'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz
  ),
  'a half-hour start inside the weekday window is accepted'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.meeting_slots slot
    WHERE slot.project_id = 'e4000000-0000-4000-8000-000000000001'
      AND slot.status = 'booked'
      AND slot.ends_at = slot.starts_at + interval '30 minutes'
  ),
  1::bigint,
  'the booking is written as a thirty minute meeting the client owns'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.meeting_integrations integration
    JOIN public.meeting_slots slot ON slot.id = integration.meeting_slot_id
    WHERE slot.project_id = 'e4000000-0000-4000-8000-000000000001'
  ),
  1::bigint,
  'booking on insert still enqueues Zoom and calendar provisioning'
);

SELECT lives_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000005'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz
  ),
  'replaying the same idempotency key does not book a second meeting'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.meeting_slots slot
    WHERE slot.project_id = 'e4000000-0000-4000-8000-000000000001'
      AND slot.status = 'booked'
  ),
  1::bigint,
  'the replay left exactly one booking behind'
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000006'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz + interval '1 hour'
  ),
  '23505',
  'project_meeting_already_booked',
  'a project cannot hold two discovery meetings at once'
);

-- The second project reaches for the time the first one already took.
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000002',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000007'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz
  ),
  '55000',
  'approved_intake_required',
  'a project without an approved intake cannot book at all'
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000001',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000008'
      )$$,
    current_setting('systemize.weekend_slot')::timestamptz
  ),
  '42501',
  'active_project_membership_required',
  'a client cannot book into a project they do not belong to'
);

SELECT is(
  (SELECT count(*) FROM public.list_meeting_busy_windows(
    'e4000000-0000-4000-8000-000000000002'
  )),
  1::bigint,
  'the calendar shows the taken range to another project without naming it'
);

RESET ROLE;

-- Project B gets its own approved intake, then collides with project A's time.
INSERT INTO public.client_intakes (
  project_id, submitted_by, status, submitted_at, reviewed_at, reviewed_by
) VALUES (
  'e4000000-0000-4000-8000-000000000002',
  'e1000000-0000-4000-8000-000000000003',
  'approved',
  now(),
  now(),
  'e1000000-0000-4000-8000-000000000001'
);

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);

SELECT throws_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000002',
        %L::timestamptz,
        'e8000000-0000-4000-8000-000000000009'
      )$$,
    current_setting('systemize.weekday_slot')::timestamptz
  ),
  '23505',
  'meeting_time_taken',
  'two clients cannot book the same half hour'
);

SELECT lives_ok(
  format(
    $$SELECT public.book_discovery_meeting(
        'e4000000-0000-4000-8000-000000000002',
        %L::timestamptz,
        'e8000000-0000-4000-8000-00000000000a'
      )$$,
    current_setting('systemize.weekend_slot')::timestamptz
  ),
  'a weekend booking takes any minute of any hour'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
