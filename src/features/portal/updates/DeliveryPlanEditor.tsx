"use client";
// Required: the plan is edited as a live document — rows are added, removed and reweighted
// before anything is submitted, and the projected percentage recalculates as you type.

import { useActionState, useId, useState } from "react";
import { initialAdminActionState } from "@/features/portal/admin/action-state";
import { saveDeliveryPlan } from "./delivery-plan-actions";
import { weightedProgressPercent } from "./progress";
import { taskStateLabels } from "./task-state";
import type { DeliveryMilestone } from "./types";

interface DeliveryPlanEditorProps {
  readonly projectId: string;
  readonly idempotencyKey: string;
  readonly plan: readonly DeliveryMilestone[];
  readonly currentProgress: number;
}

interface EditableTask {
  readonly key: string;
  readonly id?: string;
  title: string;
  weight: number;
  clientVisible: boolean;
  readonly state: DeliveryMilestone["tasks"][number]["state"];
}

interface EditableMilestone {
  readonly key: string;
  readonly id?: string;
  title: string;
  weight: number;
  clientVisible: boolean;
  tasks: EditableTask[];
}

function toEditable(plan: readonly DeliveryMilestone[]): EditableMilestone[] {
  return plan.map((milestone) => ({
    key: milestone.id,
    id: milestone.id,
    title: milestone.title,
    weight: milestone.weight,
    clientVisible: milestone.clientVisible,
    tasks: milestone.tasks.map((task) => ({
      key: task.id,
      id: task.id,
      title: task.title,
      weight: task.weight,
      clientVisible: task.clientVisible,
      state: task.state,
    })),
  }));
}

/*
 * Shaped into the repository's own type so the projection uses the one implementation in
 * `progress.ts`, which mirrors `public.project_progress_percent`. Two copies of a
 * weighting formula is two chances to disagree with the database.
 */
function asDeliveryPlan(milestones: readonly EditableMilestone[]): DeliveryMilestone[] {
  return milestones.map((milestone, index) => ({
    id: milestone.id ?? milestone.key,
    title: milestone.title,
    position: index,
    weight: milestone.weight,
    clientVisible: milestone.clientVisible,
    tasks: milestone.tasks.map((task, taskIndex) => ({
      id: task.id ?? task.key,
      title: task.title,
      position: taskIndex,
      weight: task.weight,
      clientVisible: task.clientVisible,
      state: task.state,
    })),
  }));
}

let sequence = 0;
function nextKey(prefix: string): string {
  sequence += 1;
  return `${prefix}-new-${sequence}`;
}

