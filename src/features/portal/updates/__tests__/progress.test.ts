import { describe, expect, it } from "vitest";
import { weightedProgressPercent } from "../progress";
import type { DeliveryMilestone } from "../types";

function milestone(
  id: string,
  weight: number,
  tasks: readonly { id: string; weight: number; state: DeliveryMilestone["tasks"][number]["state"] }[]
): DeliveryMilestone {
  return {
    id,
    title: id,
    position: 0,
    weight,
    clientVisible: true,
    tasks: tasks.map((task, index) => ({
      id: task.id,
      title: task.id,
      position: index,
      weight: task.weight,
      clientVisible: true,
      state: task.state,
    })),
  };
}

describe("weightedProgressPercent", () => {
  it("returns zero for an empty plan rather than dividing by nothing", () => {
    expect(weightedProgressPercent([])).toBe(0);
  });

  it("weights milestones by their share of the project", () => {
    // Build carries 3 of 4 total weight and is complete: 75%.
    const plan = [
      milestone("discovery", 1, [{ id: "t1", weight: 1, state: "not_started" }]),
      milestone("build", 3, [{ id: "t2", weight: 1, state: "verified_complete" }]),
    ];
    expect(weightedProgressPercent(plan)).toBe(75);
  });

  it("normalizes task weights inside their milestone", () => {
    // Adding a task must not re-weight the milestone itself: one of two equal tasks
    // complete is half of that milestone, not half of the project.
    const plan = [
      milestone("only", 1, [
        { id: "t1", weight: 1, state: "verified_complete" },
        { id: "t2", weight: 1, state: "not_started" },
      ]),
    ];
    expect(weightedProgressPercent(plan)).toBe(50);
  });

  it("counts partial states on the documented scale", () => {
    const plan = [milestone("only", 1, [{ id: "t1", weight: 1, state: "in_progress" }])];
    expect(weightedProgressPercent(plan)).toBe(50);
  });

  it("treats a milestone with no tasks as contributing nothing", () => {
    const plan = [
      milestone("empty", 1, []),
      milestone("done", 1, [{ id: "t1", weight: 1, state: "verified_complete" }]),
    ];
    expect(weightedProgressPercent(plan)).toBe(50);
  });

  it("projects proposed states without mutating the plan", () => {
    const plan = [
      milestone("only", 1, [
        { id: "t1", weight: 1, state: "not_started" },
        { id: "t2", weight: 1, state: "not_started" },
      ]),
    ];
    const projected = weightedProgressPercent(
      plan,
      new Map([["t1", "verified_complete" as const]])
    );

    expect(projected).toBe(50);
    // The accepted number is unchanged: a proposal is not an acceptance.
    expect(weightedProgressPercent(plan)).toBe(0);
  });

  it("ignores an override for a task that is not in the plan", () => {
    const plan = [milestone("only", 1, [{ id: "t1", weight: 1, state: "not_started" }])];
    expect(
      weightedProgressPercent(plan, new Map([["ghost", "verified_complete" as const]]))
    ).toBe(0);
  });
});
