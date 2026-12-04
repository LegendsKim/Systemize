import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyPersonForm } from "@/features/portal/admin/CompanyPersonForm";
import { InvitationLifecycleActions } from "@/features/portal/admin/InvitationLifecycleActions";
import {
  hasInternalNotes,
  projectReadinessLabels,
} from "@/features/portal/admin/internal-notes";
import { InternalNotesForm } from "@/features/portal/admin/InternalNotesForm";
import { ProjectDetailsForm } from "@/features/portal/admin/ProjectDetailsForm";
import { ProjectInvitationForm } from "@/features/portal/admin/ProjectInvitationForm";
import { ProjectWorkspaceTabs } from "@/features/portal/admin/ProjectWorkspaceTabs";
import { resolveAdminProjectTab } from "@/features/portal/admin/project-tabs";
import { requireSystemizeOwner } from "@/features/portal/auth/session";
import {
  canReissueInvitation,
  canRevokeInvitation,
  getInvitationDisplayStatus,
  invitationStatusLabels,
} from "@/features/portal/invitations/lifecycle";
import { createInvitationTokenPair } from "@/features/portal/invitations/tokens";
import { AdminDocumentPanel } from "@/features/portal/documents/AdminDocumentPanel";
import { AdminSystemPlanPanel } from "@/features/portal/documents/AdminSystemPlanPanel";
import { BuildUpdateComposer } from "@/features/portal/updates/BuildUpdateComposer";
import { DeliveryPlanEditor } from "@/features/portal/updates/DeliveryPlanEditor";
import { projectStageLabels } from "@/features/portal/project-stage";
import {
  completeProjectMeeting,
  markPaymentReceived,
  reviewClientIntake,
} from "@/features/portal/workflow/actions";
import { formatIls, formatPortalDateTime } from "@/features/portal/workflow/format";
import {
  intakeSections,
  intakeStatusLabels,
  parseIntakeAnswers,
} from "@/features/portal/workflow/intake";
import { PaymentRequestForm } from "@/features/portal/workflow/PaymentRequestForm";
import { PlanInstallmentPaymentForm } from "@/features/portal/workflow/PlanInstallmentPaymentForm";
import { ProjectHistory } from "@/features/portal/workflow/ProjectHistory";
import { derivePaymentStep } from "@/features/portal/workflow/stepper";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getProjectWorkflow,
  listCompanyPeople,
  listProjectEvents,
  listProjectInvitations,
} from "@/server/repositories/workflow.repository";
import {
  getPlanCommercialSelection,
  listDocumentDecisions,
  listProjectDocuments,
} from "@/server/repositories/document.repository";
import { getProjectInternalNotes } from "@/server/repositories/portal.repository";
import {
  getDraftUpdate,
  getProjectUpdateContext,
  listDeliveryPlan,
  listProjectUpdates,
} from "@/server/repositories/update.repository";

type AdminProjectPageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ notice?: string; tab?: string }>;
};

