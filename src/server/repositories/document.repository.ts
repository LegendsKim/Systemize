import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  DocumentVersionStatus,
  Json,
} from "@/lib/supabase/types";
import {
  introductorySummaryContentSchema,
  type IntroductorySummaryContent,
} from "@/features/portal/documents/introductory-summary";
import {
  systemPlanContentSchema,
  type SystemPlanContent,
} from "@/features/portal/documents/system-plan";

interface DocumentVersionSnapshotBase {
  readonly id: string;
  readonly documentId: string;
  readonly projectId: string;
  readonly projectName?: string;
  readonly versionNumber: number;
  readonly status: DocumentVersionStatus;
  readonly contentHash: string;
  readonly createdAt: string;
  readonly publishedAt: string | null;
}

export interface IntroductoryDocumentVersionSnapshot
  extends DocumentVersionSnapshotBase {
  readonly kind: "introductory_summary";
  readonly content: IntroductorySummaryContent;
}

export interface SystemPlanDocumentVersionSnapshot
  extends DocumentVersionSnapshotBase {
  readonly kind: "discovery_plan";
  readonly content: SystemPlanContent;
}

export type DocumentVersionSnapshot =
  | IntroductoryDocumentVersionSnapshot
  | SystemPlanDocumentVersionSnapshot;

interface ProjectDocumentSnapshotBase {
  readonly id: string;
  readonly projectId: string;
}

export interface IntroductoryDocumentSnapshot
  extends ProjectDocumentSnapshotBase {
  readonly kind: "introductory_summary";
  readonly versions: readonly IntroductoryDocumentVersionSnapshot[];
  readonly latestDraft: IntroductoryDocumentVersionSnapshot | null;
  readonly latestPublished: IntroductoryDocumentVersionSnapshot | null;
}

export interface SystemPlanDocumentSnapshot extends ProjectDocumentSnapshotBase {
  readonly kind: "discovery_plan";
  readonly versions: readonly SystemPlanDocumentVersionSnapshot[];
  readonly latestDraft: SystemPlanDocumentVersionSnapshot | null;
  readonly latestPublished: SystemPlanDocumentVersionSnapshot | null;
}

export type ProjectDocumentSnapshot =
  | IntroductoryDocumentSnapshot
  | SystemPlanDocumentSnapshot;

export async function listProjectDocuments(
  supabase: SupabaseClient<Database>,
  projectIds: readonly string[]
): Promise<readonly ProjectDocumentSnapshot[]> {
  if (projectIds.length === 0) {
    return [];
  }

  const { data: documents, error: documentsError } = await supabase
    .from("project_documents")
    .select("id,project_id,kind")
    .in("project_id", [...projectIds])
    .order("created_at", { ascending: false });

  if (documentsError) {
    throw new Error("Unable to load project documents");
  }
  if (documents.length === 0) {
    return [];
  }

  const documentIds = documents.map((document) => document.id);
  const { data: versions, error: versionsError } = await supabase
    .from("document_versions")
    .select(
      "id,document_id,version_number,status,content,content_hash,created_at,published_at"
    )
    .in("document_id", documentIds)
    .order("version_number", { ascending: false })
    .limit(Math.min(documentIds.length * 25, 250));

  if (versionsError) {
    throw new Error("Unable to load document versions");
  }

  const documentById = new Map(
    documents.map((document) => [document.id, document])
  );
  const versionsByDocument = new Map<string, DocumentVersionSnapshot[]>();

  for (const version of versions) {
    const document = documentById.get(version.document_id);
    if (!document) {
      continue;
    }
    const base = {
      id: version.id,
      documentId: version.document_id,
      projectId: document.project_id,
      versionNumber: version.version_number,
      status: version.status,
      contentHash: version.content_hash,
      createdAt: version.created_at,
      publishedAt: version.published_at,
    };
    let snapshot: DocumentVersionSnapshot;
    if (document.kind === "introductory_summary") {
      const parsed = introductorySummaryContentSchema.safeParse(version.content);
      if (!parsed.success) continue;
      snapshot = { ...base, kind: document.kind, content: parsed.data };
    } else if (document.kind === "discovery_plan") {
      const parsed = systemPlanContentSchema.safeParse(version.content);
      if (!parsed.success) continue;
      snapshot = { ...base, kind: document.kind, content: parsed.data };
    } else {
      continue;
    }
    const bucket = versionsByDocument.get(document.id) ?? [];
    bucket.push(snapshot);
    versionsByDocument.set(document.id, bucket);
  }

  return documents.flatMap((document): ProjectDocumentSnapshot[] => {
    if (
      document.kind !== "introductory_summary" &&
      document.kind !== "discovery_plan"
    ) {
      return [];
    }
    const documentVersions = versionsByDocument.get(document.id) ?? [];
    if (document.kind === "introductory_summary") {
      const versions = documentVersions.filter(
        (version): version is IntroductoryDocumentVersionSnapshot =>
          version.kind === "introductory_summary"
      );
      return [{
        id: document.id,
        projectId: document.project_id,
        kind: document.kind,
        versions,
        latestDraft: versions.find((version) => version.status === "draft") ?? null,
        latestPublished: versions.find((version) => version.status === "published") ?? null,
      }];
    }
    const versions = documentVersions.filter(
      (version): version is SystemPlanDocumentVersionSnapshot =>
        version.kind === "discovery_plan"
    );
    return [{
      id: document.id,
      projectId: document.project_id,
      kind: document.kind,
      versions,
      latestDraft:
        versions.find((version) => version.status === "draft") ?? null,
      latestPublished:
        versions.find((version) => version.status === "published") ?? null,
    }];
  });
}

