"use client";
// Required: reading progress tracks scroll, and the question sheet is a focus-trapped dialog.

import { useActionState, useEffect, useId, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import {
  DocumentSignatureForm,
  type DocumentSignatureFormProps,
} from "./DocumentSignatureForm";
import { submitDocumentDecision } from "./decision-actions";
import { initialDocumentDecisionState } from "./decision-state";

interface DocumentDecisionFooterProps {
  readonly versionId: string;
  readonly projectId: string;
  readonly approveIdempotencyKey: string;
  readonly changesIdempotencyKey: string;
  readonly pdfHref: string;
  readonly projectHref: string;
  /** "אישור התוכנית" for a system plan, "אישור המסמך" for the introductory summary. */
  readonly approveLabel: string;
  /** The decision already on file for this exact version, if there is one. */
  readonly currentDecision: "approved" | "changes_requested" | null;
  readonly currentNote: string | null;
  readonly requiresSignature: boolean;
  readonly currentSignature: {
    readonly signerName: string;
    readonly occurredAt: string;
    readonly selectedOptionName: string;
  } | null;
  readonly signerName: string;
  readonly developmentOptions: DocumentSignatureFormProps["developmentOptions"];
  readonly supportPlans: DocumentSignatureFormProps["supportPlans"];
}

/**
 * How far down the document the reader has got, as a percentage.
 *
 * Starts at 0 on both server and client so the first render matches, then measures. A
 * document shorter than the viewport is "read" the moment it appears — there is nothing
 * left to scroll to, and reporting 0% would be wrong.
 */
function useReadingProgress(): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frame = 0;

    const measure = () => {
      frame = 0;
      const scrollable =
        document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        setProgress(100);
        return;
      }
      const ratio = window.scrollY / scrollable;
      setProgress(Math.min(100, Math.max(0, Math.round(ratio * 100))));
    };

    // Coalesced into one frame: scroll fires far faster than the bar can usefully change.
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return progress;
}

