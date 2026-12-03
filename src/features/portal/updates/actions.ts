"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { AdminActionState } from "@/features/portal/admin/action-state";
import { requireSystemizeOwner } from "@/features/portal/auth/session";
import type { Json } from "@/lib/supabase/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { schedulePushOutboxDrain } from "@/server/push/schedule";
import { parseBuildUpdateImport } from "./autofill";
import {
  buildUpdateContentSchema,
  buildUpdateDraftMutationSchema,
  privateUpdateContentSchema,
  projectTaskStateSchema,
} from "./schemas";

const projectMutationSchema = z.object({
  projectId: z.string().uuid(),
  updateId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});

const importMutationSchema = projectMutationSchema.extend({
  importId: z.string().uuid(),
  raw: z.string().min(1).max(220_000),
});

const importResultSchema = z.object({
  status: z.enum(["accepted", "duplicate"]),
  update_id: z.string().uuid().nullable().optional(),
  sequence: z.number().int().positive().optional(),
  replayed: z.boolean(),
});

const updateResultSchema = z.object({
  update_id: z.string().uuid(),
  status: z.enum(["draft", "published"]),
  replayed: z.boolean(),
});

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function uuidFromSeed(seed: string): string {
  const hex = sha256(seed).slice(0, 32).split("");
  hex[12] = "4";
  hex[16] = (["8", "9", "a", "b"] as const)[Number.parseInt(hex[16] ?? "0", 16) % 4] ?? "8";
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function refreshUpdatePaths(projectId: string): void {
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath(`/portal/projects/${projectId}`);
  revalidatePath(`/portal/projects/${projectId}/updates`);
  revalidatePath("/portal/notifications");
}

async function recordRejectedImport(input: {
  projectId: string;
  importId: string;
  idempotencyKey: string;
  raw: string;
  code: "invalid_json" | "unknown_schema_version" | "project_mismatch" | "payload_too_large" | "missing_required_field";
  decoded?: Json;
  schemaVersion?: string;
}): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.rpc("record_project_update_rejection", {
    p_project_id: input.projectId,
    p_import_id: uuidFromSeed(`rejected-import:${input.projectId}:${input.raw}`),
    p_idempotency_key: uuidFromSeed(`rejected-mutation:${input.projectId}:${input.raw}`),
    p_fingerprint: sha256(input.raw),
    p_payload: input.decoded ?? null,
    p_payload_bytes: Buffer.byteLength(input.raw, "utf8"),
    p_raw_excerpt: input.raw.slice(0, 4_000),
    p_rejection_code: input.code,
    p_schema_version: input.schemaVersion ?? "",
  });
}

export async function importBuildUpdate(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();
  const mutation = importMutationSchema.safeParse({
    projectId: formData.get("projectId"),
    updateId: formData.get("updateId"),
    importId: formData.get("importId"),
    idempotencyKey: formData.get("idempotencyKey"),
    raw: formData.get("raw"),
  });
  if (!mutation.success) return { status: "error", message: "פרטי הייבוא אינם תקינים." };

  const { raw, projectId, updateId } = mutation.data;
  const importId = uuidFromSeed(`accepted-import:${projectId}:${raw}`);
  const idempotencyKey = uuidFromSeed(`accepted-mutation:${projectId}:${raw}`);
  const byteSize = Buffer.byteLength(raw, "utf8");
  if (byteSize > 200_000) {
    await recordRejectedImport({ projectId, importId, idempotencyKey, raw, code: "payload_too_large" });
    return { status: "error", message: "הפלט גדול מדי. המגבלה היא 200KB." };
  }

  let decoded: unknown;
  try { decoded = JSON.parse(raw); }
  catch {
    await recordRejectedImport({ projectId, importId, idempotencyKey, raw, code: "invalid_json" });
    return { status: "error", message: "הפלט אינו JSON תקין. הייבוא הדחוי נרשם לבדיקה." };
  }

  const schemaVersion = typeof decoded === "object" && decoded !== null && "schemaVersion" in decoded
    ? String(decoded.schemaVersion) : "";
  if (schemaVersion !== "1") {
    await recordRejectedImport({ projectId, importId, idempotencyKey, raw, decoded: decoded as Json, code: "unknown_schema_version", schemaVersion });
    return { status: "error", message: "גרסת חוזה לא מוכרת. יש ליצור פלט לפי גרסה 1." };
  }

  const parsed = parseBuildUpdateImport(raw);
  if (!parsed.ok) {
    await recordRejectedImport({ projectId, importId, idempotencyKey, raw, decoded: decoded as Json, code: parsed.code, schemaVersion });
    return { status: "error", message: parsed.message };
  }
  if (parsed.value.projectId !== projectId) {
    await recordRejectedImport({ projectId, importId, idempotencyKey, raw, decoded: parsed.value as Json, code: "project_mismatch", schemaVersion });
    return { status: "error", message: "הפלט שייך לפרויקט אחר. הייבוא נדחה ונרשם." };
  }

  const canonical = JSON.stringify(parsed.value);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("import_project_update", {
    p_import_id: importId,
    p_update_id: updateId,
    p_project_id: projectId,
    p_schema_version: "1",
    p_fingerprint: sha256(canonical),
    p_payload: parsed.value as Json,
    p_payload_bytes: Buffer.byteLength(canonical, "utf8"),
    p_content: parsed.content as Json,
    p_category: parsed.value.category,
    p_private_content: parsed.privateContent as Json,
    p_context_snapshot: parsed.value.context as Json,
    p_client_action_required: parsed.value.client.clientActionRequired,
    p_idempotency_key: idempotencyKey,
  });
  const imported = importResultSchema.safeParse(data);
  if (error || !imported.success) {
    return { status: "error", message: "לא הצלחנו לקלוט את הפלט. ודאו שהפרויקט נמצא בשלב הבנייה." };
  }
  if (imported.data.status === "duplicate") {
    return { status: "error", message: "הפלט הזה כבר יובא. הטיוטה המקורית נשמרה ללא שינוי." };
  }
  refreshUpdatePaths(projectId);
  return { status: "success", message: "הפלט נקלט כטיוטה. עברו על הניסוח וההצעות לפני אישור." };
}

