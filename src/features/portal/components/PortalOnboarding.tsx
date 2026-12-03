"use client";
// Required: notification permission and installed-app detection are browser APIs.

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { portalOrientationPointers, portalOrientationSteps } from "@/features/portal/portal-orientation";
import { completePortalOnboarding } from "@/features/portal/onboarding-actions";
import { enrollCurrentDevice } from "@/features/portal/pwa/enroll";
import { detectPwaPlatform } from "@/features/portal/pwa/platform";

interface PortalOnboardingProps {
  readonly firstName: string;
  readonly publicKey?: string;
  readonly alreadySubscribed: boolean;
}

const subscribeToHydration = () => () => {};
type PushStep = "offer" | "enabled" | "denied" | "failed";

/** check-circle / document / bell, in the order of `portalOrientationPointers`. */
const pointerIcons: readonly (readonly string[])[] = [
  ["M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z", "m8.5 12 2.5 2.5 4.5-5"],
  ["M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4Z", "M14 3v4h4", "M9 13h6M9 17h4"],
  ["M18 8a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6", "M13.7 20a2 2 0 0 1-3.4 0"],
];

export function PortalOnboarding({ firstName, publicKey, alreadySubscribed }: PortalOnboardingProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [pushStep, setPushStep] = useState<PushStep>(alreadySubscribed ? "enabled" : "offer");
  const [pending, setPending] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState(false);
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const notificationSupported = hydrated && "Notification" in window;
  const platform = hydrated
    ? detectPwaPlatform(navigator.userAgent, window.matchMedia("(display-mode: standalone)").matches, (navigator as Navigator & { standalone?: boolean }).standalone, "serviceWorker" in navigator && notificationSupported, "PushManager" in window)
    : null;

  async function enableNotifications() {
    if (!publicKey) return;
    setPending(true);
    const result = await enrollCurrentDevice(publicKey);
    setPushStep(result.outcome === "enabled" ? "enabled" : result.outcome === "denied" ? "denied" : "failed");
    setPending(false);
  }

  async function finish() {
    setFinishing(true);
    setFinishError(false);
    const result = await completePortalOnboarding();
    if (!result.ok) {
      setFinishError(true);
      setFinishing(false);
      return;
    }
    router.refresh();
    setFinishing(false);
  }

  const titles = [
    firstName ? `${firstName}, כך נעבוד יחד` : "כך נעבוד יחד",
    "התהליך, מההתחלה ועד הסוף",
    "איפה כל דבר נמצא",
    "שלא תפספס עדכון",
  ] as const;

  return (
    <section className="portal-onboarding" aria-labelledby="portal-onboarding-title">
      {/* Bars first: in RTL the first flex child sits at the inline start, which is the
          right — the bars fill from there and "דילוג" lands on the left, as drawn. */}
      <header className="portal-onboarding-head">
        <div className="portal-onboarding-progress" aria-label={`שלב ${currentStep + 1} מתוך 4`}>
          {titles.map((title, index) => <span key={title} data-complete={index <= currentStep || undefined} />)}
        </div>
        <button type="button" className="portal-onboarding-skip" disabled={finishing} onClick={() => void finish()}>דילוג</button>
      </header>

      <div className="portal-onboarding-card" data-slide={currentStep + 1}>
        {currentStep === 0 ? (
          <>
            <p className="portal-onboarding-chip">ברוך הבא</p>
            <h1 id="portal-onboarding-title">{titles[0]}</h1>
            <p className="portal-onboarding-once">המסך הזה מוצג פעם אחת בלבד — כדי שתמיד יהיה ברור איפה אנחנו עומדים ומה השלב הבא.</p>
            <div className="portal-onboarding-reassurance">
              <span className="portal-onboarding-check" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false"><path d="m6 12.5 4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <div>
                <strong>המרחב הזה פרטי</strong>
                <p>המידע גלוי רק לך ול־SYSTEMIZE.</p>
              </div>
            </div>
            <p className="portal-onboarding-note">אין טפסי הרשמה, אין סיסמאות. הכניסה הבאה תהיה לחיצה אחת.</p>
          </>
        ) : (
          <h1 id="portal-onboarding-title" className="portal-onboarding-card-title">{titles[currentStep]}</h1>
        )}

        {currentStep === 1 ? (
          <ol className="portal-onboarding-journey">
            {portalOrientationSteps.map((item) => (
              /* Step 04 is the one that costs money and unlocks the real work, so it is
                 the only row that carries a tint. */
              <li key={item.index} data-highlight={item.index === "04" || undefined}>
                <span>{item.index}</span>
                <div><strong>{item.title}</strong><p>{item.detail}</p></div>
              </li>
            ))}
          </ol>
        ) : null}

        {currentStep === 2 ? (
          <ul className="portal-onboarding-locations">
            {portalOrientationPointers.map((item, index) => (
              <li key={item.label}>
                <span className="portal-onboarding-pointer-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false">
                    {(pointerIcons[index] ?? []).map((path) => (
                      <path key={path} d={path} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                    ))}
                  </svg>
                </span>
                <div><strong>{item.label}</strong><p>{item.detail}</p></div>
              </li>
            ))}
          </ul>
        ) : null}

        {currentStep === 3 ? (
          <div className="portal-onboarding-install-stack">
            {/*
              * The install card only claims something true of the device in front of the
              * client: the iOS share-sheet route when that is the only one, and nothing at
              * all once the app is already running standalone.
              */}
            {platform && !platform.standalone ? (
              <div className="portal-onboarding-install">
                <strong>האזור האישי יכול לחיות על מסך הבית</strong>
                {platform.ios ? (
                  <>
                    <p>פותחים את תפריט השיתוף בדפדפן ובוחרים בהוספה למסך הבית.</p>
                    <p className="portal-onboarding-install-chip" dir="rtl">שיתוף ← הוספה למסך הבית</p>
                  </>
                ) : (
                  <p>בתפריט הדפדפן יש אפשרות להתקנה או להוספה למסך הבית.</p>
                )}
              </div>
            ) : null}

            {publicKey ? (
              <div className="portal-onboarding-push">
                <strong>התראות רק כשזה באמת חשוב</strong>
                {pushStep === "enabled" ? <p role="status">ההתראות פעילות במכשיר הזה.</p>
                  : !platform ? <p role="status">בודקים את יכולות המכשיר…</p>
                  : !platform.supported ? <p>הדפדפן הזה אינו תומך בהתראות. כל עדכון עדיין יופיע באזור האישי.</p>
                  : platform.ios && !platform.standalone ? <p>באייפון יש להוסיף תחילה את האזור האישי למסך הבית, ואז ניתן להפעיל התראות.</p>
                  : pushStep === "denied" ? <p role="status">ההרשאה לא ניתנה. אפשר לשנות זאת בהגדרות הדפדפן.</p>
                  : <><button type="button" className="portal-secondary-button" disabled={pending} onClick={() => void enableNotifications()}>{pending ? "מחברים…" : "הפעלת התראות"}</button>{pushStep === "failed" ? <p role="status">לא הצלחנו להפעיל התראות כרגע. אפשר לנסות שוב מההגדרות.</p> : null}</>}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* The primary comes first in the DOM because in RTL it is also first on screen —
          the wide button on the right, the back square on the left. Tab order follows. */}
      <div className="portal-onboarding-controls">
        {currentStep < 3
          ? <button type="button" className="portal-primary-action" onClick={() => setCurrentStep((value) => Math.min(3, value + 1))}>המשך</button>
          : <button type="button" className="portal-primary-action" disabled={finishing} onClick={() => void finish()}>{finishing ? "רגע…" : "הבנתי, קדימה לאזור האישי"}</button>}
        {currentStep > 0 ? (
          <button type="button" className="portal-onboarding-back" aria-label="חזרה לשלב הקודם" onClick={() => setCurrentStep((value) => Math.max(0, value - 1))}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 5l7 7-7 7M21 12H4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        ) : null}
      </div>
      {finishError ? <p className="workflow-form-message" role="alert">לא הצלחנו לשמור את סיום ההדרכה. אפשר לנסות שוב בעוד רגע.</p> : null}
    </section>
  );
}