export function DeliveryPlanEditor({
  projectId,
  idempotencyKey,
  plan,
  currentProgress,
}: DeliveryPlanEditorProps) {
  const [state, action, pending] = useActionState(
    saveDeliveryPlan,
    initialAdminActionState
  );
  const [milestones, setMilestones] = useState<EditableMilestone[]>(() =>
    toEditable(plan)
  );
  const headingId = useId();

  function update(next: EditableMilestone[]): void {
    setMilestones(next);
  }

  function updateMilestone(index: number, patch: Partial<EditableMilestone>): void {
    update(
      milestones.map((milestone, position) =>
        position === index ? { ...milestone, ...patch } : milestone
      )
    );
  }

  function updateTask(
    milestoneIndex: number,
    taskIndex: number,
    patch: Partial<EditableTask>
  ): void {
    update(
      milestones.map((milestone, position) =>
        position === milestoneIndex
          ? {
              ...milestone,
              tasks: milestone.tasks.map((task, inner) =>
                inner === taskIndex ? { ...task, ...patch } : task
              ),
            }
          : milestone
      )
    );
  }

  const payload = JSON.stringify(
    milestones.map((milestone) => ({
      ...(milestone.id ? { id: milestone.id } : {}),
      title: milestone.title,
      weight: milestone.weight,
      clientVisible: milestone.clientVisible,
      tasks: milestone.tasks.map((task) => ({
        ...(task.id ? { id: task.id } : {}),
        title: task.title,
        weight: task.weight,
        clientVisible: task.clientVisible,
      })),
    }))
  );

  const projected = weightedProgressPercent(asDeliveryPlan(milestones));
  const emptyMilestone = milestones.some((milestone) => milestone.tasks.length === 0);

  return (
    <section className="delivery-plan-editor" aria-labelledby={headingId}>
      <header className="delivery-plan-head">
        <p className="admin-eyebrow">תוכנית מסירה</p>
        <h2 id={headingId}>אבני הדרך שמהן מחושבת ההתקדמות</h2>
        <p>
          המשקל של כל אבן דרך הוא חלקה בפרויקט, והמשקל של משימה הוא חלקה בתוך אבן
          הדרך שלה. האחוז מחושב רק ממצבי משימות שאושרו — עריכת התוכנית לעולם אינה
          משנה אותו בעצמה.
        </p>
        <div className="delivery-plan-projection">
          <span>התקדמות מאושרת כעת</span>
          <strong dir="ltr">{currentProgress}%</strong>
          <span>לאחר השמירה</span>
          <strong dir="ltr" data-changed={projected !== currentProgress}>
            {projected}%
          </strong>
        </div>
      </header>

      <form action={action} className="delivery-plan-form">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <input type="hidden" name="planPayload" value={payload} />

        <ol className="delivery-plan-milestones">
          {milestones.map((milestone, milestoneIndex) => (
            <li key={milestone.key} className="delivery-plan-milestone">
              <div className="delivery-plan-milestone-head">
                <div className="admin-field">
                  <label htmlFor={`${milestone.key}-title`}>אבן דרך</label>
                  <input
                    id={`${milestone.key}-title`}
                    value={milestone.title}
                    maxLength={160}
                    required
                    onChange={(event) =>
                      updateMilestone(milestoneIndex, { title: event.target.value })
                    }
                  />
                </div>
                <div className="admin-field delivery-plan-weight">
                  <label htmlFor={`${milestone.key}-weight`}>משקל</label>
                  <input
                    id={`${milestone.key}-weight`}
                    type="number"
                    inputMode="decimal"
                    min={0.5}
                    max={100000}
                    step={0.5}
                    dir="ltr"
                    value={milestone.weight}
                    onChange={(event) =>
                      updateMilestone(milestoneIndex, {
                        weight: Number(event.target.value) || 0,
                      })
                    }
                  />
                </div>
                {/* Short label, full name for assistive tech — the row has three controls
                    and "הסרת אבן הדרך" is what pushed it onto a line of its own. */}
                <button
                  type="button"
                  className="delivery-plan-remove"
                  aria-label={`הסרת אבן הדרך ${milestone.title || milestoneIndex + 1}`}
                  onClick={() =>
                    update(milestones.filter((_, index) => index !== milestoneIndex))
                  }
                >
                  הסרה
                </button>
              </div>

              <ul className="delivery-plan-tasks">
                {milestone.tasks.map((task, taskIndex) => (
                  <li key={task.key}>
                    <div className="admin-field">
                      <label htmlFor={`${task.key}-title`}>משימה</label>
                      <input
                        id={`${task.key}-title`}
                        value={task.title}
                        maxLength={200}
                        required
                        onChange={(event) =>
                          updateTask(milestoneIndex, taskIndex, {
                            title: event.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="admin-field delivery-plan-weight">
                      <label htmlFor={`${task.key}-weight`}>משקל</label>
                      <input
                        id={`${task.key}-weight`}
                        type="number"
                        inputMode="decimal"
                        min={0.5}
                        max={100000}
                        step={0.5}
                        dir="ltr"
                        value={task.weight}
                        onChange={(event) =>
                          updateTask(milestoneIndex, taskIndex, {
                            weight: Number(event.target.value) || 0,
                          })
                        }
                      />
                    </div>
                    <p className="delivery-plan-task-state">
                      <span>מצב מאושר</span>
                      <strong>{taskStateLabels[task.state]}</strong>
                    </p>
                    <button
                      type="button"
                      className="delivery-plan-remove"
                      aria-label={`הסרת המשימה ${task.title || taskIndex + 1}`}
                      onClick={() =>
                        updateMilestone(milestoneIndex, {
                          tasks: milestone.tasks.filter(
                            (_, index) => index !== taskIndex
                          ),
                        })
                      }
                    >
                      הסרה
                    </button>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                className="admin-button"
                data-variant="secondary"
                onClick={() =>
                  updateMilestone(milestoneIndex, {
                    tasks: [
                      ...milestone.tasks,
                      {
                        key: nextKey("task"),
                        title: "",
                        weight: 1,
                        clientVisible: true,
                        state: "not_started",
                      },
                    ],
                  })
                }
              >
                הוספת משימה
              </button>
            </li>
          ))}
        </ol>

        <button
          type="button"
          className="admin-button"
          data-variant="secondary"
          onClick={() =>
            update([
              ...milestones,
              {
                key: nextKey("milestone"),
                title: "",
                weight: 1,
                clientVisible: true,
                tasks: [],
              },
            ])
          }
        >
          הוספת אבן דרך
        </button>

        {emptyMilestone ? (
          <p className="admin-form-message" data-tone="attention" role="status">
            אבן דרך ללא משימות תישאר תמיד על 0% ותעצור את חישוב ההתקדמות. הוסיפו לה
            משימה אחת לפחות.
          </p>
        ) : null}

        {state.message ? (
          <p
            className="admin-form-message"
            data-tone={state.status === "error" ? "attention" : undefined}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
          </p>
        ) : null}

        <button
          type="submit"
          className="admin-button"
          disabled={pending || emptyMilestone}
          aria-busy={pending}
        >
          {pending ? "שומר תוכנית…" : "שמירת תוכנית המסירה"}
        </button>
      </form>
    </section>
  );
}
