"use client";
// Required: online status is a browser-only external store.

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function PortalOfflineNotice() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return online ? null : (
    <div className="portal-offline-notice" role="status" aria-live="polite">
      אין כרגע חיבור לרשת. אפשר להמשיך לקרוא תוכן שנשמר במכשיר; כדי לבצע פעולה יש להתחבר מחדש.
    </div>
  );
}