/** Outcome messages, with the tone the operator should read them in. */
const noticeCopy: Record<string, { text: string; tone?: "attention" }> = {
  "review-saved": {
    text: "החלטת הבדיקה נשמרה והלקוח קיבל התראה באזור האישי.",
  },
  "review-failed": {
    text: "לא ניתן היה לשמור את החלטת הבדיקה. לא נשלחה הודעה ללקוח.",
    tone: "attention",
  },
  "meeting-completed": {
    text: "הפגישה סומנה כהושלמה. עכשיו אפשר להכין ולפרסם את הסיכום והצעת האפיון.",
  },
  "payment-created": { text: "בקשת התשלום פורסמה באזור האישי של הלקוח." },
  "payment-received": {
    text: "התשלום סומן כהתקבל והפרויקט התקדם לשלב הבא.",
  },
  "invitation-revoked": {
    text: "ההזמנה בוטלה. הקישור הישן אינו מאפשר עוד הפעלת גישה.",
  },
  "invitation-revoke-failed": {
    text: "לא ניתן היה לבטל את ההזמנה. לא בוצע שינוי בגישה.",
    tone: "attention",
  },
  "project-details-updated": {
    text: "פרטי החברה והפרויקט עודכנו בכל האזורים.",
  },
  "project-details-failed": {
    text: "לא ניתן היה לעדכן את פרטי החברה והפרויקט.",
    tone: "attention",
  },
  "contact-updated": {
    text: "פרטי איש הקשר עודכנו.",
  },
  "contact-updated-invitation-revoked": {
    text: "כתובת ה־Gmail עודכנה וכל הזמנה ישנה בוטלה. יש להפיק קישור חדש.",
    tone: "attention",
  },
  "internal-notes-saved": {
    text: "ההערות הפנימיות נשמרו. הן גלויות לך בלבד.",
  },
  "contact-email-locked": {
    text: "לא ניתן לשנות Gmail לאחר הפעלת החשבון. אפשר לעדכן שם וטלפון.",
    tone: "attention",
  },
  "contact-update-failed": {
    text: "לא ניתן היה לעדכן את איש הקשר.",
    tone: "attention",
  },
  "document-published": {
    text: "גרסת המסמך פורסמה ללקוח ונשמרה כגרסה בלתי־ניתנת לשינוי.",
  },
  "document-draft-saved": {
    text: "טיוטת המסמך נשמרה כגרסה חדשה. היא עדיין אינה גלויה ללקוח.",
  },
  "document-publish-failed": {
    text: "לא ניתן היה לפרסם את גרסת המסמך. לא בוצע שינוי ללקוח.",
    tone: "attention",
  },
};

