import {
  serviceContracts,
  serviceContractsPath,
  serviceContractsQuestions,
} from "@/features/offers/service-contracts-content";
import { absoluteUrl } from "@/lib/seo/page-metadata";
import { breadcrumbs, faqPage } from "@/lib/seo/project-structured-data";
import type { JsonLdNode } from "@/lib/seo/structured-data";
import { siteName } from "@/lib/site-config";

/** Reads only what the page renders; no price or rating, because none is published. */
export function serviceContractsStructuredData(): JsonLdNode {
  const pageUrl = absoluteUrl(serviceContractsPath);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        "@id": `${pageUrl}#service`,
        name: serviceContracts.metaTitle,
        description: serviceContracts.description,
        url: pageUrl,
        provider: { "@id": absoluteUrl("/#organization") },
      },
      faqPage(pageUrl, "service-faq", serviceContractsQuestions),
      breadcrumbs([
        { name: siteName, url: absoluteUrl("/") },
        { name: serviceContracts.metaTitle, url: pageUrl },
      ]),
    ],
  };
}
