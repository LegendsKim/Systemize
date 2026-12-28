import { Fragment, type CSSProperties } from "react";
import { getImageProps } from "next/image";
import { landscapePlate, portraitCrop } from "../hero-geometry";
import { HeroMilestones } from "./HeroMilestones";
import { HeroTrail } from "./HeroTrail";

/**
 * Hero section.
 *
 * Two compositions from one set of markup:
 *
 *   landscape, the topographic plate fills the open right, with the trail and its
 *               milestones plotted on the artwork and the copy beside it on the left
 *   portrait , the copy first, then a window onto the same plate with the same trail and
 *               milestones, then the call to action
 *
 * Crucially the headline, the artwork and the milestone links are written once and
 * restyled, not duplicated per orientation. Rendering both compositions would put two
 * `<h1>`s and two sets of the same controls in the document.
 *
 * Document order is the portrait reading order (copy, milestones, action), so keyboard
 * focus follows what a phone shows. On landscape the artwork and the milestones are
 * positioned out of flow against the section, so the order costs that layout nothing.
 *
 * A Server Component: every animation here is CSS, so the first server and client render
 * are identical. Only the milestone dialog is client code.
 */

const HEADLINE = [
  "לא",
  "מתאימים",
  "את",
  "העסק",
  "למערכת.",
  "בונים",
  "את",
  "המערכת",
  "סביב",
  "העסק.",
];

/**
 * The condition under which the plate is shown. It must stay in step with the matching
 * query in `hero.css`, so the image and the stage geometry appear together.
 *
 * Orientation is part of it deliberately. A 768px-wide portrait tablet satisfies a
 * width-only query, but this artwork is a wide panorama, on a tall screen it would be
 * reduced to a sliver stranded in the middle of the section.
 */
const PLATE_MEDIA = "(min-width: 768px) and (min-aspect-ratio: 1/1)";

/**
 * Every other viewport shows the plate cropped below the copy. It must stay in step with
 * the portrait query in `hero.css`. Short landscape phones match `PLATE_MEDIA` first, as
 * they always have, and the stylesheet hides the artwork there.
 */
const PORTRAIT_PLATE_MEDIA = "(max-width: 767.98px), (max-aspect-ratio: 1/1)";

/**
 * Rendered width of the plate in the portrait window: the window spans the viewport and
 * the plate is wider than its crop. Capped because a portrait tablet's copy column, and
 * so the window, stops growing.
 */
const PORTRAIT_PLATE_SIZES = `min(${Math.ceil((landscapePlate.width / portraitCrop.width) * 100)}vw, 840px)`;

/**
 * Must be one of the values allowed by `images.qualities` in `next.config.ts`; Next.js
 * silently falls back to the default otherwise. The plate is a smooth render whose broad
 * gradients band visibly at the default quality.
 */
const PLATE_QUALITY = 90;

/**
 * A 1x1 transparent GIF.
 *
 * This is the `<img>` fallback inside the `<picture>`. Every viewport matches one of the
 * two `<source>`s, so it is never shown; it exists because a `<picture>` requires one.
 */
const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function plateSrcSet(sizes: string): string | undefined {
  return getImageProps({
    alt: "",
    sizes,
    src: "/hero/hero-landscape.webp",
    width: landscapePlate.width,
    height: landscapePlate.height,
    quality: PLATE_QUALITY,
  }).props.srcSet;
}

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      {/* Portrait only: ambient rings, drifting behind the copy. */}
      <div className="hero-rings" aria-hidden="true">
        <span className="hero-ring hero-ring--1" />
        <span className="hero-ring hero-ring--2" />
        <span className="hero-ring hero-ring--3" />
      </div>

      <div className="hero-content">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            <span className="hero-eyebrow-rule" aria-hidden="true" />
            מערכות ניהול ואוטומציות לעסקים קטנים
          </p>

          <h1 id="hero-heading" className="hero-heading">
            {HEADLINE.map((word, index) => (
              <Fragment key={`${index}-${word}`}>
                {/* Real text spaces: CSS gaps alone leave the heading as one run-on word for crawlers and screen readers. */}
                {index > 0 && " "}
                <span
                  className={`hero-word${index >= 8 ? " hero-word--accent" : ""}${
                    index === 8 ? " hero-word--mark" : ""
                  }`}
                  style={
                    {
                      "--hero-word-delay": `${0.26 + index * 0.055}s`,
                    } as CSSProperties
                  }
                >
                  {word}
                </span>
              </Fragment>
            ))}
          </h1>

          <p className="hero-lead">
            <span className="hero-lead-question">
              הלקוחות בוואטסאפ, המעקב באקסל והשאר בזיכרון? מרכזים הכול במקום אחד.
            </span>
            <span className="hero-lead-invitation">
              מהשיחה הראשונה ועד ההטמעה, אתם רואים בדיוק מה קורה ומה השלב הבא.
            </span>
          </p>

          <HeroMilestones>
            {/* Decorative layer. `dir="ltr"` because the artwork is a picture, not text:
                its coordinates are measured from the image's left edge in either page
                direction. */}
            <div
              className="hero-stage hero-stage--art"
              dir="ltr"
              aria-hidden="true"
            >
              <picture>
                <source media={PLATE_MEDIA} srcSet={plateSrcSet("100vw")} />
                <source
                  media={PORTRAIT_PLATE_MEDIA}
                  srcSet={plateSrcSet(PORTRAIT_PLATE_SIZES)}
                  sizes={PORTRAIT_PLATE_SIZES}
                />
                {/* A raw <img> is required here: art direction via getImageProps. See the
                    recorded exception in AGENTS.client.md §3. */}
                <img
                  className="hero-plate"
                  src={TRANSPARENT_PIXEL}
                  alt=""
                  fetchPriority="high"
                  decoding="async"
                />
              </picture>
              <HeroTrail />
            </div>
          </HeroMilestones>

          <div className="hero-actions">
            <a href="#blueprint" className="hero-cta">
              לשיחת מיפוי ללא עלות
              <svg
                className="hero-cta-arrow"
                viewBox="0 0 16 16"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M10 3 5 8l5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>

          <a
            href="#process"
            className="hero-scroll-cue"
            aria-label="גללו לתהליך העבודה"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="m6 7 6 6 6-6M6 12l6 6 6-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
