"use client";

import { useState } from "react";
import { Check, Clock, Loader2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { GoodsReceiptRequest } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";

function dateText(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const STATUS_STYLE: Record<GoodsReceiptRequest["status"], string> = {
  pending: "border-red bg-red/10 text-red",
  approved: "border-green text-green",
  rejected: "border-red text-red",
};
const STATUS_LABEL: Record<GoodsReceiptRequest["status"], string> = { pending: "Waiting for approval", approved: "Approved", rejected: "Rejected" };

/**
 * Goods Received notes sent for approval (custom profile "receiptApprovals"). A Super Admin sees every
 * one waiting and approves (the stock moves then) or rejects with a reason; anyone else sees the ones
 * they sent and what became of them. Rendered above the Goods Received list.
 */
export function ReceiptApprovals({
  requests,
  onChanged,
}: {
  requests: GoodsReceiptRequest[];
  onChanged: (message: string) => void;
}) {
  const [open, setOpen] = useState<GoodsReceiptRequest | null>(null);
  if (requests.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-extrabold uppercase tracking-wider text-navy/50">Sent for approval</p>
      {requests.map((request) => (
        <button
          key={request.id}
          type="button"
          onClick={() => setOpen(request)}
          className="block w-full rounded-lg bg-white p-4 text-left shadow-sm"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-navy">{request.requestNumber}</p>
              <p className="text-[11px] text-navy/50">
                {dateText(request.requestedAt)} · by {request.requestedByName}
              </p>
            </div>
            <span className={`flex flex-none items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[request.status]}`}>
              {request.status === "pending" && <Clock className="size-3" aria-hidden="true" />}
              {STATUS_LABEL[request.status]}
            </span>
          </div>
          <p className="mt-2 text-xs font-bold text-navy">
            {request.fromLocationName ? `${request.fromLocationName} → ` : "Into "}
            {request.locationName} · {request.items.length} product{request.items.length === 1 ? "" : "s"}, {request.totalQuantity} units
          </p>
          {request.rejectReason && <p className="mt-1 text-[11px] font-semibold text-red">Reason: {request.rejectReason}</p>}
        </button>
      ))}

      {open && (
        <GoodsReceiptRequestSheet
          request={open}
          onClose={() => setOpen(null)}
          onChanged={(message) => {
            setOpen(null);
            onChanged(message);
          }}
        />
      )}
    </div>
  );
}

/** One request's details, with Approve / Reject when this person may decide it. Also opened from the
 * Approvals tab's Decision History. */
export function GoodsReceiptRequestSheet({
  request,
  onClose,
  onChanged,
}: {
  request: GoodsReceiptRequest;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(kind: "approve" | "reject"): Promise<void> {
    if (kind === "reject" && !reason.trim()) return setError("Give a reason for rejecting it.");
    setBusy(true);
    setError(null);
    try {
      const done = kind === "approve" ? await api.approveGoodsReceiptRequest(request.id) : await api.rejectGoodsReceiptRequest(request.id, reason.trim());
      onChanged(kind === "approve" ? `${done.requestNumber} approved — stock added at ${done.locationName}.` : `${done.requestNumber} rejected.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your decision.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={request.requestNumber} subtitle={`${STATUS_LABEL[request.status]} · by ${request.requestedByName}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm font-bold text-navy">
          {request.fromLocationName ? `${request.fromLocationName} → ` : "Into "}
          {request.locationName}
        </p>
        <div className="divide-y divide-navy/10 rounded-lg border border-navy/15">
          {request.items.map((item) => (
            <div key={item.productId} className="flex items-start justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-navy">{item.productName}</p>
                <p className="text-[10px] text-navy/40">{item.sku}</p>
              </div>
              <span className="flex-none text-sm font-extrabold text-navy">+{item.quantity}</span>
            </div>
          ))}
        </div>
        {request.notes && (
          <div className="rounded-lg bg-cream-dark px-3 py-2">
            <p className="text-[10px] font-bold uppercase text-navy/40">Notes</p>
            <p className="text-sm text-navy">{request.notes}</p>
          </div>
        )}
        {request.decidedByName && (
          <p className="text-[11px] text-navy/60">
            {STATUS_LABEL[request.status]} by {request.decidedByName}
            {request.decidedAt ? ` · ${dateText(request.decidedAt)}` : ""}
            {request.rejectReason ? ` · ${request.rejectReason}` : ""}
          </p>
        )}
        {rejecting && (
          <SheetField label="Reason for rejecting">
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={sheetInputClass} placeholder="e.g. Wrong quantity counted" />
          </SheetField>
        )}
        <SheetError message={error} />
        {request.actions.approve && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => (rejecting ? void act("reject") : setRejecting(true))}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-red/40 bg-white py-3 text-sm font-bold text-red disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" />
              {rejecting ? "Confirm reject" : "Reject"}
            </button>
            <button
              type="button"
              disabled={busy || rejecting}
              onClick={() => void act("approve")}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-green py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
              Approve
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
