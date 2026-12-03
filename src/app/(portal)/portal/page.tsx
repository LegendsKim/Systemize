import Link from "next/link";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { PortalArrival } from "@/features/portal/components/PortalArrival";
import { PortalOnboarding } from "@/features/portal/components/PortalOnboarding";
import { portalStageGuidance } from "@/features/portal/onboarding";
import { clientProjectStageLabels } from "@/features/portal/project-stage";
import { derivePortalActionsForProjects } from "@/features/portal/workflow/action-inputs";
import { actionsFor } from "@/features/portal/workflow/pending-actions";
import { getPublicEnv } from "@/lib/env/client";
import { contact } from "@/lib/site-config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listClientProjects } from "@/server/repositories/portal.repository";
import { getPushSettingsSnapshot } from "@/server/repositories/push.repository";
import { listProjectWorkflows } from "@/server/repositories/workflow.repository";
import {
  listDocumentDecisions,
  listPlanCommercialSelections,
  listProjectDocuments,
} from "@/server/repositories/document.repository";
import { listPublishedUpdates } from "@/server/repositories/update.repository";
import { BuildUpdateCard } from "@/features/portal/updates/BuildUpdateCard";
import { formatUpdateAge } from "@/features/portal/updates/update-age";
import { portalJourneyPhases } from "@/features/portal/onboarding";

type PortalHomePageProps = {
  /** `welcome=1` is set by the OAuth callback on a fresh sign-in, and only then. */
  searchParams: Promise<{ welcome?: string }>;
};

