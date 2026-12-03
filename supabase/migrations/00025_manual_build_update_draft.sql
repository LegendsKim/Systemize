-- A build update the owner writes by hand, with no AI import behind it.
--
-- Until now `save_project_update_draft` could only update a row, and the only thing that
-- created one was `import_project_update`. So the entire draft → preview → publish path
-- was reachable only by pasting AI-generated JSON: an owner could not write a short
-- update themselves, and the surface could not be exercised at all before a project was
-- producing AI sessions.
--
-- `project_updates.import_id` is already nullable, so a hand-written update is
-- representable without a schema change. Everything downstream — editing, the client
-- preview, publishing, immutability once published — is unchanged and shared with
-- imported updates.

CREATE OR REPLACE FUNCTION public.create_project_update_draft(
  p_update_id UUID,
  p_project_id UUID,
  p_category public.project_update_category,
  p_idempotency_key UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claimed_rows INTEGER;
  v_existing private.workflow_mutations;
  v_sequence INTEGER;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.projects project WHERE project.id = p_project_id
  ) THEN
    RAISE EXCEPTION 'project_not_found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id, 'create_project_update_draft', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;

  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    IF v_existing.actor_user_id <> auth.uid()
      OR v_existing.project_id <> p_project_id
      OR v_existing.action <> 'create_project_update_draft'
    THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.result || jsonb_build_object('replayed', true);
  END IF;

  -- One open draft at a time. Two half-written updates for one project is a way to
  -- publish the wrong one, and the composer only ever shows the latest.
  IF EXISTS (
    SELECT 1 FROM public.project_updates update_row
    WHERE update_row.project_id = p_project_id
      AND update_row.status = 'draft'
  ) THEN
    RAISE EXCEPTION 'project_update_draft_exists' USING ERRCODE = '55000';
  END IF;

  -- Same lock the import path takes, so two clicks cannot allocate one sequence twice.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_project_id::text, 21));

  SELECT coalesce(max(update_row.sequence), 0) + 1 INTO v_sequence
  FROM public.project_updates update_row
  WHERE update_row.project_id = p_project_id;

  INSERT INTO public.project_updates (
    id, project_id, import_id, sequence, category, content,
    client_action_required, created_by
  ) VALUES (
    p_update_id, p_project_id, NULL, v_sequence, p_category,
    jsonb_build_object(
      'schemaVersion', '1',
      'title', '',
      'summary', '',
      'completed', '[]'::jsonb,
      'impact', NULL,
      'changesFromPlan', NULL,
      'nextSteps', '[]'::jsonb,
      'clientActionRequired', false,
      'tags', '[]'::jsonb
    ),
    false,
    auth.uid()
  );

  INSERT INTO public.project_update_private (
    update_id, project_id, internal_notes, proposed_task_states,
    proposed_progress_percent, proposed_stage
  ) VALUES (
    p_update_id, p_project_id, '', '[]'::jsonb, NULL, NULL
  );

  v_result := jsonb_build_object(
    'update_id', p_update_id,
    'sequence', v_sequence,
    'status', 'draft',
    'replayed', false
  );

  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_update_draft(
  UUID, UUID, public.project_update_category, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project_update_draft(
  UUID, UUID, public.project_update_category, UUID
) TO authenticated;

COMMENT ON FUNCTION public.create_project_update_draft(
  UUID, UUID, public.project_update_category, UUID
) IS 'Owner-written build update with no AI import behind it.';
