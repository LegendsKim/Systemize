import Link from "next/link";
import { notFound } from "next/navigation";
import { BuildUpdateCard } from "@/features/portal/updates/BuildUpdateCard";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listProjectUpdates } from "@/server/repositories/update.repository";

export default async function ProjectUpdatesPage({ params }: { readonly params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: project, error } = await supabase.from("projects").select("id,name,progress_percent").eq("id", projectId).maybeSingle();
  if (error || !project) notFound();
  const updates = (await listProjectUpdates(supabase, projectId)).filter((update) => update.status === "published");

  return (
    <main id="main-content" className="portal-main portal-updates-page">
      <Link href={`/portal/projects/${projectId}`} className="portal-back-link">חזרה לפרויקט</Link>
      <header className="portal-page-heading">
        <p className="portal-eyebrow">הפרויקט · עדכוני בנייה</p>
        <h1>{project.name}</h1>
        <p>כל התקדמות משמעותית נשמרת כאן, יחד עם ההשפעה, השלבים הבאים ותמונות לפני ואחרי.</p>
        <div className="build-update-progress" aria-label={`התקדמות מאושרת ${project.progress_percent} אחוז`}>
          <span>התקדמות מאושרת</span><strong dir="ltr">{project.progress_percent}%</strong>
        </div>
      </header>
      {updates.length > 0 ? (
        <div className="build-update-feed">{updates.map((update) => <BuildUpdateCard key={update.id} update={update} />)}</div>
      ) : (
        <section className="portal-empty-state"><h2>עוד לא פורסמו עדכוני בנייה</h2><p>כשהבנייה תתחיל, העדכון הראשון יופיע כאן. אין צורך לרענן או לחפש אותו בהודעות.</p></section>
      )}
    </main>
  );
}
