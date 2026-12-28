import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  beforeAfter,
  demoContracts,
  serviceContracts,
  serviceContractsPath,
  serviceContractsQuestions,
} from "@/features/offers/service-contracts-content";
import { ProjectQuestions } from "@/features/portfolio/components/ProjectQuestions";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { serviceContractsStructuredData } from "@/lib/seo/service-structured-data";
import { whatsappUrl } from "@/lib/site-config";

export const metadata: Metadata = pageMetadata({
  path: serviceContractsPath,
  title: serviceContracts.metaTitle,
  description: serviceContracts.description,
});

function ContactActions() {
  return (
    <div className="contracts-actions">
      <a
        className="contracts-cta"
        href={whatsappUrl(serviceContracts.whatsappMessage)}
        target="_blank"
        rel="noopener noreferrer"
      >
        לשיחת מיפוי ללא עלות בוואטסאפ
        <span className="sr-only"> (נפתח בלשונית חדשה)</span>
      </a>
      <Link className="offer-link" href="/#blueprint">
        מעדיפים טופס? משאירים פרטים
      </Link>
    </div>
  );
}

export default function ServiceContractsPage() {
  return (
    <div className="contracts-page">
      <JsonLd id="structured-data-service" data={serviceContractsStructuredData()} />

      <div className="contracts-hero">
        <header>
          <p className="offers-eyebrow">{serviceContracts.eyebrow}</p>
          <h1>{serviceContracts.headline}</h1>
          <p className="offers-lead">{serviceContracts.lead}</p>
          <ContactActions />
        </header>

        <section className="contracts-demo" aria-labelledby="contracts-demo-heading">
          <div className="contracts-demo-title">
            <h2 id="contracts-demo-heading">מה דורש טיפול השבוע</h2>
            <span lang="en" dir="ltr">
              DEMO
            </span>
          </div>
          <ul>
            {demoContracts.map((row) => (
              <li key={row.customer} data-urgent={row.urgent}>
                <strong>{row.customer}</strong>
                <span>{row.service}</span>
                <span className="contracts-status">{row.status}</span>
              </li>
            ))}
          </ul>
          <p>המחשה עם נתונים לדוגמה, לא מערכת של לקוח.</p>
        </section>
      </div>

      <section className="contracts-compare" aria-labelledby="contracts-compare-heading">
        <h2 id="contracts-compare-heading">מה משתנה ביום־יום</h2>
        <ul>
          {beforeAfter.map((row) => (
            <li key={row.id}>
              <h3>{row.title}</h3>
              <p>
                <b>היום:</b> {row.before}
              </p>
              <p className="contracts-after">
                <b>עם מערכת:</b> {row.after}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <ProjectQuestions
        id="service-faq"
        heading="שאלות לפני שמתחילים"
        questions={serviceContractsQuestions}
      />

      <ContactActions />
    </div>
  );
}
