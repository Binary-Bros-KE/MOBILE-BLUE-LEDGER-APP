import { useSyncExternalStore } from "react";
import { hasProfileFeature } from "./custom-profiles";

/**
 * Whether this business runs Customer Order Requests (custom profile "orderApprovals"), and what the
 * signed-in employee may do about it — set once by AppShell from /mobile/me, read anywhere with
 * useOrderApprovals(). With it on, only someone who can approve requests creates or changes an
 * invoice directly (SERVER enforces the same in assertMayInvoiceDirectly); everyone else's "New
 * Invoice" places a request, and direct-invoice buttons (Edit, Duplicate, Convert to Invoice, Put on
 * Account) are hidden from them.
 */
export type OrderApprovalsState = {
  profiles: string[];
  enabled: boolean;
  canApprove: boolean;
  /** False when this employee must place a request instead of invoicing directly. */
  directInvoicing: boolean;
};

let state: OrderApprovalsState = { profiles: [], enabled: false, canApprove: false, directInvoicing: true };
const listeners = new Set<() => void>();

export function setOrderApprovalsState(profiles: string[], canApprove: boolean): void {
  const enabled = hasProfileFeature(profiles, "orderApprovals");
  const next: OrderApprovalsState = { profiles, enabled, canApprove, directInvoicing: !enabled || canApprove };
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOrderApprovals(): OrderApprovalsState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
