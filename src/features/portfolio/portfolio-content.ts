export const projectSlugs = [
  "athletetrack",
  "finquest",
  "guesto",
  "solq",
  "symbiosa-household",
  "symbiosa",
  "crisis-instinct",
] as const;

export type ProjectSlug = (typeof projectSlugs)[number];

export interface ProjectGalleryImage {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
  readonly width: number;
  readonly height: number;
}

export interface ProjectLiveLink {
  readonly url: string;
  readonly label: string;
}

/** Filter groups on the projects page; every project belongs to exactly one. */
export const projectCategories = [
  { id: "ai", label: "אוטומציה ו‑AI" },
  { id: "finance", label: "ניהול ופיננסים" },
  { id: "customers", label: "תקשורת ולקוחות" },
  { id: "sport-games", label: "ספורט ומשחק" },
] as const;

export type ProjectCategory = (typeof projectCategories)[number]["id"];

export type ProjectIconName =
  | "calendar"
  | "bell"
  | "wallet"
  | "pulse"
  | "siren"
  | "bot"
  | "home";

export interface PortfolioProject {
  readonly slug: ProjectSlug;
  readonly name: string;
  readonly type: "פרויקט אישי" | "פרויקט לקוח";
  readonly category: ProjectCategory;
  readonly icon: ProjectIconName;
  /** Cover art for the projects page; an illustration, not a product capture. */
  readonly cover: string;
  /** Featured project only: a one-line headline and three short highlights. */
  readonly tagline?: string;
  readonly highlights?: readonly string[];
  readonly status: string;
  readonly image: string;
  readonly imageAlt: string;
  /** Caption under the detail-page image; says whether it is a capture or an illustration. */
  readonly imageCaption: string;
  /** Omitted for private projects that have no public address. */
  readonly live?: ProjectLiveLink;
  /** Shown first, as the wide card at the top of the projects page. */
  readonly featured?: boolean;
  /** Further screens shown on the detail page. */
  readonly gallery?: readonly ProjectGalleryImage[];
  readonly cardSummary: string;
  readonly description: string;
  readonly origin: string;
  readonly pain: string;
  readonly solution: string;
  readonly capabilities: readonly string[];
  readonly planning: readonly string[];
}

/**
 * Real projects only. The copy describes visible product capabilities and avoids
 * performance claims, client attribution and unverified metrics.
 */
