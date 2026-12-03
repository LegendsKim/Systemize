BEGIN;
SET LOCAL search_path = public, extensions;
SELECT plan(16);

INSERT INTO public.project_documents (id, project_id, kind, created_by)
VALUES (
  'ec300000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  'discovery_plan',
  'e1000000-0000-4000-8000-000000000001'
);

INSERT INTO public.document_versions (
  id, document_id, version_number, status, content, content_hash,
  created_by, published_by, published_at
) VALUES (
  'ec400000-0000-4000-8000-000000000001',
  'ec300000-0000-4000-8000-000000000001',
  3, 'published',
  '{"schemaVersion":"1","title":"Client system plan","scope":"immutable snapshot","developmentOptions":[{"name":"MVP","price":{"amountAgorot":1200000}}],"supportPlans":[],"paymentMilestones":[{"label":"Deposit payment","percentage":40},{"label":"Core delivery","percentage":40},{"label":"Final delivery","percentage":20}]}'::jsonb,
  repeat('a', 64),
  'e1000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000001', now()
);

CREATE TEMP TABLE signature_fixture AS
SELECT
  'ec400000-0000-4000-8000-000000000001'::uuid AS version_id,
  ('data:image/png;base64,' || repeat('A', 180))::text AS signature_data_url;
GRANT SELECT ON signature_fixture TO authenticated;

SELECT is(
  (SELECT count(*) FROM public.document_signature_requests WHERE version_id = (SELECT version_id FROM signature_fixture)),
  1::bigint,
  'publishing a system plan creates one signature request'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

SELECT throws_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L, %L, 'Client Owner', true, false, true, %L, %L, NULL, 'pgTAP', 0, NULL)$$,
    (SELECT version_id FROM signature_fixture),
    'ed100000-0000-4000-8000-000000000001',
    (SELECT signature_data_url FROM signature_fixture), repeat('b', 64)
  ),
  '22023', 'signature_declarations_required',
  'all declarations are required'
);

SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L, %L, 'Other Client', true, true, true, %L, %L, NULL, 'pgTAP', 0, NULL)$$,
    (SELECT version_id FROM signature_fixture),
    'ed100000-0000-4000-8000-000000000002',
    (SELECT signature_data_url FROM signature_fixture), repeat('b', 64)
  ),
  '42501', 'project_membership_required',
  'a client from another project cannot sign'
);

SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT lives_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L, %L, 'Client Owner', true, true, true, %L, %L, NULL, 'pgTAP', 0, NULL)$$,
    (SELECT version_id FROM signature_fixture),
    'ed100000-0000-4000-8000-000000000003',
    (SELECT signature_data_url FROM signature_fixture), repeat('b', 64)
  ),
  'the active client signs the published plan'
);

SELECT is((SELECT count(*) FROM public.document_signature_events), 1::bigint, 'one immutable signature event is stored');
SELECT is((SELECT signer_name_snapshot FROM public.document_signature_events), 'Client Owner', 'the signer identity is snapshotted');
SELECT is((SELECT document_content_hash FROM public.document_signature_events), repeat('a', 64), 'the signature is bound to the document hash');
SELECT is((SELECT document_content_snapshot ->> 'scope' FROM public.document_signature_events), 'immutable snapshot', 'the signed content is snapshotted');
SELECT is((SELECT status FROM public.document_signature_requests), 'completed', 'the request is completed atomically');
SELECT is((SELECT decision FROM public.document_version_decisions), 'approved'::public.document_decision, 'signing records the compatible approval decision');
SELECT is((SELECT count(*) FROM public.project_events WHERE event_type = 'document_signed_by_client'), 1::bigint, 'the project audit event is recorded');

SELECT is(
  (SELECT public.sign_document_version_with_selection(
    (SELECT version_id FROM signature_fixture),
    'ed100000-0000-4000-8000-000000000003',
    'Client Owner', true, true, true,
    (SELECT signature_data_url FROM signature_fixture), repeat('b', 64), NULL, 'pgTAP', 0, NULL
  ) ->> 'replayed'),
  'true',
  'a repeated idempotency key replays without a second signature'
);

RESET ROLE;
SELECT is(
  (SELECT count(*) FROM public.notifications WHERE kind = 'document_signed'),
  1::bigint,
  'the SYSTEMIZE owner is notified'
);
SELECT throws_ok(
  $$UPDATE public.document_signature_events SET signer_name_snapshot = 'Changed'$$,
  '55000', 'document_signature_evidence_immutable',
  'signature evidence cannot be updated'
);
SELECT throws_ok(
  $$DELETE FROM public.document_signature_events$$,
  '55000', 'document_signature_evidence_immutable',
  'signature evidence cannot be deleted'
);
SELECT throws_ok(
  $$UPDATE public.document_version_decisions SET decision = 'changes_requested', note = 'Changed after signing'$$,
  '55000', 'signed_document_decision_immutable',
  'the standing approval cannot be changed after signature'
);

SELECT * FROM finish();
ROLLBACK;
