import { describe, expect, it } from "vitest";
import {
  actionsFor,
  countRequiredActions,
  derivePortalActions,
  emptyDocumentState,
  type PortalActionInput,
  type PortalActionMeetingSlot,
  type PortalActionPayment,
} from "../pending-actions";
import type { ProjectStage } from "@/lib/supabase/types";

const now = new Date("2026-07-30T09:00:00.000Z");
const future = "2026-08-05T09:00:00.000Z";
const past = "2026-07-01T09:00:00.000Z";

function input(overrides: Partial<PortalActionInput> = {}): PortalActionInput {
  return {
    project: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "מערכת ניהול",
      companyName: "לקוח לדוגמה",
      stage: "lead" as ProjectStage,
    },
    intake: null,
    meetingSlots: [],
    payments: [],
    documents: {
      introductorySummary: emptyDocumentState,
      systemPlan: emptyDocumentState,
    },
    now,
    ...overrides,
  };
}

const cancelledSlot: PortalActionMeetingSlot = {
  id: "slot-1",
  status: "cancelled",
  startsAt: future,
};

const pendingPayment: PortalActionPayment = {
  id: "payment-1",
  status: "pending",
  title: "אפיון ותכנון מלא",
  amountAgorot: 450000,
};

describe("derivePortalActions", () => {
  it("asks a brand-new project's client to fill in the intake", () => {
    const actions = derivePortalActions(input());

    expect(actions).toHaveLength(1);
    expect(actions[0]?.kind).toBe("start_intake");
    expect(actions[0]?.owner).toBe("client");
    expect(actions[0]?.clientHref).toContain("/discovery");
  });

  it("hands a submitted intake to SYSTEMIZE and asks nothing of the client", () => {
    const actions = derivePortalActions(
      input({ intake: { status: "submitted", reviewNote: null } })
    );

    expect(actionsFor(actions, "client")).toHaveLength(0);
    expect(countRequiredActions(actions, "systemize")).toBe(1);
    expect(actions[0]?.kind).toBe("review_intake");
  });

  it("carries the review note into the correction the client is asked for", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "changes_requested", reviewNote: "  חסר פירוט על המלאי  " },
      })
    );

    expect(actions[0]?.kind).toBe("revise_intake");
    expect(actions[0]?.detail).toBe("חסר פירוט על המלאי");
  });

  it("keeps scheduling shut until the intake is approved", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "submitted", reviewNote: null },
        meetingSlots: [cancelledSlot],
      })
    );

    expect(actions.some((action) => action.kind === "book_meeting")).toBe(false);
  });

  it("asks the client to book as soon as the intake is approved", () => {
    const actions = derivePortalActions(
      input({ intake: { status: "approved", reviewNote: null } })
    );

    expect(actions.map((action) => action.kind)).toEqual(["book_meeting"]);
  });

  it("never asks SYSTEMIZE to publish times, because the calendar is always open", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-old", status: "cancelled", startsAt: past }],
      })
    );

    expect(actions.map((action) => action.kind)).toEqual(["book_meeting"]);
    expect(countRequiredActions(actions, "systemize")).toBe(0);
  });

  it("reports a booked meeting as progress, not as client homework", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-2", status: "booked", startsAt: future }],
      })
    );

    const attend = actions.find((action) => action.kind === "attend_meeting");
    expect(attend?.urgency).toBe("waiting");
    expect(countRequiredActions(actions, "client")).toBe(0);
    expect(countRequiredActions(actions, "systemize")).toBe(1);
  });

  it("puts an open payment on the client and the recording on SYSTEMIZE", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-3", status: "completed", startsAt: past }],
        payments: [pendingPayment],
      })
    );

    const clientAction = actionsFor(actions, "client")[0];
    expect(clientAction?.kind).toBe("pay_request");
    expect(clientAction?.title).toBe(pendingPayment.title);
    expect(
      actions.find((action) => action.kind === "record_payment")?.urgency
    ).toBe("waiting");
  });

  it("asks SYSTEMIZE for the summary once the meeting is done and nothing is billed", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-4", status: "completed", startsAt: past }],
      })
    );

    expect(actions.map((action) => action.kind)).toEqual(["prepare_summary"]);
  });

  it("asks SYSTEMIZE to publish a saved summary draft before billing", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-4", status: "completed", startsAt: past }],
        documents: {
          introductorySummary: {
            latestDraftVersionId: "draft-version",
            latestPublishedVersionId: null,
            decision: null,
            signed: false,
          },
          systemPlan: emptyDocumentState,
        },
      })
    );

    expect(actions.map((action) => action.kind)).toEqual(["publish_summary"]);
  });

  it("asks the client to decide on a published summary, and bills nobody yet", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-4", status: "completed", startsAt: past }],
        documents: {
          introductorySummary: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "published-version",
            decision: null,
            signed: false,
          },
          systemPlan: emptyDocumentState,
        },
      })
    );

    // Publishing is not agreement. Billing waits for the client's answer.
    expect(actions.map((action) => action.kind)).toEqual(["review_summary"]);
    expect(actions[0]?.clientHref).toBe(
      "/portal/documents/published-version"
    );
  });

  it("opens billing only once the client has approved the summary", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-4", status: "completed", startsAt: past }],
        documents: {
          introductorySummary: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "published-version",
            decision: "approved",
            signed: false,
          },
          systemPlan: emptyDocumentState,
        },
      })
    );

    expect(actions.map((action) => action.kind)).toEqual([
      "publish_payment_request",
    ]);
  });

  it("sends a change request back to SYSTEMIZE instead of to billing", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-4", status: "completed", startsAt: past }],
        documents: {
          introductorySummary: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "published-version",
            decision: "changes_requested",
            signed: false,
          },
          systemPlan: emptyDocumentState,
        },
      })
    );

    const kinds = actions.map((action) => action.kind);
    expect(kinds).toContain("revise_summary");
    // Asking someone to pay for a document they just asked you to fix is the failure
    // this loop exists to prevent.
    expect(kinds).not.toContain("publish_payment_request");

    const clientSide = actionsFor(actions, "client");
    expect(clientSide.every((action) => action.urgency === "waiting")).toBe(true);
  });

  it("stops asking for anything once a paid project moved on", () => {
    const actions = derivePortalActions(
      input({
        project: {
          id: "22222222-2222-4222-8222-222222222222",
          name: "מערכת ניהול",
          companyName: "לקוח לדוגמה",
          stage: "full_discovery_and_planning",
        },
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-5", status: "completed", startsAt: past }],
        payments: [{ ...pendingPayment, status: "paid" }],
      })
    );

    expect(actions).toHaveLength(0);
  });

  it("returns nothing for a closed project", () => {
    for (const stage of ["completed", "cancelled"] as const) {
      const actions = derivePortalActions(
        input({
          project: {
            id: "33333333-3333-4333-8333-333333333333",
            name: "מערכת ניהול",
            companyName: "לקוח לדוגמה",
            stage,
          },
          intake: { status: "submitted", reviewNote: null },
          payments: [pendingPayment],
        })
      );

      expect(actions).toEqual([]);
    }
  });

  it("orders what is required today ahead of what is merely in progress", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-6", status: "booked", startsAt: future }],
        payments: [pendingPayment],
      })
    );

    const urgencies = actions.map((action) => action.urgency);
    expect(urgencies).toEqual([...urgencies].sort());
    expect(actions[0]?.urgency).toBe("now");
  });

  it("gives every action a stable, project-scoped identity", () => {
    const first = derivePortalActions(input());
    const second = derivePortalActions(input());

    expect(first[0]?.id).toBe(second[0]?.id);
    expect(first[0]?.id.startsWith(first[0]?.projectId ?? "")).toBe(true);
  });
});

