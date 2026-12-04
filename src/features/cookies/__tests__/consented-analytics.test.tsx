import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { BeforeSendEvent } from "@vercel/analytics/next";
import { ConsentedAnalytics } from "../components/ConsentedAnalytics";
import {
  allCookiePreferences,
  COOKIE_PREFERENCES_CHANGED_EVENT,
  necessaryOnlyCookiePreferences,
  type CookiePreferences,
} from "../cookie-preferences";

let lastBeforeSend: ((event: BeforeSendEvent) => BeforeSendEvent | null) | undefined;

vi.mock("@vercel/analytics/next", () => ({
  Analytics: ({ beforeSend }: { beforeSend: typeof lastBeforeSend }) => {
    lastBeforeSend = beforeSend;
    return <span data-testid="vercel-analytics" />;
  },
}));

const pageview: BeforeSendEvent = { type: "pageview", url: "https://example.test/" };

function announce(preferences: CookiePreferences) {
  act(() => {
    window.dispatchEvent(
      new CustomEvent(COOKIE_PREFERENCES_CHANGED_EVENT, { detail: preferences })
    );
  });
}

describe("ConsentedAnalytics", () => {
  it("does not load analytics without a choice", () => {
    render(<ConsentedAnalytics initialPreferences={null} />);
    expect(screen.queryByTestId("vercel-analytics")).toBeNull();
  });

  it("does not load analytics when only necessary cookies are allowed", () => {
    render(<ConsentedAnalytics initialPreferences={necessaryOnlyCookiePreferences} />);
    expect(screen.queryByTestId("vercel-analytics")).toBeNull();
  });

  it("loads analytics when measurement was already allowed", () => {
    render(<ConsentedAnalytics initialPreferences={allCookiePreferences} />);
    expect(screen.getByTestId("vercel-analytics")).toBeTruthy();
    expect(lastBeforeSend?.(pageview)).toEqual(pageview);
  });

  it("loads analytics as soon as the visitor allows measurement", () => {
    render(<ConsentedAnalytics initialPreferences={null} />);
    announce(allCookiePreferences);
    expect(screen.getByTestId("vercel-analytics")).toBeTruthy();
    expect(lastBeforeSend?.(pageview)).toEqual(pageview);
  });

  it("drops every event after the visitor withdraws measurement", () => {
    render(<ConsentedAnalytics initialPreferences={allCookiePreferences} />);
    announce(necessaryOnlyCookiePreferences);
    expect(lastBeforeSend?.(pageview)).toBeNull();
  });
});
