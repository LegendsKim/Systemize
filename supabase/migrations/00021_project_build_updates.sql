-- Versioned structured imports and immutable client-facing build updates.
-- Requires 00020_delivery_plan_progress.sql.

CREATE TYPE public.project_update_status AS ENUM ('draft', 'published');
CREATE TYPE public.project_update_import_status AS ENUM ('accepted', 'rejected');
CREATE TYPE public.project_update_category AS ENUM (
  'progress',
  'milestone',
  'blocker',
  'scope_change',
  'handoff'
);
CREATE TYPE public.project_update_image_slot AS ENUM ('before', 'after');

CREATE TABLE public.project_update_imports (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  schema_version TEXT
    CONSTRAINT project_update_imports_schema_length CHECK (
      schema_version IS NULL OR char_length(schema_version) BETWEEN 1 AND 32
    ),
  status public.project_update_import_status NOT NULL,
  fingerprint TEXT NOT NULL
    CONSTRAINT project_update_imports_fingerprint_sha256 CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  payload JSONB
    CONSTRAINT project_update_imports_payload_object CHECK (
      payload IS NULL OR jsonb_typeof(payload) = 'object'
    )
    CONSTRAINT project_update_imports_payload_size CHECK (
      payload IS NULL OR octet_length(payload::text) <= 200000
    ),
  raw_excerpt TEXT
    CONSTRAINT project_update_imports_excerpt_size CHECK (
      raw_excerpt IS NULL OR char_length(raw_excerpt) <= 4000
    ),
  payload_bytes INTEGER NOT NULL
    CONSTRAINT project_update_imports_payload_bytes_nonnegative CHECK (payload_bytes >= 0),
  rejection_code TEXT
    CONSTRAINT project_update_imports_rejection_known CHECK (
      rejection_code IS NULL OR rejection_code IN (
        'invalid_json',
        'unknown_schema_version',
        'project_mismatch',
        'payload_too_large',
        'duplicate_fingerprint',
        'missing_required_field'
      )
    ),
  imported_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_update_imports_status_consistency CHECK (
    (
      status = 'accepted'
      AND schema_version = '1'
      AND payload IS NOT NULL
      AND rejection_code IS NULL
      AND payload_bytes <= 200000
    )
    OR (
      status = 'rejected'
      AND rejection_code IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX project_update_imports_accepted_fingerprint_key
  ON public.project_update_imports(project_id, fingerprint)
  WHERE status = 'accepted';
CREATE INDEX project_update_imports_project_time_idx
  ON public.project_update_imports(project_id, imported_at DESC);

-- Bounded project memory used to generate the next prompt. Full accepted payloads
-- remain durable in project_update_imports; this row is only the rolling context.
CREATE TABLE public.project_context_snapshots (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE RESTRICT,
  content JSONB NOT NULL
    CONSTRAINT project_context_snapshots_object CHECK (jsonb_typeof(content) = 'object')
    CONSTRAINT project_context_snapshots_size CHECK (octet_length(content::text) <= 60000),
  source_import_id UUID NOT NULL REFERENCES public.project_update_imports(id) ON DELETE RESTRICT,
  updated_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only client-safe fields live on this row. Internal notes and proposals are kept
-- in the owner-only companion table below, so a broad client SELECT cannot leak.
CREATE TABLE public.project_updates (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  import_id UUID REFERENCES public.project_update_imports(id) ON DELETE RESTRICT,
  sequence INTEGER NOT NULL
    CONSTRAINT project_updates_sequence_positive CHECK (sequence > 0),
  status public.project_update_status NOT NULL DEFAULT 'draft',
  category public.project_update_category NOT NULL DEFAULT 'progress',
  content JSONB NOT NULL
    CONSTRAINT project_updates_content_object CHECK (jsonb_typeof(content) = 'object')
    CONSTRAINT project_updates_content_size CHECK (octet_length(content::text) <= 40000)
    CONSTRAINT project_updates_schema_v1 CHECK (content ->> 'schemaVersion' = '1')
    CONSTRAINT project_updates_content_title CHECK (
      char_length(btrim(coalesce(content ->> 'title', ''))) BETWEEN 1 AND 160
    )
    CONSTRAINT project_updates_content_summary CHECK (
      char_length(btrim(coalesce(content ->> 'summary', ''))) BETWEEN 1 AND 4000
    ),
  client_action_required BOOLEAN NOT NULL DEFAULT false,
  progress_percent_at_publish SMALLINT
    CONSTRAINT project_updates_progress_range CHECK (
      progress_percent_at_publish IS NULL OR progress_percent_at_publish BETWEEN 0 AND 100
    ),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_by UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  published_at TIMESTAMPTZ,
  CONSTRAINT project_updates_publish_consistency CHECK (
    (
      status = 'draft'
      AND published_by IS NULL
      AND published_at IS NULL
      AND progress_percent_at_publish IS NULL
    )
    OR (
      status = 'published'
      AND published_by IS NOT NULL
      AND published_at IS NOT NULL
      AND progress_percent_at_publish IS NOT NULL
    )
  ),
  CONSTRAINT project_updates_project_sequence_key UNIQUE (project_id, sequence)
);

CREATE INDEX project_updates_project_status_idx
  ON public.project_updates(project_id, status, sequence DESC);

CREATE TABLE public.project_update_private (
  update_id UUID PRIMARY KEY REFERENCES public.project_updates(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
  internal_notes TEXT
    CONSTRAINT project_update_private_notes_size CHECK (
      internal_notes IS NULL OR char_length(internal_notes) <= 20000
    ),
  proposed_task_states JSONB NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT project_update_private_states_array CHECK (
      jsonb_typeof(proposed_task_states) = 'array'
      AND jsonb_array_length(proposed_task_states) <= 100
    ),
  proposed_progress_percent SMALLINT
    CONSTRAINT project_update_private_progress_range CHECK (
      proposed_progress_percent IS NULL OR proposed_progress_percent BETWEEN 0 AND 100
    ),
  proposed_stage public.project_stage,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_update_private_update_project_key UNIQUE (update_id, project_id)
);

CREATE INDEX project_update_private_project_idx
  ON public.project_update_private(project_id);

CREATE TABLE public.project_update_images (
  id UUID PRIMARY KEY,
  update_id UUID NOT NULL,
  project_id UUID NOT NULL,
  slot public.project_update_image_slot NOT NULL,
  object_path TEXT NOT NULL UNIQUE
    CONSTRAINT project_update_images_path_shape CHECK (
      object_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(before|after)-[0-9a-f]{64}\.(jpg|png|webp)$'
    ),
  content_hash TEXT NOT NULL
    CONSTRAINT project_update_images_hash_sha256 CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  byte_size INTEGER NOT NULL
    CONSTRAINT project_update_images_size_bounded CHECK (byte_size BETWEEN 1 AND 8388608),
  mime_type TEXT NOT NULL
    CONSTRAINT project_update_images_mime_allowed CHECK (
      mime_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
  alt_text TEXT NOT NULL
    CONSTRAINT project_update_images_alt_required CHECK (
      char_length(btrim(alt_text)) BETWEEN 1 AND 200
    ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT project_update_images_update_project_fkey
    FOREIGN KEY (update_id, project_id)
    REFERENCES public.project_update_private(update_id, project_id) ON DELETE RESTRICT,
  CONSTRAINT project_update_images_update_slot_key UNIQUE (update_id, slot)
);

ALTER TABLE public.project_update_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_context_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_update_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_update_images ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.project_update_imports,
  public.project_context_snapshots,
  public.project_updates,
  public.project_update_private,
  public.project_update_images
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
  public.project_update_imports,
  public.project_context_snapshots,
  public.project_updates,
  public.project_update_private,
  public.project_update_images
TO authenticated;

CREATE POLICY project_update_imports_owner_read
ON public.project_update_imports FOR SELECT TO authenticated
USING (private.is_systemize_owner());

CREATE POLICY project_context_snapshots_owner_read
ON public.project_context_snapshots FOR SELECT TO authenticated
USING (private.is_systemize_owner());

CREATE POLICY project_updates_authorized_read
ON public.project_updates FOR SELECT TO authenticated
USING (
  private.is_systemize_owner()
  OR (status = 'published' AND private.is_active_project_member(project_id))
);

CREATE POLICY project_update_private_owner_read
ON public.project_update_private FOR SELECT TO authenticated
USING (private.is_systemize_owner());

CREATE OR REPLACE FUNCTION private.update_is_published(p_update_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_updates update_row
    WHERE update_row.id = p_update_id AND update_row.status = 'published'
  );
$$;

REVOKE ALL ON FUNCTION private.update_is_published(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.update_is_published(UUID)
  TO authenticated;

CREATE POLICY project_update_images_authorized_read
ON public.project_update_images FOR SELECT TO authenticated
USING (
  private.is_systemize_owner()
  OR (
    private.is_active_project_member(project_id)
    AND private.update_is_published(update_id)
  )
);

CREATE TRIGGER project_updates_touch_updated_at
BEFORE UPDATE ON public.project_updates
FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER project_update_private_touch_updated_at
BEFORE UPDATE ON public.project_update_private
FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE OR REPLACE FUNCTION private.protect_published_project_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF private.update_is_published(OLD.id) THEN
    RAISE EXCEPTION 'published_project_update_immutable' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_published_project_update()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER project_updates_protect_published
BEFORE UPDATE OR DELETE ON public.project_updates
FOR EACH ROW EXECUTE FUNCTION private.protect_published_project_update();

CREATE OR REPLACE FUNCTION private.protect_published_project_update_child()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF private.update_is_published(OLD.update_id) THEN
    RAISE EXCEPTION 'published_project_update_immutable' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_published_project_update_child()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER project_update_private_protect_published
BEFORE UPDATE OR DELETE ON public.project_update_private
FOR EACH ROW EXECUTE FUNCTION private.protect_published_project_update_child();

CREATE TRIGGER project_update_images_protect_published
BEFORE UPDATE OR DELETE ON public.project_update_images
FOR EACH ROW EXECUTE FUNCTION private.protect_published_project_update_child();

CREATE OR REPLACE FUNCTION private.assert_idempotency_replay(
  p_existing private.workflow_mutations,
  p_actor UUID,
  p_project_id UUID,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF p_existing.actor_user_id <> p_actor
    OR p_existing.project_id <> p_project_id
    OR p_existing.action <> p_action
  THEN
    RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = '23505';
  END IF;
  RETURN p_existing.result || jsonb_build_object('replayed', true);
END;
$$;

REVOKE ALL ON FUNCTION private.assert_idempotency_replay(
  private.workflow_mutations, UUID, UUID, TEXT
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_project_update_rejection(
  p_import_id UUID,
  p_project_id UUID,
  p_schema_version TEXT,
  p_fingerprint TEXT,
  p_payload JSONB,
  p_raw_excerpt TEXT,
  p_payload_bytes INTEGER,
  p_rejection_code TEXT,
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
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  IF p_rejection_code NOT IN (
    'invalid_json', 'unknown_schema_version', 'project_mismatch',
    'payload_too_large', 'missing_required_field'
  ) THEN
    RAISE EXCEPTION 'invalid_rejection_code' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id,
    'record_project_update_rejection', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'record_project_update_rejection'
    );
  END IF;

  INSERT INTO public.project_update_imports (
    id, project_id, schema_version, status, fingerprint, payload,
    raw_excerpt, payload_bytes, rejection_code, imported_by
  ) VALUES (
    p_import_id, p_project_id, nullif(p_schema_version, ''), 'rejected',
    p_fingerprint, p_payload, left(p_raw_excerpt, 4000), p_payload_bytes,
    p_rejection_code, auth.uid()
  );

  v_result := jsonb_build_object(
    'status', 'rejected', 'import_id', p_import_id,
    'rejection_code', p_rejection_code, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.record_project_update_rejection(
  UUID, UUID, TEXT, TEXT, JSONB, TEXT, INTEGER, TEXT, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_project_update_rejection(
  UUID, UUID, TEXT, TEXT, JSONB, TEXT, INTEGER, TEXT, UUID
) TO authenticated;

CREATE OR REPLACE FUNCTION public.import_project_update(
  p_import_id UUID,
  p_update_id UUID,
  p_project_id UUID,
  p_schema_version TEXT,
  p_fingerprint TEXT,
  p_payload JSONB,
  p_payload_bytes INTEGER,
  p_content JSONB,
  p_category public.project_update_category,
  p_private_content JSONB,
  p_context_snapshot JSONB,
  p_client_action_required BOOLEAN,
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
  v_duplicate_import_id UUID;
  v_duplicate_update_id UUID;
  v_sequence INTEGER;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  IF p_schema_version <> '1'
    OR p_payload ->> 'schemaVersion' <> '1'
    OR p_payload ->> 'projectId' IS DISTINCT FROM p_project_id::text
    OR p_payload_bytes > 200000
  THEN
    RAISE EXCEPTION 'validated_import_required' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_private_content) <> 'object'
    OR jsonb_typeof(p_context_snapshot) <> 'object'
    OR octet_length(p_context_snapshot::text) > 60000
  THEN
    RAISE EXCEPTION 'invalid_project_update_context' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.projects project
    WHERE project.id = p_project_id
      AND project.stage IN ('delivery', 'client_review', 'rollout', 'support')
  ) THEN
    RAISE EXCEPTION 'project_not_in_build_stage' USING ERRCODE = '55000';
  END IF;

  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id, 'import_project_update', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'import_project_update'
    );
  END IF;

  -- Serializes both sequence allocation and duplicate detection per project.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_project_id::text, 21));

  SELECT import_row.id, update_row.id
  INTO v_duplicate_import_id, v_duplicate_update_id
  FROM public.project_update_imports import_row
  LEFT JOIN public.project_updates update_row ON update_row.import_id = import_row.id
  WHERE import_row.project_id = p_project_id
    AND import_row.fingerprint = p_fingerprint
    AND import_row.status = 'accepted'
  LIMIT 1;

  IF v_duplicate_import_id IS NOT NULL THEN
    INSERT INTO public.project_update_imports (
      id, project_id, schema_version, status, fingerprint, payload,
      payload_bytes, rejection_code, imported_by
    ) VALUES (
      p_import_id, p_project_id, p_schema_version, 'rejected', p_fingerprint,
      p_payload, p_payload_bytes, 'duplicate_fingerprint', auth.uid()
    );
    v_result := jsonb_build_object(
      'status', 'duplicate',
      'import_id', p_import_id,
      'duplicate_of_import_id', v_duplicate_import_id,
      'update_id', v_duplicate_update_id,
      'replayed', false
    );
    UPDATE private.workflow_mutations SET result = v_result
    WHERE idempotency_key = p_idempotency_key;
    RETURN v_result;
  END IF;

  INSERT INTO public.project_update_imports (
    id, project_id, schema_version, status, fingerprint, payload,
    payload_bytes, imported_by
  ) VALUES (
    p_import_id, p_project_id, p_schema_version, 'accepted', p_fingerprint,
    p_payload, p_payload_bytes, auth.uid()
  );

  SELECT coalesce(max(update_row.sequence), 0) + 1 INTO v_sequence
  FROM public.project_updates update_row
  WHERE update_row.project_id = p_project_id;

  INSERT INTO public.project_updates (
    id, project_id, import_id, sequence, category, content,
    client_action_required, created_by
  ) VALUES (
    p_update_id, p_project_id, p_import_id, v_sequence,
    p_category, p_content, coalesce(p_client_action_required, false), auth.uid()
  );

  INSERT INTO public.project_update_private (
    update_id, project_id, internal_notes, proposed_task_states,
    proposed_progress_percent, proposed_stage
  ) VALUES (
    p_update_id,
    p_project_id,
    nullif(p_private_content ->> 'internalNotes', ''),
    coalesce(p_private_content -> 'proposedTaskStates', '[]'::jsonb),
    (p_private_content ->> 'proposedProgressPercent')::smallint,
    (p_private_content ->> 'proposedStage')::public.project_stage
  );

  INSERT INTO public.project_context_snapshots (
    project_id, content, source_import_id, updated_by
  ) VALUES (
    p_project_id, p_context_snapshot, p_import_id, auth.uid()
  ) ON CONFLICT (project_id) DO UPDATE SET
    content = excluded.content,
    source_import_id = excluded.source_import_id,
    updated_by = excluded.updated_by,
    updated_at = now();

  v_result := jsonb_build_object(
    'status', 'accepted', 'import_id', p_import_id,
    'update_id', p_update_id, 'sequence', v_sequence, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.import_project_update(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, INTEGER, JSONB,
  public.project_update_category, JSONB, JSONB, BOOLEAN, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_project_update(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, INTEGER, JSONB,
  public.project_update_category, JSONB, JSONB, BOOLEAN, UUID
) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_project_update_draft(
  p_update_id UUID,
  p_project_id UUID,
  p_content JSONB,
  p_category public.project_update_category,
  p_private_content JSONB,
  p_client_action_required BOOLEAN,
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
  v_updated_rows INTEGER;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id,
    'save_project_update_draft', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'save_project_update_draft'
    );
  END IF;

  UPDATE public.project_updates SET
    content = p_content,
    category = p_category,
    client_action_required = p_client_action_required
  WHERE id = p_update_id AND project_id = p_project_id AND status = 'draft';
  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'project_update_draft_not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.project_update_private SET
    internal_notes = nullif(p_private_content ->> 'internalNotes', ''),
    proposed_task_states = coalesce(p_private_content -> 'proposedTaskStates', '[]'::jsonb),
    proposed_progress_percent = (p_private_content ->> 'proposedProgressPercent')::smallint,
    proposed_stage = (p_private_content ->> 'proposedStage')::public.project_stage
  WHERE update_id = p_update_id AND project_id = p_project_id;

  v_result := jsonb_build_object(
    'status', 'draft', 'update_id', p_update_id, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_project_update_draft(
  UUID, UUID, JSONB, public.project_update_category, JSONB, BOOLEAN, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_project_update_draft(
  UUID, UUID, JSONB, public.project_update_category, JSONB, BOOLEAN, UUID
) TO authenticated;

CREATE OR REPLACE FUNCTION public.attach_project_update_image(
  p_image_id UUID,
  p_update_id UUID,
  p_project_id UUID,
  p_slot public.project_update_image_slot,
  p_object_path TEXT,
  p_content_hash TEXT,
  p_byte_size INTEGER,
  p_mime_type TEXT,
  p_alt_text TEXT,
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
  v_extension TEXT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id,
    'attach_project_update_image', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'attach_project_update_image'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.project_updates update_row
    WHERE update_row.id = p_update_id
      AND update_row.project_id = p_project_id
      AND update_row.status = 'draft'
  ) THEN
    RAISE EXCEPTION 'project_update_draft_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_extension := CASE p_mime_type
    WHEN 'image/jpeg' THEN 'jpg'
    WHEN 'image/png' THEN 'png'
    WHEN 'image/webp' THEN 'webp'
    ELSE NULL
  END;
  IF v_extension IS NULL
    OR p_object_path <> format(
      '%s/%s/%s-%s.%s', p_project_id, p_update_id,
      p_slot, p_content_hash, v_extension
    )
    OR char_length(btrim(p_alt_text)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'invalid_project_update_image' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects object_row
    WHERE object_row.bucket_id = 'project-updates'
      AND object_row.name = p_object_path
  ) THEN
    RAISE EXCEPTION 'project_update_image_object_missing' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.project_update_images image_row
  WHERE image_row.update_id = p_update_id AND image_row.slot = p_slot;
  INSERT INTO public.project_update_images (
    id, update_id, project_id, slot, object_path, content_hash,
    byte_size, mime_type, alt_text
  ) VALUES (
    p_image_id, p_update_id, p_project_id, p_slot, p_object_path,
    p_content_hash, p_byte_size, p_mime_type, btrim(p_alt_text)
  );

  v_result := jsonb_build_object(
    'status', 'attached', 'image_id', p_image_id,
    'update_id', p_update_id, 'slot', p_slot, 'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_project_update_image(
  UUID, UUID, UUID, public.project_update_image_slot,
  TEXT, TEXT, INTEGER, TEXT, TEXT, UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_project_update_image(
  UUID, UUID, UUID, public.project_update_image_slot,
  TEXT, TEXT, INTEGER, TEXT, TEXT, UUID
) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_project_update(
  p_project_id UUID,
  p_update_id UUID,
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
  v_update public.project_updates;
  v_missing_objects INTEGER;
  v_progress SMALLINT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_systemize_owner() THEN
    RAISE EXCEPTION 'systemize_owner_required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO private.workflow_mutations (
    idempotency_key, actor_user_id, project_id, action, result
  ) VALUES (
    p_idempotency_key, auth.uid(), p_project_id,
    'publish_project_update', '{}'::jsonb
  ) ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
  IF v_claimed_rows = 0 THEN
    SELECT * INTO v_existing FROM private.workflow_mutations mutation
    WHERE mutation.idempotency_key = p_idempotency_key;
    RETURN private.assert_idempotency_replay(
      v_existing, auth.uid(), p_project_id, 'publish_project_update'
    );
  END IF;

  SELECT * INTO v_update FROM public.project_updates update_row
  WHERE update_row.id = p_update_id AND update_row.project_id = p_project_id
  FOR UPDATE;
  IF v_update.id IS NULL THEN
    RAISE EXCEPTION 'project_update_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_update.status <> 'draft' THEN
    RAISE EXCEPTION 'project_update_already_published' USING ERRCODE = '55000';
  END IF;

  SELECT count(*) INTO v_missing_objects
  FROM public.project_update_images image_row
  LEFT JOIN storage.objects object_row
    ON object_row.bucket_id = 'project-updates'
    AND object_row.name = image_row.object_path
  WHERE image_row.update_id = p_update_id AND object_row.id IS NULL;
  IF v_missing_objects > 0 THEN
    RAISE EXCEPTION 'project_update_image_object_missing' USING ERRCODE = '55000';
  END IF;

  v_progress := public.project_progress_percent(p_project_id);
  UPDATE public.project_updates SET
    status = 'published',
    progress_percent_at_publish = v_progress,
    published_by = auth.uid(),
    published_at = now()
  WHERE id = p_update_id;

  INSERT INTO public.project_events (
    project_id, event_type, actor_user_id, idempotency_key, payload
  ) VALUES (
    p_project_id, 'build_update_published', auth.uid(),
    'build-update-published:' || p_idempotency_key::text,
    jsonb_build_object(
      'update_id', v_update.id,
      'import_id', v_update.import_id,
      'sequence', v_update.sequence,
      'category', v_update.category,
      'progress_percent', v_progress,
      'client_action_required', v_update.client_action_required
    )
  );

  PERFORM private.notify_project_members(
    p_project_id,
    'build_update_published',
    'עדכון חדש על בניית המערכת',
    'פרסמנו עדכון התקדמות חדש. אפשר לצפות בו באזור האישי.',
    '/portal/projects/' || p_project_id::text || '/updates',
    auth.uid()
  );

  v_result := jsonb_build_object(
    'status', 'published', 'update_id', p_update_id,
    'sequence', v_update.sequence, 'progress_percent', v_progress,
    'replayed', false
  );
  UPDATE private.workflow_mutations SET result = v_result
  WHERE idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_project_update(UUID, UUID, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_project_update(UUID, UUID, UUID)
  TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-updates', 'project-updates', false, 8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
) ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

CREATE OR REPLACE FUNCTION private.project_update_storage_path_is_draft(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(before|after)-[0-9a-f]{64}\.(jpg|png|webp)$'
    THEN EXISTS (
      SELECT 1 FROM public.project_updates update_row
      WHERE update_row.project_id = split_part(p_name, '/', 1)::uuid
        AND update_row.id = split_part(p_name, '/', 2)::uuid
        AND update_row.status = 'draft'
    )
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION private.project_update_storage_path_is_draft(TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.project_update_storage_path_is_draft(TEXT)
  TO authenticated;

CREATE POLICY project_updates_objects_owner_insert_drafts
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'project-updates'
  AND private.is_systemize_owner()
  AND private.project_update_storage_path_is_draft(name)
);

-- Content-addressed objects are never updated. Replacing an image uploads a new
-- object and attaches it to the draft under a new hash.
CREATE POLICY project_updates_objects_owner_delete_drafts
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'project-updates'
  AND private.is_systemize_owner()
  AND private.project_update_storage_path_is_draft(name)
);

CREATE POLICY project_updates_objects_member_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'project-updates'
  AND (
    private.is_systemize_owner()
    OR CASE
      WHEN name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(before|after)-[0-9a-f]{64}\.(jpg|png|webp)$'
      THEN private.is_active_project_member(split_part(name, '/', 1)::uuid)
        AND private.update_is_published(split_part(name, '/', 2)::uuid)
      ELSE false
    END
  )
);

COMMENT ON TABLE public.project_updates IS
  'Client-safe build updates. Published rows and their image objects are immutable.';
COMMENT ON TABLE public.project_update_private IS
  'Owner-only internal notes and AI proposals; never client-readable.';