export async function getDocumentVersion(
  supabase: SupabaseClient<Database>,
  versionId: string
): Promise<DocumentVersionSnapshot | null> {
  const { data: version, error: versionError } = await supabase
    .from("document_versions")
    .select(
      "id,document_id,version_number,status,content,content_hash,created_at,published_at"
    )
    .eq("id", versionId)
    .maybeSingle();

  if (versionError || !version) {
    return null;
  }

  const { data: document, error: documentError } = await supabase
    .from("project_documents")
    .select("id,project_id,kind")
    .eq("id", version.document_id)
    .maybeSingle();

  if (
    documentError ||
    !document ||
    (document.kind !== "introductory_summary" &&
      document.kind !== "discovery_plan")
  ) {
    return null;
  }

  const content =
    document.kind === "introductory_summary"
      ? introductorySummaryContentSchema.safeParse(version.content)
      : systemPlanContentSchema.safeParse(version.content);
  if (!content.success) {
    throw new Error("Document content does not match its schema version");
  }

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", document.project_id)
    .maybeSingle();

  const base = {
    id: version.id,
    documentId: document.id,
    projectId: document.project_id,
    projectName: project?.name,
    versionNumber: version.version_number,
    status: version.status,
    contentHash: version.content_hash,
    createdAt: version.created_at,
    publishedAt: version.published_at,
  };
  return document.kind === "introductory_summary"
    ? { ...base, kind: document.kind, content: content.data as IntroductorySummaryContent }
    : { ...base, kind: document.kind, content: content.data as SystemPlanContent };
}

/*
 * "The table is not here" and "the query failed" are different events and deserve
 * different volumes.
 *
 * An environment that has not run migration 00023 yet will hit this on every admin and
 * portal render. Logging that as an error each time buries real failures under identical
 * noise and, in dev, paints the overlay red over a condition the operator already knows
 * about. It is reported once per process; anything else stays a per-occurrence error.
 */
const missingRelationCodes = new Set([
  "PGRST205", // PostgREST: table not found in the schema cache
  "PGRST202",
  "42P01", // PostgreSQL: undefined_table
]);

let reportedMissingDecisionTable = false;

function reportDecisionReadFailure(error: {
  readonly code?: string;
  readonly message?: string;
}): void {
  if (error.code && missingRelationCodes.has(error.code)) {
    if (reportedMissingDecisionTable) return;
    reportedMissingDecisionTable = true;
    console.warn(
      "[documents] client document decisions are unavailable in this environment: " +
        "migration 00023_client_document_decisions has not been applied. " +
        "Approvals and change requests are disabled and the payment step stays closed."
    );
    return;
  }

  console.error("[documents] document decisions unavailable", {
    code: error.code ?? "unknown",
    message: error.message ?? "no message",
  });
}

