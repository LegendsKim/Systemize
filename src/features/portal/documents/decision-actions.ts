"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { getServerEnv } from "@/lib/env/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DocumentDecisionState } from "./decision-state";

const decisionSchema = z
  .object({
    versionId: z.string().uuid(),
    projectId: z.string().uuid(),
    idempotencyKey: z.string().uuid(),
    decision: z.enum(["approved", "changes_requested"]),
    note: z.string().trim().max(4_000).default(""),
  })
  .refine(
    (value) => value.decision === "approved" || value.note.length > 0,
    { path: ["note"], message: "note_required" }
  );

const resultSchema = z.object({
  decision: z.enum(["approved", "changes_requested"]),
  replayed: z.boolean(),
});

const signatureSchema = z.object({
  versionId: z.string().uuid(),
  projectId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  signerName: z.string().trim().min(2).max(120),
  declarationAuthority: z.literal("on"),
  declarationRead: z.literal("on"),
  declarationAgreement: z.literal("on"),
  signatureDataUrl: z.string().max(500_000),
  developmentOptionIndex: z.coerce.number().int().min(0).max(3),
  supportOptionIndex: z.union([z.literal("deferred"), z.coerce.number().int().min(0).max(3)]),
});

const signatureResultSchema = z.object({
  selection_id: z.string().uuid(),
  version_id: z.string().uuid(),
  replayed: z.boolean(),
});

function validatePngSignature(dataUrl: string): { hash: string } | null {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  const payload = match?.[1];
  if (!payload) return null;
  try {
    const bytes = Buffer.from(payload, "base64");
    if (
      bytes.length < 200 ||
      bytes.length > 350_000 ||
      !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) return null;
    return { hash: createHash("sha256").update(bytes).digest("hex") };
  } catch {
    return null;
  }
}

export async function submitDocumentSignature(
  _state: DocumentDecisionState,
  formData: FormData
): Promise<DocumentDecisionState> {
  const identity = await requirePortalIdentity();
  if (identity.appRole !== "client") {
    return { status: "error", message: "רק בעל החשבון של הלקוח יכול לחתום על התוכנית." };
  }

  const parsed = signatureSchema.safeParse({
    versionId: formData.get("versionId"),
    projectId: formData.get("projectId"),
    idempotencyKey: formData.get("idempotencyKey"),
    signerName: formData.get("signerName"),
    declarationAuthority: formData.get("declarationAuthority"),
    declarationRead: formData.get("declarationRead"),
    declarationAgreement: formData.get("declarationAgreement"),
    signatureDataUrl: formData.get("signatureDataUrl"),
    developmentOptionIndex: formData.get("developmentOptionIndex"),
    supportOptionIndex: formData.get("supportOptionIndex"),
  });
  if (!parsed.success) {
    return { status: "error", message: "יש להשלים את כל ההצהרות, השם והחתימה לפני האישור." };
  }

  const signature = validatePngSignature(parsed.data.signatureDataUrl);
  if (!signature) {
    return { status: "error", message: "החתימה לא נקלטה כראוי. אפשר לנקות ולחתום שוב." };
  }

  const requestHeaders = await headers();
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const hashSecret = getServerEnv().SUPABASE_SERVICE_ROLE_KEY;
  const ipHash = forwardedFor && hashSecret
    ? createHash("sha256").update(`${hashSecret}:${forwardedFor}`).digest("hex")
    : null;
  const userAgent = requestHeaders.get("user-agent")?.slice(0, 500) ?? null;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("sign_document_version_with_selection", {
    p_version_id: parsed.data.versionId,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_signer_name: parsed.data.signerName,
    p_declaration_authority: true,
    p_declaration_read: true,
    p_declaration_agreement: true,
    p_signature_data_url: parsed.data.signatureDataUrl,
    p_signature_sha256: signature.hash,
    p_signer_ip_hash: ipHash,
    p_signer_user_agent: userAgent,
    p_development_option_index: parsed.data.developmentOptionIndex,
    p_support_option_index:
      parsed.data.supportOptionIndex === "deferred" ? null : parsed.data.supportOptionIndex,
  });

  if (error || !signatureResultSchema.safeParse(data).success) {
    return { status: "error", message: "לא הצלחנו לשמור את החתימה כרגע. אפשר לנסות שוב בעוד רגע." };
  }

  revalidatePath("/portal");
  revalidatePath("/portal/actions");
  revalidatePath(`/portal/documents/${parsed.data.versionId}`);
  revalidatePath(`/portal/projects/${parsed.data.projectId}`);
  revalidatePath(`/admin/projects/${parsed.data.projectId}`);
  return { status: "success", message: "התוכנית אושרה ונחתמה. עותק חתום זמין להורדה." };
}

/**
 * The client's answer to a published document: approve it, or say what to change.
 *
 * Authorization is re-checked inside the database function against membership of the
 * project the version belongs to — being signed in says nothing about which project's
 * documents you may decide on.
 */
export async function submitDocumentDecision(
  _state: DocumentDecisionState,
  formData: FormData
): Promise<DocumentDecisionState> {
  await requirePortalIdentity();

  const parsed = decisionSchema.safeParse({
    versionId: formData.get("versionId"),
    projectId: formData.get("projectId"),
    idempotencyKey: formData.get("idempotencyKey"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });

  if (!parsed.success) {
    const noteIssue = parsed.error.issues.find((issue) =>
      issue.path.includes("note")
    );
    return {
      status: "error",
      message: noteIssue
        ? "כדי לבקש שינוי צריך לכתוב מה לשנות."
        : "לא הצלחנו לקלוט את התשובה. אפשר לנסות שוב.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("record_document_decision", {
    p_version_id: parsed.data.versionId,
    p_decision: parsed.data.decision,
    p_note: parsed.data.decision === "approved" ? null : parsed.data.note,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  const result = resultSchema.safeParse(data);
  if (error || !result.success) {
    return {
      status: "error",
      message: "לא הצלחנו לשמור את התשובה כרגע. אפשר לנסות שוב בעוד רגע.",
    };
  }

  revalidatePath("/portal");
  revalidatePath("/portal/actions");
  revalidatePath("/portal/documents");
  revalidatePath(`/portal/documents/${parsed.data.versionId}`);
  revalidatePath(`/portal/projects/${parsed.data.projectId}`);
  revalidatePath(`/admin/projects/${parsed.data.projectId}`);

  return {
    status: "success",
    message:
      result.data.decision === "approved"
        ? "אישרת את המסמך. נמשיך מכאן ונפתח את שלב התשלום."
        : "ההערה נשלחה. נעבור עליה, נעדכן את המסמך ונחזור אליך עם גרסה מתוקנת.",
  };
}
