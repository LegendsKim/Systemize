import { taskStateValue } from "./task-state";
import type { ProjectTaskState } from "./schemas";
import type { DeliveryMilestone } from "./types";

/**
 * The weighted roll-up, mirroring `public.project_progress_percent` from migration 00020.
 *
 * Each milestone contributes according to its share of the project; task weights are
 * normalized *inside* their milestone, so adding a task does not silently re-weight the
 * milestone itself.
 *
 * The database stays authoritative. This exists so a screen can show what a save or an
 * acceptance would produce before it happens — a projection, always labelled as one. It
 * must never be written anywhere: PRODUCT.md §10.3 makes accepted task states the only
 * thing that moves the number.
 */
export function weightedProgressPercent(
  milestones: readonly DeliveryMilestone[],
  overrides: ReadonlyMap<string, ProjectTaskState> = new Map()
): number {
  const total = milestones.reduce((sum, milestone) => sum + milestone.weight, 0);
  if (total <= 0) return 0;

  const earned = milestones.reduce((sum, milestone) => {
    const taskTotal = milestone.tasks.reduce(
      (inner, task) => inner + task.weight,
      0
    );
    if (taskTotal <= 0) return sum;

    const completion =
      milestone.tasks.reduce((inner, task) => {
        const state = overrides.get(task.id) ?? task.state;
        return inner + taskStateValue(state) * task.weight;
      }, 0) / taskTotal;

    return sum + completion * milestone.weight;
  }, 0);

  return Math.round((100 * earned) / total);
}
