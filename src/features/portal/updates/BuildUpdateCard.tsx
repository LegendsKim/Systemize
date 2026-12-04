import { formatPortalDateTime } from "@/features/portal/workflow/format";
import type { BuildUpdateRecord } from "./types";
import { UpdateImageGallery } from "./UpdateImageGallery";

const categoryLabels: Record<BuildUpdateRecord["category"], string> = {
  progress: "התקדמות",
  milestone: "אבן דרך",
  blocker: "חסם",
  scope_change: "שינוי בהיקף",
  handoff: "מסירה",
};

export function BuildUpdateCard({ update, compact = false }: {
  readonly update: BuildUpdateRecord;
  readonly compact?: boolean;
}) {
  return (
    <article className="build-update-card" data-compact={compact || undefined}>
      <div className="build-update-card-meta">
        <span dir="ltr">UPDATE {String(update.sequence).padStart(2, "0")}</span>
        <span>{categoryLabels[update.category]}</span>
        {update.publishedAt ? <time dateTime={update.publishedAt}>{formatPortalDateTime(update.publishedAt)}</time> : null}
      </div>
      <h2>{update.content.title}</h2>
      {!compact ? <p>{update.content.summary}</p> : null}
      {!compact && update.content.completed.length ? (
        <ul>{update.content.completed.map((item) => <li key={item}>{item}</li>)}</ul>
      ) : null}
      {!compact && update.content.impact ? (
        <div className="build-update-impact"><strong>מה זה נותן לך</strong><p>{update.content.impact}</p></div>
      ) : null}
      <UpdateImageGallery images={update.images} />
      {!compact && update.content.changesFromPlan ? (
        <div className="build-update-impact"><strong>מה השתנה מהתכנון</strong><p>{update.content.changesFromPlan}</p></div>
      ) : null}
      {!compact && update.content.nextSteps.length ? (
        <div className="build-update-next"><strong>מה הלאה</strong><ul>{update.content.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul></div>
      ) : null}
      {update.clientActionRequired ? <p className="build-update-action-required" role="status">נדרשת פעולה מצדך בעדכון הזה</p> : null}
      {update.progressPercent !== null ? (
        <div className="build-update-progress"><span>התקדמות מאושרת בעת הפרסום</span><strong dir="ltr">{update.progressPercent}%</strong></div>
      ) : null}
      {update.content.tags.length ? <div className="build-update-tags">{update.content.tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
    </article>
  );
}
