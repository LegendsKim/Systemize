import {
  portfolioProjects,
  type PortfolioProject,
} from "@/features/portfolio/portfolio-content";
import {
  projectAnswers,
  projectsIndexQuestions,
  type ProjectQuestion,
} from "@/features/portfolio/project-answers";
import { absoluteUrl } from "@/lib/seo/page-metadata";
import { siteName } from "@/lib/site-config";
import type { JsonLdNode } from "@/lib/seo/structured-data";

/**
 * Structured data for /projects and /projects/[slug].
 *
 * Same rule as the home graph: no strings of its own. Names, descriptions and answers are
 * read from `portfolio-content.ts` and `project-answers.ts`, which also render the visible
 * page. Deliberately absent: `offers`, `aggregateRating` and `review`. No price or rating
 * is published anywhere on the site, so a schema value would be an unverified claim.
 */

const organizationId = () => absoluteUrl("/#organization");

export function faqPage(pageUrl: string, anchor: string, questions: readonly ProjectQuestion[]): JsonLdNode {
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#${anchor}`,
    inLanguage: "he",
    mainEntity: questions.map((entry) => ({
      "@type": "Question",
      "@id": `${pageUrl}#${anchor}-${entry.id}`,
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

export function breadcrumbs(trail: readonly { name: string; url: string }[]): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: step.url,
    })),
  };
}

const projectsUrl = () => absoluteUrl("/projects");
const projectUrl = (project: PortfolioProject) => absoluteUrl(`/projects/${project.slug}`);

function application(project: PortfolioProject): JsonLdNode {
  const pageUrl = projectUrl(project);

  return {
    "@type": "SoftwareApplication",
    "@id": `${pageUrl}#application`,
    name: project.name,
    description: project.description,
    applicationCategory: projectAnswers[project.slug].applicationCategory,
    inLanguage: "he",
    image: absoluteUrl(project.image),
    featureList: project.capabilities,
    mainEntityOfPage: pageUrl,
    ...(project.live ? { url: project.live.url } : {}),
    creator: { "@id": organizationId() },
  };
}

export function projectStructuredData(project: PortfolioProject): JsonLdNode {
  const pageUrl = projectUrl(project);

  return {
    "@context": "https://schema.org",
    "@graph": [
      application(project),
      faqPage(pageUrl, "project-faq", projectAnswers[project.slug].questions),
      breadcrumbs([
        { name: siteName, url: absoluteUrl("/") },
        { name: "פרויקטים", url: projectsUrl() },
        { name: project.name, url: pageUrl },
      ]),
    ],
  };
}

export function projectsIndexStructuredData(): JsonLdNode {
  const pageUrl = projectsUrl();

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#projects`,
        // Page order: the featured project first, then the grid.
        itemListElement: [
          ...portfolioProjects.filter((project) => project.featured),
          ...portfolioProjects.filter((project) => !project.featured),
        ].map((project, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: project.name,
          url: projectUrl(project),
        })),
      },
      faqPage(pageUrl, "projects-faq", projectsIndexQuestions),
      breadcrumbs([
        { name: siteName, url: absoluteUrl("/") },
        { name: "פרויקטים", url: pageUrl },
      ]),
    ],
  };
}
