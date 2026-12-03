import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { taskStateLabels, taskStateValues } from "../task-state";

/*
 * The plan editor projects the percentage a save will produce so the owner is not
 * guessing. That projection is only honest while it agrees with public.task_state_value,
 * which is the authority. Reading the migration keeps the two from drifting apart
 * silently — the failure mode is a UI that confidently shows the wrong number.
 */
function stateValuesFromMigration(): Record<string, number> {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/00020_delivery_plan_progress.sql"),
    "utf8"
  );
  const body = sql.slice(
    sql.indexOf("CREATE OR REPLACE FUNCTION public.task_state_value"),
    sql.indexOf("REVOKE ALL ON FUNCTION public.task_state_value")
  );
  return Object.fromEntries(
    [...body.matchAll(/WHEN '([a-z_]+)' THEN ([\d.]+)/g)].map((match) => [
      match[1] as string,
      Number(match[2]),
    ])
  );
}

describe("task state values", () => {
  it("matches public.task_state_value in the migration", () => {
    expect(taskStateValues).toEqual(stateValuesFromMigration());
  });

  it("labels every state the database can hold", () => {
    expect(Object.keys(taskStateLabels).sort()).toEqual(
      Object.keys(stateValuesFromMigration()).sort()
    );
  });

  it("keeps the scale bounded and monotonic in the documented order", () => {
    const ordered = [
      taskStateValues.not_started,
      taskStateValues.started,
      taskStateValues.in_progress,
      taskStateValues.awaiting_verification,
      taskStateValues.verified_complete,
    ];
    expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
    expect(ordered.at(0)).toBe(0);
    expect(ordered.at(-1)).toBe(1);
  });
});
