import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdminMobileOverview } from "../AdminMobileOverview";

const actions = [
  {
    id: "owner-action",
    owner: "systemize" as const,
    companyName: "GUESTO",
    projectName: "פורטל אורחים",
    title: "תוכנית המערכת מוכנה לפרסום",
    detail: "גרסה 2 · טיוטה נשמרה",
    cta: "פרסום ללקוח",
    actionHref: "/admin/projects/one?tab=documents",
    projectHref: "/admin/projects/one",
  },
  {
    id: "client-action",
    owner: "client" as const,
    companyName: "ATHLETETRACK",
    projectName: "אפליקציית מאמנים",
    title: "מילוי שאלון ההיכרות",
    detail: "השאלון ממתין ללקוח",
    cta: "צפייה בפרויקט",
    actionHref: "/admin/projects/two",
    projectHref: "/admin/projects/two",
  },
];

describe("AdminMobileOverview", () => {
  it("switches between the owner and client queues", () => {
    render(
      <AdminMobileOverview
        waitingOnMe={1}
        waitingOnClients={1}
        actions={actions}
      />
    );

    const mine = screen.getByRole("button", { name: "ממתין לי · 1" });
    const clients = screen.getByRole("button", { name: "ממתין ללקוח · 1" });

    expect(mine).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("תוכנית המערכת מוכנה לפרסום")).toBeInTheDocument();
    expect(screen.queryByText("מילוי שאלון ההיכרות")).not.toBeInTheDocument();

    fireEvent.click(clients);

    expect(clients).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("מילוי שאלון ההיכרות")).toBeInTheDocument();
    expect(screen.queryByText("תוכנית המערכת מוכנה לפרסום")).not.toBeInTheDocument();
  });
});
