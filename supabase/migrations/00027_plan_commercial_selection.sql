-- A client must choose one exact development option before the signed plan is complete.
-- Installment amounts are server-derived from the immutable option and milestone snapshots.

CREATE TABLE public.plan_commercial_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL UNIQUE REFERENCES public.document_versions(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  selected_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  development_option_index INTEGER NOT NULL CHECK (development_option_index BETWEEN 0 AND 3),
  development_option_snapshot JSONB NOT NULL CHECK (jsonb_typeof(development_option_snapshot) = 'object'),
  development_price_agorot INTEGER NOT NULL CHECK (development_price_agorot > 0),
  support_option_index INTEGER CHECK (support_option_index BETWEEN 0 AND 3),
  support_option_snapshot JSONB CHECK (support_option_snapshot IS NULL OR jsonb_typeof(support_option_snapshot) = 'object'),
  support_decision TEXT NOT NULL CHECK (support_decision IN ('selected', 'deferred')),
  selected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (support_decision = 'selected' AND support_option_index IS NOT NULL AND support_option_snapshot IS NOT NULL)
    OR (support_decision = 'deferred' AND support_option_index IS NULL AND support_option_snapshot IS NULL)
  )
);

CREATE TABLE public.plan_payment_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  selection_id UUID NOT NULL REFERENCES public.plan_commercial_selections(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  installment_index INTEGER NOT NULL CHECK (installment_index BETWEEN 0 AND 7),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 120),
  percentage INTEGER NOT NULL CHECK (percentage BETWEEN 1 AND 100),
  amount_agorot INTEGER NOT NULL CHECK (amount_agorot > 0),
  status TEXT NOT NULL DEFAULT 'not_requested' CHECK (status IN ('not_requested', 'requested', 'paid')),
  payment_request_id UUID UNIQUE REFERENCES public.payment_requests(id) ON DELETE RESTRICT,
  UNIQUE(selection_id, installment_index),
  CHECK ((status = 'not_requested' AND payment_request_id IS NULL) OR (status <> 'not_requested' AND payment_request_id IS NOT NULL))
);

