BEGIN;
SET LOCAL search_path = public, extensions;
SELECT plan(25);

UPDATE public.projects
SET stage = 'delivery'
WHERE id = 'e4000000-0000-4000-8000-000000000001';

INSERT INTO public.project_milestones (
  id, project_id, title, weight, position, created_by
) VALUES (
  'ea000000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  'Delivery', 1, 0,
  'e1000000-0000-4000-8000-000000000001'
);

INSERT INTO public.project_tasks (
  id, project_id, milestone_id, title, weight, position, created_by
) VALUES (
  'eb000000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  'ea000000-0000-4000-8000-000000000001',
  'First task', 1, 0,
  'e1000000-0000-4000-8000-000000000001'
);

SELECT is(
  (SELECT progress_percent FROM public.projects WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  0::smallint,
  'a new approved plan starts at zero progress'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

SELECT throws_ok(
  $$UPDATE public.projects SET progress_percent = 99
    WHERE id = 'e4000000-0000-4000-8000-000000000001'$$,
  '55000',
  'project_progress_is_derived',
  'even the owner cannot write the derived percentage directly'
);

CREATE TEMP TABLE accepted_state AS
SELECT public.accept_task_states(
  'e4000000-0000-4000-8000-000000000001',
  '[{"task_id":"eb000000-0000-4000-8000-000000000001","state":"in_progress"}]'::jsonb,
  'ec000000-0000-4000-8000-000000000001'
) AS result;

SELECT is(
  (SELECT (result ->> 'progress_percent')::integer FROM accepted_state),
  50,
  'accepted in-progress state contributes exactly fifty percent'
);
SELECT is(
  (SELECT progress_percent FROM public.projects WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  50::smallint,
  'the projects cache matches the deterministic function'
);
SELECT is(
  public.accept_task_states(
    'e4000000-0000-4000-8000-000000000001',
    '[{"task_id":"eb000000-0000-4000-8000-000000000001","state":"verified_complete"}]'::jsonb,
    'ec000000-0000-4000-8000-000000000001'
  ) ->> 'replayed',
  'true',
  'replaying the task mutation returns its original result'
);
SELECT is(
  (SELECT count(*) FROM public.project_events WHERE event_type = 'task_states_accepted'),
  1::bigint,
  'a replay does not duplicate the task-state event'
);
SELECT throws_ok(
  $$SELECT public.accept_task_states(
      'e4000000-0000-4000-8000-000000000001',
      '[{"task_id":"eb000000-0000-4000-8000-000000000099","state":"started"}]'::jsonb,
      'ec000000-0000-4000-8000-000000000002'
    )$$,
  '42501',
  'task_state_project_mismatch',
  'an unknown or cross-project task rejects the entire mutation'
);

RESET ROLE;
INSERT INTO public.project_tasks (
  id, project_id, milestone_id, title, weight, position, created_by
) VALUES (
  'eb000000-0000-4000-8000-000000000002',
  'e4000000-0000-4000-8000-000000000001',
  'ea000000-0000-4000-8000-000000000001',
  'Newly approved scope', 1, 1,
  'e1000000-0000-4000-8000-000000000001'
);
SELECT is(
  (SELECT progress_percent FROM public.projects WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  25::smallint,
  'adding approved scope can lower derived progress'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

CREATE TEMP TABLE imported_update AS
SELECT public.import_project_update(
  'ed000000-0000-4000-8000-000000000001',
  'ee000000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  '1', repeat('a', 64),
  '{"schemaVersion":"1","projectId":"e4000000-0000-4000-8000-000000000001","sessionId":"s1"}'::jsonb,
  150,
  '{"schemaVersion":"1","title":"Delivery update","summary":"A client-safe summary"}'::jsonb,
  'progress',
  '{"internalNotes":"private detail","proposedTaskStates":[],"proposedProgressPercent":90,"proposedStage":null}'::jsonb,
  '{"sessionSummary":"bounded","decisions":[],"blockers":[],"nextSessionGoal":"continue"}'::jsonb,
  false,
  'ef000000-0000-4000-8000-000000000001'
) AS result;

SELECT is(
  (SELECT result ->> 'status' FROM imported_update),
  'accepted',
  'a valid structured import creates a draft'
);
SELECT is(
  (SELECT count(*) FROM public.project_context_snapshots),
  1::bigint,
  'an accepted session refreshes bounded project memory'
);
SELECT is(
  (SELECT proposed_progress_percent FROM public.project_update_private
    WHERE update_id = 'ee000000-0000-4000-8000-000000000001'),
  90::smallint,
  'the AI percentage is stored only as a private proposal'
);
SELECT is(
  (SELECT progress_percent FROM public.projects WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  25::smallint,
  'importing does not apply the proposed percentage'
);

CREATE TEMP TABLE duplicate_update AS
SELECT public.import_project_update(
  'ed000000-0000-4000-8000-000000000002',
  'ee000000-0000-4000-8000-000000000002',
  'e4000000-0000-4000-8000-000000000001',
  '1', repeat('a', 64),
  '{"schemaVersion":"1","projectId":"e4000000-0000-4000-8000-000000000001","sessionId":"s1"}'::jsonb,
  150,
  '{"schemaVersion":"1","title":"Duplicate","summary":"Must not create another draft"}'::jsonb,
  'progress', '{}'::jsonb, '{}'::jsonb, false,
  'ef000000-0000-4000-8000-000000000002'
) AS result;
SELECT is(
  (SELECT result ->> 'status' FROM duplicate_update),
  'duplicate',
  'a duplicate fingerprint resolves to the existing draft'
);
SELECT is(
  (SELECT count(*) FROM public.project_updates),
  1::bigint,
  'duplicate import creates no second update'
);

SELECT is(
  public.record_project_update_rejection(
    'ed000000-0000-4000-8000-000000000003',
    'e4000000-0000-4000-8000-000000000001',
    '', repeat('c', 64), NULL, '{not json', 9,
    'invalid_json',
    'ef000000-0000-4000-8000-000000000003'
  ) ->> 'status',
  'rejected',
  'invalid JSON is durably recorded without throwing away the audit row'
);
SELECT is(
  (SELECT count(*) FROM public.project_update_imports WHERE rejection_code = 'invalid_json'),
  1::bigint,
  'the rejected import remains queryable by the owner'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT is((SELECT count(*) FROM public.project_updates), 0::bigint, 'client cannot read a draft');
SELECT is((SELECT count(*) FROM public.project_update_private), 0::bigint, 'client cannot read private proposals');
SELECT is((SELECT count(*) FROM public.project_update_imports), 0::bigint, 'client cannot read import provenance');
SELECT is((SELECT count(*) FROM public.project_context_snapshots), 0::bigint, 'client cannot read rolling internal memory');

SELECT throws_ok(
  $$SELECT public.publish_project_update(
      'e4000000-0000-4000-8000-000000000001',
      'ee000000-0000-4000-8000-000000000001',
      'ef000000-0000-4000-8000-000000000004'
    )$$,
  '42501',
  'systemize_owner_required',
  'a client cannot publish an update'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT is(
  public.publish_project_update(
    'e4000000-0000-4000-8000-000000000001',
    'ee000000-0000-4000-8000-000000000001',
    'ef000000-0000-4000-8000-000000000005'
  ) ->> 'status',
  'published',
  'the owner publishes the immutable client-safe update'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT is((SELECT count(*) FROM public.project_updates), 1::bigint, 'member sees the published update');
SELECT is((SELECT count(*) FROM public.project_update_private), 0::bigint, 'published status does not expose internal notes');

RESET ROLE;
SELECT throws_ok(
  $$UPDATE public.project_updates
    SET content = '{"schemaVersion":"1","title":"Changed","summary":"Forbidden"}'::jsonb
    WHERE id = 'ee000000-0000-4000-8000-000000000001'$$,
  '55000',
  'published_project_update_immutable',
  'published updates remain immutable even through a privileged API role'
);

SELECT * FROM finish();
ROLLBACK;
