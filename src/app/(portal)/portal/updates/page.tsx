import { redirect } from "next/navigation";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listClientProjects } from "@/server/repositories/portal.repository";

/*
 * Build updates are a segment inside "פרויקט", never a destination of their own
 * (docs/PRODUCT.md §12). This route existed briefly as a sixth tab; it stays only to
 * forward the links that were already handed out.
 */
export default async function PortalUpdatesRedirect() {
  const identity = await requirePortalIdentity();
  const supabase = await createServerSupabaseClient();
  const projects = await listClientProjects(supabase, identity.userId);
  const primary = projects[0];

  redirect(primary ? `/portal/projects/${primary.id}/updates` : "/portal/projects");
}
