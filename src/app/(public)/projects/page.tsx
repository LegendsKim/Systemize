import type { Metadata } from "next";
import Link from "next/link";
import { PortfolioGrid } from "@/features/portfolio/components/PortfolioGrid";
import { pageMetadata } from "@/lib/seo/page-metadata";

const description =
  "פרויקטים של SYSTEMIZE: AthleteTrack, FinQuest, Guesto, SolQ, עוגן, Symbiosa ו-Crisis Instinct — מערכות ומוצרים דיגיטליים שנבנו סביב צורך וחוויה ברורים.";

export const metadata: Metadata = pageMetadata({
  path: "/projects",
  title: "פרויקטים",
  description,
});

export default function ProjectsPage() {
  return (
    <section className="projects-page" aria-labelledby="projects-heading">
      <div className="projects-inner">
        <header className="projects-intro">
          <p className="portfolio-eyebrow" lang="en" dir="ltr">
            SYSTEMIZE PROJECTS
          </p>
          <h1 id="projects-heading">
            הפרויקטים <span className="projects-title-accent">שלנו</span>
          </h1>
          <p className="projects-lead">
            פתרונות אמיתיים לעסקים ולבית: מאוטומציה ועד ניהול פיננסי, תקשורת עם
            לקוחות ועוד. לחצו על פרויקט כדי לראות מה הוא עושה.
          </p>
        </header>

        <PortfolioGrid />

        <section className="projects-cta" aria-labelledby="projects-cta-heading">
          <p className="projects-cta-eyebrow">לא רק להסתכל</p>
          <h2 id="projects-cta-heading">
            יש לכם תהליך שצריך להפוך למערכת?
          </h2>
          <p>
            מתחילים מהעבודה האמיתית בעסק, ומעצבים סביבה כלי שמרגיש כאילו תמיד
            היה צריך להיות שם.
          </p>
          <Link href="/#blueprint" className="projects-cta-link">
            בואו נדבר על הרעיון
            <span aria-hidden="true">←</span>
          </Link>
        </section>
      </div>
    </section>
  );
}
