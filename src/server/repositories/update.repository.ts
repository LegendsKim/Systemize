import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildUpdateContentSchema,
  privateUpdateContentSchema,
} from "@/features/portal/updates/schemas";
import type {
  BuildUpdateImage,
  BuildUpdateRecord,
  DeliveryMilestone,
} from "@/features/portal/updates/types";
import type { Database } from "@/lib/supabase/types";

const updateSelect = "id,import_id,project_id,sequence,status,category,content,client_action_required,progress_percent_at_publish,published_at";

async function loadImages(
  supabase: SupabaseClient<Database>,
  updateIds: readonly string[],
): Promise<Map<string, BuildUpdateImage[]>> {
  const byUpdate = new Map<string, BuildUpdateImage[]>();
  if (updateIds.length === 0) return byUpdate;
  const { data, error } = await supabase
    .from("project_update_images")
    .select("id,update_id,slot,object_path,alt_text")
    .in("update_id", [...updateIds]);
  if (error) throw new Error("Unable to load project update images");

  await Promise.all(data.map(async (row) => {
    const { data: signed, error: signError } = await supabase.storage
      .from("project-updates")
      .createSignedUrl(row.object_path, 10 * 60);
    const image: BuildUpdateImage = {
      id: row.id,
      slot: row.slot,
      objectPath: row.object_path,
      url: signError ? null : signed.signedUrl,
      altText: row.alt_text,
    };
    const current = byUpdate.get(row.update_id) ?? [];
    current.push(image);
    byUpdate.set(row.update_id, current);
  }));
  return byUpdate;
}

type UpdateRow = Pick<
  Database["public"]["Tables"]["project_updates"]["Row"],
  "id" | "import_id" | "project_id" | "sequence" | "status" | "category" |
  "content" | "client_action_required" | "progress_percent_at_publish" | "published_at"
>;

async function mapRows(
  supabase: SupabaseClient<Database>,
  rows: readonly UpdateRow[],
  includePrivate: boolean,
): Promise<BuildUpdateRecord[]> {
  const ids = rows.map((row) => row.id);
  const [images, privateRows] = await Promise.all([
    loadImages(supabase, ids),
    includePrivate && ids.length > 0
      ? supabase.from("project_update_private")
          .select("update_id,internal_notes,proposed_task_states,proposed_progress_percent,proposed_stage")
          .in("update_id", ids)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (privateRows.error) throw new Error("Unable to load private project update fields");
  const privateByUpdate = new Map((privateRows.data ?? []).map((row) => [row.update_id, row]));

  return rows.map((row) => {
    const content = buildUpdateContentSchema.parse(row.content);
    const privateRow = privateByUpdate.get(row.id);
    const privateContent = privateRow
      ? privateUpdateContentSchema.parse({
          internalNotes: privateRow.internal_notes ?? "",
          proposedTaskStates: privateRow.proposed_task_states,
          proposedProgressPercent: privateRow.proposed_progress_percent,
          proposedStage: privateRow.proposed_stage,
        })
      : null;
    return {
      id: row.id,
      importId: row.import_id,
      projectId: row.project_id,
      sequence: row.sequence,
      status: row.status,
      category: row.category,
      content,
      clientActionRequired: row.client_action_required,
      progressPercent: row.progress_percent_at_publish,
      images: (images.get(row.id) ?? []).sort((a) => a.slot === "before" ? -1 : 1),
      publishedAt: row.published_at,
      privateContent,
    };
  });
}

export async function listPublishedUpdates(
  supabase: SupabaseClient<Database>,
  projectIds: readonly string[],
): Promise<BuildUpdateRecord[]> {
  if (projectIds.length === 0) return [];
  const { data, error } = await supabase.from("project_updates").select(updateSelect)
    .in("project_id", [...projectIds]).eq("status", "published")
    .order("published_at", { ascending: false }).limit(50);
  if (error) throw new Error("Unable to load published project updates");
  return mapRows(supabase, data as UpdateRow[], false);
}

export async function listProjectUpdates(
  supabase: SupabaseClient<Database>,
  projectId: string,
  includePrivate = false,
): Promise<BuildUpdateRecord[]> {
  const { data, error } = await supabase.from("project_updates").select(updateSelect)
    .eq("project_id", projectId).order("sequence", { ascending: false }).limit(50);
  if (error) throw new Error("Unable to load project updates");
  return mapRows(supabase, data as UpdateRow[], includePrivate);
}

export async function getDraftUpdate(
  supabase: SupabaseClient<Database>,
  projectId: string,
): Promise<BuildUpdateRecord | null> {
  const { data, error } = await supabase.from("project_updates").select(updateSelect)
    .eq("project_id", projectId).eq("status", "draft")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Unable to load project update draft");
  return data ? (await mapRows(supabase, [data as UpdateRow], true))[0] ?? null : null;
}

export async function getProjectUpdateContext(
  supabase: SupabaseClient<Database>,
  projectId: string,
): Promise<string> {
  const { data, error } = await supabase.from("project_context_snapshots")
    .select("content").eq("project_id", projectId).maybeSingle();
  if (error) throw new Error("Unable to load project update context");
  return data ? JSON.stringify(data.content) : "אין עדיין הקשר קודם";
}

export async function listDeliveryPlan(
  supabase: SupabaseClient<Database>,
  projectId: string,
): Promise<DeliveryMilestone[]> {
  const [{ data: milestones, error: milestoneError }, { data: tasks, error: taskError }] = await Promise.all([
    supabase.from("project_milestones").select("id,title,position,weight,client_visible").eq("project_id", projectId).order("position"),
    supabase.from("project_tasks").select("id,milestone_id,title,position,weight,client_visible,state").eq("project_id", projectId).order("position"),
  ]);
  if (milestoneError || taskError) throw new Error("Unable to load delivery plan");
  return milestones.map((milestone) => ({
    id: milestone.id,
    title: milestone.title,
    position: milestone.position,
    weight: Number(milestone.weight),
    clientVisible: milestone.client_visible,
    tasks: tasks
      .filter((task) => task.milestone_id === milestone.id)
      .map((task) => ({
        id: task.id,
        title: task.title,
        position: task.position,
        weight: Number(task.weight),
        clientVisible: task.client_visible,
        state: task.state,
      })),
  }));
}