/*
 * The reported fault: a system plan was published to a client who had already paid, and
 * the home screen answered "הכול מתקדם" — while the stage card directly above it said
 * "ממתין לך". Every document rule hung off the pre-payment gate, so the deliverable of
 * the אפיון stage could never become an action.
 */
describe("published system plan", () => {
  const paidPayment: PortalActionPayment = {
    id: "payment-1",
    status: "paid",
    title: "תשלום אפיון",
    amountAgorot: 500_000,
  };

  it("asks the client to read a plan published after the first payment", () => {
    const actions = derivePortalActions(
      input({
        project: {
          id: "project-1",
          name: "מערכת ניהול",
          companyName: "לקוח לדוגמה",
          stage: "full_discovery_and_planning" as ProjectStage,
        },
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-9", status: "completed", startsAt: past }],
        payments: [paidPayment],
        documents: {
          introductorySummary: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "summary-version",
            decision: null,
            signed: false,
          },
          systemPlan: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "plan-version",
            decision: null,
            signed: false,
          },
        },
      })
    );

    const planAction = actions.find(
      (action) => action.kind === "review_system_plan"
    );
    expect(planAction).toBeDefined();
    expect(planAction?.owner).toBe("client");
    expect(planAction?.urgency).toBe("now");
    expect(planAction?.clientHref).toBe("/portal/documents/plan-version");
  });

  it("stays silent while the plan is only a draft", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-9", status: "completed", startsAt: past }],
        payments: [paidPayment],
        documents: {
          introductorySummary: emptyDocumentState,
          systemPlan: {
            latestDraftVersionId: "plan-draft",
            latestPublishedVersionId: null,
            decision: null,
            signed: false,
          },
        },
      })
    );

    expect(actions.map((action) => action.kind)).not.toContain(
      "review_system_plan"
    );
  });

  it("keeps the summary and the plan apart instead of overwriting one with the other", () => {
    const actions = derivePortalActions(
      input({
        intake: { status: "approved", reviewNote: null },
        meetingSlots: [{ id: "slot-9", status: "completed", startsAt: past }],
        documents: {
          introductorySummary: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "summary-version",
            decision: null,
            signed: false,
          },
          systemPlan: {
            latestDraftVersionId: null,
            latestPublishedVersionId: "plan-version",
            decision: null,
            signed: false,
          },
        },
      })
    );

    const hrefs = actions
      .filter((action) => action.owner === "client")
      .map((action) => action.clientHref);
    expect(hrefs).toContain("/portal/documents/summary-version");
    expect(hrefs).toContain("/portal/documents/plan-version");
  });
});

