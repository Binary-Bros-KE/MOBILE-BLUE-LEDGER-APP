"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatQuantity } from "@/lib/product-units";
import { planPurchaseLineCredit, receivedValueAfterCredit } from "@/lib/purchase-credit";
import type { PurchaseDetail, PurchaseItemLine } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";

/** What's payable on a purchase: received value, plus the shipping fee once anything has arrived. */
function payable(receivedValueCents: number, shippingFeeCents: number): number {
  return receivedValueCents + (receivedValueCents > 0 ? shippingFeeCents : 0);
}

/** A purchase credit note (SERVER POST /mobile/purchases/:id/credit-notes, the desktop's same rules):
 * take some or all of one product off the purchase. Shows what will happen first; SERVER checks again. */
export function PurchaseCreditSheet({
  purchase,
  item,
  money,
  onClose,
  onSaved,
}: {
  purchase: PurchaseDetail;
  item: PurchaseItemLine;
  money: (cents: number) => string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [quantity, setQuantity] = useState(String(item.orderedQuantity));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qty = (units: number) => (item.unitConfig ? formatQuantity(units, item.unitOfMeasure ?? null, item.unitConfig) : String(units));

  const units = Number(quantity);
  let lines: string[] | null = null;
  let refund = false;
  try {
    const plan = planPurchaseLineCredit(item, units);
    const stillReceived = purchase.items.reduce((sum, row) => sum + (row.id === item.id ? (plan.line?.receivedQuantity ?? 0) : row.receivedQuantity), 0);
    const before = payable(purchase.receivedValueCents, purchase.shippingCostCents);
    const after = payable(receivedValueAfterCredit(purchase.receivedValueCents, plan.receivedValueCents, stillReceived), purchase.shippingCostCents);
    refund = purchase.amountPaidCents > after;
    lines = [
      ...(plan.unreceivedQuantity > 0 ? [`${qty(plan.unreceivedQuantity)} not received yet: just removed from the order.`] : []),
      ...(plan.receivedQuantity > 0 ? [`${qty(plan.receivedQuantity)} already received: taken back out of stock at ${purchase.locationName}.`] : []),
      `Purchase total goes down by ${money(plan.removed.lineTotalCents)}.`,
      before - after > 0 ? `Owed to the supplier goes down by ${money(before - after)}.` : "What's owed to the supplier doesn't change.",
      ...(!plan.line ? [purchase.items.length === 1 ? "It's the only product: the purchase becomes cancelled." : "The product comes off the purchase completely."] : []),
    ];
  } catch {
    lines = null;
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!reason.trim()) return setError("Give a reason for the credit note.");
    setSaving(true);
    setError(null);
    try {
      await api.creditPurchaseLine(purchase.id, { purchaseItemId: item.id, quantity: units, reason: reason.trim() });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The credit note didn't go through.");
      setSaving(false);
    }
  }

  return (
    <BottomSheet title="Purchase Credit Note" subtitle={`${item.productName} · ${purchase.purchaseNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <SheetError message={error} />
        <p className="text-xs text-navy/60">
          On this purchase: {qty(item.orderedQuantity)} ordered, {qty(item.receivedQuantity)} received.
        </p>
        <SheetField label={item.unitConfig ? `Units to credit (in ${item.unitOfMeasure ?? "base units"})` : "Units to credit"}>
          <input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={sheetInputClass} />
        </SheetField>
        <SheetField label="Reason">
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="e.g. Added to this purchase by mistake" className={sheetInputClass} />
        </SheetField>
        {lines && (
          <ul className={`space-y-1 rounded-lg border px-3 py-2 text-xs font-semibold ${refund ? "border-red/30 bg-red/10 text-red" : "border-navy/10 bg-cream-dark/40 text-navy"}`}>
            {refund ? <li>The supplier has already been paid more than this purchase would owe afterwards, so this credit isn&apos;t allowed.</li> : lines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        )}
        <button
          type="submit"
          disabled={saving || !lines || refund}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-red py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save Credit Note
        </button>
      </form>
    </BottomSheet>
  );
}
