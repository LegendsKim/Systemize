import {
  buildUpdateImportSchema,
  clientContentFromImport,
  privateContentFromImport,
  type BuildUpdateContent,
  type BuildUpdateImport,
  type PrivateUpdateContent,
} from "./schemas";

export type BuildUpdateParseResult =
  | {
      readonly ok: true;
      readonly value: BuildUpdateImport;
      readonly content: BuildUpdateContent;
      readonly privateContent: PrivateUpdateContent;
    }
  | { readonly ok: false; readonly code: "invalid_json" | "missing_required_field"; readonly message: string };

export function parseBuildUpdateImport(raw: string): BuildUpdateParseResult {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw.trim());
  } catch {
    return {
      ok: false,
      code: "invalid_json",
      message: "הפלט אינו JSON תקין. העתיקו את האובייקט המלא, מהסוגר הראשון ועד האחרון.",
    };
  }
  const parsed = buildUpdateImportSchema.safeParse(decoded);
  if (!parsed.success) {
    return {
      ok: false,
      code: "missing_required_field",
      message: "הפלט אינו תואם לחוזה גרסה 1 או חורג ממגבלות התוכן.",
    };
  }
  return {
    ok: true,
    value: parsed.data,
    content: clientContentFromImport(parsed.data),
    privateContent: privateContentFromImport(parsed.data),
  };
}

/**
 * The prompt the owner copies into whichever AI they work with. Its output is pasted back
 * into the AUTO-FILL box and validated against the version 1 contract.
 *
 * It carries the project's actual delivery plan, with real task identifiers and their
 * current states. Without them the model has nothing to put in `proposed.taskStates` —
 * it cannot invent a UUID that exists — so every generated update could only ever be
 * prose, and the one mechanism that moves the percentage would stay permanently unused.
 */
export function buildUpdatePrompt(
  projectId: string,
  projectName: string,
  context = "אין עדיין הקשר קודם",
  deliveryPlan: readonly {
    readonly title: string;
    readonly tasks: readonly {
      readonly id: string;
      readonly title: string;
      readonly state: string;
    }[];
  }[] = []
): string {
  const planLines = deliveryPlan.length
    ? deliveryPlan
        .map((milestone) => {
          const tasks = milestone.tasks.length
            ? milestone.tasks
                .map((task) => `    - ${task.id} · ${task.title} · מצב נוכחי: ${task.state}`)
                .join("\n")
            : "    (אין משימות)";
          return `  ${milestone.title}\n${tasks}`;
        })
        .join("\n")
    : "  (טרם הוגדרה תוכנית מסירה — השאירו את proposed.taskStates ריק)";

  return `אתה מקבל סיכום סשן עבודה ומחזיר JSON בלבד.

כללים מחייבים:
1. החזר אובייקט JSON אחד בלבד. בלי Markdown, בלי \`\`\`, בלי טקסט לפני או אחרי.
2. אסור לקבוע אחוז התקדמות. תמיד "progressPercent": null.
   ההתקדמות מחושבת במערכת ממצבי משימות שאושרו בלבד.
3. ב-"proposed.taskStates" מותר להשתמש אך ורק במזהי המשימות מהרשימה למטה,
   בדיוק כפי שהם. אין להמציא מזהים.
4. מצב משימה חייב להיות אחד מ:
   not_started | started | in_progress | awaiting_verification | verified_complete
5. "client" הוא מה שהלקוח יראה — עברית ברורה, בלי ז'רגון טכני ובלי שמות קבצים.
   "internal" לא מוצג ללקוח לעולם.
6. "category" הוא אחד מ: progress | milestone | blocker | scope_change | handoff

פרויקט: ${projectName}
projectId: ${projectId}

תוכנית המסירה (מזהה · שם · מצב נוכחי):
${planLines}

הקשר מהסשן הקודם:
${context}

החזר בדיוק את המבנה הזה:

{
  "schemaVersion": "1",
  "projectId": "${projectId}",
  "sessionId": "מזהה קצר לסשן הזה",
  "category": "progress",
  "client": {
    "title": "כותרת קצרה ללקוח",
    "summary": "סיכום ברור ללקוח, שתיים־שלוש שורות",
    "completed": ["פריט שהושלם"],
    "impact": "מה זה נותן ללקוח",
    "changesFromPlan": null,
    "nextSteps": ["השלב הבא"],
    "clientActionRequired": false,
    "tags": []
  },
  "internal": { "notes": "מידע פנימי", "blockers": [] },
  "proposed": {
    "taskStates": [{ "taskId": "מזהה מהרשימה למעלה", "state": "in_progress" }],
    "progressPercent": null,
    "stage": null
  },
  "context": {
    "sessionSummary": "מה נעשה בסשן",
    "completedTaskIds": [],
    "partialTasks": [],
    "decisions": [],
    "blockers": [],
    "discoveredWork": [],
    "nextSessionGoal": ""
  },
  "visibility": "client"
}`;
}
