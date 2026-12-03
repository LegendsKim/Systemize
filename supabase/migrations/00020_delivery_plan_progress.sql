-- Owner-approved delivery plan and deterministic project progress.

CREATE TYPE public.project_task_state AS ENUM (
  'not_started',
  'started',
  'in_progress',
  'awaiting_verification',
  'verified_complete'
);

CREATE TABLE public.project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  title TEXT NOT NULL
    CONSTRAINT project_milestones_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  weight NUMERIC(8,2) NOT NULL
    CONSTRAINT project_milestones_weight_positive CHECK (weight > 0 AND weight <= 100000),
  position INTEGER NOT NULL DEFAULT 0
    CONSTRAINT project_milestones_position_nonnegative CHECK (position >= 0),
  client_visible BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_milestones_id_project_key UNIQUE (id, project_id),
  CONSTRAINT project_milestones_project_position_key UNIQUE (project_id, position)
);

CREATE TABLE public.project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  milestone_id UUID NOT NULL,
  title TEXT NOT NULL
    CONSTRAINT project_tasks_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  weight NUMERIC(8,2) NOT NULL
    CONSTRAINT project_tasks_weight_positive CHECK (weight > 0 AND weight <= 100000),
  state public.project_task_state NOT NULL DEFAULT 'not_started',
  state_accepted_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  state_accepted_at TIMESTAMPTZ,
  client_visible BOOLEAN NOT NULL DEFAULT true,
  position INTEGER NOT NULL DEFAULT 0
    CONSTRAINT project_tasks_position_nonnegative CHECK (position >= 0),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_tasks_milestone_project_fkey
    FOREIGN KEY (milestone_id, project_id)
    REFERENCES public.project_milestones(id, project_id) ON DELETE RESTRICT,
  CONSTRAINT project_tasks_milestone_position_key UNIQUE (milestone_id, position),
  CONSTRAINT project_tasks_state_evidence CHECK (
    (state = 'not_started' AND state_accepted_by IS NULL AND state_accepted_at IS NULL)
    OR (state <> 'not_started' AND state_accepted_by IS NOT NULL AND state_accepted_at IS NOT NULL)
  )
);

CREATE INDEX project_milestones_project_idx
  ON public.project_milestones(project_id, position);
CREATE INDEX project_tasks_project_idx
  ON public.project_tasks(project_id, milestone_id, position);

CREATE TRIGGER project_milestones_touch_updated_at
BEFORE UPDATE ON public.project_milestones
FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER project_tasks_touch_updated_at
BEFORE UPDATE ON public.project_tasks
FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.project_milestones, public.project_tasks
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.project_milestones, public.project_tasks
  TO authenticated;

CREATE POLICY project_milestones_authorized_read
ON public.project_milestones FOR SELECT TO authenticated
USING (
  private.is_systemize_owner()
  OR (client_visible AND private.is_active_project_member(project_id))
);

CREATE POLICY project_tasks_authorized_read
ON public.project_tasks FOR SELECT TO authenticated
USING (
  private.is_systemize_owner()
  OR (client_visible AND private.is_active_project_member(project_id))
);

CREATE OR REPLACE FUNCTION public.task_state_value(p_state public.project_task_state)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_state
    WHEN 'not_started' THEN 0
    WHEN 'started' THEN 0.25
    WHEN 'in_progress' THEN 0.50
    WHEN 'awaiting_verification' THEN 0.75
    WHEN 'verified_complete' THEN 1
  END::numeric;
$$;

REVOKE ALL ON FUNCTION public.task_state_value(public.project_task_state)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.task_state_value(public.project_task_state)
  TO authenticated;

-- Each milestone contributes according to its project weight. Task weights are
-- normalized inside the milestone so adding a task does not silently re-weight
-- the milestone itself.
CREATE OR REPLACE FUNCTION public.project_progress_percent(p_project_id UUID)
RETURNS SMALLINT
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH milestone_progress AS (
    SELECT
      milestone.id,
      milestone.weight,
      COALESCE(
        sum(public.task_state_value(task.state) * task.weight)
        / NULLIF(sum(task.weight), 0),
        0
      ) AS completion
    FROM public.project_milestones milestone
    LEFT JOIN public.project_tasks task ON task.milestone_id = milestone.id
    WHERE milestone.project_id = p_project_id
    GROUP BY milestone.id, milestone.weight
  )
  SELECT COALESCE(
    round(100 * sum(completion * weight) / NULLIF(sum(weight), 0)),
    0
  )::smallint
  FROM milestone_progress;
$$;

