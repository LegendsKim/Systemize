-- Immutable client signature evidence for published system-plan versions.

CREATE TABLE public.document_signature_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL UNIQUE REFERENCES public.document_versions(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  CHECK (
    (status = 'pending' AND completed_at IS NULL AND completed_by IS NULL)
    OR (status = 'completed' AND completed_at IS NOT NULL AND completed_by IS NOT NULL)
  )
);

CREATE TABLE public.document_signature_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES public.document_signature_requests(id) ON DELETE RESTRICT,
  version_id UUID NOT NULL UNIQUE REFERENCES public.document_versions(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  signer_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  signer_name_snapshot TEXT NOT NULL CHECK (char_length(btrim(signer_name_snapshot)) BETWEEN 2 AND 120),
  signer_email_snapshot TEXT NOT NULL CHECK (char_length(signer_email_snapshot) BETWEEN 3 AND 320),
  declaration_authority BOOLEAN NOT NULL CHECK (declaration_authority),
  declaration_read BOOLEAN NOT NULL CHECK (declaration_read),
  declaration_agreement BOOLEAN NOT NULL CHECK (declaration_agreement),
  signature_method TEXT NOT NULL DEFAULT 'drawn' CHECK (signature_method = 'drawn'),
  signature_data_url TEXT NOT NULL CHECK (
    char_length(signature_data_url) BETWEEN 100 AND 500000
    AND signature_data_url LIKE 'data:image/png;base64,%'
  ),
  signature_sha256 TEXT NOT NULL CHECK (signature_sha256 ~ '^[0-9a-f]{64}$'),
  document_title_snapshot TEXT NOT NULL,
  document_version_snapshot INTEGER NOT NULL CHECK (document_version_snapshot > 0),
  document_content_snapshot JSONB NOT NULL CHECK (jsonb_typeof(document_content_snapshot) = 'object'),
  document_content_hash TEXT NOT NULL CHECK (document_content_hash ~ '^[0-9a-f]{64}$'),
  signer_ip_hash TEXT CHECK (signer_ip_hash IS NULL OR signer_ip_hash ~ '^[0-9a-f]{64}$'),
  signer_user_agent TEXT CHECK (signer_user_agent IS NULL OR char_length(signer_user_agent) <= 500),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX document_signature_requests_project_idx
  ON public.document_signature_requests(project_id, requested_at DESC);
CREATE INDEX document_signature_events_project_idx
  ON public.document_signature_events(project_id, occurred_at DESC);

ALTER TABLE public.document_signature_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_signature_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.document_signature_requests, public.document_signature_events
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.document_signature_requests, public.document_signature_events
  TO authenticated;

CREATE POLICY document_signature_requests_authorized_read
ON public.document_signature_requests FOR SELECT TO authenticated
USING (private.is_systemize_owner() OR private.is_active_project_member(project_id));

CREATE POLICY document_signature_events_authorized_read
ON public.document_signature_events FOR SELECT TO authenticated
USING (private.is_systemize_owner() OR private.is_active_project_member(project_id));

CREATE OR REPLACE FUNCTION private.protect_document_signature_evidence()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'document_signature_evidence_immutable' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.protect_document_signature_evidence()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER document_signature_events_immutable
BEFORE UPDATE OR DELETE ON public.document_signature_events
FOR EACH ROW EXECUTE FUNCTION private.protect_document_signature_evidence();

CREATE OR REPLACE FUNCTION private.protect_signed_document_decision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.document_signature_events signature
    WHERE signature.version_id = OLD.version_id
  ) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'signed_document_decision_immutable' USING ERRCODE = '55000';
    END IF;
    IF NEW.decision <> 'approved' OR NEW.note IS NOT NULL THEN
      RAISE EXCEPTION 'signed_document_decision_immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION private.protect_signed_document_decision()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER document_version_decisions_signed_immutable
BEFORE UPDATE OR DELETE ON public.document_version_decisions
FOR EACH ROW EXECUTE FUNCTION private.protect_signed_document_decision();

CREATE OR REPLACE FUNCTION private.create_document_signature_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_project_id UUID;
  v_kind public.project_document_kind;
