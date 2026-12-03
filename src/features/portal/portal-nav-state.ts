export interface PortalNavItem {
  readonly href: string;
  readonly label: string;
  readonly match:
    | { readonly exact: string }
    | { readonly prefix: string }
    | { readonly prefixes: readonly string[] };
}

/*
 * docs/PRODUCT.md §12 fixes five persistent destinations. They are a product decision,
 * not a layout one: build updates are a segment inside "פרויקט" and notifications and
 * settings sit under "עוד", so neither may be promoted to a tab of its own.
 */
export const portalNavItems: readonly PortalNavItem[] = [
  { href: "/portal", label: "בית", match: { exact: "/portal" } },
  {
    href: "/portal/projects",
    label: "פרויקט",
    match: { prefix: "/portal/projects" },
  },
  {
    href: "/portal/actions",
    label: "פעולות",
    match: { prefix: "/portal/actions" },
  },
  {
    href: "/portal/documents",
    label: "מסמכים",
    match: { prefix: "/portal/documents" },
  },
  {
    href: "/portal/settings",
    label: "עוד",
    match: { prefixes: ["/portal/settings", "/portal/notifications"] },
  },
];

export const portalSecondaryNavItems: readonly PortalNavItem[] = [];

/**
 * "פרויקט" points at whichever project the client is actually in. The index route
 * resolves the rest — a single project redirects, several list, none explains itself —
 * so the bar never has to know how many there are.
 */
export function resolvePortalNavHref(
  item: PortalNavItem,
  primaryProjectId: string | null
): string {
  if (item.href === "/portal/projects" && primaryProjectId) {
    return `/portal/projects/${primaryProjectId}`;
  }
  return item.href;
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isCurrentPortalRoute(pathname: string, match: PortalNavItem["match"]): boolean {
  const normalized = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if ("exact" in match) return normalized === match.exact;
  if ("prefix" in match) return matchesPrefix(normalized, match.prefix);
  return match.prefixes.some((prefix) => matchesPrefix(normalized, prefix));
}
