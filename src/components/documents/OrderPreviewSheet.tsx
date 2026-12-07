"use client";

import { useOrderApprovals } from "@/lib/order-approvals";
import { invoiceNotesLabel } from "@/lib/custom-profiles";
import { CheckCircle2, Clock3, X } from "lucide-react";
import type { ReactNode } from "react";
import { formatCents } from "@/lib/money";

export type OrderPreviewLine = { name: string; quantity: string; unitPriceCents: number; discountAmountCents?: number; totalCents: number };

export type OrderPreviewData = {
  storeName: string | null;
  customerName: string;
  customerPhone: string | null;
  customerCompany: string | null;
  customerLocation: string | null;
  deliveryDate: string | null;
  dueDate: string | null;
  stockName: string | null;
  balanceBeforeCents: number | null;
  balanceAfterCents: number | null;
  paymentRecorded: boolean;
  lines: OrderPreviewLine[];
  taxCents: number;
  taxIncluded?: boolean;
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

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return <><dt className="text-navy/60">{label}</dt><dd className="min-w-0 text-right font-bold break-words [overflow-wrap:anywhere]">{children}</dd></>;
}

/** A readable customer-facing review of the current draft, before the order is placed. */
export function OrderPreviewSheet({ order, currency, onClose }: { order: OrderPreviewData; currency: string; onClose: () => void }) {
  const { profiles } = useOrderApprovals();
  const today = new Date().toLocaleDateString("en-GB");
  const money = (cents: number) => formatCents(cents, currency);
  const PaymentIcon = order.paymentRecorded ? CheckCircle2 : Clock3;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="order-preview-title" className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-white" onClick={onClose}>
      <div className="mx-auto w-full max-w-2xl px-4 pt-5 pb-[calc(1.5rem_+_env(safe-area-inset-bottom))] text-base text-navy sm:px-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="order-preview-title" className="font-display text-2xl leading-tight">Order Summary</h2>
            <p className="mt-1 text-sm font-semibold text-navy/50">{[order.storeName, today].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-11 flex-none place-items-center rounded-full text-navy/50 hover:bg-cream-dark">
            <X className="size-6" aria-hidden="true" />
          </button>
        </div>

        <section aria-label="Customer and payment details" className="mt-3 rounded-lg bg-cream-dark/60 p-2.5">
          <h3 className="mb-2 text-base leading-5 font-bold break-words [overflow-wrap:anywhere]" data-no-relabel>{order.customerName || "Select a customer"}</h3>
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-xs leading-4">
            {order.customerCompany && <DetailRow label="Company"><span data-no-relabel>{order.customerCompany}</span></DetailRow>}
            {order.customerPhone && <DetailRow label="Contact"><span data-no-relabel>{order.customerPhone}</span></DetailRow>}
            {order.customerLocation && <DetailRow label="Location"><span data-no-relabel>{order.customerLocation}</span></DetailRow>}
            <DetailRow label="Delivery">{day(order.deliveryDate) ?? "Not selected"}</DetailRow>
            {order.balanceBeforeCents !== null && <DetailRow label="B/C before delivery">{money(order.balanceBeforeCents)}</DetailRow>}
            {order.balanceAfterCents !== null && <DetailRow label="B/C after delivery">{money(order.balanceAfterCents)}</DetailRow>}
            {order.stockName && <DetailRow label="Stock"><span className="text-blue" data-no-relabel>{order.stockName}</span></DetailRow>}
            {order.payment && <DetailRow label="Payment"><span className={`inline-flex max-w-full items-center justify-end gap-1 rounded-xl border border-dotted px-2 py-0.5 leading-4 ${order.paymentRecorded ? "border-green text-green" : "border-navy/45 text-navy/70"}`}><PaymentIcon className="size-3.5 flex-none" aria-hidden="true" /><span>{order.payment}</span></span></DetailRow>}
            <DetailRow label="Due date">{day(order.dueDate) ?? "Not selected"}</DetailRow>
            {order.deliverTo && <DetailRow label="Deliver to"><span data-no-relabel>{order.deliverTo}</span></DetailRow>}
          </dl>
        </section>

        <div className="mt-5 overflow-hidden rounded-xl border-2 border-[#174584]">
          <table className="w-full table-fixed border-collapse text-sm leading-5 sm:text-base">
            <caption className="sr-only">Products, quantities, unit prices and amounts</caption>
            <colgroup><col className="w-8 sm:w-10" /><col /><col className="w-12 sm:w-16" /><col className="w-[30%]" /></colgroup>
            <thead className="bg-[#174584] text-white">
              <tr>
                <th scope="col" className="px-1 py-3 text-center">No.</th>
                <th scope="col" className="px-2 py-3 text-left">Product</th>
                <th scope="col" className="px-1 py-3 text-center">Qty</th>
                <th scope="col" className="px-2 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line, index) => (
                <tr key={index} className="border-t border-[#174584] align-top">
                  <td className="border-r border-[#174584] px-1 py-3 text-center">{index + 1}</td>
                  <td className="border-r border-[#174584] px-2 py-3 break-words [overflow-wrap:anywhere]"><p className="font-bold" data-no-relabel>{line.name}</p><p className="mt-1 text-[13px] leading-5 text-navy/60">{money(line.unitPriceCents)} each</p>{Boolean(line.discountAmountCents) && <p className="text-[13px] text-navy/60">Discount: -{money(line.discountAmountCents!)}</p>}</td>
                  <td className="border-r border-[#174584] px-1 py-3 text-center font-bold break-words [overflow-wrap:anywhere]">{line.quantity}</td>
                  <td className="px-2 py-3 text-right font-bold break-words [overflow-wrap:anywhere]">{money(line.totalCents)}</td>
                </tr>
              ))}
              {order.lines.length === 0 && <tr><td colSpan={4} className="px-3 py-5 text-center text-navy/60">No products added yet.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="mt-4 space-y-2 text-sm sm:text-base">
          <p className="text-navy/60">{order.lines.length} {order.lines.length === 1 ? "product" : "products"}</p>
          {order.taxCents > 0 && <div className="flex justify-between gap-3 text-navy/60"><span>{order.taxIncluded ? "Tax included" : "Tax"}</span><span className="text-right">{money(order.taxCents)}</span></div>}
          {order.deliveryFeeCents > 0 && <div className="flex justify-between gap-3 text-navy/60"><span>Delivery fee</span><span className="text-right">{money(order.deliveryFeeCents)}</span></div>}
          {order.serviceChargeCents > 0 && <div className="flex justify-between gap-3 text-navy/60"><span>Service charges</span><span className="text-right">{money(order.serviceChargeCents)}</span></div>}
          <div className="flex items-baseline justify-between gap-3 border-t border-navy/20 pt-3"><span className="text-base font-bold">Total</span><span className="min-w-0 text-right font-display text-2xl break-words [overflow-wrap:anywhere]">{money(order.totalCents)}</span></div>
        </div>
        {order.notes && <section className="mt-5 rounded-xl border border-navy/15 p-4"><h3 className="mb-2 text-sm font-bold text-navy/60">{invoiceNotesLabel(profiles)}</h3><p className="whitespace-pre-wrap break-words" data-no-relabel>{order.notes}</p></section>}
        <p className="mt-5 text-center text-sm text-navy/50">Please confirm these details are correct.</p>
      </div>
    </div>
  );
}
