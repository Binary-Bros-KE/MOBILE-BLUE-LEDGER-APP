"use client";

import { X } from "lucide-react";
import { formatCents } from "@/lib/money";

export type OrderPreviewLine = { name: string; quantity: string; unitPriceCents: number; totalCents: number };

export type OrderPreviewData = {
  storeName: string | null;
  customerName: string;
  customerDetail: string | null;
  deliveryDate: string | null;
  lines: OrderPreviewLine[];
  taxCents: number;
  deliveryFeeCents: number;
  serviceChargeCents: number;
  totalCents: number;
  payment: string | null;
  deliverTo: string | null;
  notes: string | null;
};

function day(value: string | null): string | null {
  return value ? new Date(value).toLocaleDateString("en-GB") : null;
}

/** The order as it stands, on one screen, for the cashier to screenshot and send the customer to
 * confirm before placing it. Read-only and compact: the full form is too long for one screenshot. */
export function OrderPreviewSheet({ order, currency, onClose }: { order: OrderPreviewData; currency: string; onClose: () => void }) {
  const today = new Date().toLocaleDateString("en-GB");
  const units = order.lines.reduce((sum, line) => sum + (Number.parseFloat(line.quantity) || 0), 0);

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-white" onClick={onClose}>
      <div className="mx-auto max-w-sm px-4 pt-4 pb-6 text-navy" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight">Order Summary</p>
            <p className="text-[11px] font-semibold text-navy/50">
              {[order.storeName, today].filter(Boolean).join(" · ")}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-8 flex-none place-items-center rounded-full text-navy/30 hover:bg-cream-dark">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-cream-dark/60 p-2.5 text-[11px]">
          <div className="min-w-0">
            <p className="font-semibold text-navy/50">Customer</p>
            <p className="font-bold break-words">{order.customerName || "—"}</p>
            {order.customerDetail && <p className="font-semibold break-words text-navy/60">{order.customerDetail}</p>}
          </div>
          <div className="min-w-0 text-right">
            <p className="font-semibold text-navy/50">Delivery date</p>
            <p className="font-bold">{day(order.deliveryDate) ?? "—"}</p>
          </div>
        </div>

        <table className="mt-3 w-full text-[12px]">
          <thead>
            <tr className="border-b border-navy/15 text-left text-[10px] font-bold tracking-wide text-navy/50 uppercase">
              <th className="py-1 pr-1">Item</th>
              <th className="py-1 px-1 text-right">Qty</th>
              <th className="py-1 px-1 text-right">Price</th>
              <th className="py-1 pl-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line, index) => (
              <tr key={index} className="border-b border-navy/5 align-top">
                <td className="py-1 pr-1 font-semibold break-words">{line.name}</td>
                <td className="py-1 px-1 text-right whitespace-nowrap">{line.quantity}</td>
                <td className="py-1 px-1 text-right whitespace-nowrap">{formatCents(line.unitPriceCents, currency)}</td>
                <td className="py-1 pl-1 text-right font-bold whitespace-nowrap">{formatCents(line.totalCents, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-2 space-y-0.5 text-[12px]">
          <div className="flex justify-between text-navy/60">
            <span>{order.lines.length} {order.lines.length === 1 ? "item" : "items"} · {Math.round(units * 1000) / 1000} units</span>
          </div>
          {order.taxCents > 0 && (
            <div className="flex justify-between text-navy/60">
              <span>Tax</span>
              <span>{formatCents(order.taxCents, currency)}</span>
            </div>
          )}
          {order.deliveryFeeCents > 0 && (
            <div className="flex justify-between text-navy/60">
              <span>Delivery fee</span>
              <span>{formatCents(order.deliveryFeeCents, currency)}</span>
            </div>
          )}
          {order.serviceChargeCents > 0 && (
            <div className="flex justify-between text-navy/60">
              <span>Service charges</span>
              <span>{formatCents(order.serviceChargeCents, currency)}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between border-t border-navy/15 pt-1">
            <span className="font-bold">Total</span>
            <span className="font-display text-lg">{formatCents(order.totalCents, currency)}</span>
          </div>
        </div>

        {(order.payment || order.deliverTo || order.notes) && (
          <div className="mt-3 space-y-1 rounded-lg border border-navy/10 p-2.5 text-[11px]">
            {order.payment && (
              <p>
                <span className="font-semibold text-navy/50">Payment: </span>
                <span className="font-bold">{order.payment}</span>
              </p>
            )}
            {order.deliverTo && (
              <p>
                <span className="font-semibold text-navy/50">Deliver to: </span>
                <span className="font-bold">{order.deliverTo}</span>
              </p>
            )}
            {order.notes && (
              <p>
                <span className="font-semibold text-navy/50">Notes: </span>
                <span className="font-bold">{order.notes}</span>
              </p>
            )}
          </div>
        )}

        <p className="mt-3 text-center text-[10px] font-semibold text-navy/40">Please confirm these details are correct.</p>
      </div>
    </div>
  );
}
