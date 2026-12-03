import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { DocumentDecisionFooter } from "@/features/portal/documents/DocumentDecisionFooter";
import { IntroductorySummaryView } from "@/features/portal/documents/IntroductorySummaryView";
import { SystemPlanView } from "@/features/portal/documents/SystemPlanView";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getDocumentDecision,
  getDocumentSignature,
  getPlanCommercialSelection,
  getDocumentVersion,
} from "@/server/repositories/document.repository";

interface DocumentVersionPageProps {
  readonly params: Promise<{ versionId: string }>;
}

export default async function DocumentVersionPage({
  params,
}: DocumentVersionPageProps) {
  const { versionId } = await params;
  const supabase = await createServerSupabaseClient();
  const identity = await requirePortalIdentity();
  const version = await getDocumentVersion(supabase, versionId);

  if (!version || version.status !== "published") {
    notFound();
  }

  const [decision, signature, commercialSelection] = await Promise.all([
    getDocumentDecision(supabase, version.id),
    version.kind === "discovery_plan"
      ? getDocumentSignature(supabase, version.id)
      : Promise.resolve(null),
    version.kind === "discovery_plan"
      ? getPlanCommercialSelection(supabase, version.id)
      : Promise.resolve(null),
  ]);
  const pdfHref = `/api/documents/${version.id}/pdf`;

  return (
    <main id="main-content" className="portal-main portal-document-page">
      <div className="document-page-actions">
        <Link
          href={`/portal/projects/${version.projectId}`}
          className="portal-back-link"
        >
          {/* In RTL the arrow that means "back to where I came from" points end-ward. */}
          <span aria-hidden="true">→</span> הפרויקט
        </Link>
        <span className="document-page-version">
          גרסה {version.versionNumber} · מחייבת
        </span>
      </div>
      {version.kind === "introductory_summary" ? (
        <IntroductorySummaryView
          content={version.content}
          projectName={version.projectName}
          versionNumber={version.versionNumber}
          contentHash={version.contentHash}
          publishedAt={version.publishedAt}
        />
      ) : (
        <SystemPlanView
          content={version.content}
          versionNumber={version.versionNumber}
          contentHash={version.contentHash}
          publishedAt={version.publishedAt}
        />
      )}
      {/*
        * The decision bar is the reason the document exists: approval is one tap from
        * anywhere in it, and "יש לי הערה" is the equally reachable alternative. Two keys
        * are minted per render so each outcome is idempotent on its own.
        */}
      <DocumentDecisionFooter
        versionId={version.id}
        projectId={version.projectId}
        approveIdempotencyKey={randomUUID()}
        changesIdempotencyKey={randomUUID()}
        pdfHref={pdfHref}
        projectHref={`/portal/projects/${version.projectId}`}
        approveLabel={
          version.kind === "discovery_plan" ? "אישור התוכנית" : "אישור המסמך"
        }
        currentDecision={decision?.decision ?? null}
        currentNote={decision?.note ?? null}
        requiresSignature={version.kind === "discovery_plan"}
        currentSignature={signature && commercialSelection ? {
          signerName: signature.signerName,
          occurredAt: signature.occurredAt,
          selectedOptionName:
            version.kind === "discovery_plan"
              ? version.content.developmentOptions[commercialSelection.developmentOptionIndex]?.name ?? "המסלול שנבחר"
              : "המסלול שנבחר",
        } : null}
        signerName={identity.fullName}
        developmentOptions={version.kind === "discovery_plan"
          ? version.content.developmentOptions.map((option) => ({
              name: option.name,
              scope: option.scope,
              priceAgorot: option.price.amountAgorot,
              recommended: option.recommended,
            }))
          : []}
        supportPlans={version.kind === "discovery_plan"
          ? version.content.supportPlans.map((plan) => ({
              name: plan.name,
              coverage: plan.coverage,
              monthlyPriceAgorot: plan.monthlyPrice.amountAgorot,
            }))
          : []}
      />
    </main>
  );
}
