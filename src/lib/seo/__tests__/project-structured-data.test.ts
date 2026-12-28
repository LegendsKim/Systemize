import { createElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectQuestions } from "@/features/portfolio/components/ProjectQuestions";
import {
  getProject,
  portfolioProjects,
  projectSlugs,
} from "@/features/portfolio/portfolio-content";
import {
  projectAnswers,
  projectsIndexQuestions,
  type ProjectQuestion,
} from "@/features/portfolio/project-answers";
import { absoluteUrl } from "@/lib/seo/page-metadata";
import {
  projectStructuredData,
  projectsIndexStructuredData,
} from "@/lib/seo/project-structured-data";
import type { JsonLdNode } from "@/lib/seo/structured-data";

function node(graph: JsonLdNode, type: string): Record<string, unknown> {
  const entries = graph["@graph"] as readonly Record<string, unknown>[];
  const found = entries.find((entry) => entry["@type"] === type);
  if (found === undefined) throw new Error(`No ${type} node in the graph`);
  return found;
}

function expectFaq(
  graph: JsonLdNode,
  pageUrl: string,
  anchor: string,
  questions: readonly ProjectQuestion[],
) {
  const { container } = render(
    createElement(ProjectQuestions, { id: anchor, heading: "FAQ", questions }),
  );
  const disclosureIds = Array.from(container.querySelectorAll("details"), ({ id }) => id);
  expect(disclosureIds).toEqual(questions.map(({ id }) => `${anchor}-${id}`));

  expect(node(graph, "FAQPage")).toMatchObject({
    "@id": `${pageUrl}#${anchor}`,
    mainEntity: questions.map(({ question, answer }, index) => ({
      "@type": "Question",
      "@id": `${pageUrl}#${disclosureIds[index]}`,
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  });
}

function expectBreadcrumbs(graph: JsonLdNode, urls: readonly string[]) {
  expect(node(graph, "BreadcrumbList").itemListElement).toMatchObject(
    urls.map((url, index) => ({ "@type": "ListItem", position: index + 1, item: url })),
  );
}

describe.each(projectSlugs)("%s structured data", (slug) => {
  const project = getProject(slug);
  if (project === undefined) throw new Error(`No portfolio project for ${slug}`);
  const { topic, questions } = projectAnswers[slug];
  const graph = projectStructuredData(project);
  const pageUrl = absoluteUrl(`/projects/${slug}`);

  it("has a topic and at least three distinct questions with a named first answer", () => {
    expect(topic.trim()).not.toBe("");
    expect(questions.length).toBeGreaterThanOrEqual(3);
    expect(new Set(questions.map(({ id }) => id)).size).toBe(questions.length);
    expect(questions[0]?.answer).toContain(project.name);
  });

  it("publishes the FAQ verbatim and in order at the disclosure anchors", () => {
    expectFaq(graph, pageUrl, "project-faq", questions);
  });

  it("describes the application using only the published identity and live link", () => {
    const application = node(graph, "SoftwareApplication");

    expect(application.name).toBe(project.name);
    expect(application.description).toBe(project.description);
    if (project.live) {
      expect(application).toHaveProperty("url", project.live.url);
    } else {
      expect(application).not.toHaveProperty("url");
    }
    for (const property of ["offers", "aggregateRating", "review"]) {
      expect(application).not.toHaveProperty(property);
    }
  });

  it("ends its sequential breadcrumb trail at the project URL", () => {
    expectBreadcrumbs(graph, [absoluteUrl("/"), absoluteUrl("/projects"), pageUrl]);
  });

  it("declares the schema.org context and survives a JSON round trip", () => {
    expect(graph["@context"]).toBe("https://schema.org");
    expect(JSON.parse(JSON.stringify(graph))).toEqual(graph);
  });
});

describe("projects index structured data", () => {
  const graph = projectsIndexStructuredData();
  const pageUrl = absoluteUrl("/projects");

  it("lists each project once, with the featured project first", () => {
    const featured = portfolioProjects.find((project) => project.featured);
    if (featured === undefined) throw new Error("No featured portfolio project");
    const projects = [featured, ...portfolioProjects.filter((project) => !project.featured)];

    expect(projects.map(({ slug }) => slug).sort()).toEqual([...projectSlugs].sort());
    expect(node(graph, "ItemList").itemListElement).toMatchObject(
      projects.map((project, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: project.name,
        url: absoluteUrl(`/projects/${project.slug}`),
      })),
    );
  });

  it("publishes the index FAQ verbatim, including every project name in the overview", () => {
    expectFaq(graph, pageUrl, "projects-faq", projectsIndexQuestions);

    const overview = projectsIndexQuestions.find(({ id }) => id === "which-projects");
    for (const { name } of portfolioProjects) {
      expect(overview?.answer).toContain(name);
    }
  });

  it("ends its sequential breadcrumb trail at the index URL", () => {
    expectBreadcrumbs(graph, [absoluteUrl("/"), pageUrl]);
  });

  it("declares the schema.org context and survives a JSON round trip", () => {
    expect(graph["@context"]).toBe("https://schema.org");
    expect(JSON.parse(JSON.stringify(graph))).toEqual(graph);
  });
});