REVOKE ALL ON FUNCTION public.project_progress_percent(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_progress_percent(UUID)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_derived_project_progress()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.progress_percent IS DISTINCT FROM OLD.progress_percent
    AND COALESCE(current_setting('systemize.progress_sync', true), '') <> 'on'
  THEN
    RAISE EXCEPTION 'project_progress_is_derived' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_derived_project_progress()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER projects_guard_derived_progress
BEFORE UPDATE OF progress_percent ON public.projects
FOR EACH ROW EXECUTE FUNCTION private.guard_derived_project_progress();

CREATE OR REPLACE FUNCTION private.refresh_project_progress(p_project_id UUID)
RETURNS SMALLINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_progress SMALLINT;
BEGIN
  v_progress := public.project_progress_percent(p_project_id);
  PERFORM set_config('systemize.progress_sync', 'on', true);
  UPDATE public.projects
  SET progress_percent = v_progress
  WHERE id = p_project_id;
  PERFORM set_config('systemize.progress_sync', 'off', true);
  RETURN v_progress;
END;
$$;

REVOKE ALL ON FUNCTION private.refresh_project_progress(UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.sync_project_progress_from_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_project_id UUID;
  v_new_project_id UUID;
BEGIN
  IF TG_OP <> 'INSERT' THEN v_old_project_id := OLD.project_id; END IF;
  IF TG_OP <> 'DELETE' THEN v_new_project_id := NEW.project_id; END IF;

  IF v_old_project_id IS NOT NULL THEN
    PERFORM private.refresh_project_progress(v_old_project_id);
  END IF;
  IF v_new_project_id IS NOT NULL AND v_new_project_id IS DISTINCT FROM v_old_project_id THEN
    PERFORM private.refresh_project_progress(v_new_project_id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_project_progress_from_plan()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER project_tasks_sync_progress
AFTER INSERT OR UPDATE OR DELETE ON public.project_tasks
FOR EACH ROW EXECUTE FUNCTION private.sync_project_progress_from_plan();

CREATE TRIGGER project_milestones_sync_progress
AFTER INSERT OR UPDATE OF weight OR DELETE ON public.project_milestones
FOR EACH ROW EXECUTE FUNCTION private.sync_project_progress_from_plan();

-- Existing hand-entered percentages cease to be authoritative immediately.
SELECT set_config('systemize.progress_sync', 'on', true);
UPDATE public.projects project
SET progress_percent = public.project_progress_percent(project.id);
SELECT set_config('systemize.progress_sync', 'off', true);

CREATE OR REPLACE FUNCTION public.accept_task_states(
  p_project_id UUID,
  p_states JSONB,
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
  v_requested_count INTEGER;
  v_distinct_count INTEGER;
  v_matching_count INTEGER;
  v_updated_count INTEGER;
  v_progress SMALLINT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_states) <> 'array'
    OR jsonb_array_length(p_states) NOT BETWEEN 1 AND 100
  THEN
    RAISE EXCEPTION 'invalid_task_states' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id, 'accept_task_states', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;

  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    IF v_existing.actor_user_id <> auth.uid()
      OR v_existing.project_id <> p_project_id
      OR v_existing.action <> 'accept_task_states'
    THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.result || jsonb_build_object('replayed', true);
  END IF;

  SELECT count(*), count(DISTINCT entry.task_id)
  INTO v_requested_count, v_distinct_count
  FROM jsonb_to_recordset(p_states) AS entry(task_id UUID, state TEXT)
  WHERE entry.task_id IS NOT NULL AND entry.state IS NOT NULL;

  IF v_requested_count <> jsonb_array_length(p_states)
    OR v_distinct_count <> v_requested_count
  THEN
    RAISE EXCEPTION 'invalid_or_duplicate_task_state' USING ERRCODE = '22023';
  END IF;

  PERFORM (entry.state::public.project_task_state)
  FROM jsonb_to_recordset(p_states) AS entry(task_id UUID, state TEXT);

  SELECT count(*) INTO v_matching_count
  FROM public.project_tasks task
  JOIN jsonb_to_recordset(p_states) AS entry(task_id UUID, state TEXT)
    ON entry.task_id = task.id
  WHERE task.project_id = p_project_id;

  IF v_matching_count <> v_requested_count THEN
    RAISE EXCEPTION 'task_state_project_mismatch' USING ERRCODE = '42501';
  END IF;

  UPDATE public.project_tasks task
  SET state = entry.state::public.project_task_state,
      state_accepted_by = CASE WHEN entry.state = 'not_started' THEN NULL ELSE auth.uid() END,
      state_accepted_at = CASE WHEN entry.state = 'not_started' THEN NULL ELSE now() END
  FROM jsonb_to_recordset(p_states) AS entry(task_id UUID, state TEXT)
  WHERE task.id = entry.task_id AND task.project_id = p_project_id;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  v_progress := public.project_progress_percent(p_project_id);

  INSERT INTO public.project_events (
    project_id, event_type, actor_user_id, idempotency_key, payload
  ) VALUES (
    p_project_id, 'task_states_accepted', auth.uid(),
    'task-states-accepted:' || p_idempotency_key::text,
    jsonb_build_object('accepted_count', v_updated_count, 'progress_percent', v_progress)
  );

  v_result := jsonb_build_object(
    'accepted_count', v_updated_count,
    'progress_percent', v_progress,
    'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_task_states(UUID, JSONB, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_task_states(UUID, JSONB, UUID)
  TO authenticated;

COMMENT ON COLUMN public.projects.progress_percent IS
  'Derived cache of owner-accepted weighted task states; direct writes are rejected.';
