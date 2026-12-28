import type { ProjectQuestion } from "@/features/portfolio/project-answers";

/**
 * Landing page for companies that sell annual service contracts: electric gates, air
 * conditioning, security systems.
 *
 * No customer of this kind exists yet, so the page says what would be built and never
 * implies it was already delivered. The sample board is invented and labelled DEMO.
 */

export const serviceContractsPath = "/service-contracts";

export const serviceContracts = {
  metaTitle: "ניהול חוזי שירות וביקורים תקופתיים",
  description:
    "מערכת בהתאמה אישית לחברות שערים, מיזוג ומיגון שמוכרות חוזי שירות: מתי החוזה מתחדש, איזה ביקור תקופתי עוד לא תואם ומה הובטח לכל לקוח.",
  eyebrow: "לחברות שערים, מיזוג, מיגון ותחזוקה",
  headline: "ניהול חוזי שירות וביקורים תקופתיים, בלי לסמוך על הזיכרון",
  lead: "מכרתם חוזה שנתי עם ביקורי תחזוקה. מי זוכר מתי הוא מתחדש, ואיזה ביקור עוד לא תואם? המערכת מראה את זה לפני שהלקוח שואל.",
  whatsappMessage: "היי, הגעתי מהעמוד על חוזי שירות ואשמח לשיחת מיפוי",
} as const;

export interface ContractRow {
  readonly customer: string;
  readonly service: string;
  readonly status: string;
  readonly urgent: boolean;
}

export const demoContracts: readonly ContractRow[] = [
  { customer: "ועד בית לדוגמה", service: "שער חניה, 2 ביקורים בשנה", status: "החוזה מתחדש בעוד 21 יום", urgent: true },
  { customer: "משרד לדוגמה", service: "מיזוג מרכזי, ביקור רבעוני", status: "ביקור רבעוני עוד לא תואם", urgent: true },
  { customer: "מחסן לדוגמה", service: "מצלמות ואזעקה, ביקור שנתי", status: "הביקור תואם", urgent: false },
];

export const beforeAfter = [
  {
    id: "renewal",
    title: "חידוש חוזה",
    before: "מגלים שהחוזה נגמר כשהלקוח מתקשר עם תקלה.",
    after: "רשימת החוזים שמתחדשים בקרוב מופיעה מראש, עם אחראי לכל אחד.",
  },
  {
    id: "visit",
    title: "ביקור תקופתי",
    before: "הביקור רשום ביומן של מישהו, או לא רשום בכלל.",
    after: "כל חוזה יוצר את הביקורים שלו, ומה שלא תואם נשאר מסומן.",
  },
  {
    id: "promise",
    title: "מה כלול",
    before: "הטכנאי מתקשר למשרד לשאול אם החלק באחריות.",
    after: "תנאי החוזה וההיסטוריה של הלקוח פתוחים אצלו בטלפון.",
  },
] as const;

export const serviceContractsQuestions: readonly ProjectQuestion[] = [
  {
    id: "off-the-shelf",
    question: "למה לא לקחת תוכנה מוכנה לניהול טכנאים?",
    answer:
      "אם אתם צריכים בעיקר לפתוח קריאות ולשבץ טכנאים, תוכנה מוכנה כנראה תספיק ותעלה פחות, ונגיד לכם את זה בשיחה. מערכת בהתאמה מתאימה כשהחוזים, הביקורים או התמחור שלכם עובדים אחרת ממה שהתוכנה מאפשרת.",
  },
  {
    id: "replace",
    question: "צריך להחליף את כל מה שעובד היום?",
    answer:
      "לא. מתחילים מתהליך אחד, למשל חידושי חוזים, ומייבאים את הרשימה הקיימת מאקסל. כלים שעובדים לכם טוב נשארים.",
  },
  {
    id: "first-call",
    question: "מה קורה בשיחת המיפוי?",
    answer:
      "עוברים יחד על הדרך שבה חוזה מנוהל אצלכם היום, מהמכירה ועד החידוש, ומסמנים איפה דברים נופלים. השיחה ללא עלות, ובסופה תדעו אם יש טעם לבנות מערכת או שעדיף כלי קיים.",
  },
];
