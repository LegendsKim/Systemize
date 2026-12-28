import Link from "next/link";
import { offerPaths, offerPathsHeadings, type OfferPath } from "../offers-content";

function OfferLink({ cta }: { readonly cta: OfferPath["cta"] }) {
  if (cta.external) {
    return (
      <a className="offer-link" href={cta.href} target="_blank" rel="noopener">
        {cta.label}
        <span className="sr-only"> (נפתח בלשונית חדשה)</span>
      </a>
    );
  }

  return (
    <Link className="offer-link" href={cta.href}>
      {cta.label}
    </Link>
  );
}

/** Splits visitors between the ready product and custom work. A Server Component. */
export function OfferPaths() {
  return (
    <section id="offers" className="offers-section" aria-labelledby="offers-heading">
      <div className="offers-inner">
        <header>
          <p className="offers-eyebrow">{offerPathsHeadings.eyebrow}</p>
          <h2 id="offers-heading">{offerPathsHeadings.headline}</h2>
          <p className="offers-lead">{offerPathsHeadings.lead}</p>
        </header>

        <ul className="offers-grid">
          {offerPaths.map((offer) => (
            <li key={offer.id} id={offer.id} className="offer-card">
              <p className="offer-kind">{offer.kind}</p>
              <h3>{offer.title}</h3>
              <p className="offer-audience">{offer.audience}</p>
              <ul className="offer-points">
                {offer.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <OfferLink cta={offer.cta} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