BEGIN
  IF NEW.status <> 'published'
    OR (TG_OP = 'UPDATE' AND OLD.status = 'published') THEN
    RETURN NEW;
  END IF;
  SELECT document.project_id, document.kind INTO v_project_id, v_kind
  FROM public.project_documents document WHERE document.id = NEW.document_id;
  IF v_kind = 'discovery_plan' THEN
    INSERT INTO public.document_signature_requests(version_id, project_id)
    VALUES (NEW.id, v_project_id) ON CONFLICT (version_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.create_document_signature_request()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER document_versions_create_signature_request
AFTER INSERT OR UPDATE OF status ON public.document_versions
FOR EACH ROW EXECUTE FUNCTION private.create_document_signature_request();

INSERT INTO public.document_signature_requests(version_id, project_id)
SELECT version.id, document.project_id
FROM public.document_versions version
JOIN public.project_documents document ON document.id = version.document_id
WHERE version.status = 'published' AND document.kind = 'discovery_plan'
ON CONFLICT (version_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sign_document_version(
  p_version_id UUID,
  p_idempotency_key UUID,
  p_signer_name TEXT,
  p_declaration_authority BOOLEAN,
  p_declaration_read BOOLEAN,
  p_declaration_agreement BOOLEAN,
  p_signature_data_url TEXT,
  p_signature_sha256 TEXT,
  p_signer_ip_hash TEXT,
  p_signer_user_agent TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_claimed_rows INTEGER;
  v_existing private.workflow_mutations;
  v_version public.document_versions;
  v_document public.project_documents;
  v_profile public.profiles;
  v_request public.document_signature_requests;
  v_event_id UUID;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF NOT p_declaration_authority OR NOT p_declaration_read OR NOT p_declaration_agreement THEN
    RAISE EXCEPTION 'signature_declarations_required' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(p_signer_name)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'invalid_signer_name' USING ERRCODE = '22023';
  END IF;
  IF p_signature_data_url IS NULL
    OR p_signature_data_url NOT LIKE 'data:image/png;base64,%'
    OR char_length(p_signature_data_url) NOT BETWEEN 100 AND 500000
    OR p_signature_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'drawn_signature_required' USING ERRCODE = '22023';
  END IF;
  IF p_signer_ip_hash IS NOT NULL AND p_signer_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_signer_ip_hash' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_version FROM public.document_versions
  WHERE id = p_version_id FOR UPDATE;
  SELECT * INTO v_document FROM public.project_documents
  WHERE id = v_version.document_id;
  IF v_version.id IS NULL OR v_document.id IS NULL OR v_document.kind <> 'discovery_plan' THEN
    RAISE EXCEPTION 'signable_document_not_found' USING ERRCODE = '42501';
  END IF;
  IF NOT private.is_active_project_member(v_document.project_id) THEN
    RAISE EXCEPTION 'project_membership_required' USING ERRCODE = '42501';
  END IF;
  IF v_version.status <> 'published' THEN
    RAISE EXCEPTION 'document_version_not_published' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF v_profile.id IS NULL OR v_profile.app_role <> 'client' THEN
    RAISE EXCEPTION 'client_owner_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO private.workflow_mutations(idempotency_key, actor_user_id, project_id, action, result)
  VALUES (p_idempotency_key, auth.uid(), v_document.project_id, 'sign_document_version', '{}'::jsonb)
  ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations
    WHERE idempotency_key = p_idempotency_key;
    IF v_existing.actor_user_id <> auth.uid()
      OR v_existing.project_id <> v_document.project_id
      OR v_existing.action <> 'sign_document_version' THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.result || jsonb_build_object('replayed', true);
  END IF;

  INSERT INTO public.document_signature_requests(version_id, project_id)
  VALUES (v_version.id, v_document.project_id)
  ON CONFLICT (version_id) DO NOTHING;
  SELECT * INTO v_request FROM public.document_signature_requests
  WHERE version_id = v_version.id FOR UPDATE;
  IF v_request.status = 'completed' THEN
    RAISE EXCEPTION 'document_already_signed' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.document_signature_events(
    request_id, version_id, project_id, signer_user_id,
    signer_name_snapshot, signer_email_snapshot,
    declaration_authority, declaration_read, declaration_agreement,
    signature_data_url, signature_sha256,
    document_title_snapshot, document_version_snapshot,
    document_content_snapshot, document_content_hash,
    signer_ip_hash, signer_user_agent
  ) VALUES (
    v_request.id, v_version.id, v_document.project_id, auth.uid(),
    btrim(p_signer_name), v_profile.email,
    true, true, true,
    p_signature_data_url, p_signature_sha256,
    COALESCE(NULLIF(v_version.content ->> 'title', ''), 'תוכנית המערכת'),
    v_version.version_number, v_version.content, v_version.content_hash,
    p_signer_ip_hash, left(p_signer_user_agent, 500)
  ) RETURNING id INTO v_event_id;

  UPDATE public.document_signature_requests SET
    status = 'completed', completed_at = now(), completed_by = auth.uid()
  WHERE id = v_request.id;

  INSERT INTO public.document_version_decisions(
    version_id, project_id, decision, note, content_hash, decided_by
  ) VALUES (
    v_version.id, v_document.project_id, 'approved', NULL, v_version.content_hash, auth.uid()
  ) ON CONFLICT (version_id, decided_by) DO UPDATE SET
    decision = 'approved', note = NULL, content_hash = EXCLUDED.content_hash, decided_at = now();

  INSERT INTO public.project_events(project_id, event_type, actor_user_id, idempotency_key, payload)
  VALUES (
    v_document.project_id, 'document_signed_by_client', auth.uid(),
    'document-signed:' || p_idempotency_key::text,
    jsonb_build_object('version_id', v_version.id, 'version_number', v_version.version_number,
      'content_hash', v_version.content_hash, 'signature_event_id', v_event_id)
  );

  PERFORM private.notify_systemize_owner(
    v_document.project_id, 'document_signed', 'הלקוח אישר וחתם על התוכנית',
    'תוכנית המערכת נחתמה. אפשר להמשיך לשלב התשלום.',
    '/admin/projects/' || v_document.project_id::text || '?tab=documents'
  );

  v_result := jsonb_build_object(
    'signature_event_id', v_event_id, 'version_id', v_version.id,
    'content_hash', v_version.content_hash, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.sign_document_version(
  UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sign_document_version(
  UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT
) TO authenticated;

COMMENT ON TABLE public.document_signature_events IS
  'Immutable evidence for one client-owner signature on an exact published system-plan version.';
