"use client";
// Required: project update images open in an accessible modal viewer.

import Image from "next/image";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import type { BuildUpdateImage } from "./types";

const slotLabels = { before: "לפני", after: "אחרי" } as const;

export function UpdateImageGallery({ images }: { readonly images: readonly BuildUpdateImage[] }) {
  const [active, setActive] = useState<BuildUpdateImage | null>(null);
  const available = images.filter((item) => item.url !== null);
  if (available.length === 0) return null;

  /*
   * "לפני / אחרי" is a comparison, and a comparison needs two things. Most updates are
   * simply screenshots of the app as it now stands — captioning a lone screenshot "אחרי"
   * invites the client to look for a "before" that was never taken.
   */
  const isComparison = available.length > 1;
  const captionFor = (item: BuildUpdateImage) =>
    isComparison ? slotLabels[item.slot] : null;

  return (
    <>
      <div
        className="build-update-images"
        data-single={!isComparison || undefined}
        role="group"
        aria-label={isComparison ? "תמונות לפני ואחרי" : "תמונה מהעדכון"}
      >
        {available.map((item) => {
          const caption = captionFor(item);
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setActive(item)}
              aria-label={
                caption
                  ? `פתיחת תמונת ${caption} במסך מלא`
                  : `פתיחת התמונה במסך מלא — ${item.altText}`
              }
            >
              <Image src={item.url!} width={640} height={420} alt={item.altText} unoptimized />
              {caption ? <span>{caption}</span> : null}
            </button>
          );
        })}
      </div>
      <Dialog
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title={
          active && isComparison ? `תמונת ${slotLabels[active.slot]}` : "תמונה מהעדכון"
        }
        className="build-update-image-dialog"
      >
        {active?.url ? <Image src={active.url} width={1280} height={900} alt={active.altText} unoptimized /> : null}
      </Dialog>
    </>
  );
}
