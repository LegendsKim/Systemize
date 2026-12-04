BEGIN;
SET LOCAL search_path = public, extensions;
SELECT plan(17);

-- The seeded published version belongs to project e4...01, whose active member is the
-- client e1...02. e1...03 is a member of a different project.
-- A published version to decide on. Built here rather than taken from the seed so the
-- test does not depend on whatever the seed happens to contain.
INSERT INTO public.project_documents (id, project_id, kind, created_by)
VALUES (
  'ec100000-0000-4000-8000-000000000001',
  'e4000000-0000-4000-8000-000000000001',
  'discovery_plan',
  'e1000000-0000-4000-8000-000000000001'
);

INSERT INTO public.document_versions (
  id, document_id, version_number, status, content, content_hash,
  created_by, published_by, published_at
) VALUES (
  'ec200000-0000-4000-8000-000000000001',
  'ec100000-0000-4000-8000-000000000001',
  1,
  'published',
  '{"schemaVersion":"1","title":"תוכנית המערכת"}'::jsonb,
  repeat('a', 64),
  'e1000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000001',
  now()
);

-- Read as the table owner, before the role switch below: once the session is
-- `authenticated`, RLS decides what is visible, and the fixture has to be resolved from
-- outside that gate so the cross-tenant case can be tested with a real version id.
CREATE TEMP TABLE fixture AS
SELECT version.id AS version_id, version.content_hash, document.project_id
FROM public.document_versions version
JOIN public.project_documents document ON document.id = version.document_id
WHERE version.id = 'ec200000-0000-4000-8000-000000000001';

GRANT SELECT ON fixture TO authenticated;

SELECT is(
  (SELECT count(*) FROM fixture),
  1::bigint,
  'the fixture provides a published version to decide on'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- A change request must carry a note; an empty one is not a request.
SELECT throws_ok(
  format(
    $$SELECT public.record_document_decision(%L, 'changes_requested', '   ', %L)$$,
    (SELECT version_id FROM fixture),
    'ed000000-0000-4000-8000-0000000000d0'
  ),
  '22023',
  'document_change_note_required',
  'a change request without a note is rejected'
);

SELECT throws_ok(
  format(
    $$SELECT public.record_document_decision(%L, 'maybe', NULL, %L)$$,
    (SELECT version_id FROM fixture),
    'ed000000-0000-4000-8000-0000000000d1'
  ),
  '22023',
  'invalid_document_decision',
  'an unknown decision is rejected'
);

SELECT lives_ok(
  format(
    $$SELECT public.record_document_decision(%L, 'changes_requested', 'לוח הזמנים בסעיף 3 לא מתאים לנו.', %L)$$,
    (SELECT version_id FROM fixture),
    'ed000000-0000-4000-8000-0000000000d2'
  ),
  'a project member can ask for a change'
);

SELECT is(
  (SELECT decision FROM public.document_version_decisions),
  'changes_requested'::public.document_decision,
  'the change request is recorded'
);

SELECT is(
  (SELECT note FROM public.document_version_decisions),
  'לוח הזמנים בסעיף 3 לא מתאים לנו.',
  'the note is stored as written'
);

SELECT is(
  (SELECT content_hash FROM public.document_version_decisions),
  (SELECT content_hash FROM fixture),
  'the decision is bound to the exact snapshot the client saw'
);

SELECT is(
  (SELECT count(*) FROM public.project_events
   WHERE event_type = 'document_changes_requested_by_client'),
  1::bigint,
  'a change request is recorded as a project event'
);

-- Checked outside the client's session on purpose: RLS correctly hides the owner's
-- notification row from the client, so asserting it from here would only prove that.
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM public.notifications
   WHERE kind = 'document_changes_requested'
     AND recipient_user_id = 'e1000000-0000-4000-8000-000000000001'),
  1::bigint,
  'the owner is notified that a change was requested'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- Changing your mind replaces the standing decision rather than stacking a second one.
SELECT lives_ok(
  format(
    $$SELECT public.record_document_decision(%L, 'approved', NULL, %L)$$,
    (SELECT version_id FROM fixture),
    'ed000000-0000-4000-8000-0000000000d3'
  ),
  'the same client can then approve'
);

SELECT is(
  (SELECT count(*) FROM public.document_version_decisions),
  1::bigint,
  'one standing decision per person per version'
);

SELECT is(
  (SELECT decision FROM public.document_version_decisions),
  'approved'::public.document_decision,
  'the approval replaced the change request'
);

SELECT is(
  (SELECT note FROM public.document_version_decisions),
  NULL,
  'approving clears the earlier note rather than leaving it attached'
);

-- Replay returns the recorded result without writing again.
SELECT is(
  (SELECT public.record_document_decision(
     (SELECT version_id FROM fixture),
     'changes_requested',
     'ignored on replay',
     'ed000000-0000-4000-8000-0000000000d3'
   ) ->> 'replayed'),
  'true',
  'the same idempotency key replays instead of overwriting the decision'
);

SELECT is(
  (SELECT decision FROM public.document_version_decisions),
  'approved'::public.document_decision,
  'the replay left the approval untouched'
);

-- Authentication is not authorization.
SELECT set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  format(
    $$SELECT public.record_document_decision(%L, 'approved', NULL, %L)$$,
    (SELECT version_id FROM fixture),
    'ed000000-0000-4000-8000-0000000000d4'
  ),
  '42501',
  'project_membership_required',
  'a signed-in user from another project cannot decide on this document'
);

SELECT is(
  (SELECT count(*) FROM public.document_version_decisions),
  0::bigint,
  'and that user cannot even read the decision through RLS'
);

SELECT * FROM finish();
ROLLBACK;
