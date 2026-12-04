"use client";
// Required: follows the visitor's cookie choice as it changes in the browser.

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COOKIE_PREFERENCES_CHANGED_EVENT,
  type CookiePreferences,
} from "../cookie-preferences";

/**
 * Vercel Web Analytics, loaded only after the visitor allows the "anonymous measurement"
 * category, and silenced again the moment they withdraw it.
 *
 * Vercel Web Analytics sets no cookies and keeps no identifier across days, but the
 * consent banner promises that optional categories stay off until chosen, so the script
 * is not even requested before that.
 *
 * A loaded script cannot be unloaded, so withdrawal is honoured in `beforeSend`: every
 * event after it is dropped until the next page load, which then does not load it.
 */
export function ConsentedAnalytics({
  initialPreferences,
}: {
  initialPreferences: CookiePreferences | null;
}) {
  const initiallyAllowed = initialPreferences?.analytics === true;
  const allowedRef = useRef(initiallyAllowed);
  // Once loaded, stays mounted so `beforeSend` keeps filtering until the page unloads.
  const [loaded, setLoaded] = useState(initiallyAllowed);

  useEffect(() => {
    function onChange(event: Event) {
      const next = (event as CustomEvent<CookiePreferences>).detail?.analytics === true;
      allowedRef.current = next;
      if (next) setLoaded(true);
    }
    window.addEventListener(COOKIE_PREFERENCES_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(COOKIE_PREFERENCES_CHANGED_EVENT, onChange);
  }, []);

  const beforeSend = useCallback(
    (event: BeforeSendEvent) => (allowedRef.current ? event : null),
    []
  );

  return loaded ? <Analytics beforeSend={beforeSend} /> : null;
}
