"use client";
// Pending state and server validation feedback require a small interactive boundary.

import { useActionState } from "react";
import { formatIls } from "./format";
import {
  createPlanInstallmentPaymentRequest,
  createPlanSupportPaymentRequest,
} from "./actions";
import { initialWorkflowActionState } from "./action-state";

interface PlanSelectionView {
  readonly id: string;
  readonly developmentOption: unknown;
  readonly developmentPriceAgorot: number;
  readonly supportDecision: "selected" | "deferred";
  readonly supportPayment: {
    readonly amountAgorot: number;
    readonly status: "requested" | "paid";
  } | null;
  readonly installments: readonly {
    readonly index: number;
    readonly label: string;
    readonly percentage: number;
    readonly amountAgorot: number;
    readonly status: "not_requested" | "requested" | "paid";
  }[];
}

function optionName(selection: PlanSelectionView): string {
  const option = selection.developmentOption;
  if (!option || typeof option !== "object" || Array.isArray(option)) {
    return "החלופה שנבחרה";
  }
  const name = (option as Record<string, unknown>).name;
  return typeof name === "string" ? name : "החלופה שנבחרה";
}

export function PlanInstallmentPaymentForm({
  projectId,
  selection,
  idempotencyKey,
}: {
  readonly projectId: string;
  readonly selection: PlanSelectionView;
  readonly idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState(
    createPlanInstallmentPaymentRequest,
    initialWorkflowActionState
  );
  const [supportState, supportAction, supportPending] = useActionState(
    createPlanSupportPaymentRequest,
    initialWorkflowActionState
  );
  const next = selection.installments.find((item) => item.status === "not_requested");
  const blocked = next
    ? selection.installments.some((item) => item.index < next.index && item.status !== "paid")
    : false;

  return (
    <div className="workflow-compact-form">
      <div className="admin-callout" data-tone="positive">
        <strong>{optionName(selection)}</strong>
        <span>סכום מאושר: {formatIls(selection.developmentPriceAgorot)}</span>
        <span>הסכומים מחושבים ונעולים לפי האחוזים שנשמרו בגרסה המאושרת.</span>
      </div>
      <ol className="admin-list">
        {selection.installments.map((installment) => (
          <li key={installment.index}>
            <div>
              <strong>{installment.label} · {installment.percentage}%</strong>
              <span>{formatIls(installment.amountAgorot)}</span>
            </div>
            <span className="admin-chip" data-tone={installment.status === "paid" ? "positive" : installment.status === "requested" ? "attention" : undefined}>
              {installment.status === "paid" ? "שולם" : installment.status === "requested" ? "נשלח" : "טרם נשלח"}
            </span>
          </li>
        ))}
      </ol>
      {next && !blocked ? (
        <form action={action} className="workflow-compact-form">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="selectionId" value={selection.id} />
          <input type="hidden" name="installmentIndex" value={next.index} />
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <label>
            <span>קישור מאובטח לתשלום של {formatIls(next.amountAgorot)}</span>
            <input name="paymentUrl" type="url" inputMode="url" placeholder="https://" required dir="ltr" pattern="https://.*" />
          </label>
          {state.message ? <p className="workflow-form-message" role="alert">{state.message}</p> : null}
          <button type="submit" className="portal-primary-action" disabled={pending} aria-busy={pending}>
            {pending ? "מפרסם…" : `פרסום תשלום ${next.percentage}%`}
          </button>
        </form>
      ) : blocked ? (
        <p>התשלום הבא ייפתח לאחר שהתשלום הקודם יסומן כהתקבל.</p>
      ) : (
        <p>כל תשלומי הפיתוח נשלחו.</p>
      )}
      <div className="admin-callout">
        <strong>מסלול אחרי העלייה לאוויר</strong>
        {selection.supportDecision === "deferred" ? (
          <span>הלקוח בחר להחליט ולשלם עליו מאוחר יותר; הוא אינו חלק מסכום הפיתוח.</span>
        ) : selection.supportPayment ? (
          <span>
            בקשת תשלום של {formatIls(selection.supportPayment.amountAgorot)} {selection.supportPayment.status === "paid" ? "שולמה" : "נשלחה"}.
          </span>
        ) : selection.installments.every((item) => item.status === "paid") ? (
          <form action={supportAction} className="workflow-compact-form">
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="selectionId" value={selection.id} />
            <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
            <label>
              <span>קישור מאובטח לתשלום התמיכה שנבחרה</span>
              <input name="paymentUrl" type="url" inputMode="url" placeholder="https://" required dir="ltr" pattern="https://.*" />
            </label>
            {supportState.message ? <p className="workflow-form-message" role="alert">{supportState.message}</p> : null}
            <button type="submit" className="portal-primary-action" disabled={supportPending} aria-busy={supportPending}>
              {supportPending ? "מפרסם…" : "פרסום תשלום אחרי העלייה"}
            </button>
          </form>
        ) : (
          <span>התשלום ייפתח בנפרד רק לאחר השלמת תשלומי הפיתוח.</span>
        )}
      </div>
    </div>
  );
}