export interface DocumentDecisionSnapshot {
  readonly versionId: string;
  readonly projectId: string;
  readonly decision: "approved" | "changes_requested";
  readonly note: string | null;
  readonly decidedAt: string;
}

export interface DocumentSignatureSnapshot {
  readonly id: string;
  readonly versionId: string;
  readonly projectId: string;
  readonly signerName: string;
  readonly signerEmail: string;
  readonly signatureDataUrl: string;
  readonly signatureSha256: string;
  readonly documentTitle: string;
  readonly documentVersion: number;
  readonly documentContentHash: string;
  readonly occurredAt: string;
}

export interface PlanCommercialSelectionSnapshot {
  readonly id: string;
  readonly versionId: string;
  readonly projectId: string;
  readonly developmentOptionIndex: number;
  readonly developmentOption: Json;
  readonly developmentPriceAgorot: number;
  readonly supportDecision: "selected" | "deferred";
  readonly supportOptionIndex: number | null;
  readonly supportOption: Json | null;
  readonly selectedAt: string;
  readonly supportPayment: {
    readonly amountAgorot: number;
    readonly status: "requested" | "paid";
    readonly paymentRequestId: string;
  } | null;
  readonly installments: readonly {
    readonly index: number;
    readonly label: string;
    readonly percentage: number;
    readonly amountAgorot: number;
    readonly status: "not_requested" | "requested" | "paid";
    readonly paymentRequestId: string | null;
  }[];
}

export async function getPlanCommercialSelection(
  supabase: SupabaseClient<Database>,
  versionId: string
): Promise<PlanCommercialSelectionSnapshot | null> {
  const { data: selection, error } = await supabase
    .from("plan_commercial_selections")
    .select("id,version_id,project_id,development_option_index,development_option_snapshot,development_price_agorot,support_decision,support_option_index,support_option_snapshot,selected_at")
    .eq("version_id", versionId)
    .maybeSingle();
  if (error || !selection) return null;
  const { data: installments, error: installmentError } = await supabase
    .from("plan_payment_installments")
    .select("installment_index,label,percentage,amount_agorot,status,payment_request_id")
    .eq("selection_id", selection.id)
    .order("installment_index");
  if (installmentError || !installments) return null;
  const { data: supportPayment, error: supportPaymentError } = await supabase
    .from("plan_support_payment_requests")
    .select("amount_agorot,status,payment_request_id")
    .eq("selection_id", selection.id)
    .maybeSingle();
  if (supportPaymentError) return null;
  return {
    id: selection.id,
    versionId: selection.version_id,
    projectId: selection.project_id,
    developmentOptionIndex: selection.development_option_index,
    developmentOption: selection.development_option_snapshot,
    developmentPriceAgorot: selection.development_price_agorot,
    supportDecision: selection.support_decision as "selected" | "deferred",
    supportOptionIndex: selection.support_option_index,
    supportOption: selection.support_option_snapshot,
    selectedAt: selection.selected_at,
    supportPayment: supportPayment ? {
      amountAgorot: supportPayment.amount_agorot,
      status: supportPayment.status as "requested" | "paid",
      paymentRequestId: supportPayment.payment_request_id,
    } : null,
    installments: installments.map((item) => ({
      index: item.installment_index,
      label: item.label,
      percentage: item.percentage,
      amountAgorot: item.amount_agorot,
      status: item.status as "not_requested" | "requested" | "paid",
      paymentRequestId: item.payment_request_id,
    })),
  };
}

export async function listPlanCommercialSelections(
  supabase: SupabaseClient<Database>,
  projectIds: readonly string[]
): Promise<readonly PlanCommercialSelectionSnapshot[]> {
  if (projectIds.length === 0) return [];
  const { data, error } = await supabase
    .from("plan_commercial_selections")
    .select("version_id")
    .in("project_id", [...projectIds]);
  if (error || !data) return [];
  const selections = await Promise.all(
    data.map((row) => getPlanCommercialSelection(supabase, row.version_id))
  );
  return selections.filter((item): item is PlanCommercialSelectionSnapshot => item !== null);
}

