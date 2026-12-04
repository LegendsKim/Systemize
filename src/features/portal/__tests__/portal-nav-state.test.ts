import { describe, expect, it } from "vitest";
import {
  isCurrentPortalRoute,
  portalNavItems,
  portalSecondaryNavItems,
  resolvePortalNavHref,
} from "../portal-nav-state";

/** The tab that would be highlighted on a given screen, by label. */
function activeLabels(pathname: string): string[] {
  return [...portalNavItems, ...portalSecondaryNavItems]
    .filter((item) => isCurrentPortalRoute(pathname, item.match))
    .map((item) => item.label);
}

describe("isCurrentPortalRoute", () => {
  it("highlights exactly one destination on every portal screen", () => {
    const screens = [
      "/portal",
      "/portal/actions",
      "/portal/documents",
      "/portal/documents/2f9c1f28-0000-4000-8000-000000000000",
      "/portal/notifications",
      "/portal/settings",
      "/portal/projects",
      "/portal/projects/2f9c1f28-0000-4000-8000-000000000000",
      "/portal/projects/2f9c1f28-0000-4000-8000-000000000000/discovery",
      "/portal/projects/2f9c1f28-0000-4000-8000-000000000000/updates",
    ];

    for (const screen of screens) {
      expect(activeLabels(screen), screen).toHaveLength(1);
    }
  });

  it("puts each screen under the destination it belongs to", () => {
    expect(activeLabels("/portal")).toEqual(["בית"]);
    expect(activeLabels("/portal/actions")).toEqual(["פעולות"]);
    expect(activeLabels("/portal/documents")).toEqual(["מסמכים"]);
    expect(activeLabels("/portal/notifications")).toEqual(["עוד"]);
    expect(activeLabels("/portal/settings")).toEqual(["עוד"]);
    expect(
      activeLabels("/portal/projects/2f9c1f28-0000-4000-8000-000000000000")
    ).toEqual(["פרויקט"]);
  });

  it("keeps build updates inside the project destination", () => {
    // PRODUCT §12: updates are a segment of "פרויקט", never a tab of their own.
    expect(
      activeLabels("/portal/projects/2f9c1f28-0000-4000-8000-000000000000/updates")
    ).toEqual(["פרויקט"]);
  });

  it("does not leave home lit up on every screen", () => {
    // The fault a naive prefix test produces, and the reason `בית` matches exactly.
    expect(activeLabels("/portal/actions")).not.toContain("בית");
    expect(activeLabels("/portal/documents")).not.toContain("בית");
  });

  it("treats a trailing slash as the same screen", () => {
    expect(activeLabels("/portal/")).toEqual(["בית"]);
    expect(activeLabels("/portal/actions/")).toEqual(["פעולות"]);
  });

  it("does not match a route that merely starts with the same letters", () => {
    expect(activeLabels("/portal/actionsomething")).toEqual([]);
  });

  it("keeps the prominent action tab from claiming other screens", () => {
    // The reported bug: "פעולות" stayed marked no matter where the visitor was.
    for (const screen of ["/portal", "/portal/documents", "/portal/settings"]) {
      expect(activeLabels(screen), screen).not.toContain("פעולות");
    }
  });
});

describe("portal navigation", () => {
  it("offers the five destinations required by PRODUCT §12", () => {
    expect(portalNavItems.map((item) => item.label)).toEqual([
      "בית",
      "פרויקט",
      "פעולות",
      "מסמכים",
      "עוד",
    ]);
  });

  /*
   * The bar carries no standing emphasis of its own. A permanently tinted "פעולות" read
   * as a second selected tab next to the real one, so the only highlight left is
   * aria-current — and that one is decided by the route.
   */
  it("gives no destination a highlight that outlives the route", () => {
    expect(
      portalNavItems.filter(
        (item) => "primary" in (item as unknown as Record<string, unknown>)
      )
    ).toHaveLength(0);
  });
});

describe("resolvePortalNavHref", () => {
  const projectItem = portalNavItems.find((item) => item.label === "פרויקט");
  const homeItem = portalNavItems.find((item) => item.label === "בית");

  it("sends the project tab straight to the client's own project", () => {
    expect(
      resolvePortalNavHref(projectItem!, "2f9c1f28-0000-4000-8000-000000000000")
    ).toBe("/portal/projects/2f9c1f28-0000-4000-8000-000000000000");
  });

  it("falls back to the index when no project is known yet", () => {
    expect(resolvePortalNavHref(projectItem!, null)).toBe("/portal/projects");
  });

  it("leaves every other destination alone", () => {
    expect(
      resolvePortalNavHref(homeItem!, "2f9c1f28-0000-4000-8000-000000000000")
    ).toBe("/portal");
  });
});
