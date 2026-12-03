export const adminProjectTabs = [
  { id: "overview", label: "סקירה" },
  { id: "client", label: "לקוח וגישה" },
  { id: "discovery", label: "אפיון" },
  { id: "documents", label: "מסמכים" },
  { id: "build", label: "עדכון ללקוח" },
  { id: "commercial", label: "תשלומים" },
  { id: "activity", label: "היסטוריה" },
] as const;

export type AdminProjectTab = (typeof adminProjectTabs)[number]["id"];

export function resolveAdminProjectTab(value: string | undefined): AdminProjectTab {
  return adminProjectTabs.some((tab) => tab.id === value)
    ? (value as AdminProjectTab)
    : "overview";
}

export function adminProjectTabHref(projectId: string, tab: AdminProjectTab): string {
  return `/admin/projects/${projectId}?tab=${tab}`;
}
