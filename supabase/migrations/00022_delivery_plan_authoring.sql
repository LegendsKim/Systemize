-- Owner authoring for the delivery plan created in 00020.
--
-- 00020 made progress derived: only accepted task states move the percentage. It shipped
-- the tables, the weights and `accept_task_states`, but nothing that can put a milestone
-- or a task into those tables — so every project sat at 0% with no way out, and the build
-- update composer had no plan to propose changes against.
--
-- One RPC replaces a project's whole plan. A plan is small and the owner edits it as a
-- document rather than row by row, so a whole-plan write is the only shape that keeps
-- positions contiguous without a separate reordering protocol. States already accepted
-- survive a save: editing the plan is not an acceptance event and must not move progress.

CREATE OR REPLACE FUNCTION public.save_delivery_plan(
  p_project_id UUID,
  p_plan JSONB,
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
  v_milestone JSONB;
  v_task JSONB;
  v_resolved JSONB := '[]'::jsonb;
  v_resolved_tasks JSONB;
  v_milestone_id UUID;
  v_kept_milestones UUID[] := ARRAY[]::UUID[];
  v_kept_tasks UUID[] := ARRAY[]::UUID[];
  v_task_id UUID;
  v_milestone_index INTEGER := 0;
  v_task_index INTEGER;
  v_task_total INTEGER := 0;
  v_progress SMALLINT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_plan) <> 'array'
    OR jsonb_array_length(p_plan) > 40
  THEN
    RAISE EXCEPTION 'invalid_delivery_plan' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.projects project WHERE project.id = p_project_id
  ) THEN
    RAISE EXCEPTION 'project_not_found' USING ERRCODE = '42501';
  END IF;

  -- Claimed before any work, so a retry after a timeout replays the recorded result
  -- instead of rewriting the plan a second time.
  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id, 'save_delivery_plan', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;

  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    IF v_existing.actor_user_id <> auth.uid()
      OR v_existing.project_id <> p_project_id
      OR v_existing.action <> 'save_delivery_plan'
    THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.result || jsonb_build_object('replayed', true);
  END IF;

  -- Two open composers must not interleave and leave positions colliding.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('delivery_plan:' || p_project_id::text, 0)
  );

  /*
   * Pass one resolves every identifier. `gen_random_uuid()` is volatile, so the ids have
   * to be fixed once and reused; deriving them again later would produce different rows.
   */
  FOR v_milestone IN SELECT * FROM jsonb_array_elements(p_plan)
  LOOP
    v_milestone_id := COALESCE(
      NULLIF(v_milestone ->> 'id', '')::uuid, gen_random_uuid()
    );
    v_kept_milestones := v_kept_milestones || v_milestone_id;
    v_resolved_tasks := '[]'::jsonb;

    FOR v_task IN
      SELECT * FROM jsonb_array_elements(COALESCE(v_milestone -> 'tasks', '[]'::jsonb))
    LOOP
      v_task_id := COALESCE(NULLIF(v_task ->> 'id', '')::uuid, gen_random_uuid());
      v_kept_tasks := v_kept_tasks || v_task_id;
      v_task_total := v_task_total + 1;
      v_resolved_tasks := v_resolved_tasks || jsonb_build_array(
        jsonb_build_object(
          'id', v_task_id,
          'title', btrim(COALESCE(v_task ->> 'title', '')),
          'weight', v_task ->> 'weight',
          'clientVisible', COALESCE((v_task ->> 'clientVisible')::boolean, true)
        )
      );
    END LOOP;

    v_resolved := v_resolved || jsonb_build_array(
      jsonb_build_object(
        'id', v_milestone_id,
        'title', btrim(COALESCE(v_milestone ->> 'title', '')),
        'weight', v_milestone ->> 'weight',
        'clientVisible', COALESCE((v_milestone ->> 'clientVisible')::boolean, true),
        'tasks', v_resolved_tasks
      )
    );
  END LOOP;

  IF v_task_total > 200 THEN
    RAISE EXCEPTION 'delivery_plan_too_large' USING ERRCODE = '22023';
  END IF;

  IF array_length(v_kept_milestones, 1) IS DISTINCT FROM (
    SELECT count(DISTINCT id) FROM unnest(v_kept_milestones) AS id
  ) OR array_length(v_kept_tasks, 1) IS DISTINCT FROM (
    SELECT count(DISTINCT id) FROM unnest(v_kept_tasks) AS id
  ) THEN
    RAISE EXCEPTION 'duplicate_delivery_plan_id' USING ERRCODE = '22023';
  END IF;

  -- An id that belongs to another project would otherwise be silently skipped by the
  -- upsert's project guard, and the caller would think the row had been written.
  IF EXISTS (
    SELECT 1 FROM public.project_milestones milestone
    WHERE milestone.id = ANY (v_kept_milestones)
      AND milestone.project_id <> p_project_id
  ) OR EXISTS (
    SELECT 1 FROM public.project_tasks task
    WHERE task.id = ANY (v_kept_tasks)
      AND task.project_id <> p_project_id
  ) THEN
    RAISE EXCEPTION 'delivery_plan_project_mismatch' USING ERRCODE = '42501';
  END IF;

  -- Tasks first: project_tasks references project_milestones ON DELETE RESTRICT.
  DELETE FROM public.project_tasks task
  WHERE task.project_id = p_project_id
    AND NOT (task.id = ANY (v_kept_tasks));

  DELETE FROM public.project_milestones milestone
  WHERE milestone.project_id = p_project_id
    AND NOT (milestone.id = ANY (v_kept_milestones));

  /*
   * `UNIQUE (project_id, position)` is not deferrable, so writing final positions while
   * the old ones are still in place would collide on any reorder. Park the survivors
   * outside the range the plan can occupy first.
   */
  UPDATE public.project_tasks
  SET position = position + 100000
  WHERE project_id = p_project_id;

  UPDATE public.project_milestones
  SET position = position + 100000
  WHERE project_id = p_project_id;

  FOR v_milestone IN SELECT * FROM jsonb_array_elements(v_resolved)
  LOOP
    INSERT INTO public.project_milestones (
      id, project_id, title, weight, position, client_visible, created_by
    ) VALUES (
      (v_milestone ->> 'id')::uuid,
      p_project_id,
      v_milestone ->> 'title',
      (v_milestone ->> 'weight')::numeric,
      v_milestone_index,
      (v_milestone ->> 'clientVisible')::boolean,
      auth.uid()
    )
    ON CONFLICT (id) DO UPDATE
    SET title = EXCLUDED.title,
        weight = EXCLUDED.weight,
        position = EXCLUDED.position,
        client_visible = EXCLUDED.client_visible;

    v_task_index := 0;
    FOR v_task IN SELECT * FROM jsonb_array_elements(v_milestone -> 'tasks')
    LOOP
      /*
       * The insert carries `not_started`; the update leaves state, accepted_by and
       * accepted_at untouched. Re-titling or moving a task keeps whatever the owner
       * accepted, which is what stops a plan edit from changing the percentage.
       */
      INSERT INTO public.project_tasks (
        id, project_id, milestone_id, title, weight, position, client_visible, created_by
      ) VALUES (
        (v_task ->> 'id')::uuid,
        p_project_id,
        (v_milestone ->> 'id')::uuid,
        v_task ->> 'title',
        (v_task ->> 'weight')::numeric,
        v_task_index,
        (v_task ->> 'clientVisible')::boolean,
        auth.uid()
      )
      ON CONFLICT (id) DO UPDATE
      SET milestone_id = EXCLUDED.milestone_id,
          title = EXCLUDED.title,
          weight = EXCLUDED.weight,
          position = EXCLUDED.position,
          client_visible = EXCLUDED.client_visible;

      v_task_index := v_task_index + 1;
    END LOOP;

    v_milestone_index := v_milestone_index + 1;
  END LOOP;

  v_progress := public.project_progress_percent(p_project_id);

  INSERT INTO public.project_events (
    project_id, event_type, actor_user_id, idempotency_key, payload
  ) VALUES (
    p_project_id, 'delivery_plan_saved', auth.uid(),
    'delivery-plan-saved:' || p_idempotency_key::text,
    jsonb_build_object(
      'milestone_count', v_milestone_index,
      'task_count', v_task_total,
      'progress_percent', v_progress
    )
  );

  v_result := jsonb_build_object(
    'milestone_count', v_milestone_index,
    'task_count', v_task_total,
    'progress_percent', v_progress,
    'replayed', false
  );

  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_delivery_plan(UUID, JSONB, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_delivery_plan(UUID, JSONB, UUID)
  TO authenticated;

COMMENT ON FUNCTION public.save_delivery_plan(UUID, JSONB, UUID) IS
  'Owner-only whole-plan write. Preserves accepted task states; progress stays derived.';
