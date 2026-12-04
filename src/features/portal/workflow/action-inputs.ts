import type { PortalProjectSummary } from "@/server/repositories/portal.repository";
import type { ProjectWorkflowSnapshot } from "@/server/repositories/workflow.repository";
import type {
  DocumentDecisionSnapshot,
  PlanCommercialSelectionSnapshot,
  ProjectDocumentSnapshot,
} from "@/server/repositories/document.repository";
import {
  derivePortalActions,
  type PortalAction,
  type PortalActionInput,
} from "./pending-actions";

/**
 * The seam between stored rows and the pure action model.
 *
 * `derivePortalActions` deliberately knows nothing about column names, so the snake_case
 * translation lives here — one adapter both surfaces share, instead of each page
 * reshaping rows slightly differently and drifting apart.
 */
function documentState(
  documents: readonly ProjectDocumentSnapshot[],
  kind: ProjectDocumentSnapshot["kind"],
  decisions: readonly DocumentDecisionSnapshot[],
  selections: readonly PlanCommercialSelectionSnapshot[]
) {
  const document = documents.find((entry) => entry.kind === kind);
  const publishedId = document?.latestPublished?.id ?? null;
  /*
   * Matched on the published version id, never on the project. A decision belongs to the
   * exact text it was given for, so once a revision is published the previous answer
   * stops counting and the client is asked again.
   */
  const decision = publishedId
    ? decisions.find((entry) => entry.versionId === publishedId)?.decision ?? null
    : null;
  const signed = publishedId
    ? selections.some((entry) => entry.versionId === publishedId)
    : false;

  return {
    latestDraftVersionId: document?.latestDraft?.id ?? null,
    latestPublishedVersionId: publishedId,
    decision,
    signed,
  };
}

export function toPortalActionInput(
  project: PortalProjectSummary,
  workflow: ProjectWorkflowSnapshot | undefined,
  now: Date,
  documents: readonly ProjectDocumentSnapshot[],
  decisions: readonly DocumentDecisionSnapshot[] = [],
  selections: readonly PlanCommercialSelectionSnapshot[] = []
): PortalActionInput {
  return {
    project: {
      id: project.id,
      name: project.name,
      companyName: project.companyName,
      stage: project.stage,
    },
    intake: workflow?.intake
      ? {
          status: workflow.intake.status,
          reviewNote: workflow.intake.review_note,
        }
      : null,
    meetingSlots: (workflow?.meetingSlots ?? []).map((slot) => ({
      id: slot.id,
      status: slot.status,
      startsAt: slot.starts_at,
    })),
    payments: (workflow?.payments ?? []).map((payment) => ({
      id: payment.id,
      status: payment.status,
      title: payment.title,
      amountAgorot: payment.amount_agorot,
    })),
    documents: {
      introductorySummary: documentState(documents, "introductory_summary", decisions, selections),
      systemPlan: documentState(documents, "discovery_plan", decisions, selections),
    },
    now,
  };
}

export function derivePortalActionsForProjects(
  projects: readonly PortalProjectSummary[],
  workflows: ReadonlyMap<string, ProjectWorkflowSnapshot>,
  now: Date,
  documents: readonly ProjectDocumentSnapshot[] = [],
  decisions: readonly DocumentDecisionSnapshot[] = [],
  selections: readonly PlanCommercialSelectionSnapshot[] = []
): readonly PortalAction[] {
  /*
   * Grouped into a list, not keyed to a single entry. A project has both an introductory
   * summary and a system plan, so a Map keyed by project id kept only whichever arrived
   * last and dropped the other on the floor.
   */
  const documentsByProject = new Map<string, ProjectDocumentSnapshot[]>();
  for (const document of documents) {
    const existing = documentsByProject.get(document.projectId);
    if (existing) {
      existing.push(document);
    } else {
      documentsByProject.set(document.projectId, [document]);
    }
  }

  return projects.flatMap((project) =>
    derivePortalActions(
      toPortalActionInput(
        project,
        workflows.get(project.id),
        now,
        documentsByProject.get(project.id) ?? [],
        decisions.filter((entry) => entry.projectId === project.id),
        selections.filter((entry) => entry.projectId === project.id)
      )
    )
  );
}
