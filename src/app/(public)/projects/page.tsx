import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { PortfolioGrid } from "@/features/portfolio/components/PortfolioGrid";
import { ProjectQuestions } from "@/features/portfolio/components/ProjectQuestions";
import { projectsIndexQuestions } from "@/features/portfolio/project-answers";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { projectsIndexStructuredData } from "@/lib/seo/project-structured-data";

const description =
  "שבעה פרויקטים אמיתיים של SYSTEMIZE: SolQ לניהול תורים ב-WhatsApp, AthleteTrack לספורטאים ומאמנים, FinQuest לחינוך פיננסי, Guesto לאירועים, עוגן לכסף של הבית, Symbiosa כעוזר אישי ו-Crisis Instinct, משחק הישרדות.";

export const metadata: Metadata = pageMetadata({
  path: "/projects",
  title: "פרויקטים: מערכות, אוטומציות ומוצרים שבנינו",
  description,
});

export default function ProjectsPage() {
  return (
    <section className="projects-page" aria-labelledby="projects-heading">
      <JsonLd id="structured-data-projects" data={projectsIndexStructuredData()} />
      <div className="projects-inner">
        <header className="projects-intro">
          <p className="portfolio-eyebrow" lang="en" dir="ltr">
            SYSTEMIZE PROJECTS
          </p>
          <h1 id="projects-heading">
            הפרויקטים <span className="projects-title-accent">שלנו</span>
          </h1>
          <p className="projects-lead">
            SYSTEMIZE בונה מערכות ניהול, אוטומציות ומוצרים דיגיטליים לעסקים
            ולבית. כאן מוצגים שבעה פרויקטים אמיתיים, מניהול תורים ב‑WhatsApp ועד
            ניהול הכסף המשפחתי. לחצו על פרויקט כדי לראות איזו בעיה הוא פותר ומה
            הוא יודע לעשות.
          </p>
        </header>

        <PortfolioGrid />

        <ProjectQuestions
          id="projects-faq"
          heading="שאלות נפוצות על הפרויקטים"
          questions={projectsIndexQuestions}
        />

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
