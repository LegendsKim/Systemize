import type { ProjectSlug } from "./portfolio-content";

/**
 * Answer-first copy for the projects area.
 *
 * Each answer is written to stand on its own: it names the project and answers the
 * question in its first sentence, so a search result, an answer box or an AI assistant can
 * quote it without the surrounding page. The same strings render on the page and in the
 * `FAQPage` JSON-LD, so the two cannot diverge (AGENTS.md §9).
 *
 * Every fact here restates something already shown in `portfolio-content.ts`. Nothing may
 * add a metric, a client name, a price or a claim the project page does not make.
 */

export interface ProjectQuestion {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

/** schema.org `applicationCategory` values; the vocabulary is schema.org's, not ours. */
type ApplicationCategory =
  | "BusinessApplication"
  | "FinanceApplication"
  | "GameApplication"
  | "LifestyleApplication"
  | "SportsApplication";

export interface ProjectAnswers {
  /** What the project is, in a few words; completes the page title after the name. */
  readonly topic: string;
  readonly applicationCategory: ApplicationCategory;
  readonly questions: readonly ProjectQuestion[];
}

export const projectAnswers: Readonly<Record<ProjectSlug, ProjectAnswers>> = {
  athletetrack: {
    topic: "מערכת ביצועים לספורטאי ג׳ודו ומאמנים",
    applicationCategory: "SportsApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה AthleteTrack?",
        answer:
          "AthleteTrack היא מערכת ביצועים לספורטאי ג׳ודו ולמאמנים שלהם, שנבנתה עבור לקוח מעולם הספורט התחרותי. היא מרכזת אימונים, מוכנות יומית, משקל, התקדמות ותחרויות בתמונה מקצועית אחת.",
      },
      {
        id: "who-for",
        question: "למי AthleteTrack מיועדת?",
        answer:
          "AthleteTrack מיועדת לשני צדדים: ספורטאים, שמעדכנים בשגרה נתונים קצרים על אימון, מוכנות ומשקל, ומאמנים, שמקבלים תמונת מצב מרוכזת של כל ספורטאי לאורך העונה. לכל צד יש מסלול נפרד במערכת.",
      },
      {
        id: "coach-priorities",
        question: "איך AthleteTrack עוזרת למאמן לדעת במה לטפל קודם?",
        answer:
          "הדשבורד של המאמן ב‑AthleteTrack מציף קודם את מה שדורש פעולה, לצד מגמות של עומס, נוכחות והתקדמות. כך המידע לא מתפזר בין שיחות, טפסים וגיליונות, ואפשר לזהות בזמן מה דורש תשומת לב.",
      },
      {
        id: "privacy",
        question: "איך AthleteTrack שומרת על המידע של הספורטאים?",
        answer:
          "ב‑AthleteTrack מידע רגיש נשאר באזור המאובטח של המערכת, והספורטאי והמאמן עובדים במסלולים נפרדים.",
      },
    ],
  },
  finquest: {
    topic: "חינוך פיננסי, מחשבונים וסימולציות",
    applicationCategory: "FinanceApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה FinQuest?",
        answer:
          "FinQuest היא פלטפורמה בעברית לחינוך פיננסי לילדים ולמבוגרים. היא מחברת מסלולי למידה ומאמרים עם מחשבוני משכנתה ופנסיה וסימולציות של תקציב והשקעות, כדי להבין החלטות כספיות לפני שמקבלים אותן.",
      },
      {
        id: "tools",
        question: "אילו כלים יש ב‑FinQuest?",
        answer:
          "ב‑FinQuest יש אקדמיה לילדים ולמבוגרים, מחשבוני משכנתה ופנסיה, סימולציות תקציב והשקעות, שאלון אישי ואזור אישי שמתעדכן לפי המשתמש.",
      },
      {
        id: "personal",
        question: "איך FinQuest מתאימה את התוכן לכל משתמש?",
        answer:
          "FinQuest מחברת את התשובות בשאלון ואת השימוש בכלים לתמונה אישית אחת, ולומדת מה מעניין את המשתמש כדי לכוון אותו לתוכן ולכלי הבאים שמתאימים לשאלה שלו.",
      },
      {
        id: "status",
        question: "האם FinQuest פעילה היום?",
        answer:
          "FinQuest היא גרסת מוצר עובדת, אך אינה מופעלת כיום כשירות פעיל. אפשר לראות אותה באתר ההדגמה.",
      },
    ],
  },
  guesto: {
    topic: "ניהול אורחים ואישורי הגעה לאירועים",
    applicationCategory: "LifestyleApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה Guesto?",
        answer:
          "Guesto היא מערכת לניהול אורחים לאירועים, שמרכזת במקום אחד הזמנה דיגיטלית, רשימת אורחים, שליחה אישית ב‑WhatsApp, אישורי הגעה ותכנון הושבה.",
      },
      {
        id: "events",
        question: "לאילו אירועים Guesto מתאימה?",
        answer:
          "Guesto מתאימה לאירועים עם רשימת אורחים, כמו חתונה, ברית, בר או בת מצווה ומפגש חברים.",
      },
      {
        id: "rsvp",
        question: "איך שולחים הזמנות ומקבלים אישורי הגעה ב‑Guesto?",
        answer:
          "ב‑Guesto מייבאים את רשימת האורחים, וכל אורח מקבל קישור אישי שנשלח דרך WhatsApp. התשובות נכנסות לדשבורד אחד עם מעקב חי, גם כשכמה אנשים מזמינים לאותו אירוע.",
      },
      {
        id: "seating",
        question: "אפשר לתכנן הושבה ב‑Guesto?",
        answer:
          "כן. אחרי שהתשובות מתקבלות, אפשר לתכנן ב‑Guesto את השולחנות ואת הושבת האורחים ולראות את תמונת האירוע במקום אחד.",
      },
      {
        id: "status",
        question: "האם Guesto פעילה היום?",
        answer:
          "Guesto היא גרסת מוצר עובדת, אך אינה מופעלת כיום כשירות פעיל. אפשר לראות אותה באתר ההדגמה.",
      },
    ],
  },
  solq: {
    topic: "ניהול תורים ב‑WhatsApp לעסקי טיפוח",
    applicationCategory: "BusinessApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה SolQ?",
        answer:
          "SolQ היא מערכת לניהול וזימון תורים לעסקי טיפוח. כל עסק מקבל אפליקציה וכתובת ממותגות משלו, יומן בלי כפל תורים וסוכן WhatsApp שעונה ללקוחות וקובע תורים מהמספר של העסק.",
      },
      {
        id: "booking",
        question: "איך לקוחות קובעים תור ב‑SolQ?",
        answer:
          "ב‑SolQ יש ללקוחות שתי דרכים: באפליקציה של העסק, שמותקנת ישר מהדפדפן ומאפשרת לקבוע, להזיז ולבטל תור לבד בכל שעה, או בשיחה עם סוכן ה‑WhatsApp של העסק, שמבין גם הודעות קוליות.",
      },
      {
        id: "approval",
        question: "האם סוכן ה‑WhatsApp של SolQ קובע תור בלי אישור?",
        answer:
          "לא. סוכן ה‑WhatsApp של SolQ מציע רק שעות פנויות מהיומן של העסק, ושום תור לא נקבע בלי אישור מפורש של הלקוח.",
      },
      {
        id: "double-booking",
        question: "איך SolQ מונעת כפל תורים?",
        answer:
          "SolQ מנהלת יומן אחד לעסק, לצוות ולשירותים, עם שריונים וחסימות. גם הסוכן וגם האפליקציה מציעים רק שעות שפנויות ביומן הזה, ולכן אותה שעה לא נקבעת פעמיים.",
      },
      {
        id: "search",
        question: "האם עמוד עסק ב‑SolQ מופיע בגוגל ובעוזרי AI?",
        answer:
          "עמוד העסק ב‑SolQ בנוי כך שמנועי חיפוש ועוזרי AI יכולים לקרוא אותו ולהבין מה העסק מציע ומתי הוא פתוח, עם כפתור לקביעת תור.",
      },
    ],
  },
  "symbiosa-household": {
    topic: "עוזר לניהול הכסף של הבית",
    applicationCategory: "FinanceApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה עוגן?",
        answer:
          "עוגן הוא עוזר שמסדר את הכסף של הבית. הוא אוסף קבלות, רכישות וחשבונות מהקבוצה המשפחתית ומהמיילים, מזהה מנויים, החזרים וכפילויות, ומחבר הכול ללוח משפחתי אחד עם תקציב.",
      },
      {
        id: "sources",
        question: "איך עוגן אוסף את ההוצאות של הבית?",
        answer:
          "בני המשפחה שולחים קבלות לקבוצה המשפחתית ב‑WhatsApp או ב‑Telegram, ועוגן קורא אותן, גם תמונה עם כמה פריטים. במקביל הוא סורק מיילים של רכישות וחשבונות מכמה תיבות דואר, כולל קבצי PDF נעולים.",
      },
      {
        id: "approval",
        question: "האם עוגן רושם הוצאות מהמייל בלי אישור?",
        answer:
          "לא. בעוגן כל רישום שמגיע מהמייל ממתין לאישור המשפחה, והתקציבים שהיועץ מציע בשיחה נכנסים רק אחרי שהמשפחה מאשרת אותם.",
      },
      {
        id: "solq",
        question: "מה הקשר בין עוגן ל‑SolQ?",
        answer:
          "עוגן הוא פרויקט המשך של SolQ. אחרי שב‑SolQ נבנה סוכן שעובד בשביל העסק מתוך WhatsApp, עוגן מביא את אותה גישה לניהול הכסף המשפחתי.",
      },
      {
        id: "status",
        question: "האם עוגן זמין לשימוש?",
        answer: "עוגן נמצא כיום בשימוש פרטי ואינו מוצע כשירות פתוח.",
      },
    ],
  },
  symbiosa: {
    topic: "עוזר אישי בתוך WhatsApp",
    applicationCategory: "LifestyleApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה Symbiosa?",
        answer:
          "Symbiosa הוא עוזר אישי בעברית ובאנגלית שעובד מתוך WhatsApp. הוא רושם משימות ותזכורות, מבין תמונות ומסמכים, עוקב אחרי שיחות שבחרתם ויודע מתי לענות ומתי רק להתריע.",
      },
      {
        id: "abilities",
        question: "מה Symbiosa יודע לעשות?",
        answer:
          "Symbiosa רושם משימות ותזכורות בשפה חופשית, מבין תמונות, קישורים, קובצי PDF ומצגות, לומד משיחות שבחרתם מה צריך לקנות או לסדר, ומתריע מיד על הודעה דחופה.",
      },
      {
        id: "permission",
        question: "האם Symbiosa שולח הודעות בשמי?",
        answer:
          "לא בלי הרשאה. ב‑Symbiosa שום הודעה לא יוצאת בלי הרשאה מפורשת, ולכל איש קשר נקבעת רמת מענה משלו. הבעלים שולט בכל יכולת, והמידע האישי נשאר אצלו.",
      },
      {
        id: "status",
        question: "האם Symbiosa זמין לשימוש?",
        answer:
          "Symbiosa הוא עוזר אישי בשימוש פרטי ובפיתוח פעיל, ואינו מוצע כשירות פתוח.",
      },
    ],
  },
  "crisis-instinct": {
    topic: "משחק הישרדות לדפדפן",
    applicationCategory: "GameApplication",
    questions: [
      {
        id: "what-is",
        question: "מה זה Crisis Instinct?",
        answer:
          "Crisis Instinct הוא משחק הישרדות קולנועי לדפדפן, שמכניס את השחקן לרגעים הראשונים של התפרצות. החלטות מהירות תחת לחץ משנות בו את הדרך ואת התוצאה.",
      },
      {
        id: "gameplay",
        question: "איך משחקים ב‑Crisis Instinct?",
        answer:
          "ב‑Crisis Instinct עוברים סצנות קולנועיות קצרות, בוחרים מסלול בריחה בהחלטות עם מגבלת זמן ועומדים במבחני תגובה מתוזמנים שמשתנים לפי הדרך שנבחרה.",
      },
      {
        id: "ending",
        question: "איך נגמרת ריצה ב‑Crisis Instinct?",
        answer:
          "כל ריצה ב‑Crisis Instinct מסתיימת בפציעות, בכישלון או בהישרדות לפי הפעולות של השחקן, ובסיכום של הריצה.",
      },
      {
        id: "mobile",
        question: "אפשר לשחק ב‑Crisis Instinct בטלפון?",
        answer:
          "כן. Crisis Instinct רץ בדפדפן ומותאם קודם כול למובייל, בלי התקנה.",
      },
    ],
  },
};

