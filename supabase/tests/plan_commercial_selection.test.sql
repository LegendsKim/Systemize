BEGIN;
SET LOCAL search_path = public, extensions;
SELECT plan(23);

INSERT INTO public.project_documents (id, project_id, kind, created_by)
VALUES (
  'fc300000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  'discovery_plan',
  'e1000000-0000-4000-8000-000000000001'
);

INSERT INTO public.document_versions (
  id, document_id, version_number, status, content, content_hash,
  created_by, published_by, published_at
) VALUES (
  'fc400000-0000-4000-8000-000000000001',
  'fc300000-0000-4000-8000-000000000001',
  1, 'published',
  '{
    "schemaVersion":"1",
    "title":"Commercial plan fixture",
    "developmentOptions":[
      {"name":"MVP","price":{"amountAgorot":1200000}},
      {"name":"Full system","price":{"amountAgorot":2200000}}
    ],
    "supportPlans":[{"name":"Basic","monthlyPrice":{"amountAgorot":45000}}],
    "paymentMilestones":[
      {"label":"Approval deposit","percentage":50},
      {"label":"Core delivery","percentage":30},
      {"label":"Go live","percentage":20}
    ]
  }'::jsonb,
  repeat('c', 64),
  'e1000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000001', now()
);

CREATE TEMP TABLE commercial_fixture AS SELECT
  'fc400000-0000-4000-8000-000000000001'::uuid AS version_id,
  ('data:image/png;base64,' || repeat('A', 240))::text AS signature_data_url;
GRANT SELECT ON commercial_fixture TO authenticated;

SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'public.sign_document_version(uuid,uuid,text,boolean,boolean,boolean,text,text,text,text)',
    'EXECUTE'
  ),
  'the legacy signature path cannot bypass commercial selection'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT throws_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L,%L,'Other client',true,true,true,%L,%L,NULL,'pgTAP',0,NULL)$$,
    (SELECT version_id FROM commercial_fixture),
    'fd100000-0000-4000-8000-000000000001',
    (SELECT signature_data_url FROM commercial_fixture), repeat('d',64)
  ),
  '42501', 'project_membership_required',
  'another project client cannot choose or sign'
);

SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L,%L,'Client A',true,true,true,%L,%L,NULL,'pgTAP',9,NULL)$$,
    (SELECT version_id FROM commercial_fixture),
    'fd100000-0000-4000-8000-000000000002',
    (SELECT signature_data_url FROM commercial_fixture), repeat('d',64)
  ),
  '22023', 'development_option_required',
  'an option from outside the published JSON is rejected'
);

SELECT lives_ok(
  format(
    $$SELECT public.sign_document_version_with_selection(%L,%L,'Client A',true,true,true,%L,%L,NULL,'pgTAP',1,NULL)$$,
    (SELECT version_id FROM commercial_fixture),
    'fd100000-0000-4000-8000-000000000003',
    (SELECT signature_data_url FROM commercial_fixture), repeat('d',64)
  ),
  'the active client chooses one development option and defers support'
);
RESET ROLE;

SELECT is((SELECT count(*) FROM public.plan_commercial_selections), 1::bigint, 'one immutable selection is stored');
SELECT is((SELECT development_price_agorot FROM public.plan_commercial_selections), 2200000, 'the chosen price comes from the published JSON');
SELECT is((SELECT support_decision FROM public.plan_commercial_selections), 'deferred', 'support may be deferred');
SELECT is((SELECT count(*) FROM public.plan_payment_installments), 3::bigint, 'one row is generated per owner-authored milestone');
SELECT is((SELECT sum(amount_agorot) FROM public.plan_payment_installments), 2200000::bigint, 'installments add up exactly to the chosen total');
SELECT results_eq(
  $$SELECT amount_agorot FROM public.plan_payment_installments ORDER BY installment_index$$,
  $$VALUES (1100000), (660000), (440000)$$,
  'the database calculates exact 50/30/20 amounts'
);
SELECT throws_ok(
  $$UPDATE public.plan_commercial_selections SET development_price_agorot = 1$$,
  '55000', 'plan_commercial_record_immutable',
  'nobody can rewrite a recorded choice or price'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$SELECT public.create_plan_installment_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections), 0,
    'https://payments.example/one', 'fd200000-0000-4000-8000-000000000001'
  )$$,
  '42501',
  NULL,
  'a client cannot create or alter payment requests'
);

SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT lives_ok(
  $$SELECT public.create_plan_installment_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections), 0,
    'https://payments.example/one', 'fd200000-0000-4000-8000-000000000002'
  )$$,
  'the owner publishes the server-calculated first installment'
);
RESET ROLE;

