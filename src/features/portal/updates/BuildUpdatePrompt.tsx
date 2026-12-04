"use client";
// Required: copying to the clipboard is a browser API and needs a transient confirmation.

import { useEffect, useState } from "react";

/**
 * Copies the generated prompt to the clipboard.
 *
 * The prompt itself is never rendered: it is machine input for another tool, and a wall
 * of JSON on a phone only buries the one control that matters.
 */
export function CopyPromptButton({
  prompt,
  className = "build-update-prompt-copy",
}: {
  readonly prompt: string;
  readonly className?: string;
}) {
  const [copied, setCopied] = useState(false);

  // A message about a moment, so it clears itself. The timer is cleared on unmount and
  // whenever another copy restarts it.
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      // Clipboard access can be refused by the browser. Nothing is lost — the operator
      // can press it again — so this does not deserve an error banner.
      setCopied(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        data-copied={copied || undefined}
        onClick={() => void copy()}
      >
        {copied ? "הועתק ✓" : "העתק פרומט"}
      </button>
      {/* The visible label already changed; this announces the same to a screen reader. */}
      <span aria-live="polite" className="admin-sr-only">
        {copied ? "הפרומט הועתק ללוח" : ""}
      </span>
    </>
  );
}

/** The standalone panel, used where there is no AUTO-FILL box to sit inside. */
export function BuildUpdatePrompt({ prompt }: { readonly prompt: string }) {
  return (
    <section className="build-update-prompt" aria-labelledby="build-update-prompt-title">
      <p className="admin-eyebrow">שלב 1</p>
      <h3 id="build-update-prompt-title">הפרומט לשליחה ל־AI</h3>
      <p className="build-update-prompt-lede">
        מעתיקים ומדביקים ל־AI שאתם עובדים איתו, יחד עם סיכום הסשן. הפרומט כולל את מזהי
        המשימות של הפרויקט הזה, כדי שההצעות יחזרו מקושרות לתוכנית המסירה.
      </p>
      <CopyPromptButton prompt={prompt} />
    </section>
  );
}