/**
 * Starts an update the owner writes themselves.
 *
 * The AI import is one way in, not the only one. A short note about progress should not
 * require generating JSON first, and the whole draft → preview → publish path has to be
 * usable before a project is producing AI sessions at all.
 */
export async function createBuildUpdateDraft(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();
  const parsed = projectMutationSchema.safeParse({
    projectId: formData.get("projectId"),
    updateId: formData.get("updateId"),
    idempotencyKey: formData.get("idempotencyKey"),
  });
  if (!parsed.success) return { status: "error", message: "פרטי יצירת הטיוטה אינם תקינים." };

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("create_project_update_draft", {
    p_update_id: parsed.data.updateId,
    p_project_id: parsed.data.projectId,
    p_category: "progress",
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  const created = z
    .object({ update_id: z.string().uuid(), sequence: z.number().int().positive() })
    .safeParse(data);

  if (error || !created.success) {
    return {
      status: "error",
      message: error?.message?.includes("project_update_draft_exists")
        ? "כבר קיימת טיוטה פתוחה לפרויקט הזה. אפשר להמשיך לערוך אותה."
        : "לא הצלחנו ליצור טיוטה חדשה כרגע.",
    };
  }

  refreshUpdatePaths(parsed.data.projectId);
  return { status: "success", message: `נוצרה טיוטה ריקה — עדכון ${created.data.sequence}.` };
}

type ImageSlot = "before" | "after";

async function inspectImage(file: File): Promise<{ extension: "jpg" | "png" | "webp"; bytes: Uint8Array }> {
  // The browser shrinks each image to ~450KB before submit (prepare-upload-image.ts):
  // both share one Server Action body, which Next.js caps at 1MB.
  if (file.size > 1024 * 1024) throw new Error("image_too_large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = bytes.slice(0, 16);
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const webp = String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WEBP";
  if (jpeg && file.type === "image/jpeg") return { extension: "jpg", bytes };
  if (png && file.type === "image/png") return { extension: "png", bytes };
  if (webp && file.type === "image/webp") return { extension: "webp", bytes };
  throw new Error("invalid_image_signature");
}

async function attachImage(formData: FormData, slot: ImageSlot, projectId: string, updateId: string): Promise<void> {
  const file = formData.get(`${slot}Image`);
  if (!(file instanceof File) || file.size === 0) return;
  const altText = z.string().trim().min(1).max(200).parse(formData.get(`${slot}Alt`));
  const { extension, bytes } = await inspectImage(file);
  const contentHash = sha256(bytes);
  const objectPath = `${projectId}/${updateId}/${slot}-${contentHash}.${extension}`;
  const supabase = await createServerSupabaseClient();
  const upload = await supabase.storage.from("project-updates").upload(objectPath, bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (upload.error && !upload.error.message.toLowerCase().includes("exist")) throw new Error("image_upload_failed");
  const { error } = await supabase.rpc("attach_project_update_image", {
    p_image_id: uuidFromSeed(`image:${objectPath}`),
    p_update_id: updateId,
    p_project_id: projectId,
    p_slot: slot,
    p_object_path: objectPath,
    p_content_hash: contentHash,
    p_byte_size: file.size,
    p_mime_type: file.type,
    p_alt_text: altText,
    p_idempotency_key: uuidFromSeed(`attach-image:${objectPath}`),
  });
  if (error) throw new Error("image_attach_failed");
}

export async function saveBuildUpdateDraft(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();
  const mutation = buildUpdateDraftMutationSchema.safeParse({
    projectId: formData.get("projectId"), updateId: formData.get("updateId"),
    idempotencyKey: formData.get("idempotencyKey"), contentPayload: formData.get("contentPayload"),
    privatePayload: formData.get("privatePayload"), category: formData.get("category"),
    clientActionRequired: formData.get("clientActionRequired"),
  });
  if (!mutation.success) return { status: "error", message: "פרטי שמירת העדכון אינם תקינים." };
  let content: unknown;
  let privateContent: unknown;
  try {
    content = JSON.parse(mutation.data.contentPayload);
    privateContent = JSON.parse(mutation.data.privatePayload);
  } catch { return { status: "error", message: "תוכן הטיוטה אינו JSON תקין." }; }
  const parsedContent = buildUpdateContentSchema.safeParse(content);
  const parsedPrivate = privateUpdateContentSchema.safeParse(privateContent);
  if (!parsedContent.success || !parsedPrivate.success) return { status: "error", message: "יש לבדוק את שדות הטיוטה וההצעות." };

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("save_project_update_draft", {
    p_update_id: mutation.data.updateId,
    p_project_id: mutation.data.projectId,
    p_content: parsedContent.data as Json,
    p_category: mutation.data.category,
    p_private_content: parsedPrivate.data as Json,
    p_client_action_required: mutation.data.clientActionRequired === "true",
    p_idempotency_key: mutation.data.idempotencyKey,
  });
  const saved = updateResultSchema.safeParse(data);
  if (error || !saved.success || saved.data.status !== "draft") return { status: "error", message: "לא הצלחנו לשמור את הטיוטה כרגע." };
  try {
    await Promise.all([
      attachImage(formData, "before", mutation.data.projectId, mutation.data.updateId),
      attachImage(formData, "after", mutation.data.projectId, mutation.data.updateId),
    ]);
  } catch (error) {
    const message = error instanceof Error && error.message === "image_too_large"
      ? "התמונה גדולה מדי. נסו צילום מסך קטן יותר."
      : error instanceof Error && error.message === "invalid_image_signature"
        ? "אפשר להעלות רק JPEG, PNG או WebP תקינים."
        : "הטיוטה נשמרה, אך לא הצלחנו לצרף את אחת התמונות.";
    return { status: "error", message };
  }
  refreshUpdatePaths(mutation.data.projectId);
  return { status: "success", message: "טיוטת העדכון נשמרה." };
}

export async function acceptProposedTaskStates(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();
  const parsed = z.object({
    projectId: z.string().uuid(), idempotencyKey: z.string().uuid(),
    states: z.string().min(2).max(30_000),
  }).safeParse({ projectId: formData.get("projectId"), idempotencyKey: formData.get("idempotencyKey"), states: formData.get("states") });
  if (!parsed.success) return { status: "error", message: "הצעות המשימות אינן תקינות." };
  let states: unknown;
  try { states = JSON.parse(parsed.data.states); } catch { return { status: "error", message: "הצעות המשימות אינן JSON תקין." }; }
  const checked = z.array(z.object({ taskId: z.string().uuid(), state: projectTaskStateSchema }).strict()).min(1).max(100).safeParse(states);
  if (!checked.success) return { status: "error", message: "לא נמצאו הצעות משימה תקינות לאישור." };
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc("accept_task_states", {
    p_project_id: parsed.data.projectId,
    p_states: checked.data as Json,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return { status: "error", message: "לא הצלחנו לאשר את ההצעות. ודאו שכל המשימות שייכות לפרויקט." };
  refreshUpdatePaths(parsed.data.projectId);
  return { status: "success", message: "מצבי המשימות אושרו ואחוז ההתקדמות חושב מחדש." };
}

export async function publishBuildUpdate(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();
  const parsed = projectMutationSchema.safeParse({
    projectId: formData.get("projectId"), updateId: formData.get("updateId"), idempotencyKey: formData.get("idempotencyKey"),
  });
  if (!parsed.success) return { status: "error", message: "פרטי הפרסום אינם תקינים." };
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("publish_project_update", {
    p_project_id: parsed.data.projectId, p_update_id: parsed.data.updateId, p_idempotency_key: parsed.data.idempotencyKey,
  });
  const published = updateResultSchema.safeParse(data);
  if (error || !published.success || published.data.status !== "published") return { status: "error", message: "לא הצלחנו לפרסם. ודאו שהטיוטה והתמונות נשמרו ונסו שוב." };
  schedulePushOutboxDrain();
  refreshUpdatePaths(parsed.data.projectId);
  return { status: "success", message: "העדכון פורסם ללקוח ונשמר ביומן הפרויקט." };
}
