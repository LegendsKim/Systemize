"use client";
// Required: the composer imports JSON, edits a draft, previews files, and confirms irreversible actions.

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { initialAdminActionState } from "@/features/portal/admin/action-state";
import type { BuildUpdateRecord, DeliveryMilestone } from "./types";
import { acceptProposedTaskStates, createBuildUpdateDraft, importBuildUpdate, publishBuildUpdate, saveBuildUpdateDraft } from "./actions";
import { buildUpdatePrompt } from "./autofill";
import { CopyPromptButton } from "./BuildUpdatePrompt";
import { prepareUploadImage } from "./prepare-upload-image";
import { weightedProgressPercent } from "./progress";
import type { BuildUpdateContent, PrivateUpdateContent } from "./schemas";

interface BuildUpdateComposerProps {
  readonly projectId: string;
  readonly projectName: string;
  readonly currentProgress: number;
  readonly updateId: string;
  readonly importId: string;
  readonly importIdempotencyKey: string;
  readonly saveIdempotencyKey: string;
  readonly publishIdempotencyKey: string;
  readonly acceptIdempotencyKey: string;
  readonly createIdempotencyKey: string;
  readonly draft: BuildUpdateRecord | null;
  readonly context: string;
  readonly deliveryPlan: readonly DeliveryMilestone[];
  /*
   * No stage gate. The composer used to be hidden until the project reached delivery,
   * which meant the whole surface could not be built, reviewed or demonstrated until a
   * real project was already past payment — and a progress update during planning could
   * not be sent at all. Publishing is still an explicit, confirmed owner action, and the
   * percentage still moves only through accepted task states.
   */
}

function defaultContent(): BuildUpdateContent {
  return { schemaVersion: "1", title: "", summary: "", completed: [], impact: null, changesFromPlan: null, nextSteps: [], clientActionRequired: false, tags: [] };
}

function defaultPrivate(): PrivateUpdateContent {
  return { internalNotes: "", proposedTaskStates: [], proposedProgressPercent: null, proposedStage: null };
}

function lines(value: string, limit: number): string[] {
  return value.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, limit);
}