export default async function PortalHomePage({
  searchParams,
}: PortalHomePageProps) {
  const identity = await requirePortalIdentity();
  const supabase = await createServerSupabaseClient();
  const { welcome: welcomeParam } = await searchParams;

  /*
   * The orientation takes the whole screen rather than sitting above the dashboard. A
   * client who has never seen the product does not need a project card and an explanation
   * competing for the same first glance, and it is shown exactly once — the profile
   * records that it was read.
   */
  if (!identity.onboardedAt && identity.appRole === "client") {
    const pushSnapshot = await getPushSettingsSnapshot(supabase, identity.userId);
    return (
      <main id="main-content" className="portal-main">
        {welcomeParam === "1" && (
          <PortalArrival
            firstName={identity.fullName.trim().split(" ")[0] ?? ""}
          />
        )}
        <PortalOnboarding
          firstName={identity.fullName.trim().split(" ")[0] ?? ""}
          publicKey={getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY}
          alreadySubscribed={pushSnapshot.devices.length > 0}
        />
      </main>
    );
  }

  const projects = await listClientProjects(supabase, identity.userId);
  const projectIds = projects.map((project) => project.id);
  const [workflows, documents, updates, decisions, selections] = await Promise.all([
    listProjectWorkflows(supabase, projectIds),
    listProjectDocuments(supabase, projectIds),
    listPublishedUpdates(supabase, projectIds),
    listDocumentDecisions(supabase, projectIds),
    listPlanCommercialSelections(supabase, projectIds),
  ]);
  const welcome = welcomeParam;
  const supportHref = `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(
    "היי, נכנסתי לאזור האישי והפרויקט עדיין לא מופיע"
  )}`;

  /*
   * The home screen used to describe a project purely by its stage, which is coarse: a
   * request to complete the intake changes the intake's status and leaves the stage
   * exactly where it was. So the one screen the client actually opens stayed silent about
   * the one thing that needed them, and the request lived only on /portal/actions. Both
   * screens now read the same derivation.
   */
  const clientActions = actionsFor(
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
  const requiredNow = clientActions.filter((action) => action.urgency === "now");
  const requiredByProject = new Set(
    requiredNow.map((action) => action.projectId)
  );
  const primaryProject = projects[0] ?? null;
  const primaryGuidance = primaryProject
    ? portalStageGuidance[primaryProject.stage]
    : null;
  const primaryAction = requiredNow[0] ?? null;
  const latestUpdate = primaryProject
    ? updates.find((update) => update.projectId === primaryProject.id) ?? null
    : null;

  return (
    <main id="main-content" className="portal-main">
      {welcome === "1" && (
        <PortalArrival firstName={identity.fullName.trim().split(" ")[0] ?? ""} />
      )}
      <div className="portal-mobile-home">
        {primaryProject && primaryGuidance ? (
          <>
            <section className="portal-mobile-stage-card" aria-labelledby="mobile-project-title">
              <div className="portal-mobile-stage-head">
                <p className="portal-mobile-stage-kicker">שלב {primaryGuidance.phaseIndex} מתוך 4 · {primaryGuidance.phase}</p>
                <span>{primaryGuidance.clientActionRequired || primaryAction ? "ממתין לך" : "בטיפול שלנו"}</span>
              </div>
              <h1 id="mobile-project-title">{primaryGuidance.headline}</h1>
              <p>{primaryGuidance.detail}</p>
              <div className="portal-mobile-progress-value">
                <div className="portal-mobile-progress-metric">
                  <span>התקדמות מאושרת</span>
                  <strong dir="ltr">{primaryProject.progressPercent}%</strong>
                </div>
                <div className="portal-mobile-update-age">
                  <span>עדכון אחרון</span>
                  <strong>{formatUpdateAge(latestUpdate?.publishedAt ?? null)}</strong>
                </div>
              </div>
              <div className="portal-progress-track" role="progressbar" aria-label={`התקדמות ${primaryProject.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={primaryProject.progressPercent}>
                <span style={{ inlineSize: `${primaryProject.progressPercent}%` }} />
              </div>
              <ol className="portal-mobile-phase-rail" aria-label="שלבי הפרויקט">
                {portalJourneyPhases.map((phase, index) => (
                  <li key={phase} data-state={index + 1 < primaryGuidance.phaseIndex ? "complete" : index + 1 === primaryGuidance.phaseIndex ? "current" : "upcoming"}>
                    <span aria-hidden="true">{index + 1 < primaryGuidance.phaseIndex ? "✓" : index + 1}</span>
                    <small>{phase}</small>
                  </li>
                ))}
              </ol>
            </section>

            {primaryAction ? (
              <section className="portal-mobile-next-action" aria-labelledby="mobile-next-action-title">
                <div><span>הפעולה הבאה שלך</span><small>{primaryAction.projectName}</small></div>
                <h2 id="mobile-next-action-title">{primaryAction.title}</h2>
                <p>{primaryAction.detail}</p>
                <Link href={primaryAction.clientHref} className="portal-primary-action">{primaryAction.cta}</Link>
              </section>
            ) : (
              <section className="portal-mobile-all-clear" aria-label="אין פעולות שממתינות לך">
                <span aria-hidden="true">✓</span>
                <div><h2>הכול מתקדם</h2><p>אין כרגע פעולה שמחכה להחלטה שלך.</p></div>
              </section>
            )}

          </>
        ) : (
          <section className="portal-empty-state"><h1>החשבון שלך מוכן</h1><p>אנחנו מחברים עכשיו את הפרויקט שלך לאזור האישי.</p></section>
        )}
      </div>
      <section className="portal-welcome" aria-labelledby="portal-welcome-title">
        <div className="portal-welcome-copy">
          <p className="portal-eyebrow">ברוך הבא ל־SYSTEMIZE</p>
          <h1 id="portal-welcome-title">טוב לראות אותך, {identity.fullName}</h1>
          <p>
            זה המקום שבו כל מה שקשור לפרויקט נשאר ברור: מה קורה עכשיו,
            מה מחכה לך ומה אנחנו עושים בהמשך.
          </p>
        </div>
      </section>

      {requiredNow.length > 0 && (
        <section
          className="portal-action-section portal-home-actions"
          aria-labelledby="home-required-title"
        >
          <div className="portal-section-heading">
            <div>
              <p className="portal-eyebrow">ממתין לך</p>
              <h2 id="home-required-title">
                {requiredNow.length === 1
                  ? "פעולה אחת ממתינה לך"
                  : `${requiredNow.length} פעולות ממתינות לך`}
              </h2>
            </div>
            <Link href="/portal/actions" className="portal-text-link">
              לכל הפעולות
            </Link>
          </div>
          <ul className="portal-action-list">
            {requiredNow.map((action) => (
              <li
                key={action.id}
                className="portal-action-card portal-action-card-featured"
              >
                <div className="portal-action-card-head">
                  <span className="portal-status-chip">ממתין לך</span>
                  <p className="portal-card-company">{action.projectName}</p>
                </div>
                <h3>{action.title}</h3>
                <p>{action.detail}</p>
                <Link href={action.clientHref} className="portal-primary-action">
                  {action.cta}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {projects.length === 0 ? (
        <section className="portal-empty-state">
          <p className="portal-card-company">החשבון הופעל בהצלחה</p>
          <h2>אנחנו מחברים את הפרויקט שלך</h2>
          <p>
            אין צורך להירשם שוב או למלא פרטים. ברגע שהשיוך יושלם, תמונת המצב
            תופיע כאן באופן אוטומטי.
          </p>
          <a
            href={supportHref}
            className="portal-secondary-action"
            target="_blank"
            rel="noopener noreferrer"
          >
            צריך עזרה? כתבו לנו
          </a>
        </section>
      ) : (
        <section id="projects" className="portal-projects-section" aria-labelledby="projects-title">
          <div className="portal-section-heading">
            <div>
              <p className="portal-eyebrow">תמונת מצב</p>
              <h2 id="projects-title">הפרויקטים שלך</h2>
            </div>
            <Link href="/portal/actions" className="portal-text-link">
              לכל הפעולות
            </Link>
          </div>
          <div className="portal-project-grid">
          {projects.map((project) => (
            <article key={project.id} className="portal-project-card">
              <div className="portal-card-topline">
                <span className="portal-status-chip">
                  {requiredByProject.has(project.id) ||
                  portalStageGuidance[project.stage].clientActionRequired
                    ? "ממתין לך"
                    : "בטיפול שלנו"}
                </span>
                <p className="portal-card-company">{project.companyName}</p>
              </div>
              <div className="portal-card-title">
                <h2>{project.name}</h2>
                <p className="portal-stage-label">
                  {clientProjectStageLabels[project.stage]}
                </p>
              </div>
              <div className="portal-next-step">
                <span>מה קורה עכשיו</span>
                <strong>{portalStageGuidance[project.stage].headline}</strong>
              </div>
              {/*
               * Progress and its call to action are one block rather than three siblings,
               * so a wide desktop card can move the whole meter into a second column
               * instead of stretching a single 1100px button across the card's foot.
               */}
              <div className="portal-card-progress">
                <div className="portal-project-status">
                  <span>התקדמות מאושרת</span>
                  <strong>{project.progressPercent}%</strong>
                </div>
                <div
                  className="portal-progress-track"
                  role="progressbar"
                  aria-label={`התקדמות ${project.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={project.progressPercent}
                >
                  <span style={{ inlineSize: `${project.progressPercent}%` }} />
                </div>
                <Link
                  href={`/portal/projects/${project.id}`}
                  className="portal-primary-action"
                >
                  לצפייה בתמונת המצב
                </Link>
              </div>
            </article>
          ))}
          </div>
        </section>
      )}

      {/*
       * PRODUCT.md §12 puts the latest update on *the client home screen*, not on the
       * mobile one. It used to live inside the mobile-only block, which meant a client on
       * a desktop had no build update on the screen they land on at all.
       */}
      {primaryProject && latestUpdate ? (
        <section className="portal-latest-update" aria-labelledby="latest-update-title">
          <div className="portal-section-heading">
            <h2 id="latest-update-title">עדכוני בנייה</h2>
            <Link
              href={`/portal/projects/${primaryProject.id}/updates`}
              className="portal-text-link"
            >
              לכל העדכונים
            </Link>
          </div>
          <BuildUpdateCard update={latestUpdate} compact />
        </section>
      ) : null}

      <section className="portal-orientation" aria-labelledby="orientation-title">
        <div className="portal-section-heading">
          <div>
            <p className="portal-eyebrow">איך עובדים כאן</p>
            <h2 id="orientation-title">שלושה דברים שכדאי להכיר</h2>
          </div>
        </div>
        <ol className="portal-orientation-grid">
          <li>
            <span aria-hidden="true">01</span>
            <strong>פעולות לפני הכול</strong>
            <p>אם נצטרך ממך אישור, תשובה או חתימה — זה תמיד יופיע במקום בולט.</p>
          </li>
          <li>
            <span aria-hidden="true">02</span>
            <strong>גרסה אחת מחייבת</strong>
            <p>מסמכים, החלטות ועדכונים נשמרים כאן, כדי שלא יהיה צורך לחפש בהודעות.</p>
          </li>
          <li>
            <span aria-hidden="true">03</span>
            <strong>תמיד ברור מי עושה מה</strong>
            <p>בכל שלב אפשר לראות מה בטיפול שלנו ומה דורש פעולה מצדך.</p>
          </li>
        </ol>
      </section>
    </main>
  );
}