CREATE TABLE public.plan_support_payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  selection_id UUID NOT NULL UNIQUE REFERENCES public.plan_commercial_selections(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  amount_agorot INTEGER NOT NULL CHECK (amount_agorot > 0),
  payment_request_id UUID NOT NULL UNIQUE REFERENCES public.payment_requests(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX plan_commercial_selections_project_idx ON public.plan_commercial_selections(project_id, selected_at DESC);
CREATE INDEX plan_payment_installments_project_idx ON public.plan_payment_installments(project_id, installment_index);

ALTER TABLE public.plan_commercial_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_payment_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_support_payment_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.plan_commercial_selections, public.plan_payment_installments, public.plan_support_payment_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.plan_commercial_selections, public.plan_payment_installments, public.plan_support_payment_requests TO authenticated;

CREATE POLICY plan_commercial_selections_authorized_read ON public.plan_commercial_selections
FOR SELECT TO authenticated USING (private.is_systemize_owner() OR private.is_active_project_member(project_id));
CREATE POLICY plan_payment_installments_authorized_read ON public.plan_payment_installments
FOR SELECT TO authenticated USING (private.is_systemize_owner() OR private.is_active_project_member(project_id));
CREATE POLICY plan_support_payment_requests_authorized_read ON public.plan_support_payment_requests
FOR SELECT TO authenticated USING (private.is_systemize_owner() OR private.is_active_project_member(project_id));

CREATE OR REPLACE FUNCTION private.protect_plan_commercial_records()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'plan_commercial_record_immutable' USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.protect_plan_commercial_records() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER plan_commercial_selections_immutable
BEFORE UPDATE OR DELETE ON public.plan_commercial_selections
FOR EACH ROW EXECUTE FUNCTION private.protect_plan_commercial_records();

REVOKE EXECUTE ON FUNCTION public.sign_document_version(
  UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT
) FROM authenticated;

CREATE OR REPLACE FUNCTION public.sign_document_version_with_selection(
  p_version_id UUID,
  p_idempotency_key UUID,
  p_signer_name TEXT,
  p_declaration_authority BOOLEAN,
  p_declaration_read BOOLEAN,
  p_declaration_agreement BOOLEAN,
  p_signature_data_url TEXT,
  p_signature_sha256 TEXT,
  p_signer_ip_hash TEXT,
  p_signer_user_agent TEXT,
  p_development_option_index INTEGER,
  p_support_option_index INTEGER
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_version public.document_versions;
  v_document public.project_documents;
  v_option JSONB;
  v_support JSONB;
  v_milestones JSONB;
  v_selection_id UUID;
  v_signature_result JSONB;
  v_existing public.plan_commercial_selections;
  v_total_percentage INTEGER;
  v_previous_percentage INTEGER := 0;
  v_cumulative_percentage INTEGER := 0;
  v_milestone RECORD;
  v_amount INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_version FROM public.document_versions WHERE id = p_version_id FOR UPDATE;
  SELECT * INTO v_document FROM public.project_documents WHERE id = v_version.document_id;
  IF v_version.id IS NULL OR v_document.kind <> 'discovery_plan' OR v_version.status <> 'published' THEN
    RAISE EXCEPTION 'signable_document_not_found' USING ERRCODE = '42501';
  END IF;
  IF NOT private.is_active_project_member(v_document.project_id) THEN
    RAISE EXCEPTION 'project_membership_required' USING ERRCODE = '42501';
  END IF;

  v_option := v_version.content -> 'developmentOptions' -> p_development_option_index;
  IF p_development_option_index IS NULL OR v_option IS NULL
    OR (v_option #>> '{price,amountAgorot}') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'development_option_required' USING ERRCODE = '22023';
  END IF;
  IF p_support_option_index IS NOT NULL THEN
    v_support := v_version.content -> 'supportPlans' -> p_support_option_index;
    IF v_support IS NULL OR (v_support #>> '{monthlyPrice,amountAgorot}') !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'invalid_support_option' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_existing FROM public.plan_commercial_selections WHERE version_id = p_version_id;
  IF v_existing.id IS NOT NULL THEN
    IF v_existing.selected_by <> auth.uid()
      OR v_existing.development_option_index <> p_development_option_index
      OR v_existing.support_option_index IS DISTINCT FROM p_support_option_index THEN
      RAISE EXCEPTION 'commercial_selection_already_recorded' USING ERRCODE = '55000';
    END IF;
    RETURN jsonb_build_object('selection_id', v_existing.id, 'version_id', p_version_id, 'replayed', true);
  END IF;

  v_milestones := COALESCE(
    v_version.content -> 'paymentMilestones',
    '[{"label":"מקדמה עם אישור התוכנית","percentage":40},{"label":"השלמת פיתוח הליבה","percentage":40},{"label":"מסירה ועלייה לאוויר","percentage":20}]'::jsonb
  );
  IF jsonb_typeof(v_milestones) <> 'array' OR jsonb_array_length(v_milestones) NOT BETWEEN 1 AND 8 THEN
    RAISE EXCEPTION 'invalid_payment_milestones' USING ERRCODE = '22023';
  END IF;
  SELECT sum((item ->> 'percentage')::integer) INTO v_total_percentage
  FROM jsonb_array_elements(v_milestones) item
  WHERE (item ->> 'percentage') ~ '^[1-9][0-9]*$';
  IF v_total_percentage <> 100 OR (
    SELECT count(*) FROM jsonb_array_elements(v_milestones)
  ) <> (
    SELECT count(*) FROM jsonb_array_elements(v_milestones) item WHERE (item ->> 'percentage') ~ '^[1-9][0-9]*$'
  ) THEN
    RAISE EXCEPTION 'payment_milestones_must_total_100' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.plan_commercial_selections(
    version_id, project_id, selected_by,
    development_option_index, development_option_snapshot, development_price_agorot,
    support_option_index, support_option_snapshot, support_decision
  ) VALUES (
    p_version_id, v_document.project_id, auth.uid(),
    p_development_option_index, v_option, (v_option #>> '{price,amountAgorot}')::integer,
    p_support_option_index, v_support, CASE WHEN p_support_option_index IS NULL THEN 'deferred' ELSE 'selected' END
  ) RETURNING id INTO v_selection_id;

  FOR v_milestone IN
    SELECT item, ordinality::integer - 1 AS installment_index
    FROM jsonb_array_elements(v_milestones) WITH ORDINALITY AS entries(item, ordinality)
    ORDER BY ordinality
  LOOP
    v_cumulative_percentage := v_previous_percentage + (v_milestone.item ->> 'percentage')::integer;
    v_amount := floor(((v_option #>> '{price,amountAgorot}')::numeric * v_cumulative_percentage) / 100)::integer
      - floor(((v_option #>> '{price,amountAgorot}')::numeric * v_previous_percentage) / 100)::integer;
    INSERT INTO public.plan_payment_installments(
      selection_id, project_id, installment_index, label, percentage, amount_agorot
    ) VALUES (
      v_selection_id, v_document.project_id, v_milestone.installment_index,
      btrim(v_milestone.item ->> 'label'), (v_milestone.item ->> 'percentage')::integer, v_amount
    );
    v_previous_percentage := v_cumulative_percentage;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.document_signature_events WHERE version_id = p_version_id) THEN
    v_signature_result := jsonb_build_object('version_id', p_version_id, 'replayed', false, 'existing_signature', true);
  ELSE
    v_signature_result := public.sign_document_version(
      p_version_id, p_idempotency_key, p_signer_name,
      p_declaration_authority, p_declaration_read, p_declaration_agreement,
      p_signature_data_url, p_signature_sha256, p_signer_ip_hash, p_signer_user_agent
    );
  END IF;

  INSERT INTO public.project_events(project_id, event_type, actor_user_id, idempotency_key, payload)
  VALUES (
    v_document.project_id, 'plan_option_selected_by_client', auth.uid(),
    'plan-option-selected:' || p_idempotency_key::text,
    jsonb_build_object('version_id', p_version_id, 'selection_id', v_selection_id,
      'development_option_index', p_development_option_index, 'support_option_index', p_support_option_index,
      'development_price_agorot', (v_option #>> '{price,amountAgorot}')::integer)
  );
  RETURN v_signature_result || jsonb_build_object('selection_id', v_selection_id);
END;
$$;
REVOKE ALL ON FUNCTION public.sign_document_version_with_selection(
  UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sign_document_version_with_selection(
  UUID, UUID, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER
) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_plan_installment_payment_request(
  p_project_id UUID,
  p_selection_id UUID,
  p_installment_index INTEGER,
  p_payment_url TEXT,
  p_idempotency_key UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_installment public.plan_payment_installments;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_installment FROM public.plan_payment_installments
  WHERE selection_id = p_selection_id AND project_id = p_project_id
    AND installment_index = p_installment_index FOR UPDATE;
  IF v_installment.id IS NULL OR v_installment.status <> 'not_requested' THEN
    RAISE EXCEPTION 'installment_not_available' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.plan_payment_installments prior
    WHERE prior.selection_id = p_selection_id
      AND prior.installment_index < p_installment_index AND prior.status <> 'paid'
  ) THEN
    RAISE EXCEPTION 'previous_installment_not_paid' USING ERRCODE = '55000';
  END IF;
  v_result := public.create_payment_request(
    p_project_id,
    CASE WHEN p_installment_index = 0 THEN 'initial_deposit'::public.payment_request_kind ELSE 'balance'::public.payment_request_kind END,
    v_installment.label || ' (' || v_installment.percentage::text || '%)',
    v_installment.amount_agorot, p_payment_url, p_idempotency_key
  );
  UPDATE public.plan_payment_installments SET
    status = 'requested', payment_request_id = (v_result ->> 'payment_request_id')::uuid
  WHERE id = v_installment.id;
  RETURN v_result || jsonb_build_object(
    'installment_index', p_installment_index,
    'percentage', v_installment.percentage,
    'amount_agorot', v_installment.amount_agorot
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_plan_installment_payment_request(UUID, UUID, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_plan_installment_payment_request(UUID, UUID, INTEGER, TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_plan_support_payment_request(
  p_project_id UUID,
  p_selection_id UUID,
  p_payment_url TEXT,
  p_idempotency_key UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_selection public.plan_commercial_selections;
  v_amount INTEGER;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_selection FROM public.plan_commercial_selections
  WHERE id = p_selection_id AND project_id = p_project_id FOR UPDATE;
  IF v_selection.id IS NULL OR v_selection.support_decision <> 'selected'
    OR (v_selection.support_option_snapshot #>> '{monthlyPrice,amountAgorot}') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'support_plan_not_selected' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.plan_payment_installments
    WHERE selection_id = p_selection_id AND status <> 'paid'
  ) THEN
    RAISE EXCEPTION 'development_payments_not_complete' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.plan_support_payment_requests WHERE selection_id = p_selection_id) THEN
    RAISE EXCEPTION 'support_payment_already_requested' USING ERRCODE = '55000';
  END IF;
  v_amount := (v_selection.support_option_snapshot #>> '{monthlyPrice,amountAgorot}')::integer;
  v_result := public.create_payment_request(
    p_project_id, 'balance'::public.payment_request_kind,
    'מסלול תמיכה לאחר העלייה לאוויר', v_amount, p_payment_url, p_idempotency_key
  );
  INSERT INTO public.plan_support_payment_requests(
    selection_id, project_id, amount_agorot, payment_request_id
  ) VALUES (
    p_selection_id, p_project_id, v_amount, (v_result ->> 'payment_request_id')::uuid
  );
  RETURN v_result || jsonb_build_object('amount_agorot', v_amount, 'selection_id', p_selection_id);
END;
$$;
REVOKE ALL ON FUNCTION public.create_plan_support_payment_request(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_plan_support_payment_request(UUID, UUID, TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION private.sync_plan_installment_payment_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    UPDATE public.plan_payment_installments SET status = 'paid' WHERE payment_request_id = NEW.id;
    UPDATE public.plan_support_payment_requests SET status = 'paid' WHERE payment_request_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.sync_plan_installment_payment_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER payment_requests_sync_plan_installment
AFTER UPDATE OF status ON public.payment_requests
FOR EACH ROW EXECUTE FUNCTION private.sync_plan_installment_payment_status();

COMMENT ON TABLE public.plan_commercial_selections IS
  'Immutable client choice of one development option on an exact published plan version.';
