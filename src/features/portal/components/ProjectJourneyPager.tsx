"use client";
// Required: the mobile journey is a swipeable, stateful four-slide presentation.

import { useRef, useState } from "react";
import { portalJourneyPhases } from "@/features/portal/onboarding";

const slideCopy = [
  { title: "מכירים את העסק", detail: "מרכזים את המטרות, האתגרים והדרך שבה הדברים עובדים היום." },
  { title: "מתכננים את הפתרון", detail: "הופכים את הצרכים לתהליכים, מסכים והחלטות שאפשר לבנות לפיהם." },
  { title: "בונים ומעדכנים", detail: "מתקדמים לפי התוכנית ומפרסמים כאן כל שינוי משמעותי." },
  { title: "מוסרים ומלווים", detail: "עולים לאוויר בצורה מסודרת, מדריכים ונשארים זמינים גם אחר כך." },
] as const;

export function ProjectJourneyPager({ projectName, phaseIndex }: { readonly projectName: string; readonly phaseIndex: number }) {
  const [slide, setSlide] = useState(Math.max(0, Math.min(3, phaseIndex - 1)));
  const touchStart = useRef<number | null>(null);
  const move = (next: number) => setSlide(Math.max(0, Math.min(3, next)));

  return (
    <section className="project-journey-pager" aria-labelledby="journey-pager-title" onTouchStart={(event) => { touchStart.current = event.changedTouches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
      const start = touchStart.current;
      const end = event.changedTouches[0]?.clientX;
      if (start !== null && end !== undefined && Math.abs(end - start) > 45) move(slide + (end > start ? 1 : -1));
      touchStart.current = null;
    }}>
      <div className="project-journey-pager-meta"><span>{projectName}</span><small>שלב {slide + 1} מתוך 4</small></div>
      <div className="project-journey-slide" aria-live="polite">
        <span aria-hidden="true">{String(slide + 1).padStart(2, "0")}</span>
        <p>{portalJourneyPhases[slide]}</p>
        <h1 id="journey-pager-title">{slideCopy[slide]?.title}</h1>
        <p>{slideCopy[slide]?.detail}</p>
        <strong>{slide + 1 < phaseIndex ? "הושלם" : slide + 1 === phaseIndex ? "השלב הנוכחי" : "בהמשך"}</strong>
      </div>
      <div className="project-journey-controls">
        <button type="button" aria-label="השלב הקודם" disabled={slide === 0} onClick={() => move(slide - 1)}>→</button>
        <div aria-label={`שקופית ${slide + 1} מתוך 4`}>{portalJourneyPhases.map((phase, index) => <button key={phase} type="button" aria-label={`מעבר לשלב ${index + 1}: ${phase}`} aria-current={index === slide ? "step" : undefined} onClick={() => move(index)} />)}</div>
        <button type="button" aria-label="השלב הבא" disabled={slide === 3} onClick={() => move(slide + 1)}>←</button>
      </div>
    </section>
  );
}