describe("system plan review loop", () => {
  const paidPayment: PortalActionPayment = {
    id: "payment-2",
    status: "paid",
    title: "תשלום אפיון",
    amountAgorot: 500_000,
  };

  function planInput(
    decision: "approved" | "changes_requested" | null,
    signed = false
  ) {
    return input({
      intake: { status: "approved", reviewNote: null },
      meetingSlots: [{ id: "slot-10", status: "completed", startsAt: past }],
      payments: [paidPayment],
      documents: {
        introductorySummary: emptyDocumentState,
        systemPlan: {
          latestDraftVersionId: null,
          latestPublishedVersionId: "plan-version",
          decision,
          signed,
        },
      },
    });
  }

  it("asks the client to decide on a published plan", () => {
    const kinds = derivePortalActions(planInput(null)).map((a) => a.kind);
    expect(kinds).toContain("review_system_plan");
  });

  it("routes a change request back to SYSTEMIZE", () => {
    const actions = derivePortalActions(planInput("changes_requested"));
    const kinds = actions.map((action) => action.kind);
    expect(kinds).toContain("revise_system_plan");
    expect(kinds).not.toContain("review_system_plan");
    expect(
      actions.find((action) => action.kind === "await_system_plan_revision")
        ?.urgency
    ).toBe("waiting");
  });

  it("keeps asking when the plan was approved without signature evidence", () => {
    const kinds = derivePortalActions(planInput("approved")).map((a) => a.kind);
    expect(kinds).toContain("review_system_plan");
  });

  it("stops asking only once the exact plan version is signed", () => {
    const kinds = derivePortalActions(planInput("approved", true)).map((a) => a.kind);
    expect(kinds).not.toContain("review_system_plan");
    expect(kinds).not.toContain("revise_system_plan");
  });
});
