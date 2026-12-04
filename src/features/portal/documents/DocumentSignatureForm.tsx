"use client";
// Required: the signature dialog owns form state, canvas output, and a server action transition.

import { useActionState, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { submitDocumentSignature } from "./decision-actions";
import { initialDocumentDecisionState } from "./decision-state";
import { SignaturePad } from "./SignaturePad";

export interface DocumentSignatureFormProps {
  readonly versionId: string;
  readonly projectId: string;
  readonly idempotencyKey: string;
  readonly signerName: string;
  readonly label: string;
  readonly developmentOptions: readonly {
    readonly name: string;
    readonly scope: string;
    readonly priceAgorot: number;
    readonly recommended: boolean;
  }[];
  readonly supportPlans: readonly {
    readonly name: string;
    readonly coverage: string;
    readonly monthlyPriceAgorot: number;
  }[];
}

const money = new Intl.NumberFormat("he-IL", {
  style: "currency",
  currency: "ILS",
  maximumFractionDigits: 0,
});

export function DocumentSignatureForm(props: DocumentSignatureFormProps) {
  const [open, setOpen] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState("");
  const [state, action, pending] = useActionState(submitDocumentSignature, initialDocumentDecisionState);
  const router = useRouter();
  const titleId = useId();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [router, state.status]);

  return (
    <>
      <button type="button" className="portal-primary-action" onClick={() => setOpen(true)}>
        {props.label}
      </button>
      <Dialog
        open={open && state.status !== "success"}
        onClose={() => setOpen(false)}
        title="אישור וחתימה על התוכנית"
        description="החתימה מקושרת לגרסה המדויקת שקראת ונשמרת יחד עם פרטי האישור."
        className="document-signature-dialog"
      >
        <form action={action} className="document-signature-form" aria-labelledby={titleId}>
          <h3 id={titleId}>לפני החתימה</h3>
          <input type="hidden" name="versionId" value={props.versionId} />
          <input type="hidden" name="projectId" value={props.projectId} />
          <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
          <input type="hidden" name="signatureDataUrl" value={signatureDataUrl} />
          <label className="document-signature-name">
            <span>שם מלא של החותם</span>
            <input name="signerName" defaultValue={props.signerName} required minLength={2} maxLength={120} autoComplete="name" />
          </label>
          <fieldset className="document-signature-declarations">
            <legend>בחירת מסלול מערכת — חובה</legend>
            {props.developmentOptions.map((option, index) => (
              <label key={`${option.name}-${index}`} className="document-commercial-option">
                <input type="radio" name="developmentOptionIndex" value={index} required />
                <span>
                  <strong>{option.name}{option.recommended ? " · מומלץ" : ""}</strong>
                  <small>{option.scope}</small>
                  <b>{money.format(option.priceAgorot / 100)}</b>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="document-signature-declarations">
            <legend>אחרי העלייה לאוויר — אפשר להחליט גם בהמשך</legend>
            <label className="document-commercial-option">
              <input type="radio" name="supportOptionIndex" value="deferred" defaultChecked />
              <span><strong>אחליט בהמשך</strong><small>הבחירה אינה מעכבת את אישור מסלול המערכת.</small></span>
            </label>
            {props.supportPlans.map((plan, index) => (
              <label key={`${plan.name}-${index}`} className="document-commercial-option">
                <input type="radio" name="supportOptionIndex" value={index} />
                <span>
                  <strong>{plan.name}</strong>
                  <small>{plan.coverage}</small>
                  <b>{money.format(plan.monthlyPriceAgorot / 100)} לחודש</b>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="document-signature-declarations">
            <legend>הצהרות ואישור</legend>
            <label><input type="checkbox" name="declarationAuthority" required /> <span>אני מוסמך/ת לאשר את התוכנית בשם הלקוח.</span></label>
            <label><input type="checkbox" name="declarationRead" required /> <span>קראתי את התוכנית ואת התנאים המופיעים בה.</span></label>
            <label><input type="checkbox" name="declarationAgreement" required /> <span>אני מאשר/ת את התוכנית ומסכים/ה להתקדם לפיה.</span></label>
          </fieldset>
          <SignaturePad onChange={setSignatureDataUrl} />
          {state.message ? <p role="alert" className="document-decision-message" data-tone="error">{state.message}</p> : null}
          <div className="document-signature-actions">
            <button type="button" className="portal-secondary-action" onClick={() => setOpen(false)}>ביטול</button>
            <button type="submit" className="portal-primary-action" disabled={pending || !signatureDataUrl} aria-busy={pending}>
              {pending ? "שומר את החתימה…" : "אישור וחתימה"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
