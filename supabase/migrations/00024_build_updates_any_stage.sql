-- Build updates stop being gated on the delivery stage.
--
-- 00021 refused an import unless the project was already in delivery, client_review,
-- rollout or support. That check guarded nothing: an update is scoped to its project,
-- publishing is a separate owner action behind a confirmation, and progress still moves
-- only through accepted task states. What it did do was make the whole build-update
-- surface unreachable until a real project had been paid for and advanced — so the area
-- could not be built, reviewed or demonstrated before it was already in use, and a
-- progress update during the planning stage was impossible to send at all.
--
-- The function is otherwise byte-identical to 00021; only the stage condition is replaced
-- by an existence check, so an import against a project that does not exist still fails.

CREATE OR REPLACE FUNCTION public.import_project_update(p_import_id uuid, p_update_id uuid, p_project_id uuid, p_schema_version text, p_fingerprint text, p_payload jsonb, p_payload_bytes integer, p_content jsonb, p_category project_update_category, p_private_content jsonb, p_context_snapshot jsonb, p_client_action_required boolean, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_claimed_rows INTEGER;
  v_existing private.workflow_mutations;
  v_duplicate_import_id UUID;
  v_duplicate_update_id UUID;
  v_sequence INTEGER;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  IF p_schema_version <> '1'
    OR p_payload ->> 'schemaVersion' <> '1'
    OR p_payload ->> 'projectId' IS DISTINCT FROM p_project_id::text
    OR p_payload_bytes > 200000
  THEN
    RAISE EXCEPTION 'validated_import_required' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_private_content) <> 'object'
    OR jsonb_typeof(p_context_snapshot) <> 'object'
    OR octet_length(p_context_snapshot::text) > 60000
  THEN
    RAISE EXCEPTION 'invalid_project_update_context' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.projects project
    WHERE project.id = p_project_id
  ) THEN
    RAISE EXCEPTION 'project_not_found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id, 'import_project_update', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'import_project_update'
    );
  END IF;

  -- Serializes both sequence allocation and duplicate detection per project.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_project_id::text, 21));

  SELECT import_row.id, update_row.id
  INTO v_duplicate_import_id, v_duplicate_update_id
  FROM public.project_update_imports import_row
  LEFT JOIN public.project_updates update_row ON update_row.import_id = import_row.id
  WHERE import_row.project_id = p_project_id
    AND import_row.fingerprint = p_fingerprint
    AND import_row.status = 'accepted'
  LIMIT 1;

  IF v_duplicate_import_id IS NOT NULL THEN
    INSERT INTO public.project_update_imports (
      id, project_id, schema_version, status, fingerprint, payload,
      payload_bytes, rejection_code, imported_by
    ) VALUES (
      p_import_id, p_project_id, p_schema_version, 'rejected', p_fingerprint,
      p_payload, p_payload_bytes, 'duplicate_fingerprint', auth.uid()
    );
    v_result := jsonb_build_object(
      'status', 'duplicate',
      'import_id', p_import_id,
      'duplicate_of_import_id', v_duplicate_import_id,
      'update_id', v_duplicate_update_id,
      'replayed', false
    );
    UPDATE private.workflow_mutations SET result = v_result
    WHERE idempotency_key = p_idempotency_key;
    RETURN v_result;
  END IF;

  INSERT INTO public.project_update_imports (
    id, project_id, schema_version, status, fingerprint, payload,
    payload_bytes, imported_by
  ) VALUES (
    p_import_id, p_project_id, p_schema_version, 'accepted', p_fingerprint,
    p_payload, p_payload_bytes, auth.uid()
  );

  SELECT coalesce(max(update_row.sequence), 0) + 1 INTO v_sequence
  FROM public.project_updates update_row
  WHERE update_row.project_id = p_project_id;

  INSERT INTO public.project_updates (
    id, project_id, import_id, sequence, category, content,
    client_action_required, created_by
  ) VALUES (
    p_update_id, p_project_id, p_import_id, v_sequence,
    p_category, p_content, coalesce(p_client_action_required, false), auth.uid()
  );

  INSERT INTO public.project_update_private (
    update_id, project_id, internal_notes, proposed_task_states,
    proposed_progress_percent, proposed_stage
  ) VALUES (
    p_update_id,
    p_project_id,
    nullif(p_private_content ->> 'internalNotes', ''),
    coalesce(p_private_content -> 'proposedTaskStates', '[]'::jsonb),
    (p_private_content ->> 'proposedProgressPercent')::smallint,
    (p_private_content ->> 'proposedStage')::public.project_stage
  );

  INSERT INTO public.project_context_snapshots (
    project_id, content, source_import_id, updated_by
  ) VALUES (
    p_project_id, p_context_snapshot, p_import_id, auth.uid()
  ) ON CONFLICT (project_id) DO UPDATE SET
    content = excluded.content,
    source_import_id = excluded.source_import_id,
    updated_by = excluded.updated_by,
    updated_at = now();

  v_result := jsonb_build_object(
    'status', 'accepted', 'import_id', p_import_id,
    'update_id', p_update_id, 'sequence', v_sequence, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$function$

;