/** Questions about the projects area as a whole, shown on /projects. */
export const projectsIndexQuestions: readonly ProjectQuestion[] = [
  {
    id: "which-projects",
    question: "אילו פרויקטים בנתה SYSTEMIZE?",
    answer:
      "SYSTEMIZE בנתה שבעה פרויקטים שמוצגים כאן: SolQ לניהול תורים ב‑WhatsApp לעסקים, AthleteTrack לביצועים של ספורטאי ג׳ודו ומאמנים, FinQuest לחינוך פיננסי, Guesto לניהול אורחים לאירועים, עוגן לניהול הכסף של הבית, Symbiosa כעוזר אישי ב‑WhatsApp, ו‑Crisis Instinct, משחק הישרדות לדפדפן.",
  },
  {
    id: "which-active",
    question: "אילו מהפרויקטים פעילים היום?",
    answer:
      "SolQ הוא מוצר פעיל בפיתוח מתמשך. AthleteTrack נבנתה עבור לקוח. עוגן ו‑Symbiosa נמצאים בשימוש פרטי, Crisis Instinct הוא משחק דפדפן בפיתוח פעיל, ו‑FinQuest ו‑Guesto הן גרסאות מוצר עובדות שאינן מופעלות כיום כשירות פעיל.",
  },
  {
    id: "similar-system",
    question: "אפשר לבנות מערכת דומה לעסק שלי?",
    answer:
      "כן. כל מערכת של SYSTEMIZE נבנית סביב התהליכים והמשתמשים של העסק ולא מתבנית מוכנה. בשיחה ראשונה בודקים מה באמת צריך לחבר, ומשם מתכננים את המערכת.",
  },
];
