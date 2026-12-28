import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { ProjectDetail } from "@/features/portfolio/components/ProjectDetail";
import {
  getProject,
  projectSlugs,
  type ProjectSlug,
} from "@/features/portfolio/portfolio-content";
import { projectAnswers } from "@/features/portfolio/project-answers";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { projectStructuredData } from "@/lib/seo/project-structured-data";

interface ProjectPageProps {
  readonly params: Promise<{ slug: ProjectSlug }>;
}

export function generateStaticParams() {
  return projectSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = getProject(slug);

  if (!project) {
    return pageMetadata({
      path: `/projects/${slug}`,
      title: "הפרויקט לא נמצא",
      description: "הפרויקט המבוקש אינו קיים.",
      indexable: false,
    });
  }

  return pageMetadata({
    path: `/projects/${project.slug}`,
    title: `${project.name}: ${projectAnswers[project.slug].topic}`,
    description: project.description,
  });
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const project = getProject(slug);

  if (!project) {
    notFound();
  }

  return (
    <>
      <JsonLd
        id="structured-data-project"
        data={projectStructuredData(project)}
      />
      <ProjectDetail project={project} />
    </>
  );
}

export const dynamicParams = false;
