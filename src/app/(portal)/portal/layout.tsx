import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { PortalNav } from "@/features/portal/components/PortalNav";
import { PortalOfflineNotice } from "@/features/portal/components/PortalOfflineNotice";
import { PwaRegistration } from "@/features/portal/pwa/PwaRegistration";
import { PwaSignOutForm } from "@/features/portal/pwa/PwaSignOutForm";
import { portalShareMetadata } from "@/lib/seo/portal-share-metadata";
import { SystemizeLockup } from "@/components/brand/SystemizeLockup";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listClientProjects } from "@/server/repositories/portal.repository";
import {
  listDocumentDecisions,
  listPlanCommercialSelections,
  listProjectDocuments,
} from "@/server/repositories/document.repository";
import { listProjectWorkflows } from "@/server/repositories/workflow.repository";
import { derivePortalActionsForProjects } from "@/features/portal/workflow/action-inputs";
import { countRequiredActions } from "@/features/portal/workflow/pending-actions";

export const metadata: Metadata = portalShareMetadata({
  path: "/portal",
  title: "האזור האישי",
  description:
    "מרחב הפרויקט המאובטח של SYSTEMIZE — מצב נוכחי, פעולות, מסמכים ועדכונים.",
});

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const identity = await requirePortalIdentity();
  if (identity.appRole === "systemize_owner") {
    redirect("/admin");
  }
  const supabase = await createServerSupabaseClient();
  const projects = await listClientProjects(supabase, identity.userId);
  const projectIds = projects.map((project) => project.id);
  const [workflows, documents, decisions, selections] = await Promise.all([
    listProjectWorkflows(supabase, projectIds),
    listProjectDocuments(supabase, projectIds),
    listDocumentDecisions(supabase, projectIds),
    listPlanCommercialSelections(supabase, projectIds),
  ]);
  const actionCount = countRequiredActions(
    derivePortalActionsForProjects(
      projects,
      workflows,
      new Date(),
      documents,
      decisions,
      selections
    ),
    "client"
  );

  return (
    <div className="portal-shell">
      <PwaRegistration />
      <PortalOfflineNotice />
      <header className="portal-topbar">
        <Link href="/portal" className="portal-brand" aria-label="SYSTEMIZE PORTAL">
          <SystemizeLockup />
        </Link>
        <PortalNav variant="desktop" />
        <div className="portal-account portal-account-desktop">
          <span className="portal-account-avatar" aria-hidden="true">
            {identity.fullName.trim().charAt(0)}
          </span>
          <span className="portal-account-name">{identity.fullName}</span>
          <PwaSignOutForm buttonClassName="portal-text-action" />
        </div>
        <Link
          href="/portal/settings"
          className="portal-mobile-account-link"
          aria-label={`החשבון של ${identity.fullName}`}
        >
            <span className="portal-account-avatar" aria-hidden="true">
              {identity.fullName.trim().charAt(0)}
            </span>
        </Link>
      </header>
      <div className="portal-content">{children}</div>
      <PortalNav
        variant="mobile"
        actionCount={actionCount}
        primaryProjectId={projects[0]?.id ?? null}
      />
    </div>
  );
}
