/**
 * The two ways to work with Systemize: a ready product, or a system built to order.
 *
 * A visitor who runs a nail studio and one who runs a gate-maintenance company need
 * different next steps, and a page that only talks about "a system" serves neither.
 *
 * SolQ's price is deliberately not repeated here. It lives on solq.co.il, and a second
 * copy would eventually disagree with it.
 */

export interface OfferPath {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly audience: string;
  readonly points: readonly string[];
  readonly cta: { readonly label: string; readonly href: string; readonly external: boolean };
}

export const offerPathsHeadings = {
  eyebrow: "איפה מתחילים",
  headline: "מוצר מוכן, או מערכת שנבנית בשבילכם?",
  lead: "לא כל עסק צריך פיתוח. אם יש מוצר מוכן שמתאים לכם, עדיף להתחיל ממנו.",
} as const;

export const offerPaths: readonly OfferPath[] = [
  {
    id: "offer-solq",
    kind: "מוצר מוכן",
    title: "SolQ: הלקוחות קובעים תור לבד",
    audience: "למספרות, ציפורניים, קוסמטיקה, גבות וריסים",
    points: [
      "הלקוח רואה מה פנוי וקובע, בלי הלוך ושוב בהודעות",
      "תזכורת ללקוח לפני התור, ויומן בלי כפל תורים",
      "30 יום ניסיון, בלי כרטיס אשראי",
    ],
    cta: {
      label: "לאתר של SolQ",
      href: "https://www.solq.co.il/?utm_source=systemize&utm_medium=referral&utm_campaign=home_offers",
      external: true,
    },
  },
  {
    id: "offer-custom",
    kind: "מערכת בהתאמה אישית",
    title: "התהליך שלכם, במערכת אחת",
    audience: "לחברות שירות, התקנה ותחזוקה, ולעסקים עם תהליך משלהם",
    points: [
      "חוזי שירות, ביקורים תקופתיים, לקוחות ומסמכים במקום אחד",
      "מתחילים מהתהליך שהכי כואב, לא מפרויקט ענק",
      "היקף ומחיר ברורים לפני שמתחילים לבנות",
    ],
    cta: {
      label: "דוגמה: ניהול חוזי שירות",
      href: "/service-contracts",
      external: false,
    },
  },
];
