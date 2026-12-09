"use client";

import { GoodsReceiptRequestSheet } from "../goods-received/ReceiptApprovals";
import { ExpenseDetailModal } from "../ExpenseDetailModal";
import { useEffect, useState } from "react";
import { Ban, CheckCircle2, ChevronRight, FileX2, PackageCheck, Receipt, Smartphone, Undo2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ExpenseListItem, GoodsReceiptRequest, InvoiceCancellationApprovalItem, RecentApprovalDecision } from "@/lib/types";
import { ApprovalCard } from "../ApprovalCard";
import { ApprovalDecisionModal } from "../ApprovalDecisionModal";
import { DocumentDetailModal } from "../DocumentDetailModal";
import { SaleAdjustmentApprovals } from "../SaleAdjustmentApprovals";
import { PendingExpenses } from "../expenses/PendingExpenses";
import { formatCents } from "@/lib/money";

/** Void and return requests (SaleAdjustmentApprovals) and every invoice-cancellation request still
 * awaiting a decision. Cancellations: tenant-wide (not location-filtered
 * — an approver needs to see requests from every storefront, same as DESKTOP's own Approvals inbox).
 * Same dashed-timeline list pattern as InvoicesTab/SalesTab. */
export function ApprovalsTab() {
  const [items, setItems] = useState<InvoiceCancellationApprovalItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<InvoiceCancellationApprovalItem | null>(null);
  const [recent, setRecent] = useState<RecentApprovalDecision[] | null>(null);
  const [openSaleId, setOpenSaleId] = useState<string | null>(null);
  // Decision History: an expense or Goods Received request opens its own details here.
  const [openExpense, setOpenExpense] = useState<ExpenseListItem | null>(null);
  const [openReceipt, setOpenReceipt] = useState<GoodsReceiptRequest | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  function openDecision(entry: RecentApprovalDecision): (() => void) | null {
    if (entry.saleId) {
      const saleId = entry.saleId;
      return () => setOpenSaleId(saleId);
    }
    if (entry.kind !== "expense" && entry.kind !== "goods_received") return null;
    return () => {
      setOpenError(null);
      const loading = entry.kind === "expense" ? api.getExpense(entry.id).then(setOpenExpense) : api.getGoodsReceiptRequest(entry.id).then(setOpenReceipt);
      loading.catch((err) => setOpenError(err instanceof ApiError ? err.message : "Could not open it."));
    };
  }

  function loadRecent(): void {
    api
      .listRecentApprovalDecisions()
      .then(setRecent)
      .catch(() => setRecent([]));
  }

  function load(): void {
    api
      .listPendingInvoiceCancellations()
      .then(setItems)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load pending approvals."));
    loadRecent();
  }

  function refresh(): void {
    setError(null);
    load();
  }

  useEffect(load, []);

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur">
        <p className="text-xs font-bold text-navy/50">Pending Approvals</p>
      </div>

      <div className="px-4 py-4">
        <PendingExpenses onDecided={loadRecent} />
        <SaleAdjustmentApprovals onDecided={loadRecent} />
        {items && items.length > 0 && <p className="mb-2 text-xs font-bold text-navy/50">Invoice Cancellations</p>}
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!items && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {items && items.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-14 text-center">
            <CheckCircle2 className="size-6 text-navy/25" aria-hidden="true" />
            <p className="text-sm text-navy/50">No pending requests — you&apos;re all caught up.</p>
          </div>
        )}

        {items && items.length > 0 && (
          <div className="relative">
            <div className="pointer-events-none absolute top-2 bottom-2 left-3 border-l-2 border-dashed border-navy/20" aria-hidden="true" />
            <div className="space-y-3 pl-7">
              {items.map((item) => (
                <div key={item.id} className="relative">
                  <span
                    className="pointer-events-none absolute top-9 -left-[19px] size-2 -translate-y-1/2 rounded-full border-2 border-navy/25 bg-cream-dark"
                    aria-hidden="true"
                  />
                  <ApprovalCard item={item} onSelect={() => setSelected(item)} />
                </div>
              ))}
            </div>
          </div>
        )}

        {recent && recent.length > 0 && (
          <section className="mt-6">
            <p className="mb-2 text-xs font-bold text-navy/50">Decision History</p>
            {openError && <p className="mb-2 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{openError}</p>}
            <div className="space-y-2">
              {recent.map((entry) => (
                <RecentDecisionRow key={`${entry.kind}-${entry.id}`} entry={entry} onOpen={openDecision(entry)} />
              ))}
            </div>
          </section>
        )}
      </div>

      {openSaleId && <DocumentDetailModal saleId={openSaleId} onClose={() => setOpenSaleId(null)} />}
      {openExpense && <ExpenseDetailModal expense={openExpense} onClose={() => setOpenExpense(null)} />}
      {openReceipt && (
        <GoodsReceiptRequestSheet
          request={openReceipt}
          onClose={() => setOpenReceipt(null)}
          onChanged={() => {
            setOpenReceipt(null);
            loadRecent();
          }}
        />
      )}

      {selected && (
        <ApprovalDecisionModal
          item={selected}
          onClose={() => setSelected(null)}
          onDecided={() => {
            setSelected(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

/** Each kind of decision has its own colour: the bar on the card's left and its type pill. */
const KIND_STYLE: Record<RecentApprovalDecision["kind"], { label: string; color: string; background: string; Icon: typeof Ban }> = {
  invoice_cancellation: { label: "Invoice Cancellation", color: "#b42318", background: "#fdecea", Icon: FileX2 },
  void: { label: "Void", color: "#9f1d6b", background: "#fbe9f3", Icon: Ban },
  return: { label: "Return", color: "#b45309", background: "#fdf2e2", Icon: Undo2 },
  expense: { label: "Expense", color: "#6d3fc0", background: "#f1eafd", Icon: Receipt },
  goods_received: { label: "Goods Received", color: "#0f766e", background: "#e3f5f2", Icon: PackageCheck },
};

/** One decided request. Voids, returns and cancellations open the receipt/invoice they were about;
 * expenses and Goods Received requests open their own details. */
function RecentDecisionRow({ entry, onOpen }: { entry: RecentApprovalDecision; onOpen: (() => void) | null }) {
  const style = KIND_STYLE[entry.kind];
  const approved = entry.status === "approved";
  const when = entry.decidedAt
    ? new Date(entry.decidedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : null;
  const body = (
    <>
      <span className="absolute inset-y-0 left-0 w-1.5 rounded-l-lg" style={{ background: style.color }} aria-hidden="true" />
      <style.Icon className="size-4 flex-none" style={{ color: style.color }} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wide uppercase" style={{ color: style.color, background: style.background }}>
            {style.label}
          </span>
          <p className="min-w-0 truncate text-xs font-bold text-navy">
            {entry.documentNumber ?? "—"}
            {entry.creditNoteNumber ? ` · ${entry.creditNoteNumber}` : ""}
          </p>
        </div>
        {entry.amountCents != null && <p className="text-xs font-bold text-navy">{formatCents(entry.amountCents, entry.currency ?? "KES")}</p>}
        {entry.reason && <p className="line-clamp-2 text-[11px] text-navy/60">{entry.reason}</p>}
        {entry.requestedByName && <p className="truncate text-[11px] text-navy/50">Requested by {entry.requestedByName}</p>}
        <p className="truncate text-[11px] text-navy/50">
          {approved ? "Approved" : "Rejected"} by {entry.decidedByName ?? "—"}
          {when ? ` · ${when}` : ""}
          {entry.locationName ? ` · ${entry.locationName}` : ""}
        </p>
        {entry.device && (
          <p className="flex items-center gap-1 truncate text-[11px] text-navy/40">
            <Smartphone className="size-3 flex-none" aria-hidden="true" />
            {entry.device}
          </p>
        )}
      </div>
      <span
        className={`flex-none rounded-full border border-dashed px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${
          approved ? "border-green text-green" : "border-red/60 text-red"
        }`}
      >
        {approved ? "Approved" : "Rejected"}
      </span>
      {onOpen && <ChevronRight className="size-4 flex-none text-navy/30" aria-hidden="true" />}
    </>
  );
  const className = "relative flex w-full items-start gap-3 overflow-hidden rounded-lg bg-white py-2.5 pr-3 pl-4 text-left shadow-sm";
  return onOpen ? (
    <button type="button" onClick={onOpen} className={`${className} active:bg-cream-dark`}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
