import type { ProjectTaskState } from "./schemas";

export const taskStateLabels: Record<ProjectTaskState, string> = {
  not_started: "טרם התחיל",
  started: "התחיל",
  in_progress: "בעבודה",
  awaiting_verification: "ממתין לאימות",
  verified_complete: "הושלם ואומת",
};

/*
 * Mirrors public.task_state_value in 00020. The database is authoritative; this exists so
 * the composer and the plan editor can show the owner what a save will produce before it
 * happens. If one changes, the other has to change with it — the test pins them together.
 */
export const taskStateValues: Record<ProjectTaskState, number> = {
  not_started: 0,
  started: 0.25,
  in_progress: 0.5,
  awaiting_verification: 0.75,
  verified_complete: 1,
};

export function taskStateValue(state: ProjectTaskState): number {
  return taskStateValues[state];
}