export function DocumentDecisionFooter({
  versionId,
  projectId,
  approveIdempotencyKey,
  changesIdempotencyKey,
  pdfHref,
  projectHref,
  approveLabel,
  currentDecision,
  currentNote,
  requiresSignature,
  currentSignature,
  signerName,
  developmentOptions,
  supportPlans,
}: DocumentDecisionFooterProps) {
  const [state, action, pending] = useActionState(
    submitDocumentDecision,
    initialDocumentDecisionState
  );
  const [askOpen, setAskOpen] = useState(false);
  const noteId = useId();
  const progress = useReadingProgress();

  const decided = state.status === "success" ? null : currentDecision;
  // Derived rather than synced: a successful submit closes the sheet by definition, so
  // there is nothing to keep in step and no effect to get wrong.
  const sheetOpen = askOpen && state.status !== "success";

  if (currentSignature) {
    const signedAt = new Intl.DateTimeFormat("he-IL", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Jerusalem",
    }).format(new Date(currentSignature.occurredAt));
    return (
      <div className="document-decision-bar" data-state="approved">
        <p role="status">
          <strong>התוכנית אושרה ונחתמה.</strong> נבחר המסלול „{currentSignature.selectedOptionName}”. החתימה של {currentSignature.signerName} נשמרה בתאריך {signedAt} ומקושרת לגרסה הזו.
        </p>
        <div className="document-decision-actions">
          <a href={pdfHref} className="portal-secondary-action">הורדת PDF חתום</a>
          <a href={projectHref} className="portal-primary-action">חזרה לפרויקט</a>
        </div>
      </div>
    );
  }

  if (decided === "approved" && !requiresSignature) {
    return (
      <div className="document-decision-bar" data-state="approved">
        <p role="status">
          <strong>אישרת את הגרסה הזו.</strong> נמשיך מכאן — שלב התשלום ייפתח
          עבורך בעמוד הפרויקט.
        </p>
        <div className="document-decision-actions">
          <a href={pdfHref} className="portal-secondary-action">הורדת PDF</a>
          <a href={projectHref} className="portal-primary-action">חזרה לפרויקט</a>
        </div>
      </div>
    );
  }

  if (decided === "changes_requested") {
    return (
      <div className="document-decision-bar" data-state="pending-revision">
        <p role="status">
          <strong>השאלה שלך נשלחה.</strong> נעבור עליה, נעדכן את המסמך ונפרסם
          גרסה חדשה לאישורך.
        </p>
        {currentNote ? <blockquote>{currentNote}</blockquote> : null}
        <div className="document-decision-actions">
          <a href={pdfHref} className="portal-secondary-action">הורדת PDF</a>
          <a href={projectHref} className="portal-primary-action">חזרה לפרויקט</a>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="document-decision-bar">
        {state.message ? (
          <p
            className="document-decision-message"
            role={state.status === "error" ? "alert" : "status"}
            data-tone={state.status === "error" ? "error" : undefined}
          >
            {state.message}
          </p>
        ) : null}

        {/*
          * The back link lives here, not only at the top of the page. A commercial
          * document runs for several screens, and making someone scroll all the way up to
          * leave is the reason people give up halfway and go back to WhatsApp.
          */}
        <div className="document-decision-reading">
          <a href={projectHref} className="document-decision-back">
            <span aria-hidden="true">→</span> הפרויקט
          </a>
          <p>
            קראתם <span dir="ltr">{progress}%</span> מהמסמך
          </p>
          <a href={pdfHref}>הורדת PDF</a>
        </div>
        <div
          className="document-decision-track"
          role="progressbar"
          aria-label="התקדמות הקריאה במסמך"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <span style={{ inlineSize: `${progress}%` }} />
        </div>

        <div className="document-decision-actions">
          <button
            type="button"
            className="portal-secondary-action"
            onClick={() => setAskOpen(true)}
          >
            שאלה
          </button>
          {requiresSignature ? (
            <DocumentSignatureForm
              versionId={versionId}
              projectId={projectId}
              idempotencyKey={approveIdempotencyKey}
              signerName={signerName}
              label={approveLabel}
              developmentOptions={developmentOptions}
              supportPlans={supportPlans}
            />
          ) : (
            <form action={action}>
              <input type="hidden" name="versionId" value={versionId} />
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="idempotencyKey" value={approveIdempotencyKey} />
              <input type="hidden" name="decision" value="approved" />
              <button type="submit" className="portal-primary-action" disabled={pending} aria-busy={pending}>
                {pending ? "שומר…" : approveLabel}
              </button>
            </form>
          )}
        </div>
      </div>

      {/*
        * A full sheet rather than a popup with a small box. Someone who disagrees with a
        * commercial document usually has a paragraph to write, not a sentence, and a
        * cramped field tells them the opposite before they have typed anything.
        */}
      <Dialog
        open={sheetOpen}
        onClose={() => setAskOpen(false)}
        title="מה תרצו לשאול או לשנות?"
        description="כתבו בחופשיות — אפשר שאלה קצרה או הסבר מפורט. נעבור על מה שכתבתם, נעדכן את המסמך ונפרסם גרסה חדשה לאישורכם."
        className="document-ask-dialog"
      >
        <form action={action} className="document-ask-form">
          <input type="hidden" name="versionId" value={versionId} />
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="idempotencyKey" value={changesIdempotencyKey} />
          <input type="hidden" name="decision" value="changes_requested" />
          <label htmlFor={noteId} className="admin-sr-only">
            השאלה או הבקשה שלכם
          </label>
          <textarea
            id={noteId}
            name="note"
            required
            maxLength={4000}
            placeholder={"לדוגמה:\nהתכולה מדויקת, אבל לוח הזמנים בסעיף 3 לא מתאים לנו — אנחנו צריכים לעלות לאוויר לפני סוף הרבעון.\n\nוגם: אפשר לפרט מה כולל שלב התמיכה החודשית?"}
          />
          {state.status === "error" && state.message ? (
            <p className="document-decision-message" data-tone="error" role="alert">
              {state.message}
            </p>
          ) : null}
          <div className="document-ask-actions">
            <button
              type="button"
              className="portal-secondary-action"
              onClick={() => setAskOpen(false)}
            >
              ביטול
            </button>
            <button
              type="submit"
              className="portal-primary-action"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "שולח…" : "שליחה"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
