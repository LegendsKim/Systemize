-- The client's decision on a published document: approve it, or ask for a change.
--
-- Until now a published document was a one-way announcement. The client could read it and
-- pay, and there was no way to say "almost, but change this" without leaving the product.
-- This adds the missing half of the loop:
--
--   owner publishes version N
--     → client approves          → the commercial step opens
--     → client requests a change → the note reaches the owner, who revises and
--                                  publishes version N+1, and the client decides again
--
-- A decision always names the exact version and its content hash (PRODUCT.md §14): an
-- approval that could silently follow the document as it changed would not be an approval
-- of anything. Publishing a new version therefore leaves earlier decisions untouched and
-- simply asks the question again.

CREATE TYPE public.document_decision AS ENUM ('approved', 'changes_requested');

CREATE TABLE public.document_version_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES public.document_versions(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  decision public.document_decision NOT NULL,
  -- Required for a change request, forbidden for an approval: an approval carrying a
  -- comment is ambiguous about what was actually agreed to.
  note TEXT
    CONSTRAINT document_version_decisions_note_length
      CHECK (note IS NULL OR char_length(btrim(note)) BETWEEN 1 AND 4000),
  CONSTRAINT document_version_decisions_note_presence CHECK (
    (decision = 'changes_requested' AND note IS NOT NULL)
    OR (decision = 'approved' AND note IS NULL)
  ),
  -- The snapshot the client actually saw.
  content_hash TEXT NOT NULL
    CONSTRAINT document_version_decisions_hash_sha256
      CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  decided_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- One standing decision per person per version. Changing your mind replaces it.
  CONSTRAINT document_version_decisions_version_user_key UNIQUE (version_id, decided_by)
);

CREATE INDEX document_version_decisions_project_idx
  ON public.document_version_decisions(project_id, decided_at DESC);

ALTER TABLE public.document_version_decisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.document_version_decisions
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.document_version_decisions TO authenticated;

-- Readable by the owner and by active members of the project it belongs to. Writes go
-- through the RPC only, so the version/hash pairing can never be forged from the client.
CREATE POLICY document_version_decisions_authorized_read
ON public.document_version_decisions FOR SELECT TO authenticated
USING (
  private.is_systemize_owner()
  OR private.is_active_project_member(project_id)
);

CREATE OR REPLACE FUNCTION public.record_document_decision(
  p_version_id UUID,
  p_decision TEXT,
  p_note TEXT,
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
  v_project_id UUID;
  v_status public.document_version_status;
  v_content_hash TEXT;
  v_version_number INTEGER;
  v_project_name TEXT;
  v_decision public.document_decision;
  v_note TEXT;
  v_decision_id UUID;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'invalid_document_decision' USING ERRCODE = '22023';
  END IF;
  v_decision := p_decision::public.document_decision;
  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');

  IF v_decision = 'changes_requested' AND v_note IS NULL THEN
    RAISE EXCEPTION 'document_change_note_required' USING ERRCODE = '22023';
  END IF;
  -- An approval is unconditional; a note attached to one would leave it unclear whether
  -- the document was accepted as written.
  IF v_decision = 'approved' THEN
    v_note := NULL;
  END IF;

  SELECT document.project_id, version.status, version.content_hash, version.version_number
  INTO v_project_id, v_status, v_content_hash, v_version_number
  FROM public.document_versions version
  JOIN public.project_documents document ON document.id = version.document_id
  WHERE version.id = p_version_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'document_version_not_found' USING ERRCODE = '42501';
  END IF;

  -- Authentication is not authorization: the caller must be a member of *this* project.
  IF NOT private.is_active_project_member(v_project_id) THEN
    RAISE EXCEPTION 'project_membership_required' USING ERRCODE = '42501';
  END IF;

  IF v_status <> 'published' THEN
    RAISE EXCEPTION 'document_version_not_published' USING ERRCODE = '55000';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), v_project_id, 'record_document_decision', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;

  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    IF v_existing.actor_user_id <> auth.uid()
      OR v_existing.project_id <> v_project_id
      OR v_existing.action <> 'record_document_decision'
    THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.result || jsonb_build_object('replayed', true);
  END IF;

  INSERT INTO public.document_version_decisions (
    version_id, project_id, decision, note, content_hash, decided_by
  ) VALUES (
    p_version_id, v_project_id, v_decision, v_note, v_content_hash, auth.uid()
  )
  ON CONFLICT (version_id, decided_by) DO UPDATE
  SET decision = EXCLUDED.decision,
      note = EXCLUDED.note,
      content_hash = EXCLUDED.content_hash,
      decided_at = now()
  RETURNING id INTO v_decision_id;

  SELECT project.name INTO v_project_name
  FROM public.projects project WHERE project.id = v_project_id;

  INSERT INTO public.project_events (
    project_id, event_type, actor_user_id, idempotency_key, payload
  ) VALUES (
    v_project_id,
    CASE WHEN v_decision = 'approved'
      THEN 'document_approved_by_client'
      ELSE 'document_changes_requested_by_client' END,
    auth.uid(),
    'document-decision:' || p_idempotency_key::text,
    jsonb_build_object(
      'version_id', p_version_id,
      'version_number', v_version_number,
      'content_hash', v_content_hash,
      'decision', p_decision
    )
  );

  PERFORM private.notify_systemize_owner(
    v_project_id,
    CASE WHEN v_decision = 'approved' THEN 'document_approved' ELSE 'document_changes_requested' END,
    CASE WHEN v_decision = 'approved'
      THEN 'הלקוח אישר את המסמך'
      ELSE 'הלקוח ביקש שינוי במסמך' END,
    CASE WHEN v_decision = 'approved'
      THEN v_project_name || ' — גרסה ' || v_version_number::text || ' אושרה.'
      ELSE v_project_name || ' — גרסה ' || v_version_number::text || ': ' || left(v_note, 300) END,
    '/admin/projects/' || v_project_id::text || '?tab=documents'
  );

  v_result := jsonb_build_object(
    'decision_id', v_decision_id,
    'decision', p_decision,
    'version_id', p_version_id,
    'replayed', false
  );

  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.record_document_decision(UUID, TEXT, TEXT, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_document_decision(UUID, TEXT, TEXT, UUID)
  TO authenticated;

COMMENT ON TABLE public.document_version_decisions IS
  'Client approval or change request, bound to one immutable version and its content hash.';