export default async function AdminProjectPage({
  params,
  searchParams,
}: AdminProjectPageProps) {
  await requireSystemizeOwner();
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const activeTab = resolveAdminProjectTab(query.tab);
  const supabase = await createServerSupabaseClient();
  const { data: project, error } = await supabase
    .from("projects")
    .select("id,name,stage,company_id,progress_percent")
    .eq("id", projectId)
    .maybeSingle();

  if (error || !project) {
    notFound();
  }

  const [coreWorkspace, buildWorkspace] = await Promise.all([
    Promise.all([
      supabase
        .from("companies")
        .select("name")
        .eq("id", project.company_id)
        .maybeSingle(),
      supabase.rpc("project_push_readiness", { p_project_id: projectId }),
      getProjectWorkflow(supabase, projectId),
      listProjectEvents(supabase, projectId),
      listProjectInvitations(supabase, projectId),
      listCompanyPeople(supabase, project.company_id),
      listProjectDocuments(supabase, [projectId]),
      getProjectInternalNotes(supabase, projectId),
      listDocumentDecisions(supabase, [projectId]),
    ]),
    Promise.all([
      listProjectUpdates(supabase, projectId, true),
      getDraftUpdate(supabase, projectId),
      getProjectUpdateContext(supabase, projectId),
      listDeliveryPlan(supabase, projectId),
    ]).then(
      ([updates, draft, context, plan]) => ({
        available: true as const,
        updates,
        draft,
        context,
        plan,
      }),
      (workspaceError: unknown) => {
        console.error("[admin-project] build update workspace unavailable", {
          projectId,
          error:
            workspaceError instanceof Error
              ? workspaceError.message
              : "Unknown build update workspace error",
        });
        return {
          available: false as const,
          updates: [],
          draft: null,
          context: "אין כרגע הקשר קודם זמין",
          plan: [],
        };
      }
    ),
  ]);

  const [
    { data: company },
    { data: pushReadiness },
    workflow,
    events,
    invitations,
    companyPeople,
    documents,
    internalNotes,
    documentDecisions,
  ] = coreWorkspace;
  const {
    available: buildWorkspaceAvailable,
    updates: buildUpdates,
    draft: buildDraft,
    context: buildContext,
    plan: deliveryPlan,
  } = buildWorkspace;

  const invitation = createInvitationTokenPair();
  const now = new Date();
  const hasLiveInvitation = invitations.some(
    (item) =>
      getInvitationDisplayStatus(
        { status: item.status, expiresAt: item.expiresAt },
        now
      ) === "pending"
  );
  const answers = workflow.intake
    ? parseIntakeAnswers(workflow.intake.answers)
    : null;
  const bookedMeeting = workflow.meetingSlots.find(
    (slot) => slot.status === "booked"
  );
  const bookedMeetingIntegration = bookedMeeting
    ? workflow.meetingIntegrations.find(
        (integration) => integration.meeting_slot_id === bookedMeeting.id
      ) ?? null
    : null;
  const completedMeeting = workflow.meetingSlots.find(
    (slot) => slot.status === "completed"
  );
  const paymentStep = derivePaymentStep(workflow.payments);
  const introductoryDocument =
    documents.find((document) => document.kind === "introductory_summary") ??
    null;
  const systemPlanDocument =
    documents.find((document) => document.kind === "discovery_plan") ?? null;
  const commercialSelection = systemPlanDocument?.latestPublished
    ? await getPlanCommercialSelection(supabase, systemPlanDocument.latestPublished.id)
    : null;
  const discoveryPaid = workflow.payments.some(
    (payment) => payment.status === "paid"
  );
  const discoveryContext = JSON.stringify(
    {
      intake: answers,
      introductorySummary:
        introductoryDocument?.latestPublished?.content ??
        introductoryDocument?.latestDraft?.content ??
        null,
    },
    null,
    2
  ).slice(0, 40_000);
  const notice = query.notice ? noticeCopy[query.notice] : undefined;
  /*
   * Counts only, and only for the owner. It answers the question that used to have no
   * answer from this side of the product — "did the client ever turn push on?" — without
   * putting anyone's device endpoints on this screen.
   */
  const pushReach = pushReadiness?.[0] ?? { members: 0, members_with_push: 0 };
  const systemPlanDrafted = Boolean(
    systemPlanDocument?.latestDraft ?? systemPlanDocument?.latestPublished
  );
  const systemPlanPublished = Boolean(systemPlanDocument?.latestPublished);
  const developmentStarted = [
    "initial_payment_pending",
    "delivery",
    "client_review",
    "rollout",
    "support",
    "completed",
  ].includes(project.stage);

  /*
   * The stepper is derived here rather than inline in the markup, so the four states are
   * decided in one place and can be read as a single sequence instead of four nested
   * ternaries scattered through the JSX.
   */
  const steps = [
    {
      title: "הזמנה",
      state: workflow.intake ? "complete" : "current",
      detail: workflow.intake ? "הלקוח נכנס" : "ממתין לכניסת הלקוח",
    },
    {
      title: "מסמך היכרות",
      state:
        workflow.intake?.status === "approved"
          ? "complete"
          : workflow.intake
            ? "current"
            : "upcoming",
      detail: workflow.intake
        ? intakeStatusLabels[workflow.intake.status]
        : "טרם התחיל",
    },
    {
      title: "פגישה",
      state: completedMeeting
        ? "complete"
        : bookedMeeting
          ? "current"
          : "upcoming",
      detail: completedMeeting
        ? "הושלמה"
        : bookedMeeting
          ? formatPortalDateTime(bookedMeeting.starts_at)
          : "טרם נקבעה",
    },
    {
      title: "תשלום",
      state: paymentStep.state,
      detail: paymentStep.detail,
    },
    {
      title: "אפיון מלא",
      state: systemPlanDrafted ? "complete" : discoveryPaid ? "current" : "upcoming",
      detail: systemPlanDrafted
        ? "תוכנית נוצרה"
        : discoveryPaid
          ? "מוכן לעבודה"
          : "ייפתח לאחר תשלום",
    },
    {
      title: "חלופות והצעה",
      state: systemPlanPublished
        ? "complete"
        : systemPlanDocument?.latestDraft
          ? "current"
          : "upcoming",
      detail: systemPlanPublished
        ? "פורסם ללקוח"
        : systemPlanDocument?.latestDraft
          ? "טיוטה בבדיקה"
          : "טרם נוצר",
    },
    {
      title: "אישור והתקשרות",
      state: developmentStarted
        ? "complete"
        : systemPlanPublished
          ? "current"
          : "upcoming",
      detail: developmentStarted
        ? "הפיתוח אושר"
        : systemPlanPublished
          ? "ממתין להחלטה"
          : "לאחר פרסום ההצעה",
    },
  ] as const;

  return (
    <main id="main-content" className="admin-page">
      {/*
        * One row, per handoff B2: where you came from, and what stage this project is in.
        * It replaced a block carrying the company name, a display-size project title, a
        * sentence describing the page and a stage card — four restatements of things the
        * operator already knows, filling the screen above the work every single time.
        */}
      <div className="admin-workspace-head">
        <Link href="/admin" className="admin-back-link">
          {company?.name ?? "לקוח פוטנציאלי"} <span aria-hidden="true">→</span>
        </Link>
        <span className="admin-workspace-stage">
          שלב: {projectStageLabels[project.stage]}
        </span>
      </div>
      {/* The project name still names the page, for the tab title and assistive tech. */}
      <h1 className="admin-sr-only">{project.name}</h1>

      {notice && (
        <p className="admin-notice" data-tone={notice.tone} role="status">
          {notice.text}
        </p>
      )}

      <ProjectWorkspaceTabs projectId={project.id} activeTab={activeTab} />

      {activeTab === "overview" && (
        <>
          <ol className="admin-stepper" aria-label="מצב התהליך">
            {steps.map((step, index) => (
              <li key={step.title} data-state={step.state}>
                <span className="admin-stepper-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <strong>{step.title}</strong>
                <small>{step.detail}</small>
              </li>
            ))}
          </ol>
          <section className="admin-project-overview" aria-labelledby="project-overview-title">
            <div>
              <p className="admin-eyebrow">הפעולה הבאה</p>
              <h2 id="project-overview-title">
                {discoveryPaid && !systemPlanDrafted
                  ? "בניית תוכנית המערכת והצעת הפיתוח"
                  : systemPlanDocument?.latestDraft
                    ? "בדיקת טיוטת תוכנית המערכת"
                    : systemPlanPublished
                      ? "ההצעה פורסמה וממתינה להחלטת הלקוח"
                      : "המשך התהליך לפי התחנה הפעילה"}
              </h2>
              <p>
                {discoveryPaid && !systemPlanDrafted
                  ? "ארבעת שלבי ההיכרות הושלמו. אזור התכנון המלא פתוח כעת."
                  : "כל אזור בפרויקט מרוכז בלשונית משלו כדי לשמור על סביבת עבודה נקייה."}
              </p>
            </div>
            <div className="admin-project-overview-links">
              <Link href={`/admin/projects/${project.id}?tab=documents`} className="admin-button">
                מעבר למסמכים
              </Link>
              <Link href={`/admin/projects/${project.id}?tab=discovery`} className="admin-button" data-variant="secondary">
                חומרי האפיון
              </Link>
            </div>
          </section>
        </>
      )}

      <div className="admin-workspace-grid">
        {activeTab === "client" && (
          <>
        <section className="admin-panel" aria-labelledby="project-details-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="project-details-title">פרטי החברה והפרויקט</h2>
              <p>
                השמות האלה מוצגים ללקוח באזור האישי ובכל מסמך עתידי.
              </p>
            </div>
          </div>
          <details>
            <summary>עריכת הפרטים</summary>
            <ProjectDetailsForm
              projectId={project.id}
              companyName={company?.name ?? ""}
              projectName={project.name}
              idempotencyKey={randomUUID()}
            />
          </details>
        </section>

        <section className="admin-panel" aria-labelledby="people-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="people-title">אנשי קשר</h2>
              <p>
                כל איש קשר שייך לחברה. גישה בפועל נשארת מוגבלת לחברות בפרויקט.
              </p>
            </div>
            <span className="admin-chip">{companyPeople.length} אנשי קשר</span>
          </div>

          {pushReach.members > 0 && (
            <p
              className="admin-notice"
              data-tone={pushReach.members_with_push === 0 ? "attention" : undefined}
              role="status"
            >
              {pushReach.members_with_push === 0
                ? "אף אחד מהמשתמשים בפרויקט לא הפעיל התראות במכשיר. עדכונים יופיעו להם באזור האישי בלבד, בלי התראה בנייד."
                : `${pushReach.members_with_push} מתוך ${pushReach.members} משתמשים בפרויקט מקבלים התראות בנייד.`}
            </p>
          )}

          {companyPeople.length === 0 ? (
            <p>אנשי קשר יופיעו לאחר יצירת ההזמנה הראשונה.</p>
          ) : (
            <div className="admin-contact-list">
              {companyPeople.map((person) => (
                <details key={person.id}>
                  <summary>
                    {person.fullName} ·{" "}
                    {person.activated ? "חשבון פעיל" : "טרם הופעל"}
                  </summary>
                  <CompanyPersonForm
                    projectId={project.id}
                    personId={person.id}
                    fullName={person.fullName}
                    email={person.email}
                    phone={person.phone}
                    activated={person.activated}
                    idempotencyKey={randomUUID()}
                  />
                </details>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel" aria-labelledby="invite-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="invite-title">הזמנה אישית</h2>
              <p>
                ההזמנה קשורה לכתובת Gmail אחת בלבד ומעניקה גישה לפרויקט הזה
                בלבד.
              </p>
            </div>
            <span className="admin-chip">תקפה ל־7 ימים</span>
          </div>

          {invitations.length > 0 && (
            <ul className="admin-invitation-list" aria-label="הזמנות לפרויקט">
              {invitations.map((item) => {
                const displayStatus = getInvitationDisplayStatus(
                  { status: item.status, expiresAt: item.expiresAt },
                  now
                );
                const allowReissue = canReissueInvitation(displayStatus);
                const allowRevoke = canRevokeInvitation(displayStatus);
                const replacement = allowReissue
                  ? createInvitationTokenPair()
                  : null;

                return (
                  <li key={item.id}>
                    <div className="admin-invitation-identity">
                      <strong>{item.fullName}</strong>
                      <span dir="ltr">{item.email}</span>
                      <small>
                        נוצרה {formatPortalDateTime(item.createdAt)} ·{" "}
                        {displayStatus === "pending"
                          ? `בתוקף עד ${formatPortalDateTime(item.expiresAt)}`
                          : invitationStatusLabels[displayStatus]}
                      </small>
                    </div>
                    <span
                      className="admin-chip"
                      data-tone={
                        displayStatus === "accepted"
                          ? "positive"
                          : displayStatus === "pending"
                            ? "attention"
                            : undefined
                      }
                    >
                      {invitationStatusLabels[displayStatus]}
                    </span>
                    {(allowReissue || allowRevoke) && (
                      <InvitationLifecycleActions
                        projectId={project.id}
                        projectName={project.name}
                        invitationId={item.id}
                        recipientName={item.fullName}
                        recipientPhone={item.phone}
                        replacementInvitationId={randomUUID()}
                        invitationToken={replacement?.token ?? ""}
                        revokeIdempotencyKey={randomUUID()}
                        reissueIdempotencyKey={randomUUID()}
                        allowRevoke={allowRevoke}
                        allowReissue={allowReissue}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <details open={invitations.length === 0}>
            <summary>
              {hasLiveInvitation
                ? "הזמנת בעלים נוסף"
                : "פתיחת טופס הזמנה חדשה"}
            </summary>
            <ProjectInvitationForm
              projectId={project.id}
              projectName={project.name}
              invitationId={randomUUID()}
              invitationToken={invitation.token}
              idempotencyKey={randomUUID()}
            />
          </details>
        </section>

          </>
        )}

        {activeTab === "discovery" && (
          <>
        {/*
          * The delivery plan lives with planning, not with reporting. It sat on the build
          * updates tab because progress derives from it, but that put a long editing form
          * between the operator and the one thing that screen is for — writing an update.
          */}
        <DeliveryPlanEditor
          projectId={project.id}
          idempotencyKey={randomUUID()}
          plan={deliveryPlan}
          currentProgress={project.progress_percent}
        />
        {/*
          The private half of the post-call record. The published summary next to it
          proves the client was heard; this one holds the judgement that would end the
          relationship if it were ever rendered on their screen — so it is owner-only at
          the database, not merely absent from the client's routes.
        */}
        <section className="admin-panel" aria-labelledby="internal-notes-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="internal-notes-title">הערות פנימיות</h2>
              <p>
                גלוי לך בלבד. לא נכנס לסיכום, ל־PDF, להתראות או לכל מסך של
                הלקוח.
              </p>
            </div>
            <span
              className="admin-chip"
              data-tone={
                internalNotes.readiness === "high"
                  ? "positive"
                  : internalNotes.readiness === "low"
                    ? "attention"
                    : undefined
              }
            >
              {projectReadinessLabels[internalNotes.readiness]}
            </span>
          </div>
          <details open={!hasInternalNotes(internalNotes)}>
            <summary>
              {hasInternalNotes(internalNotes)
                ? "עריכת ההערות"
                : "רישום ההערות מהשיחה"}
            </summary>
            <InternalNotesForm
              projectId={project.id}
              defaults={internalNotes}
            />
          </details>
        </section>

        <section className="admin-panel" aria-labelledby="intake-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="intake-title">שאלון היכרות עסקי</h2>
              <p>מסמך חסוי. נחשף רק לך וללקוח שמילא אותו.</p>
            </div>
            <span
              className="admin-chip"
              data-tone={
                workflow.intake?.status === "submitted"
                  ? "attention"
                  : workflow.intake?.status === "approved"
                    ? "positive"
                    : undefined
              }
            >
              {workflow.intake
                ? intakeStatusLabels[workflow.intake.status]
                : "טרם נפתח"}
            </span>
          </div>

          {!workflow.intake ? (
            <p>לאחר שהלקוח ייכנס, המסמך יופיע באזור האישי שלו.</p>
          ) : answers ? (
            <>
              {workflow.intake.client_reply && (
                <div className="admin-client-reply">
                  <strong>תגובת הלקוח להערה האחרונה</strong>
                  <p>{workflow.intake.client_reply}</p>
                </div>
              )}

              <div className="admin-intake">
                {intakeSections.map((section) => (
                  <details key={section.title}>
                    <summary>{section.title}</summary>
                    <dl>
                      {section.fields.map((field) => (
                        <div key={field.name}>
                          <dt>{field.label}</dt>
                          <dd>{answers[field.name] || "לא נמסרה תשובה"}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ))}
              </div>

              {workflow.intake.status === "submitted" && (
                <form action={reviewClientIntake} className="admin-form">
                  <input type="hidden" name="projectId" value={project.id} />
                  <input
                    type="hidden"
                    name="idempotencyKey"
                    value={randomUUID()}
                  />
                  <div className="admin-field">
                    <label htmlFor="review-note">
                      <span>הערה ללקוח, במידת הצורך</span>
                    </label>
                    <textarea
                      id="review-note"
                      name="reviewNote"
                      rows={4}
                      maxLength={2000}
                      placeholder="אם חסר מידע, כתוב כאן בצורה ממוקדת מה להשלים."
                    />
                    <p className="admin-field-help">
                      ההערה נשלחת ללקוח כפי שהיא. בבקשת השלמה היא חובה בפועל,
                      אחרת הלקוח לא ידע מה לתקן.
                    </p>
                  </div>
                  <div className="admin-form-actions">
                    <button
                      type="submit"
                      name="decision"
                      value="approve"
                      className="admin-button"
                    >
                      אישור המסמך
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="request_changes"
                      className="admin-button"
                      data-variant="secondary"
                    >
                      בקשת השלמה
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </section>

        <section className="admin-panel" aria-labelledby="meeting-title">
          <div className="admin-panel-head">
            <div>
              <h2 id="meeting-title">פגישת היכרות</h2>
              <p>הלקוח קובע את המועד בעצמו מתוך הזמינות הקבועה.</p>
            </div>
          </div>

          {bookedMeeting ? (
            <>
              <ul className="admin-list">
                <li>
                  <div>
                    <strong>{formatPortalDateTime(bookedMeeting.starts_at)}</strong>
                    <span>המועד שהלקוח בחר</span>
                  </div>
                  <span className="admin-chip" data-tone="positive">
                    נקבעה
                  </span>
                </li>
              </ul>
              {bookedMeetingIntegration?.status === "ready" &&
              bookedMeetingIntegration.zoom_join_url ? (
                <p>
                  <a
                    href={bookedMeetingIntegration.zoom_join_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="admin-button"
                  >
                    פתיחת פגישת Zoom
                  </a>
                </p>
              ) : (
                <p>
                  קישור ה־Zoom והזימון ביומן עדיין בהכנה. אם היומן טרם חובר,
                  אפשר לבצע חיבור מאובטח כאן:{" "}
                  <a href="/api/integrations/google/connect">
                    חיבור Google Calendar
                  </a>
                </p>
              )}
              <form action={completeProjectMeeting} className="admin-form-actions">
                <input type="hidden" name="projectId" value={project.id} />
                <input type="hidden" name="slotId" value={bookedMeeting.id} />
                <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                <button type="submit" className="admin-button">
                  סימון הפגישה כהושלמה
                </button>
              </form>
            </>
          ) : completedMeeting ? (
            <p>הפגישה הושלמה ותועדה. אפשר להמשיך לבקשת התשלום.</p>
          ) : workflow.intake?.status === "approved" ? (
            <p>
              הלקוח קובע בעצמו: ראשון עד חמישי בין 16:00 ל-22:00 בקפיצות של חצי
              שעה, שישי ושבת בכל שעה, עד שבוע קדימה. מועד שכבר תפוס בכל פרויקט
              אינו מוצע שוב, וברגע שנבחר מועד נפתחים אוטומטית פגישת Zoom וזימון
              ביומן.
            </p>
          ) : (
            <p>לוח המועדים נפתח ללקוח לאחר אישור מסמך ההיכרות.</p>
          )}
        </section>

          </>
        )}

        {activeTab === "documents" && (
          <>
        {/*
          * The client's answer sits above the editors, because it is the reason to open
          * this tab at all. A change request that only lived in a notification would be
          * read once and then be gone by the time the revision is actually written.
          */}
        {documentDecisions.length > 0 ? (
          <section className="admin-panel" aria-labelledby="document-decisions-title">
            <div className="admin-panel-head">
              <div>
                <h2 id="document-decisions-title">תשובת הלקוח</h2>
                <p>ההחלטה מתייחסת לגרסה מסוימת. פרסום גרסה חדשה מבטל אותה ושואל מחדש.</p>
              </div>
            </div>
            <ul className="admin-decision-list">
              {documentDecisions.map((entry) => (
                <li key={entry.versionId} data-decision={entry.decision}>
                  <div className="admin-decision-head">
                    <span className="admin-chip" data-tone={entry.decision === "approved" ? "positive" : "attention"}>
                      {entry.decision === "approved" ? "אושר" : "התבקש שינוי"}
                    </span>
                    <time dateTime={entry.decidedAt}>
                      {formatPortalDateTime(entry.decidedAt)}
                    </time>
                  </div>
                  {entry.note ? <blockquote>{entry.note}</blockquote> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <AdminDocumentPanel
          projectId={project.id}
          companyName={company?.name ?? "הלקוח"}
          projectName={project.name}
          document={introductoryDocument}
          meetingCompleted={Boolean(completedMeeting)}
        />

        <AdminSystemPlanPanel
          projectId={project.id}
          companyName={company?.name ?? "הלקוח"}
          projectName={project.name}
          document={systemPlanDocument}
          unlocked={discoveryPaid || Boolean(systemPlanDocument)}
          discoveryContext={discoveryContext}
        />
          </>
        )}

        {activeTab === "build" && (
          <>
            {!buildWorkspaceAvailable ? (
              <section className="admin-panel admin-panel-warning" role="status">
                <div className="admin-panel-head">
                  <div>
                    <h2>עדכוני הבנייה אינם זמינים כרגע</h2>
                    <p>שאר סביבת הניהול ממשיכה לפעול. אפשר לרענן בעוד רגע כדי לנסות לטעון את העדכונים מחדש.</p>
                  </div>
                </div>
              </section>
            ) : (
              <>
            <BuildUpdateComposer
              key={buildDraft?.id ?? "new-build-update"}
              projectId={project.id}
              projectName={project.name}
              currentProgress={project.progress_percent}
              updateId={randomUUID()}
              importId={randomUUID()}
              importIdempotencyKey={randomUUID()}
              saveIdempotencyKey={randomUUID()}
              publishIdempotencyKey={randomUUID()}
              acceptIdempotencyKey={randomUUID()}
              createIdempotencyKey={randomUUID()}
              draft={buildDraft}
              context={buildContext}
              deliveryPlan={deliveryPlan}
            />
            {buildUpdates.filter((update) => update.status === "published").length > 0 ? (
              <section className="admin-panel" aria-labelledby="published-updates-title">
                <div className="admin-panel-head">
                  <div><h2 id="published-updates-title">עדכונים שפורסמו</h2><p>היסטוריה בלתי ניתנת לעריכה של מה שהלקוח כבר ראה.</p></div>
                </div>
                <ol className="admin-list">
                  {buildUpdates.filter((update) => update.status === "published").map((update) => (
                    <li key={update.id}><div><strong>{update.content.title}</strong><span>עדכון {update.sequence}</span></div><span className="admin-chip" data-tone="positive">פורסם</span></li>
                  ))}
                </ol>
              </section>
            ) : null}
              </>
            )}
          </>
        )}

        {activeTab === "commercial" && (
        <section
          id="payment-request"
          className="admin-panel"
          aria-labelledby="payment-title"
        >
          <div className="admin-panel-head">
            <div>
              <h2 id="payment-title">בקשות תשלום</h2>
              <p>נפתח לאחר שהפגישה סומנה כהושלמה.</p>
            </div>
          </div>

          {commercialSelection ? (
            <PlanInstallmentPaymentForm
              projectId={project.id}
              selection={commercialSelection}
              idempotencyKey={randomUUID()}
            />
          ) : completedMeeting && introductoryDocument?.latestPublished ? (
            <PaymentRequestForm
              projectId={project.id}
              idempotencyKey={randomUUID()}
            />
          ) : completedMeeting ? (
            <p>
              יש לפרסם ללקוח את הסיכום וההצעה לאפיון לפני פתיחת בקשת תשלום.
            </p>
          ) : (
            <p>בקשת התשלום תיפתח לאחר סימון הפגישה כהושלמה.</p>
          )}

          {workflow.payments.length > 0 && (
            <ul className="admin-list">
              {workflow.payments.map((payment) => (
                <li key={payment.id}>
                  <div>
                    <strong>{payment.title}</strong>
                    <span>{formatIls(payment.amount_agorot)}</span>
                  </div>
                  <span
                    className="admin-chip"
                    data-tone={
                      payment.status === "paid"
                        ? "positive"
                        : payment.status === "pending"
                          ? "attention"
                          : undefined
                    }
                  >
                    {payment.status === "paid"
                      ? "שולם"
                      : payment.status === "pending"
                        ? "ממתין"
                        : "בוטל"}
                  </span>
                  {payment.status === "pending" && (
                    <form action={markPaymentReceived}>
                      <input type="hidden" name="projectId" value={project.id} />
                      <input
                        type="hidden"
                        name="paymentRequestId"
                        value={payment.id}
                      />
                      <input
                        type="hidden"
                        name="idempotencyKey"
                        value={randomUUID()}
                      />
                      <button
                        type="submit"
                        className="admin-button"
                        data-variant="secondary"
                      >
                        סימון כהתקבל
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        )}

        {activeTab === "activity" && (
        <div className="admin-panel">
          <ProjectHistory
            events={events}
            audience="owner"
            headingId="history-title"
          />
        </div>
        )}
      </div>
    </main>
  );
}
