"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { AdminActionState } from "@/features/portal/admin/action-state";
import { requireSystemizeOwner } from "@/features/portal/auth/session";
import type { Json } from "@/lib/supabase/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { deliveryPlanMutationSchema, deliveryPlanSchema } from "./schemas";

const planResultSchema = z.object({
  milestone_count: z.number().int().nonnegative(),
  task_count: z.number().int().nonnegative(),
  progress_percent: z.number().int().min(0).max(100),
  replayed: z.boolean(),
});

/**
 * Writes the whole plan in one call. The percentage that comes back is recomputed by the
 * database from accepted task states — the plan decides the weights, never the number.
 */
export async function saveDeliveryPlan(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireSystemizeOwner();

  const mutation = deliveryPlanMutationSchema.safeParse({
    projectId: formData.get("projectId"),
    idempotencyKey: formData.get("idempotencyKey"),
    planPayload: formData.get("planPayload"),
  });
  if (!mutation.success) {
    return { status: "error", message: "פרטי שמירת התוכנית אינם תקינים." };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(mutation.data.planPayload);
  } catch {
    return { status: "error", message: "תוכנית המסירה אינה JSON תקין." };
  }

  const plan = deliveryPlanSchema.safeParse(decoded);
  if (!plan.success) {
    const first = plan.error.issues[0];
    return {
      status: "error",
      message: first?.message
        ? `לא ניתן לשמור: ${first.message}.`
        : "יש לבדוק את שמות אבני הדרך, המשימות והמשקלים.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("save_delivery_plan", {
    p_project_id: mutation.data.projectId,
    p_plan: plan.data as Json,
    p_idempotency_key: mutation.data.idempotencyKey,
  });

  const saved = planResultSchema.safeParse(data);
  if (error || !saved.success) {
    return {
      status: "error",
      message: "לא הצלחנו לשמור את תוכנית המסירה. ודאו שכל אבן דרך שייכת לפרויקט הזה.",
    };
  }

  revalidatePath(`/admin/projects/${mutation.data.projectId}`);
  revalidatePath(`/portal/projects/${mutation.data.projectId}`);
  revalidatePath("/portal");

  return {
    status: "success",
    message: saved.data.replayed
      ? "התוכנית כבר נשמרה. לא בוצע שינוי נוסף."
      : `התוכנית נשמרה — ${saved.data.milestone_count} אבני דרך, ${saved.data.task_count} משימות. ההתקדמות המחושבת היא ${saved.data.progress_percent}%.`,
  };
}
