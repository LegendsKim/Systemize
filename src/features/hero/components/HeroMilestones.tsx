"use client";
// Required: selecting a milestone opens an accessible modal dialog.

import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import {
  landscapePlate,
  milestones,
  portraitCrop,
  toPercent,
  type Milestone,
} from "../hero-geometry";

function PinMarker() {
  return (
    <svg
      className="hero-pin"
      viewBox="0 0 24 34"
      width="26"
      height="37"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 33.2C12 33.2 22.4 20.6 22.4 12.4A10.4 10.4 0 1 0 1.6 12.4C1.6 20.6 12 33.2 12 33.2Z"
        fill="var(--color-primary)"
      />
      <circle cx="12" cy="12" r="4" fill="var(--color-text-on-primary)" />
    </svg>
  );
}

/**
 * The window the portrait composition shows, as custom properties for `hero.css`, so the
 * crop is defined once in `hero-geometry.ts` and not repeated in the stylesheet.
 */
const CROP_STYLE = {
  "--hero-plate-w": landscapePlate.width,
  "--hero-plate-h": landscapePlate.height,
  "--hero-crop-x": portraitCrop.x,
  "--hero-crop-y": portraitCrop.y,
  "--hero-crop-w": portraitCrop.width,
  "--hero-crop-h": portraitCrop.height,
} as CSSProperties;

/**
 * The milestone markers, with the artwork passed in as `children` so both share one box.
 * The artwork stays server-rendered; only the dialog state lives on the client.
 */
export function HeroMilestones({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<Milestone | null>(null);

  return (
    <>
      <div className="hero-milestone-map" style={CROP_STYLE}>
        {children}

        <ol className="hero-milestones">
          {milestones.map((milestone, index) => {
            const style = {
              "--hero-x": toPercent(milestone.point.x, landscapePlate.width),
              "--hero-y": toPercent(milestone.point.y, landscapePlate.height),
              "--hero-marker-delay": `${1.15 + index * 0.3}s`,
            } as CSSProperties;

            return (
              <li
                key={milestone.id}
                className={`hero-milestone hero-milestone--${milestone.marker}`}
                style={style}
              >
                <button
                  type="button"
                  className="hero-milestone-link"
                  aria-haspopup="dialog"
                  aria-label={`${milestone.description}. ${milestone.summary}. לפתיחת מידע נוסף`}
                  onClick={() => setSelected(milestone)}
                >
                  <span className="hero-milestone-number" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="hero-milestone-label">{milestone.label}</span>
                  <span className="hero-milestone-summary">{milestone.summary}</span>
                </button>
                {milestone.marker === "pin" && (
                  <>
                    <PinMarker />
                    <span className="hero-pin-pulse" aria-hidden="true" />
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.label ?? ""}
        description={selected?.summary}
        className="hero-milestone-dialog"
      >
        {selected && (
          <div className="hero-dialog-body">
            <div className="hero-dialog-status" aria-hidden="true">
              <span />
              PROCESS_STAGE_{selected.id.toUpperCase()}
            </div>
            <p>{selected.detail}</p>
            <ul>
              {selected.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
            <a href="#process" onClick={() => setSelected(null)}>
              לראות את התהליך המלא
            </a>
          </div>
        )}
      </Dialog>
    </>
  );
}