export const portfolioProjects: readonly PortfolioProject[] = [
  {
    slug: "athletetrack",
    name: "AthleteTrack",
    type: "פרויקט לקוח",
    category: "sport-games",
    icon: "pulse",
    cover: "/projects/covers/athletetrack.webp",
    status: "מערכת שנבנתה עבור לקוח",
    image: "/projects/athletetrack-home.png",
    imageAlt: "דף הבית של AthleteTrack, מערכת ביצועים לספורטאי ג׳ודו",
    imageCaption: "צילום מתוך המערכת",
    live: { url: "https://athletetrack-ten.vercel.app", label: "לצפייה בפרויקט" },
    cardSummary: "מרכז ביצועים שמחבר בין מאמנים, ספורטאים והדרך התחרותית.",
    description:
      "מערכת לספורטאים ולמאמנים שמרכזת אימונים, מוכנות יומית, משקל, התקדמות ותחרויות בתמונה מקצועית אחת.",
    origin:
      "הפרויקט נבנה עבור לקוח מעולם הספורט התחרותי, מתוך צורך להפוך עבודה יומיומית עם ספורטאים צעירים לתהליך מדויק, רציף וברור יותר.",
    pain:
      "מידע חשוב על עומס, נוכחות, תחושה והתקדמות נוטה להתפזר בין שיחות, טפסים וגיליונות. כך קשה למאמן לזהות בזמן מה דורש תשומת לב ולעקוב אחר כל ספורטאי לאורך העונה.",
    solution:
      "AthleteTrack מארגנת את העבודה סביב שני הצדדים: הספורטאי מעדכן נתונים קצרים בשגרה, והמאמן מקבל תמונת מצב מרוכזת שמחברת בין האימון היומי, מגמות והיעדים התחרותיים.",
    capabilities: [
      "עדכון מוכנות ואימון יומי",
      "מעקב משקל והתקדמות",
      "תמונת מאמן וסימנים לתשומת לב",
      "אימונים, תחרויות ודירוגים",
    ],
    planning: [
      "מסלולים נפרדים לספורטאי ולמאמן",
      "מידע רגיש נשאר באזור המאובטח",
      "הדשבורד מציף קודם את מה שדורש פעולה",
    ],
  },
  {
    slug: "finquest",
    name: "FinQuest",
    type: "פרויקט אישי",
    category: "finance",
    icon: "wallet",
    cover: "/projects/covers/finquest-v2.webp",
    status: "גרסת מוצר עובדת · אינה מופעלת כיום כשירות פעיל",
    image: "/projects/finquest-home.png",
    imageAlt: "דף הבית של FinQuest עם כלים לתכנון פיננסי",
    imageCaption: "צילום מתוך המערכת",
    live: { url: "https://www.finquest.co.il", label: "לצפייה באתר ההדגמה" },
    cardSummary: "חינוך פיננסי, סימולטורים וכלים מעשיים למשפחות בישראל.",
    description:
      "פלטפורמה עברית שמנגישה חינוך פיננסי לילדים ולמבוגרים, ומחברת ידע עם מחשבונים וסימולציות להחלטות יומיומיות.",
    origin:
      "פרויקט אישי שנולד מהרצון לשתף ידע פיננסי בצורה קלה יותר ולחבר בין תוכן, מחשבונים ומידע אישי במערכת אחת שמעדכנת את התמונה ומכוונת לצעד הבא.",
    pain:
      "פנסיה, משכנתה, תקציב והשקעות מוצגים לרוב בשפה מורכבת ובמקומות נפרדים. אנשים פוגשים את המידע דווקא ברגע של החלטה גדולה, בלי דרך פשוטה להבין את ההשלכות.",
    solution:
      "FinQuest מרכזת מסלולי למידה, מאמרים, שאלון אישי וסימולטורים שמתרגמים מושגים לתרחישים ברורים. המערכת מחברת את התשובות והכלים לתמונה אישית אחת, ולומדת מה מעניין את המשתמש כדי לכוון אותו לתוכן הבא.",
    capabilities: [
      "אקדמיה לילדים ולמבוגרים",
      "מחשבוני משכנתה ופנסיה",
      "סימולציות תקציב והשקעות",
      "אזור אישי שמתעדכן לפי המשתמש",
    ],
    planning: [
      "ידע וכלים מעשיים תחת מסע אחד",
      "שפה עברית פשוטה לצד הסברים מדורגים",
      "הכוונה לכלי המתאים לפי השאלה של המשתמש",
    ],
  },
  {
    slug: "guesto",
    name: "Guesto",
    type: "פרויקט אישי",
    category: "customers",
    icon: "bell",
    cover: "/projects/covers/guesto-v2.webp",
    status: "גרסת מוצר עובדת · אינה מופעלת כיום כשירות פעיל",
    image: "/projects/guesto-home.png",
    imageAlt: "דף הבית של Guesto עם מערכת לניהול הזמנות ואורחים לאירועים",
    imageCaption: "צילום מתוך המערכת",
    live: { url: "https://guesto-nine.vercel.app", label: "לצפייה באתר ההדגמה" },
    cardSummary: "הזמנות, אורחים ואישורי הגעה לאירועים במקום אחד.",
    description:
      "מערכת לניהול אורחים לאירועים — מחתונה וברית ועד בר או בת מצווה ומפגש חברים — שמלווה את הדרך מההזמנה ועד סיום האירוע.",
    origin:
      "Guesto נולדה מתוך צורך מעשי שחוזר בתכנון אירועים: לרכז את רשימת האורחים, האישורים והפרטים במקום אחד, במקום לנהל אותם בין עשרות שיחות.",
    pain:
      "רשימות אורחים, הודעות WhatsApp ואישורי הגעה מתפזרים בין כמה אנשים ועשרות שיחות. ככל שהאירוע מתקרב, קשה לדעת מי קיבל הזמנה, מי ענה ומה עדיין פתוח.",
    solution:
      "Guesto מחברת יצירת אירוע והזמנה, ניהול רשימת אורחים, שליחה אישית ואישורי הגעה לדשבורד אחד. לאחר קבלת התשובות אפשר לתכנן גם את הושבת האורחים ולראות את תמונת האירוע במקום אחד.",
    capabilities: [
      "יצירת אירוע והזמנה דיגיטלית",
      "ייבוא וניהול רשימת אורחים",
      "שליחה אישית דרך WhatsApp",
      "אישורי הגעה ומעקב חי",
      "תכנון שולחנות והושבת אורחים",
    ],
    planning: [
      "מסלול קצר מפתיחת אירוע לשליחת הזמנה",
      "קישור אישי לכל אורח",
      "תמונה משותפת גם כשכמה אנשים מזמינים",
    ],
  },
  {
    slug: "solq",
    name: "SolQ",
    type: "פרויקט אישי",
    category: "customers",
    icon: "calendar",
    cover: "/projects/covers/solq.webp",
    status: "מוצר פעיל · בפיתוח מתמשך",
    image: "/projects/solq-home.png",
    imageAlt:
      "דף הבית של SolQ: שיחת WhatsApp שבה הסוכן קובע תור ללקוח, לצד רגעים מיום העבודה של העסק",
    imageCaption: "צילום מתוך אתר המערכת",
    live: { url: "https://www.solq.co.il", label: "לצפייה באתר" },
    featured: true,
    tagline: "ניהול תורים חכם ב‑WhatsApp לעסקים",
    highlights: ["קביעת תור בשיחה", "תזכורות ללקוחות", "יומן בלי כפל תורים"],
    gallery: [
      {
        src: "/projects/solq-agent.png",
        alt: "סוכן ה‑WhatsApp של SolQ: מבין הודעות קוליות, שולח קישור לאפליקציה ולא קובע תור בלי אישור",
        caption: "סוכן WhatsApp שקובע תורים מהמספר של העסק",
        width: 1440,
        height: 689,
      },
      {
        src: "/projects/solq-features.png",
        alt: "רשת היכולות של SolQ: יומן בלי כפל תורים, שריון לשיחת טלפון, צוות, ביקורות, תיק עבודות ונגישות",
        caption: "מה כבר בנוי ופועל במערכת",
        width: 1392,
        height: 824,
      },
      {
        src: "/projects/solq-ai-search.png",
        alt: "עוזר AI מציג מספרה שפתוחה מחר בבוקר עם כפתור קביעת תור, מתוך עמוד עסק של SolQ",
        caption: "עמוד עסק שמנועי חיפוש ועוזרי AI מבינים",
        width: 1440,
        height: 822,
      },
    ],
    cardSummary:
      "ניהול תורים, אפליקציה ממותגת לכל עסק וסוכן WhatsApp שקובע תורים בשבילו.",
    description:
      "מערכת לניהול וזימון תורים לעסקי טיפוח: כל עסק מקבל אפליקציה וכתובת משלו, יומן בלי כפל תורים, וסוכן WhatsApp שעונה ללקוחות וקובע תורים גם כשאין מי שיענה.",
    origin:
      "SolQ נולדה מתוך הפער בין הדרך שבה עסקים מקומיים מנהלים את היום בפועל — טלפון, הודעות ויומן — לבין הצורך של לקוחות לקבוע תור במהירות ובכל שעה.",
    pain:
      "בעל העסק באמצע טיפול, והטלפון לא מפסיק: הודעות, שיחות שלא נענו ולקוחות שמחכים לתשובה. קביעת תורים ידנית גוזלת זמן, מייצרת כפל תורים ומפזרת מידע בין שיחות ויומנים.",
    solution:
      "SolQ נותנת לכל עסק אפליקציה עם השם, האייקון והצבעים שלו, שהלקוחות מתקינים ישר מהדפדפן ומשם קובעים, מזיזים ומבטלים תור לבד. סוכן WhatsApp עונה ללקוחות מהמספר של העסק, מציע רק שעות פנויות מהיומן וקובע את התור רק אחרי אישור. העסק מנהל יומן, צוות ושירותים מהטלפון, מהטאבלט או מהמחשב.",
    capabilities: [
      "אפליקציה וכתובת ממותגות לכל עסק",
      "סוכן WhatsApp שקובע, מזיז ומבטל תורים",
      "מבין גם הודעות קוליות",
      "יומן בלי כפל תורים, שריונים וחסימות",
      "הלקוח מזיז ומבטל לבד, 24/7",
      "תזכורות והתראות Push ללקוחות ולצוות",
      "ביקורות, תיק עבודות וסטטיסטיקות",
      "עמוד עסק שקריא לגוגל ולעוזרי AI",
    ],
    planning: [
      "שום תור לא נקבע בלי אישור מפורש",
      "כל עסק מופרד לגמרי: לקוחות, יומן והגדרות",
      "נגישות מובנית בכל עמוד",
      "חוויה מלאה בטלפון, ומסך רחב לניהול בטאבלט ובמחשב",
    ],
  },
  {
    slug: "symbiosa-household",
    name: "עוגן",
    type: "פרויקט אישי",
    category: "finance",
    icon: "home",
    cover: "/projects/covers/symbiosa-household-v2.webp",
    status: "פרויקט המשך של SolQ · בשימוש פרטי",
    image: "/projects/symbiosa-household-home.png",
    imageAlt:
      "המחשה של לוח הבית בעוגן: תקציב חודשי, החזרים, קבלות מהקבוצה המשפחתית וחידושים",
    imageCaption: "המחשה עם נתונים לדוגמה",
    cardSummary:
      "עוזר שמסדר את הכסף של הבית: קבלות, מיילים, מנויים, החזרים ותקציב.",
    description:
      "פרויקט המשך של SolQ: אותו רעיון של עוזר שעובד מתוך השיחות שכבר מתנהלות, הפעם בשביל הבית. העוזר אוסף קבלות, רכישות וחשבונות מכל המקורות, ומחבר אותם לתמונה משפחתית אחת.",
    origin:
      "אחרי שבנינו ב‑SolQ סוכן שעובד בשביל העסק מתוך WhatsApp, עלתה שאלה פשוטה: למה שהבית לא יקבל עוזר כזה? כך נולד פרויקט ההמשך, שמביא את אותה גישה לניהול הכסף המשפחתי.",
    pain:
      "הכסף של הבית מתפזר: קבלות בתמונות, חשבוניות במיילים, מנויים שמתחדשים בשקט והחזרים שאף אחד לא בודק אם הגיעו. בסוף החודש קשה לדעת לאן הלך הכסף ומה עוד פתוח.",
    solution:
      "בני המשפחה שולחים קבלות לקבוצה המשפחתית, והעוזר קורא אותן, גם תמונה עם כמה פריטים. הוא סורק את מיילי הרכישות והחשבונות, כולל קבצי PDF נעולים, מזהה כפילויות, החזרים ומנויים, ומסדר הכול בלוח משפחתי שמותקן בטלפון. יועץ פיננסי בשיחה מציע תקציבים, והמשפחה מאשרת או מחזירה לתיקון.",
    capabilities: [
      "קבלות מהקבוצה המשפחתית ב‑WhatsApp וב‑Telegram",
      "קריאת מיילים כספיים מכמה תיבות דואר",
      "זיהוי כפילויות, החזרים וזיכויים",
      "מעקב החזרת פריטים שנרכשו",
      "חידושים, מנויים ותזכורות לפני חיוב",
      "תקציב משפחתי והוצאות לפי בן משפחה",
      "יועץ פיננסי בשיחה וסיכום שבועי",
      "אזור משכנתה עם פריים ומדד מתעדכנים",
    ],
    planning: [
      "בכסף שואלים, לא מנחשים",
      "כל רישום מהמייל ממתין לאישור המשפחה",
      "כל משפחה מבודדת, והקבצים שלה מוצפנים",
      "התראות שאומרות בדיוק מה קרה",
    ],
  },
  {
    slug: "symbiosa",
    name: "Symbiosa",
    type: "פרויקט אישי",
    category: "ai",
    icon: "bot",
    cover: "/projects/covers/symbiosa.webp",
    status: "עוזר אישי בשימוש פרטי · בפיתוח פעיל",
    image: "/projects/symbiosa-home.png",
    imageAlt:
      "המחשה של Symbiosa: שיחת WhatsApp עם העוזר האישי שרושם תזכורות, מבין הזמנה מצולמת ומתריע על הודעה דחופה",
    imageCaption: "המחשה עם שיחה לדוגמה",
    cardSummary:
      "עוזר אישי שחי בתוך WhatsApp: משימות, תזכורות, תמונות ומסמכים.",
    description:
      "עוזר אישי בעברית ובאנגלית שעובד מתוך WhatsApp: רושם משימות ותזכורות, מבין תמונות ומסמכים, עוקב אחרי שיחות שבחרתם, ויודע מתי לענות ומתי רק להתריע.",
    origin:
      "Symbiosa התחיל מהרצון בעוזר אחד שמכיר את ההקשר של היום־יום, במקום עשר אפליקציות נפרדות. המטרה: לדבר איתו כמו עם אדם, במקום שכבר משתמשים בו כל יום.",
    pain:
      "משימות, הזמנות, תזכורות ושיחות חשובות נבלעות בין עשרות קבוצות והודעות. קל לפספס הודעה דחופה, לשכוח אירוע שהגיע כתמונה, או לענות למישהו בטון הלא נכון.",
    solution:
      "Symbiosa מקבל הוראות בקבוצה פרטית שבה רק אתם והעוזר. הוא רושם משימות ותזכורות, מבין תמונות, קישורים, PDF ומצגות, לומד משיחות שבחרתם לעקוב אחריהן מה צריך לקנות או לסדר, ומחזיק לכל איש קשר רמת מענה משלו. הודעה דחופה מגיעה אליכם מיד, ושיחה אישית נשמרת לכם.",
    capabilities: [
      "משימות ותזכורות בשפה חופשית",
      "מבין תמונות, קישורים, PDF ומצגות",
      "מעקב אחרי שיחות שנבחרו",
      "רמת מענה שונה לכל איש קשר",
      "התראה מיידית על הודעה דחופה",
      "זיכרון שיחה בעברית ובאנגלית",
      "ממשק שמותקן בטלפון",
    ],
    planning: [
      "שום הודעה לא יוצאת בלי הרשאה מפורשת",
      "שליטה מלאה של הבעלים בכל יכולת",
      "המידע האישי נשאר אצל הבעלים",
    ],
  },
  {
    slug: "crisis-instinct",
    name: "Crisis Instinct",
    type: "פרויקט אישי",
    category: "sport-games",
    icon: "siren",
    cover: "/projects/covers/crisis-instinct-v2.webp",
    status: "משחק דפדפן בפיתוח פעיל",
    image: "/projects/crisis-instinct-home.png",
    imageAlt: "דף הבית של Crisis Instinct עם מסך הפתיחה של תרחיש ההישרדות",
    imageCaption: "צילום מתוך המערכת",
    live: { url: "https://crysis-instinct.vercel.app/", label: "לשחק באתר" },
    cardSummary: "משחק הישרדות קצר שבו החלטות מהירות משנות את הדרך ואת התוצאה.",
    description:
      "משחק הישרדות קולנועי לדפדפן שמכניס את השחקן לרגעים הראשונים של התפרצות, עם החלטות תחת לחץ, מסלולים משתנים ומבחני תגובה בזמן אמת.",
    origin:
      "Crisis Instinct התחיל מהשאלה הפשוטה מה אדם באמת יעשה כשהאירוע מתחיל ואין זמן לתכנן. הרעיון הפך לחוויה קצרה וממוקדת שבוחנת אינסטינקט, מהירות והשלכות.",
    pain:
      "משחקי הישרדות רבים דורשים זמן לימוד ארוך לפני שמרגישים את המתח. כאן האתגר היה לבנות חוויה שנכנסת לפעולה מיד, נשארת ברורה על מסך קטן ועדיין נותנת לכל בחירה משקל.",
    solution:
      "המשחק מציג מצבים קולנועיים קצרים, החלטות עם מגבלת זמן ומפגשי תגובה שמשתנים לפי הדרך שנבחרה. כל ריצה מובילה לפציעות, כישלון או הישרדות בהתאם לפעולות השחקן.",
    capabilities: [
      "תרחיש Outbreak מלא מתחילתו ועד סופו",
      "מסלולי בריחה והחלטות תלויות הקשר",
      "מבחני תגובה מתוזמנים",
      "פציעות, תוצאות שונות וסיכום ריצה",
      "חוויה מותאמת קודם כול למובייל",
    ],
    planning: [
      "כניסה מיידית למתח ולפעולה",
      "בחירות קצרות עם תוצאות ברורות",
      "טעינת הסצנה לפני הפעלת הזמן והשליטה",
    ],
  },
] as const;

export function getProject(slug: string): PortfolioProject | undefined {
  return portfolioProjects.find((project) => project.slug === slug);
}