SELECT is((SELECT amount_agorot FROM public.payment_requests WHERE payment_url = 'https://payments.example/one'), 1100000, 'the requested amount cannot differ from the calculated amount');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT throws_ok(
  $$SELECT public.create_plan_installment_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections), 1,
    'https://payments.example/two', 'fd200000-0000-4000-8000-000000000003'
  )$$,
  '55000', 'previous_installment_not_paid',
  'the next installment stays locked until the previous one is paid'
);
RESET ROLE;

UPDATE public.payment_requests SET status = 'paid', paid_at = now() WHERE payment_url = 'https://payments.example/one';
SELECT is((SELECT status FROM public.plan_payment_installments WHERE installment_index = 0), 'paid', 'payment status is synchronized to the installment');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT lives_ok(
  $$SELECT public.create_plan_installment_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections), 1,
    'https://payments.example/two', 'fd200000-0000-4000-8000-000000000004'
  )$$,
  'the owner can publish the next payment after reconciliation'
);
RESET ROLE;

SELECT is((SELECT amount_agorot FROM public.payment_requests WHERE payment_url = 'https://payments.example/two'), 660000, 'the second request also uses its locked percentage');
SELECT is((SELECT count(*) FROM public.document_signature_events), 1::bigint, 'selection and signature are committed atomically');

-- A separate signed version selects support now, while its payment remains deferred
-- until all development installments are reconciled.
INSERT INTO public.document_versions (
  id, document_id, version_number, status, content, content_hash, created_by, published_by, published_at
) VALUES (
  'ac400000-0000-4000-8000-000000000001', 'fc300000-0000-4000-8000-000000000001', 2, 'published',
  '{"schemaVersion":"1","title":"Support selection","developmentOptions":[{"name":"MVP","price":{"amountAgorot":1200000}}],"supportPlans":[{"name":"Basic","monthlyPrice":{"amountAgorot":45000}}],"paymentMilestones":[{"label":"Deposit payment","percentage":40},{"label":"Core delivery","percentage":40},{"label":"Final delivery","percentage":20}]}'::jsonb,
  repeat('e',64), 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', now()
);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT lives_ok(
  $$SELECT public.sign_document_version_with_selection(
    'ac400000-0000-4000-8000-000000000001','ad100000-0000-4000-8000-000000000001','Client A',true,true,true,
    'data:image/png;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',repeat('f',64),NULL,'pgTAP',0,0
  )$$,
  'support may be selected without charging it during plan approval'
);
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT throws_ok(
  $$SELECT public.create_plan_support_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections WHERE version_id = 'ac400000-0000-4000-8000-000000000001'),
    'https://payments.example/support','ad200000-0000-4000-8000-000000000001'
  )$$,
  '55000','development_payments_not_complete',
  'support payment stays locked until development is paid'
);
RESET ROLE;

INSERT INTO public.payment_requests(id,project_id,kind,title,amount_agorot,payment_url,status,created_by,paid_at)
SELECT gen_random_uuid(), project_id, 'balance', 'Reconciled development', amount_agorot,
  'https://payments.example/reconciled/' || installment_index, 'paid',
  'e1000000-0000-4000-8000-000000000001', now()
FROM public.plan_payment_installments
WHERE selection_id = (SELECT id FROM public.plan_commercial_selections WHERE version_id = 'ac400000-0000-4000-8000-000000000001');
UPDATE public.plan_payment_installments installment SET
  status = 'paid',
  payment_request_id = request.id
FROM public.payment_requests request
WHERE installment.selection_id = (SELECT id FROM public.plan_commercial_selections WHERE version_id = 'ac400000-0000-4000-8000-000000000001')
  AND request.payment_url = 'https://payments.example/reconciled/' || installment.installment_index;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000001', true);
SELECT lives_ok(
  $$SELECT public.create_plan_support_payment_request(
    'e4000000-0000-4000-8000-000000000001',
    (SELECT id FROM public.plan_commercial_selections WHERE version_id = 'ac400000-0000-4000-8000-000000000001'),
    'https://payments.example/support','ad200000-0000-4000-8000-000000000002'
  )$$,
  'the owner opens support payment separately after development'
);
RESET ROLE;
SELECT is((SELECT amount_agorot FROM public.payment_requests WHERE payment_url = 'https://payments.example/support'), 45000, 'support payment uses the signed monthly price');

SELECT * FROM finish();
ROLLBACK;
