import { describe, expect, it } from "vitest";
import { parseBuildUpdateImport } from "../autofill";
import { buildUpdateImportSchema, clientContentFromImport, privateContentFromImport } from "../schemas";

const validImport = {
  schemaVersion: "1",
  projectId: "2f9c1f28-0000-4000-8000-000000000000",
  sessionId: "session-42",
  category: "progress",
  client: {
    title: "המסך הראשי מוכן",
    summary: "חיברנו את מסך הבית לנתוני הפרויקט.",
    completed: ["כרטיס התקדמות"],
    impact: "אפשר לראות מצב עדכני במקום אחד.",
    changesFromPlan: null,
    nextSteps: ["בדיקות מובייל"],
    clientActionRequired: false,
    tags: ["מובייל"],
  },
  internal: { notes: "לבדוק cache", blockers: [] },
  proposed: { taskStates: [], progressPercent: 70, stage: null },
  context: {
    sessionSummary: "נבנה מסך הבית",
    completedTaskIds: [], partialTasks: [], decisions: [], blockers: [], discoveredWork: [], nextSessionGoal: "בדיקות",
  },
  visibility: "client",
} as const;

describe("build update import contract", () => {
  it("accepts the versioned nested handoff contract", () => {
    expect(buildUpdateImportSchema.safeParse(validImport).success).toBe(true);
  });

  it("rejects unknown fields and unknown versions", () => {
    expect(buildUpdateImportSchema.safeParse({ ...validImport, extra: true }).success).toBe(false);
    expect(buildUpdateImportSchema.safeParse({ ...validImport, schemaVersion: "2" }).success).toBe(false);
  });

  it("keeps client and private content physically separate", () => {
    const parsed = buildUpdateImportSchema.parse(validImport);
    expect(clientContentFromImport(parsed)).not.toHaveProperty("internalNotes");
    expect(privateContentFromImport(parsed).internalNotes).toContain("cache");
  });

  it("does not convert a proposed progress percentage into client content", () => {
    const parsed = buildUpdateImportSchema.parse(validImport);
    expect(clientContentFromImport(parsed)).not.toHaveProperty("progressPercent");
    expect(privateContentFromImport(parsed).proposedProgressPercent).toBe(70);
  });

  it("returns stable rejection codes for invalid JSON and invalid shape", () => {
    expect(parseBuildUpdateImport("{")).toMatchObject({ ok: false, code: "invalid_json" });
    expect(parseBuildUpdateImport(JSON.stringify({ schemaVersion: "1" }))).toMatchObject({ ok: false, code: "missing_required_field" });
  });
});