function mapSignature(row: Database["public"]["Tables"]["document_signature_events"]["Row"]): DocumentSignatureSnapshot {
  return {
    id: row.id,
    versionId: row.version_id,
    projectId: row.project_id,
    signerName: row.signer_name_snapshot,
    signerEmail: row.signer_email_snapshot,
    signatureDataUrl: row.signature_data_url,
    signatureSha256: row.signature_sha256,
    documentTitle: row.document_title_snapshot,
    documentVersion: row.document_version_snapshot,
    documentContentHash: row.document_content_hash,
    occurredAt: row.occurred_at,
  };
}

export async function getDocumentSignature(
  supabase: SupabaseClient<Database>,
  versionId: string
): Promise<DocumentSignatureSnapshot | null> {
  const { data, error } = await supabase
    .from("document_signature_events")
    .select("id,version_id,project_id,signer_name_snapshot,signer_email_snapshot,signature_data_url,signature_sha256,document_title_snapshot,document_version_snapshot,document_content_hash,occurred_at")
    .eq("version_id", versionId)
    .maybeSingle();

  if (error || !data) {
    if (error && !(error.code && missingRelationCodes.has(error.code))) {
      console.error("[documents] document signature unavailable", { code: error.code });
    }
    return null;
  }
  return mapSignature(data as Database["public"]["Tables"]["document_signature_events"]["Row"]);
}

export async function listDocumentSignatures(
  supabase: SupabaseClient<Database>,
  projectIds: readonly string[]
): Promise<readonly DocumentSignatureSnapshot[]> {
  if (projectIds.length === 0) return [];
  const { data, error } = await supabase
    .from("document_signature_events")
    .select("id,version_id,project_id,signer_name_snapshot,signer_email_snapshot,signature_data_url,signature_sha256,document_title_snapshot,document_version_snapshot,document_content_hash,occurred_at")
    .in("project_id", [...projectIds])
    .order("occurred_at", { ascending: false });

  if (error || !data) {
    if (error && !(error.code && missingRelationCodes.has(error.code))) {
      console.error("[documents] document signatures unavailable", { code: error.code });
    }
    return [];
  }
  return data.map((row) => mapSignature(row as Database["public"]["Tables"]["document_signature_events"]["Row"]));
}

/**
 * The decision on one specific version. RLS restricts the rows to the owner and to active
 * members of the project, so no project filter is needed here.
 */
export async function getDocumentDecision(
  supabase: SupabaseClient<Database>,
  versionId: string
): Promise<DocumentDecisionSnapshot | null> {
  const { data, error } = await supabase
    .from("document_version_decisions")
    .select("version_id,project_id,decision,note,decided_at")
    .eq("version_id", versionId)
    .order("decided_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Same reasoning as the list below: no readable decision means "not decided yet", which
  // shows the client the approve/ask bar rather than breaking the document screen.
  if (error || !data) {
    if (error) reportDecisionReadFailure(error);
    return null;
  }

  return {
    versionId: data.version_id,
    projectId: data.project_id,
    decision: data.decision,
    note: data.note,
    decidedAt: data.decided_at,
  };
}

/**
 * Decisions across a set of projects, newest first — used by the action derivation.
 *
 * Degrades to "no decision yet" rather than throwing. This read sits in the portal layout,
 * so a failure here would take down every portal screen for an answer that is additive:
 * without it the client is asked to review the document again, and the payment step stays
 * shut. Failing closed on the commercial gate is the safe direction, and it is far better
 * than a project shell that will not render at all — most plausibly because the migration
 * has not reached this environment yet.
 */
export async function listDocumentDecisions(
  supabase: SupabaseClient<Database>,
  projectIds: readonly string[]
): Promise<readonly DocumentDecisionSnapshot[]> {
  if (projectIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("document_version_decisions")
    .select("version_id,project_id,decision,note,decided_at")
    .in("project_id", [...projectIds])
    .order("decided_at", { ascending: false });

  if (error || !data) {
    reportDecisionReadFailure(error ?? { message: "no rows returned" });
    return [];
  }

  return data.map((row) => ({
    versionId: row.version_id,
    projectId: row.project_id,
    decision: row.decision,
    note: row.note,
    decidedAt: row.decided_at,
  }));
}