export function BuildUpdateComposer(props: BuildUpdateComposerProps) {
  const router = useRouter();
  const [importState, importAction, importPending] = useActionState(importBuildUpdate, initialAdminActionState);
  const [saveState, saveAction, savePending] = useActionState(saveBuildUpdateDraft, initialAdminActionState);
  const [publishState, publishAction, publishPending] = useActionState(publishBuildUpdate, initialAdminActionState);
  const [acceptState, acceptAction, acceptPending] = useActionState(acceptProposedTaskStates, initialAdminActionState);
  const [createState, createAction, createPending] = useActionState(createBuildUpdateDraft, initialAdminActionState);
  const [content, setContent] = useState<BuildUpdateContent>(props.draft?.content ?? defaultContent());
  const [privateContent, setPrivateContent] = useState<PrivateUpdateContent>(props.draft?.privateContent ?? defaultPrivate());
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState<"publish" | "tasks" | null>(null);
  const prompt = useMemo(
    () =>
      buildUpdatePrompt(
        props.projectId,
        props.projectName,
        props.context,
        props.deliveryPlan
      ),
    [props.context, props.deliveryPlan, props.projectId, props.projectName]
  );
  const beforePreview = useObjectPreview(beforeFile);
  const afterPreview = useObjectPreview(afterFile);

  // Both entry points produce a draft on the server; the composer re-reads it and swaps
  // to the editor. Refreshing is the only client-side consequence either one has.
  useEffect(() => {
    if (importState.status === "success" || createState.status === "success") {
      router.refresh();
    }
  }, [createState.status, importState.status, router]);


  if (!props.draft) {
    return (
      <section className="build-update-composer" data-state="import" aria-labelledby="build-import-title">
        <header className="build-update-heading">
          <p className="admin-eyebrow">עדכון חדש · טיוטה</p>
          <h2 id="build-import-title">הדבק את פלט ה־AI, המערכת תבנה עדכון</h2>
        </header>
        <form action={importAction} className="build-update-form">
          <input type="hidden" name="projectId" value={props.projectId} />
          <input type="hidden" name="updateId" value={props.updateId} />
          <input type="hidden" name="importId" value={props.importId} />
          <input type="hidden" name="idempotencyKey" value={props.importIdempotencyKey} />
          {/*
            * The whole loop lives in one block: copy the prompt, paste what comes back,
            * build. Splitting the copy button into a separate panel above made the first
            * step something you had to notice rather than something you were standing in.
            */}
          <div className="build-update-autofill">
            <div className="build-update-autofill-head">
              <span className="build-update-autofill-label">AUTO-FILL</span>
              <span className="build-update-autofill-hint">PASTE</span>
            </div>
            <label htmlFor="build-update-raw" className="admin-sr-only">הדבקת פלט ה־JSON מה־AI</label>
            <textarea id="build-update-raw" name="raw" rows={7} dir="auto" required maxLength={220000} placeholder="השלמנו את העבודה האחרונה בפרויקט… הדביקו כאן את הפלט שחזר מה־AI" />
            <div className="build-update-autofill-actions">
              <button className="build-update-autofill-submit" type="submit" disabled={importPending} aria-busy={importPending}>
                {importPending ? "בודק ומייבא…" : "בניית עדכון מהטקסט"}
              </button>
            </div>
          </div>
          <ActionMessage state={importState} />
        </form>

        <EmptyBuildPreview />

        <details className="build-update-alternatives">
          <summary>אפשרויות נוספות</summary>
          <div className="build-update-alternatives-body">
            <CopyPromptButton prompt={prompt} className="build-update-autofill-copy" />
            <p>אפשר להעתיק את הפרומט המלא ל־AI, או לפתוח טיוטה ריקה ולכתוב ידנית.</p>
          </div>
        </details>

        {/* The AI import is one way in, not the only one. */}
        <form action={createAction} className="build-update-manual" id="build-update-manual-form">
          <input type="hidden" name="projectId" value={props.projectId} />
          <input type="hidden" name="updateId" value={props.updateId} />
          <input type="hidden" name="idempotencyKey" value={props.createIdempotencyKey} />
          <ActionMessage state={createState} />
        </form>

        <div className="build-update-publish-bar" data-disabled>
          <div className="build-update-publish-actions">
            <button type="submit" form="build-update-manual-form" className="admin-button" data-variant="secondary" disabled={createPending} aria-busy={createPending}>
              {createPending ? "יוצר…" : "טיוטה"}
            </button>
            <button type="button" className="build-update-publish" disabled>פרסום העדכון ללקוח</button>
          </div>
        </div>
      </section>
    );
  }

  const proposalCount = privateContent.proposedTaskStates.length;
  const projectedProgress = weightedProgressPercent(
    props.deliveryPlan,
    new Map(privateContent.proposedTaskStates.map((entry) => [entry.taskId, entry.state]))
  );
  return (
    <section className="build-update-composer" aria-labelledby="build-update-title">
      <header><p className="admin-eyebrow">עדכון {props.draft.sequence} · טיוטה</p><h2 id="build-update-title">בדיקה ועריכת העדכון לפני פרסום</h2><p>הכרטיס ללקוח והשדות הפנימיים מופרדים. הצעות ה־AI אינן משנות את תוכנית המסירה עד לאישור מפורש.</p></header>

      <form action={saveAction} className="build-update-form" id="build-update-draft-form">
        <input type="hidden" name="projectId" value={props.projectId} />
        <input type="hidden" name="updateId" value={props.draft.id} />
        <input type="hidden" name="idempotencyKey" value={props.saveIdempotencyKey} />
        <input type="hidden" name="contentPayload" value={JSON.stringify(content)} />
        <input type="hidden" name="privatePayload" value={JSON.stringify(privateContent)} />
        <input type="hidden" name="category" value={props.draft.category} />
        <input type="hidden" name="clientActionRequired" value={String(content.clientActionRequired)} />

        <div className="build-update-edit-grid">
          <div className="admin-field"><label htmlFor="update-title">כותרת ללקוח</label><input id="update-title" required maxLength={160} value={content.title} onChange={(event) => setContent({ ...content, title: event.target.value })} /></div>
          <div className="admin-field"><label htmlFor="update-summary">סיכום</label><textarea id="update-summary" required rows={4} maxLength={4000} value={content.summary} onChange={(event) => setContent({ ...content, summary: event.target.value })} /></div>
          <div className="admin-field"><label htmlFor="update-completed">מה הושלם — שורה לכל פריט</label><textarea id="update-completed" rows={4} value={content.completed.join("\n")} onChange={(event) => setContent({ ...content, completed: lines(event.target.value, 6) })} /></div>
          <div className="admin-field"><label htmlFor="update-impact">הערך ללקוח</label><textarea id="update-impact" rows={3} maxLength={2000} value={content.impact ?? ""} onChange={(event) => setContent({ ...content, impact: event.target.value || null })} /></div>
          <div className="admin-field"><label htmlFor="update-changes">שינויים מהתכנון</label><textarea id="update-changes" rows={3} maxLength={2000} value={content.changesFromPlan ?? ""} onChange={(event) => setContent({ ...content, changesFromPlan: event.target.value || null })} /></div>
          <div className="admin-field"><label htmlFor="update-next">השלבים הבאים — שורה לכל פריט</label><textarea id="update-next" rows={3} value={content.nextSteps.join("\n")} onChange={(event) => setContent({ ...content, nextSteps: lines(event.target.value, 4) })} /></div>
          <label className="build-update-checkbox"><input type="checkbox" checked={content.clientActionRequired} onChange={(event) => setContent({ ...content, clientActionRequired: event.target.checked })} /> נדרשת פעולה מצד הלקוח</label>
        </div>

        {/*
          * Both zones are optional and independent. A "before/after" pair is one kind of
          * update; most are just screenshots of where the app stands now, so a single
          * image is a complete update and the client card drops the comparison framing.
          */}
        <div className="build-update-media">
          <p className="build-update-media-hint">
            אפשר לצרף תמונה אחת, שתיים או אף אחת. השוואת &rdquo;לפני ואחרי&ldquo; מוצגת
            ללקוח רק כששתיהן קיימות.
          </p>
          <div className="build-update-media-grid">
            <ImagePicker id="after" label="תמונת מסך" file={afterFile} onChange={setAfterFile} preview={afterPreview ?? props.draft.images.find((image) => image.slot === "after")?.url ?? null} />
            <ImagePicker id="before" label="לפני (רשות)" file={beforeFile} onChange={setBeforeFile} preview={beforePreview ?? props.draft.images.find((image) => image.slot === "before")?.url ?? null} />
          </div>
        </div>

        <details className="build-update-private"><summary>מידע פנימי והצעות AI · לא יוצג ללקוח</summary><div className="admin-field"><label htmlFor="internal-notes">הערות פנימיות</label><textarea id="internal-notes" rows={5} maxLength={20000} value={privateContent.internalNotes} onChange={(event) => setPrivateContent({ ...privateContent, internalNotes: event.target.value })} /></div><p>{proposalCount ? `${proposalCount} שינויי משימה מוצעים ממתינים לאישור.` : "אין שינויי משימה מוצעים."}</p></details>

        <article className="build-update-preview" aria-label="תצוגה מקדימה ללקוח">
          <div className="build-update-preview-head">
            <strong>תצוגה מקדימה ללקוח</strong>
            <span>נוצר אוטומטית</span>
          </div>
          <h3>{content.title || "כותרת העדכון"}</h3>
          <p>{content.summary || "הסיכום יוצג כאן."}</p>
          {content.completed.length ? <ul>{content.completed.map((item) => <li key={item}>{item}</li>)}</ul> : null}
          {/*
            * A projection, not a field. PRODUCT §10.3 makes accepted task states the only
            * thing that moves the percentage, so this shows what accepting the proposals
            * would produce and says so — it is never submitted anywhere.
            */}
          <div className="build-update-progress">
            <span>עדכון התקדמות</span>
            <strong dir="ltr">
              {props.currentProgress}%
              {projectedProgress !== props.currentProgress ? (
                <> → {projectedProgress}%</>
              ) : null}
            </strong>
          </div>
          <p className="build-update-progress-note">
            {proposalCount > 0
              ? "התחזית מחושבת ממשקלי תוכנית המסירה ומההצעות שטרם אושרו. האחוז ישתנה רק אחרי אישור מפורש."
              : "אין הצעות לשינוי משימות, ולכן ההתקדמות נשארת כפי שהיא."}
          </p>
        </article>
        <ActionMessage state={saveState} />
      </form>

      {proposalCount > 0 ? <section className="build-update-proposals"><h3>הצעות לשינוי תוכנית המסירה</h3><ul>{privateContent.proposedTaskStates.map((proposal) => { const task = props.deliveryPlan.flatMap((milestone) => milestone.tasks).find((item) => item.id === proposal.taskId); return <li key={proposal.taskId}><span>{task?.title ?? proposal.taskId}</span><strong dir="ltr">{proposal.state}</strong></li>; })}</ul><button type="button" className="admin-button" data-variant="secondary" onClick={() => setConfirm("tasks")}>בדיקה ואישור ההצעות</button><ActionMessage state={acceptState} /></section> : null}

      {/*
        * Publish is deliberately the heaviest control on the screen — ink, not turquoise.
        * It is irreversible and client-visible, and it should not look like the save
        * button sitting a few centimetres above it.
        */}
      <div className="build-update-publish-bar">
        <p>פרסום הוא פעולה בלתי הפיכה ויוצר התראה ללקוח.</p>
        <div className="build-update-publish-actions">
          <button type="submit" form="build-update-draft-form" className="admin-button" data-variant="secondary" disabled={savePending}>טיוטה</button>
          <button type="button" className="build-update-publish" onClick={() => setConfirm("publish")}>פרסום העדכון ללקוח</button>
        </div>
      </div>
      <ActionMessage state={publishState} />

      <Dialog open={confirm === "publish"} onClose={() => setConfirm(null)} title="לפרסם את העדכון ללקוח?" description={`${props.projectName} · עדכון ${props.draft.sequence}. לאחר הפרסום התוכן והתמונות לא ניתנים לשינוי.`}>
        <form action={publishAction} className="build-update-confirm-form" onSubmit={() => setConfirm(null)}><input type="hidden" name="projectId" value={props.projectId} /><input type="hidden" name="updateId" value={props.draft.id} /><input type="hidden" name="idempotencyKey" value={props.publishIdempotencyKey} /><div className="build-update-confirm-outcomes"><strong>מה יקרה עכשיו</strong><ol><li>העדכון יוצג ללקוח בפרויקט.</li><li>אחוז ההתקדמות המאושר יישמר כצילום מצב.</li><li>תישלח התראה ותיווצר רשומת יומן.</li></ol></div><button type="button" className="admin-button" data-variant="secondary" onClick={() => setConfirm(null)}>חזרה לעריכה</button><button type="submit" className="admin-button" disabled={publishPending}>כן, לפרסם ללקוח</button></form>
      </Dialog>

      <Dialog open={confirm === "tasks"} onClose={() => setConfirm(null)} title="לאשר את שינויי המשימות?" description={`${proposalCount} הצעות ישנו את מצבי המשימות בפרויקט ${props.projectName} ויחשבו מחדש את אחוז ההתקדמות.`}>
        <form action={acceptAction} className="build-update-confirm-form" onSubmit={() => setConfirm(null)}><input type="hidden" name="projectId" value={props.projectId} /><input type="hidden" name="idempotencyKey" value={props.acceptIdempotencyKey} /><input type="hidden" name="states" value={JSON.stringify(privateContent.proposedTaskStates)} /><div className="build-update-confirm-outcomes"><strong>שלוש התוצאות</strong><ol><li>מצבי המשימות המוצעות יעודכנו.</li><li>אחוז הפרויקט יחושב ממשקלי תוכנית המסירה.</li><li>הפעולה תירשם ביומן עם מפתח אידמפוטנטיות.</li></ol></div><button type="button" className="admin-button" data-variant="secondary" onClick={() => setConfirm(null)}>ביטול</button><button type="submit" className="admin-button" disabled={acceptPending}>אישור השינויים</button></form>
      </Dialog>
    </section>
  );
}

