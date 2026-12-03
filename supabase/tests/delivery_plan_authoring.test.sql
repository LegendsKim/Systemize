BEGIN;
SET LOCAL search_path = public, extensions;
SELECT plan(15);

-- e1...01 is the owner; e1...02 is a client member of project e4...01.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

SELECT is(
  (SELECT progress_percent FROM public.projects
   WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  0::smallint,
  'a project with no plan starts at zero'
);

SELECT lives_ok(
  $$SELECT public.save_delivery_plan(
      'e4000000-0000-4000-8000-000000000001',
      '[{"id":"ea000000-0000-4000-8000-0000000000a1","title":"Discovery","weight":1,"clientVisible":true,
         "tasks":[{"id":"eb000000-0000-4000-8000-0000000000b1","title":"Interviews","weight":1,"clientVisible":true},
                  {"id":"eb000000-0000-4000-8000-0000000000b2","title":"Map","weight":1,"clientVisible":true}]},
        {"id":"ea000000-0000-4000-8000-0000000000a2","title":"Build","weight":3,"clientVisible":true,
         "tasks":[{"id":"eb000000-0000-4000-8000-0000000000b3","title":"Ship","weight":1,"clientVisible":true}]}]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c1'
    )$$,
  'the owner can author a delivery plan'
);

SELECT is(
  (SELECT count(*) FROM public.project_milestones
   WHERE project_id = 'e4000000-0000-4000-8000-000000000001'),
  2::bigint,
  'both milestones are written'
);

SELECT is(
  (SELECT count(*) FROM public.project_tasks
   WHERE project_id = 'e4000000-0000-4000-8000-000000000001'),
  3::bigint,
  'every task is written'
);

SELECT is(
  (SELECT progress_percent FROM public.projects
   WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  0::smallint,
  'authoring a plan does not move progress by itself'
);

-- Accepting a state is the only thing that may move the number.
SELECT lives_ok(
  $$SELECT public.accept_task_states(
      'e4000000-0000-4000-8000-000000000001',
      '[{"task_id":"eb000000-0000-4000-8000-0000000000b3","state":"verified_complete"}]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c2'
    )$$,
  'the owner can accept a task state'
);

-- Build carries 3 of 4 total weight and its single task is complete: 75%.
SELECT is(
  (SELECT progress_percent FROM public.projects
   WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  75::smallint,
  'progress is the weighted roll-up of accepted task states'
);

-- Re-saving the same plan with a renamed task must not disturb what was accepted.
SELECT lives_ok(
  $$SELECT public.save_delivery_plan(
      'e4000000-0000-4000-8000-000000000001',
      '[{"id":"ea000000-0000-4000-8000-0000000000a2","title":"Build","weight":3,"clientVisible":true,
         "tasks":[{"id":"eb000000-0000-4000-8000-0000000000b3","title":"Ship it","weight":1,"clientVisible":true}]},
        {"id":"ea000000-0000-4000-8000-0000000000a1","title":"Discovery","weight":1,"clientVisible":true,
         "tasks":[{"id":"eb000000-0000-4000-8000-0000000000b1","title":"Interviews","weight":1,"clientVisible":true}]}]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c3'
    )$$,
  'a plan can be reordered and re-titled'
);

SELECT is(
  (SELECT state FROM public.project_tasks
   WHERE id = 'eb000000-0000-4000-8000-0000000000b3'),
  'verified_complete'::public.project_task_state,
  'an accepted state survives a re-titled, reordered save'
);

SELECT is(
  (SELECT count(*) FROM public.project_tasks
   WHERE id = 'eb000000-0000-4000-8000-0000000000b2'),
  0::bigint,
  'a task dropped from the plan is removed'
);

SELECT is(
  (SELECT position FROM public.project_milestones
   WHERE id = 'ea000000-0000-4000-8000-0000000000a2'),
  0,
  'reordering rewrites positions without colliding on the unique constraint'
);

-- Replay must not write a second time.
SELECT is(
  (SELECT public.save_delivery_plan(
      'e4000000-0000-4000-8000-000000000001',
      '[]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c3'
    ) ->> 'replayed'),
  'true',
  'the same idempotency key replays instead of rewriting the plan'
);

SELECT is(
  (SELECT count(*) FROM public.project_milestones
   WHERE project_id = 'e4000000-0000-4000-8000-000000000001'),
  2::bigint,
  'the replayed call left the plan untouched'
);

-- A milestone belonging to another project may not be claimed.
SELECT throws_ok(
  $$SELECT public.save_delivery_plan(
      'e4000000-0000-4000-8000-000000000002',
      '[{"id":"ea000000-0000-4000-8000-0000000000a1","title":"Stolen","weight":1,
         "tasks":[{"title":"x","weight":1}]}]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c4'
    )$$,
  '42501',
  'delivery_plan_project_mismatch',
  'a milestone cannot be moved between projects'
);

-- A client member must never author a plan.
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$SELECT public.save_delivery_plan(
      'e4000000-0000-4000-8000-000000000001',
      '[]'::jsonb,
      'ec000000-0000-4000-8000-0000000000c5'
    )$$,
  '42501',
  'systemize_owner_required',
  'a client member cannot author the delivery plan'
);

SELECT * FROM finish();
ROLLBACK;
