import Image from "next/image";
import Link from "next/link";
import {
  portfolioProjects,
  projectCategories,
  type PortfolioProject,
  type ProjectCategory,
} from "../portfolio-content";
import { ProjectIcon } from "./ProjectIcon";

const categoryLabel = Object.fromEntries(
  projectCategories.map((category) => [category.id, category.label])
) as Record<ProjectCategory, string>;

const featuredProject = portfolioProjects.find((project) => project.featured);
const gridProjects = portfolioProjects.filter((project) => !project.featured);

/**
 * A Server Component. The category filter is a native radio group; CSS hides the cards
 * that do not match the checked radio, so no client-side JavaScript is needed.
 */
export function PortfolioGrid() {
  return (
    <div className="showcase">
      <fieldset className="showcase-filters">
        <legend className="sr-only">סינון פרויקטים לפי תחום</legend>
        <label className="showcase-filter">
          <input
            type="radio"
            name="project-filter"
            value="all"
            defaultChecked
            className="showcase-filter-input"
          />
          <span>הכל</span>
        </label>
        {projectCategories.map((category) => (
          <label key={category.id} className="showcase-filter">
            <input
              type="radio"
              name="project-filter"
              value={category.id}
              className="showcase-filter-input"
            />
            <span>{category.label}</span>
          </label>
        ))}
      </fieldset>

      {featuredProject ? <FeaturedProject project={featuredProject} /> : null}

      <ul className="showcase-grid" aria-label="רשימת פרויקטים">
        {gridProjects.map((project) => (
          <li
            key={project.slug}
            className={`showcase-card showcase-accent-${project.slug}`}
            data-category={project.category}
          >
            <Link
              href={`/projects/${project.slug}`}
              className="showcase-card-link"
              aria-labelledby={`${project.slug}-title`}
            >
              <span className="showcase-card-media">
                <Image
                  src={project.cover}
                  alt=""
                  width={1600}
                  height={1000}
                  sizes="(max-width: 40rem) 100vw, (max-width: 64rem) 50vw, 33vw"
                  className="showcase-card-image"
                />
                <span className="showcase-pill">{categoryLabel[project.category]}</span>
              </span>
              <span className="showcase-card-icon">
                <ProjectIcon name={project.icon} />
              </span>
              <span className="showcase-card-body">
                <span id={`${project.slug}-title`} className="showcase-card-title">
                  {project.name}
                </span>
                <span className="showcase-card-summary">{project.cardSummary}</span>
                <span className="showcase-card-action">
                  לפרויקט
                  <span aria-hidden="true">←</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FeaturedProject({ project }: { readonly project: PortfolioProject }) {
  return (
    <article
      className={`showcase-featured showcase-accent-${project.slug}`}
      data-category={project.category}
      aria-labelledby={`${project.slug}-title`}
    >
      <div className="showcase-featured-copy">
        <p className="showcase-featured-badge">
          <span aria-hidden="true">★</span>
          הפרויקט המוביל
        </p>
        <h2 className="showcase-featured-title">
          <span className="showcase-featured-icon">
            <ProjectIcon name={project.icon} />
          </span>
          <span id={`${project.slug}-title`}>{project.name}</span>
        </h2>
        {project.tagline ? (
          <p className="showcase-featured-tagline">{project.tagline}</p>
        ) : null}
        <p className="showcase-featured-summary">{project.cardSummary}</p>
        {project.highlights ? (
          <ul className="showcase-featured-highlights">
            {project.highlights.map((highlight) => (
              <li key={highlight}>{highlight}</li>
            ))}
          </ul>
        ) : null}
        <div className="showcase-featured-actions">
          <Link href={`/projects/${project.slug}`} className="showcase-featured-primary">
            לפרטים על {project.name}
            <span aria-hidden="true">←</span>
          </Link>
          {project.live ? (
            <a
              href={project.live.url}
              className="showcase-featured-secondary"
              target="_blank"
              rel="noreferrer"
            >
              לאתר {project.name}
              <span aria-hidden="true">{"↗︎"}</span>
            </a>
          ) : null}
        </div>
      </div>
      <div className="showcase-featured-media">
        <Image
          src={project.cover}
          alt=""
          width={1600}
          height={1000}
          sizes="(max-width: 56rem) 100vw, 55vw"
          className="showcase-featured-image"
          priority
        />
      </div>
    </article>
  );
}
