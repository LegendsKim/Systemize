import Image from "next/image";
import Link from "next/link";
import { portfolioProjects } from "../portfolio-content";

/** The featured project leads as a wide card; the rest keep their listed order. */
const orderedProjects = [
  ...portfolioProjects.filter((project) => project.featured),
  ...portfolioProjects.filter((project) => !project.featured),
];

/** A Server Component: the cards are static links with no client-side state. */
export function PortfolioGrid() {
  return (
    <ul className="portfolio-grid" aria-label="רשימת פרויקטים">
      {orderedProjects.map((project, index) => (
        <li
          key={project.slug}
          className={`portfolio-card portfolio-card-${project.slug}${
            project.featured ? " portfolio-card-featured" : ""
          }`}
        >
          <article>
            <Link
              href={`/projects/${project.slug}`}
              className="portfolio-card-link"
              aria-labelledby={`${project.slug}-title`}
            >
              <span className="portfolio-image-frame">
                <Image
                  src={project.image}
                  alt={project.imageAlt}
                  width={1270}
                  height={717}
                  sizes={
                    project.featured
                      ? "(max-width: 48rem) 100vw, 60vw"
                      : "(max-width: 40rem) 100vw, (max-width: 64rem) 50vw, 33vw"
                  }
                  className="portfolio-image"
                />
              </span>

              <span className="portfolio-card-copy">
                <span className="portfolio-card-meta">
                  <span className="portfolio-card-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="portfolio-type-badge">{project.type}</span>
                </span>
                <span id={`${project.slug}-title`} className="portfolio-card-title">
                  {project.name}
                </span>
                <span className="portfolio-card-summary">{project.cardSummary}</span>
                {project.featured ? (
                  <span className="portfolio-card-tags">
                    {project.capabilities.slice(0, 4).map((capability) => (
                      <span key={capability} className="portfolio-card-tag">
                        {capability}
                      </span>
                    ))}
                  </span>
                ) : null}
                <span className="portfolio-card-action">
                  לצפייה בפרויקט
                  <span className="portfolio-card-arrow" aria-hidden="true">
                    ←
                  </span>
                </span>
              </span>
            </Link>
          </article>
        </li>
      ))}
    </ul>
  );
}
