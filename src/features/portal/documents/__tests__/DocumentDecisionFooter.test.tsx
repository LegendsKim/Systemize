import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentDecisionFooter } from "../DocumentDecisionFooter";

const actions = vi.hoisted(() => ({
  decision: vi.fn(async () => ({ status: "success", message: "ok" })),
  signature: vi.fn(async () => ({ status: "success", message: "ok" })),
  refresh: vi.fn(),
}));

vi.mock("../decision-actions", () => ({
  submitDocumentDecision: actions.decision,
  submitDocumentSignature: actions.signature,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: actions.refresh }) }));

const baseProps = {
  versionId: "11111111-1111-4111-8111-111111111111",
  projectId: "22222222-2222-4222-8222-222222222222",
  approveIdempotencyKey: "33333333-3333-4333-8333-333333333333",
  changesIdempotencyKey: "44444444-4444-4444-8444-444444444444",
  pdfHref: "/api/documents/1/pdf",
  projectHref: "/portal/projects/2",
  approveLabel: "אישור התוכנית",
  currentNote: null,
  requiresSignature: true,
  developmentOptions: [
    { name: "MVP", priceAgorot: 1_200_000, scope: "Focused system", recommended: false },
    { name: "Full", priceAgorot: 2_200_000, scope: "Full automation", recommended: true },
  ],
  supportPlans: [
    { name: "Basic", monthlyPriceAgorot: 45_000, coverage: "Monthly support" },
  ],
  signerName: "ישראל ישראלי",
} as const;

describe("DocumentDecisionFooter signature gate", () => {
  beforeEach(() => {
    actions.decision.mockClear();
    actions.signature.mockClear();
    actions.refresh.mockClear();
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    Object.defineProperties(HTMLCanvasElement.prototype, {
      getContext: {
        configurable: true,
        value: () => ({
          beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(),
          clearRect: vi.fn(), scale: vi.fn(), drawImage: vi.fn(),
          set lineCap(_value: string) {}, set lineJoin(_value: string) {},
          set lineWidth(_value: number) {}, set strokeStyle(_value: string) {},
        }),
      },
      toDataURL: {
        configurable: true,
        value: () => `data:image/png;base64,${"A".repeat(300)}`,
      },
      setPointerCapture: { configurable: true, value: vi.fn() },
      releasePointerCapture: { configurable: true, value: vi.fn() },
    });
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
  });

  it("does not treat a legacy approval without signature evidence as complete", () => {
    render(<DocumentDecisionFooter {...baseProps} currentDecision="approved" currentSignature={null} />);
    expect(screen.getByRole("button", { name: "אישור התוכנית" })).toBeInTheDocument();
    expect(screen.queryByText("התוכנית אושרה ונחתמה.")).not.toBeInTheDocument();
  });

  it("collects declarations, signer identity, and a drawn signature", async () => {
    render(<DocumentDecisionFooter {...baseProps} currentDecision={null} currentSignature={null} />);
    fireEvent.click(screen.getByRole("button", { name: "אישור התוכנית" }));
    const dialog = await screen.findByRole("dialog", { name: "אישור וחתימה על התוכנית" });
    expect(within(dialog).getByDisplayValue("ישראל ישראלי")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(3);
    const canvas = within(dialog).getByLabelText(/משטח חתימה/);
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 50, clientY: 35 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 50, clientY: 35 });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "אישור וחתימה" })).toBeEnabled());
  });

  it("shows signed evidence and the signed PDF link", () => {
    render(
      <DocumentDecisionFooter
        {...baseProps}
        currentDecision="approved"
        currentSignature={{
          signerName: "ישראל ישראלי",
          occurredAt: "2026-08-02T17:15:00.000Z",
          selectedOptionName: "MVP",
        }}
      />
    );
    expect(screen.getByText("התוכנית אושרה ונחתמה.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "הורדת PDF חתום" })).toHaveAttribute("href", baseProps.pdfHref);
  });
});
