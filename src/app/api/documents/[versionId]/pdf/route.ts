import { getPortalIdentity } from "@/features/portal/auth/session";
import { renderIntroductorySummaryPdf } from "@/features/portal/documents/introductory-summary-pdf";
import { renderSystemPlanPdf } from "@/features/portal/documents/system-plan-pdf";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getDocumentSignature,
  getDocumentVersion,
  getPlanCommercialSelection,
} from "@/server/repositories/document.repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PdfRouteContext {
  readonly params: Promise<{ versionId: string }>;
}

export async function GET(request: Request, { params }: PdfRouteContext) {
  const identity = await getPortalIdentity();
  if (!identity) {
    return Response.redirect(new URL("/login", request.url), 303);
  }

  const { versionId } = await params;
  const supabase = await createServerSupabaseClient();
  const version = await getDocumentVersion(supabase, versionId);

  if (!version) {
    return Response.json({ error: "Document not found" }, { status: 404 });
  }

  /*
   * `getDocumentVersion` above is the authorization gate: it is read with the user's
   * RLS-scoped client, so reaching this point proves the caller may read this exact
   * version. Signature evidence is then fetched server-side with the service client.
   * This avoids a stale PostgREST/RLS session silently turning a signed PDF into an
   * unsigned one while preserving the access check before any privileged read.
   */
  const adminSupabase = getAdminSupabaseClient();
  const [signature, selection] = version.kind === "discovery_plan"
    ? await Promise.all([
        getDocumentSignature(adminSupabase, version.id),
        getPlanCommercialSelection(adminSupabase, version.id),
      ])
    : [null, null];
  const pdf =
    version.kind === "introductory_summary"
      ? await renderIntroductorySummaryPdf(version)
      : await renderSystemPlanPdf(version, signature, selection);
  const signatureSuffix = version.kind === "discovery_plan"
    ? signature ? "-signed" : "-unsigned"
    : "";
  const filename = `systemize-${version.kind === "introductory_summary" ? "summary" : "system-plan"}-v${version.versionNumber}${signatureSuffix}.pdf`;

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(pdf.byteLength),
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
      "X-Systemize-Signature": signature ? "present" : "absent",
      "X-Systemize-Commercial-Selection": selection ? "present" : "absent",
    },
  });
}
