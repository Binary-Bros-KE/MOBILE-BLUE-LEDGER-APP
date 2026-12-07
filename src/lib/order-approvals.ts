import { useSyncExternalStore } from "react";
import { hasProfileFeature } from "./custom-profiles";

/**
 * Whether this business runs Customer Order Requests (custom profile "orderApprovals"), and what the
 * signed-in employee may do about it — set once by AppShell from /mobile/me, read anywhere with
 * useOrderApprovals(). With it on, only someone who can approve requests creates or changes an
 * invoice directly (SERVER enforces the same in assertMayInvoiceDirectly); everyone else's "New
 * Invoice" places a request, and direct-invoice buttons (Edit, Convert to Invoice, Put on
 * Account) are hidden from them.
 */
export type OrderApprovalsState = {
  profiles: string[];
  enabled: boolean;
  canApprove: boolean;
  /** False when this employee must place a request instead of invoicing directly. */
  directInvoicing: boolean;
  /** Custom profile feature "superAdminPayments": false unless a Super Admin, who alone records a
   * payment on an existing invoice (Record Payment, Collect Payment). SERVER refuses the rest. */
  recordsPayments: boolean;
  /** Custom profile feature "superAdminExports": false unless a Super Admin, who alone exports files
   * (Excel, CSV) and sees customer statements. Individual documents stay open. SERVER refuses the rest. */
  mayExport: boolean;
  /** Custom profile feature "superAdminPurchaseLedger": false unless a Super Admin, who alone sees
   * purchase movements in the Stock Ledger (SERVER leaves them out for everyone else). */
  seesPurchaseMoves: boolean;
};

let state: OrderApprovalsState = { profiles: [], enabled: false, canApprove: false, directInvoicing: true, recordsPayments: true, mayExport: true, seesPurchaseMoves: true };
const listeners = new Set<() => void>();

export function setOrderApprovalsState(profiles: string[], canApprove: boolean, isSuperAdmin: boolean): void {
  const enabled = hasProfileFeature(profiles, "orderApprovals");
  const recordsPayments = isSuperAdmin || !hasProfileFeature(profiles, "superAdminPayments");
  const mayExport = isSuperAdmin || !hasProfileFeature(profiles, "superAdminExports");
  const seesPurchaseMoves = isSuperAdmin || !hasProfileFeature(profiles, "superAdminPurchaseLedger");
  const next: OrderApprovalsState = { profiles, enabled, canApprove, directInvoicing: !enabled || canApprove, recordsPayments, mayExport, seesPurchaseMoves };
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
