/*
 * Deliberately not in `decision-actions.ts`.
 *
 * A `"use server"` module may export async functions and nothing else — every export
 * becomes a callable server endpoint. Exporting the initial-state object from there made
 * the module fail to evaluate ("can only export async functions, found object"), which
 * took down every screen that imported it.
 */
export interface DocumentDecisionState {
  readonly status: "idle" | "success" | "error";
  readonly message: string;
}

export const initialDocumentDecisionState: DocumentDecisionState = {
  status: "idle",
  message: "",
};