function EmptyBuildPreview() {
  return (
    <article className="build-update-preview build-update-preview-empty" aria-label="תצוגה מקדימה ללקוח">
      <div className="build-update-preview-head">
        <strong>תצוגה מקדימה ללקוח</strong>
        <span>נוצר אוטומטית</span>
      </div>
      <h3>העדכון ייבנה ויעלה כאן לבדיקה</h3>
      <p>לאחר הדבקת הפלט, הכותרת, הסיכום והתמונות יוצגו כאן לפני שמירה או פרסום.</p>
      <div className="build-update-preview-media" aria-hidden="true">
        <div><span>גרירת תמונת &rdquo;לפני&ldquo;</span><small>לפני</small></div>
        <div data-slot="after"><span>גרירת תמונת &rdquo;אחרי&ldquo;</span><small>אחרי</small></div>
      </div>
    </article>
  );
}

function ActionMessage({ state }: { readonly state: typeof initialAdminActionState }) {
  return state.message ? <p className="admin-form-message" data-tone={state.status === "error" ? "attention" : undefined} role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null;
}

function useObjectPreview(file: File | null): string | null {
  const url = useMemo(() => file ? URL.createObjectURL(file) : null, [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url;
}

/*
 * The drop zone from the handoff: a dashed tile that reads as somewhere to put a photo,
 * with the caption underneath. The file input stays a real, focusable `<input type=file>`
 * behind the tile rather than a click-handler on a div, so the keyboard and the file
 * picker both work exactly as the platform intends.
 */
function ImagePicker({ id, label, file, onChange, preview }: { readonly id: "before" | "after"; readonly label: string; readonly file: File | null; readonly onChange: (file: File | null) => void; readonly preview: string | null }) {
  return (
    <div className="build-update-image-picker">
      <div className="build-update-dropzone" data-filled={Boolean(preview) || undefined}>
        {preview ? (
          <Image src={preview} alt={`תצוגה מקדימה — ${label}`} width={480} height={320} unoptimized />
        ) : (
          <span className="build-update-dropzone-hint">גרירת תמונת &rdquo;{label}&ldquo;</span>
        )}
        <input
          id={`${id}Image`}
          name={`${id}Image`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={`תמונת ${label}`}
          onChange={(event) => {
            const input = event.currentTarget;
            const picked = input.files?.[0] ?? null;
            if (!picked) {
              onChange(null);
              return;
            }
            // The form submits the input's own files, so the shrunk copy replaces them there.
            void prepareUploadImage(picked)
              .catch(() => picked)
              .then((prepared) => {
                if (prepared !== picked) {
                  const transfer = new DataTransfer();
                  transfer.items.add(prepared);
                  input.files = transfer.files;
                }
                onChange(prepared);
              });
          }}
        />
      </div>
      <p className="build-update-dropzone-caption">{label}</p>
      {file ? (
        <div className="admin-field">
          <label htmlFor={`${id}Alt`}>תיאור נגיש לתמונה</label>
          <input id={`${id}Alt`} name={`${id}Alt`} required maxLength={200} placeholder={`תיאור תמונת ${label}`} />
          <small>{file.name}</small>
        </div>
      ) : null}
    </div>
  );
}
