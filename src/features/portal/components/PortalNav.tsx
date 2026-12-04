"use client";
// Required: the current-page state depends on the active route, and a Server Component
// layout has no access to the pathname.

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  isCurrentPortalRoute,
  portalNavItems,
  portalSecondaryNavItems,
  resolvePortalNavHref,
} from "@/features/portal/portal-nav-state";

interface PortalNavProps {
  /** The floating bar carries the five destinations fixed by docs/PRODUCT.md §12. */
  readonly variant: "desktop" | "mobile";
  readonly actionCount?: number;
  /** Lets "פרויקט" land on the client's own project instead of the index. */
  readonly primaryProjectId?: string | null;
}

/*
 * Drawn on the same 24 grid at the same 1.6–1.75 stroke as the console's `icons` map, so
 * the two bars read as one family. Each entry is a list of subpaths.
 */
const navIcons: Record<string, readonly string[]> = {
  "/portal": ["M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4v-9.5Z"],
  "/portal/projects": ["M12 3 3 7.5l9 4.5 9-4.5L12 3Z", "m3 12 9 4.5 9-4.5", "m3 16.5 9 4.5 9-4.5"],
  "/portal/actions": ["M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z", "m8.5 12 2.5 2.5 4.5-5"],
  "/portal/documents": ["M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4Z", "M14 3v4h4", "M9 13h6M9 17h4"],
  "/portal/settings": ["M4.5 4.5h5v5h-5z", "M14.5 4.5h5v5h-5z", "M4.5 14.5h5v5h-5z", "M14.5 14.5h5v5h-5z"],
};

export function PortalNav({
  variant,
  actionCount = 0,
  primaryProjectId = null,
}: PortalNavProps) {
  const pathname = usePathname();
  const items =
    variant === "desktop"
      ? [...portalNavItems, ...portalSecondaryNavItems]
      : portalNavItems;

  return (
    <nav
      className={
        variant === "desktop" ? "portal-desktop-nav" : "portal-mobile-nav"
      }
      aria-label="ניווט באזור האישי"
    >
      {items.map((item) => {
        const current = isCurrentPortalRoute(pathname, item.match);

        return (
          <Link
            key={item.href}
            href={resolvePortalNavHref(item, primaryProjectId)}
            /*
             * `aria-current` is the state; the styling hangs off it rather than off a
             * second class. One source of truth means the highlight a sighted user sees
             * and the position a screen reader announces cannot disagree.
             */
            aria-current={current ? "page" : undefined}
          >
            {variant === "mobile" ? (
              /*
               * The badge is anchored to the icon, not to the link. Positioning it against
               * the cell meant its offset depended on how many tabs shared the bar, and at
               * five across it drifted onto the glyph.
               */
              <span className="portal-nav-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  {(navIcons[item.href] ?? []).map((path) => (
                    <path
                      key={path}
                      d={path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}
                </svg>
                {item.href === "/portal/actions" && actionCount > 0 ? (
                  <span className="portal-nav-count">
                    <span aria-hidden="true">{actionCount > 9 ? "9+" : actionCount}</span>
                    <span className="admin-sr-only">
                      {actionCount} פעולות שממתינות לך
                    </span>
                  </span>
                ) : null}
              </span>
            ) : null}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
