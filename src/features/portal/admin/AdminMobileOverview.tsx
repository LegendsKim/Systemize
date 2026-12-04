"use client";
// Required: the segmented control switches the visible action queue without navigation.

import { useState } from "react";
import Link from "next/link";

interface AdminMobileAction {
  readonly id: string;
  readonly owner: "systemize" | "client";
  readonly companyName: string;
  readonly projectName: string;
  readonly title: string;
  readonly detail: string;
  readonly cta: string;
  readonly actionHref: string;
  readonly projectHref: string;
}

interface AdminMobileOverviewProps {
  readonly waitingOnMe: number;
  readonly waitingOnClients: number;
  readonly actions: readonly AdminMobileAction[];
}

export function AdminMobileOverview({
  waitingOnMe,
  waitingOnClients,
  actions,
}: AdminMobileOverviewProps) {
  const [queue, setQueue] = useState<AdminMobileAction["owner"]>("systemize");
  const visibleActions = actions.filter((action) => action.owner === queue);

  return (
    <div className="admin-mobile-overview">
      <section className="admin-mobile-overview-hero" aria-labelledby="mobile-overview-title">
        <h1 id="mobile-overview-title">
          {waitingOnMe === 0 ? "הכול מתקדם" : `${waitingOnMe} דברים ממתינים לך`}
        </h1>
        <p>
          {waitingOnMe === 0
            ? "אין כרגע פעולה פתוחה שמחכה להחלטה שלך."
            : "אחרי שתסגור אותם, הכול אצל הלקוחות."}
        </p>
        <div className="admin-mobile-overview-segments" aria-label="סינון לפי בעל הפעולה">
          <button
            type="button"
            aria-pressed={queue === "systemize"}
            onClick={() => setQueue("systemize")}
          >
            ממתין לי · {waitingOnMe}
          </button>
          <button
            type="button"
            aria-pressed={queue === "client"}
            onClick={() => setQueue("client")}
          >
            ממתין ללקוח · {waitingOnClients}
          </button>
        </div>
      </section>

      <section className="admin-mobile-action-section" aria-live="polite">
        <h2 className="admin-sr-only">
          {queue === "systemize" ? "פעולות שממתינות לי" : "פעולות שממתינות ללקוח"}
        </h2>
        <div className="admin-mobile-action-list">
          {visibleActions.map((action) => (
            <article
              key={action.id}
              className="admin-mobile-action-card"
              data-attention={queue === "systemize" || undefined}
            >
              <div className="admin-mobile-action-meta">
                <span className="admin-mobile-card-avatar" aria-hidden="true">
                  {action.companyName.charAt(0)}
                </span>
                <span className="admin-mobile-card-identity">
                  <strong>{action.companyName}</strong>
                  <small>{action.projectName}</small>
                </span>
                <span className="admin-mobile-owner-chip">
                  {queue === "systemize" ? "ממתין לי" : "ממתין ללקוח"}
                </span>
              </div>
              <strong className="admin-mobile-action-title">{action.title}</strong>
              <p className="admin-mobile-action-detail">{action.detail}</p>
              <div className="admin-mobile-card-actions">
                <Link href={action.actionHref} className="admin-mobile-card-primary">
                  {action.cta}
                </Link>
                <Link href={action.projectHref} className="admin-mobile-card-secondary">
                  פרטים
                </Link>
              </div>
            </article>
          ))}

          {visibleActions.length === 0 ? (
            <div className="admin-mobile-action-empty">
              <span aria-hidden="true">✓</span>
              <strong>
                {queue === "systemize"
                  ? "אין פעולות שממתינות לך"
                  : "אין פעולות שממתינות ללקוח"}
              </strong>
              <p>
                {queue === "systemize"
                  ? "אפשר לעבור למה שממתין אצל הלקוחות."
                  : "כל הפעולות אצל הלקוחות הושלמו."}
              </p>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
