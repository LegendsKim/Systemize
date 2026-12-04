import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { portalStageGuidance } from "@/features/portal/onboarding";
import { clientProjectStageLabels } from "@/features/portal/project-stage";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listClientProjects } from "@/server/repositories/portal.repository";

/*
 * The "פרויקט" tab needs one stable href. A client with a single project — the ordinary
 * case — is sent straight to it, so the tab behaves as the handoff describes. The list is
 * the honest answer only when there really is more than one.
 */
export default async function PortalProjectsPage() {
  const identity = await requirePortalIdentity();
  const supabase = await createServerSupabaseClient();
  const projects = await listClientProjects(supabase, identity.userId);

  if (projects.length === 1 && projects[0]) {
    redirect(`/portal/projects/${projects[0].id}`);
  }

  if (projects.length === 0) {
    return (
      <main id="main-content" className="portal-main">
        <section className="portal-empty-state">
          <p className="portal-card-company">החשבון הופעל בהצלחה</p>
          <h1>אנחנו מחברים את הפרויקט שלך</h1>
          <p>
            ברגע שהשיוך יושלם, מסלול הפרויקט יופיע כאן באופן אוטומטי. אין צורך
            להירשם שוב או למלא פרטים.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main id="main-content" className="portal-main portal-projects-index">
      <header className="portal-page-heading">
        <p className="portal-eyebrow">הפרויקטים שלך</p>
        <h1>איזה פרויקט לפתוח?</h1>
      </header>
      <ul className="portal-project-picker">
        {projects.map((project) => (
          <li key={project.id}>
            <Link href={`/portal/projects/${project.id}`}>
              <span className="portal-card-company">{project.companyName}</span>
              <strong>{project.name}</strong>
              <span className="portal-stage-label">
                {clientProjectStageLabels[project.stage]} ·{" "}
                {portalStageGuidance[project.stage].phase}
              </span>
              <span className="portal-project-picker-progress" dir="ltr">
                {project.progressPercent}%
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
