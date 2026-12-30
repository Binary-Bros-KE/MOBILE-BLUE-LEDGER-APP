"use client";

import { skylightPaymentDeadline } from "@/lib/skylight-payment-deadline";
import { usePaymentDay } from "@/lib/use-payment-day";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronRight, History, Loader2, Pencil, Wallet } from "lucide-react";
import { BalanceHistoryModal } from "./BalanceHistoryModal";
import { api, ApiError } from "@/lib/api";
import { centsToPriceText, formatCents, priceTextToCents } from "@/lib/money";
import type { CollectCustomerPaymentResult, MobileCustomerDebt, MobileCustomerWithBalance, PaymentMethodOption } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";
import { DocumentDetailModal } from "../DocumentDetailModal";
import { useOrderApprovals } from "@/lib/order-approvals";

/** "5 Sep" this year, "5 Sep 2025" otherwise — short enough to keep a debt row's dates on one line. */
function shortDate(value: string): string {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "25/11/2026": a due date as the client writes it (a plain YYYY-MM-DD is never shifted by time zone). */
function dueDateText(value: string): string {
  const day = /^d{4}-d{2}-d{2}/.test(value) ? value.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date(value));
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * What a customer owes — their unpaid invoices, oldest first — and, with sales.edit, Collect
 * Payment: one amount that SERVER applies across those invoices oldest first, each slice recorded as
 * an ordinary invoice payment (exactly what DESKTOP would show had each invoice been paid one by
 * one). The payment id is minted once per sheet, so a retry after a dropped connection can never
 * charge the customer twice. After saving, the sheet shows which invoices the money went to.
 */
export function CustomerDebtModal({
  customer,
  currency,
  canCollect,
  onEdit,
  canAdjust = false,
  onClose,
  onPaid,
}: {
  customer: MobileCustomerWithBalance;
  currency: string;
  canCollect: boolean;
  /** customers.edit — opens CustomerEditModal (the tab closes this sheet first, so they never stack). */
  onEdit?: () => void;
  /** Customers → Edit: Adjust Balance (a balance brought forward from the old system). */
  canAdjust?: boolean;
  onClose: () => void;
  onPaid: () => void;
}) {
  const [debt, setDebt] = useState<MobileCustomerDebt | null>(null);
  const [methods, setMethods] = useState<PaymentMethodOption[] | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [methodId, setMethodId] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CollectCustomerPaymentResult | null>(null);
  const paymentId = useRef(`payment_${crypto.randomUUID()}`);
  /** The invoice opened from the list — the same full invoice view as the Invoices tab. */
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
  const money = (cents: number) => formatCents(cents, currency);
  const [adjusting, setAdjusting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustDate, setAdjustDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [adjustNote, setAdjustNote] = useState("Balance brought forward from the old system");
  const adjustId = useRef(crypto.randomUUID());
  // Custom profile feature "superAdminPayments": only a Super Admin collects on existing invoices.
  const { recordsPayments, profiles } = useOrderApprovals();
  usePaymentDay();

  async function saveAdjustment(): Promise<void> {
    const amountCents = priceTextToCents(adjustAmount);
    if (amountCents === null || amountCents <= 0) return setError("Enter the amount to add.");
    if (!adjustDate) return setError("Pick the date.");
    setSaving(true);
    setError(null);
    try {
      await api.createBalanceForward(customer.id, { id: adjustId.current, amountCents, asOfDate: adjustDate, notes: adjustNote.trim() });
      adjustId.current = crypto.randomUUID();
      setAdjusting(false);
      setAdjustAmount("");
      loadDebt();
      onPaid();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't adjust the balance.");
    } finally {
      setSaving(false);
    }
  }

  function loadDebt(): void {
    api
      .getCustomerDebt(customer.id)
      .then((d) => {
        setDebt(d);
        // A withholding customer pays the cash part only; the 2% they keep is recorded with it.
        setAmount(centsToPriceText(d.totalDueCents - (d.withholdingDueCents ?? 0)));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load what this customer owes."));
  }

  useEffect(loadDebt, [customer.id]);

  function startCollecting(): void {
    setCollecting(true);
    if (!methods) {
      api
        .listPaymentMethods()
        .then(setMethods)
        .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load payment methods."));
    }
  }

  const method = methods?.find((m) => m.id === methodId) ?? null;

  async function handleCollect(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!debt) return;
    const amountCents = priceTextToCents(amount);
    if (!methodId) return setError("Choose how they paid.");
    if (!amountCents || amountCents <= 0) return setError("Enter an amount.");
    const cashDueCents = debt.totalDueCents - (debt.withholdingDueCents ?? 0);
    if (amountCents > cashDueCents) return setError(`That's more than the ${money(cashDueCents)} they owe in cash.`);
    if (method?.requiresReference && !reference.trim()) return setError(`${method.name} needs a reference.`);

    setSaving(true);
    setError(null);
    try {
      const res = await api.collectCustomerPayment(customer.id, {
        id: paymentId.current,
        paymentMethodId: methodId,
        amountCents,
        reference: reference.trim() || null,
        notes: null,
      });
      setResult(res);
      onPaid();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to record payment.");
    } finally {
      setSaving(false);
    }
  }

  // The history takes the whole screen; this sheet comes back when it closes.
  if (historyOpen) return <BalanceHistoryModal customerId={customer.id} currency={currency} onClose={() => setHistoryOpen(false)} />;

  return (
    <>
    <BottomSheet title={customer.name} subtitle={debt ? `Owes ${money(debt.totalDueCents)}` : customer.phone} onClose={onClose}>
      {result ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg bg-green/10 px-3 py-2.5 text-sm font-bold text-green">
            <CheckCircle2 className="size-4 flex-none" aria-hidden="true" />
            Payment recorded
          </div>
          <div className="space-y-1.5 text-xs">
            {result.allocations.map((a) => (
              <div key={a.saleId} className="flex justify-between gap-2">
                <span className="text-navy/70">{a.invoiceNumber}</span>
                <span className="font-bold text-navy">{money(a.amountCents)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t border-dashed border-navy/15 pt-2 text-sm">
            <span className="text-navy/60">Still owing</span>
            <span className="font-display text-navy">{money(result.remainingDueCents)}</span>
          </div>
          <button type="button" onClick={onClose} className="w-full rounded-lg bg-navy py-3 text-sm font-bold text-white">
            Done
          </button>
        </div>
      ) : !debt ? (
        error ? <SheetError message={error} /> : <p className="py-10 text-center text-sm text-navy/50">Loading…</p>
      ) : (
        <div className="space-y-3">
          <SheetError message={error} />
          {debt.invoices.length === 0 && <p className="py-6 text-center text-sm text-navy/50">Nothing owed right now.</p>}
          <div className="space-y-2">
            {debt.invoices.map((invoice) => {
              const deadline = skylightPaymentDeadline(profiles, "unpaid", invoice.dueDate, invoice.outstandingCents);
              const overdue = deadline ? deadline.overdue : invoice.dueDate !== null && new Date(invoice.dueDate) < new Date();
              return (
                <button
                  key={invoice.id}
                  type="button"
                  onClick={() => setOpenInvoiceId(invoice.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-navy/10 px-3 py-2 text-left active:bg-cream-dark"
                >
                  {/* Sizes set on each line — a <button> doesn't carry the small text the old plain
                      rows had, which made these rows balloon. Short dates keep it to two lines. */}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-navy">{invoice.invoiceNumber}</p>
                    <p className={`text-[11px] leading-snug ${overdue ? "font-semibold text-red" : "text-navy/50"}`}>
                      {/* With the payment deadline pill (Skylight), the line is the due date itself. */}
                      {deadline && invoice.dueDate ? `Due Date: ${dueDateText(invoice.dueDate)}` : shortDate(invoice.issuedAt)}
                      {!deadline && invoice.dueDate ? ` · due ${shortDate(invoice.dueDate)}` : ""}
                      {!deadline && overdue ? " · overdue" : ""}
                    </p>
                    {deadline && <span className={`mt-1 inline-flex rounded-full px-2 py-1 text-[11px] font-bold text-white ${deadline.overdue ? "bg-red-900" : "bg-blue"}`}>{deadline.label}</span>}
                  </div>
                  <div className="flex-none text-right">
                    <p className="text-xs font-bold text-navy">{money(invoice.outstandingCents)}</p>
                    {invoice.amountPaidCents > 0 && <p className="text-[11px] text-navy/40">of {money(invoice.grandTotalCents)}</p>}
                  </div>
                  <ChevronRight className="size-4 flex-none text-navy/30" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          {canCollect && recordsPayments && debt.totalDueCents > 0 && !collecting && (
            <button
              type="button"
              onClick={startCollecting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white"
            >
              <Wallet className="size-4" aria-hidden="true" />
              Collect Payment
            </button>
          )}

          {collecting && (
            <form onSubmit={handleCollect} className="space-y-3 border-t border-dashed border-navy/15 pt-3">
              {(debt.withholdingDueCents ?? 0) > 0 && (
                <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-[11px] font-semibold text-navy">
                  This customer withholds VAT: {money(debt.withholdingDueCents ?? 0)} (2%) is recorded with the invoices this pays, so the cash due is{" "}
                  {money(debt.totalDueCents - (debt.withholdingDueCents ?? 0))}.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <SheetField label="Amount received">
                  <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={sheetInputClass} />
                </SheetField>
                <SheetField label="Paid with">
                  <select value={methodId} onChange={(e) => setMethodId(e.target.value)} className={sheetInputClass}>
                    <option value="" disabled>
                      Choose
                    </option>
                    {(methods ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </SheetField>
              </div>
              <SheetField label={method?.requiresReference ? "Reference" : "Reference (optional)"}>
                <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. M-Pesa code" className={sheetInputClass} />
              </SheetField>
              <p className="text-[11px] text-navy/50">Applied to the oldest invoices first.</p>
              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {saving ? "Recording…" : "Record Payment"}
              </button>
            </form>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-blue/30 bg-blue/5 px-3 py-3 text-sm font-bold text-blue transition-colors active:bg-blue/10"
          >
            <History className="size-4 shrink-0" aria-hidden="true" />
            Balance History
          </button>
          <div className="flex gap-3">
            {onEdit && (
              <button type="button" onClick={onEdit} className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-navy/15 px-3 py-3 text-sm font-bold text-navy transition-colors active:bg-cream-dark">
                <Pencil className="size-4 shrink-0" aria-hidden="true" />
                Edit Details
              </button>
            )}
            {canAdjust && !adjusting && (
              <button type="button" onClick={() => setAdjusting(true)} className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-navy/15 px-3 py-3 text-sm font-bold text-navy transition-colors active:bg-cream-dark">
                <Wallet className="size-4 shrink-0" aria-hidden="true" />
                Adjust Bal
              </button>
            )}
          </div>
          {adjusting && (
            <div className="space-y-2 rounded-lg border border-navy/10 bg-cream-dark/40 p-3">
              <p className="text-xs font-bold text-navy">Add to what {customer.name} owes</p>
              <SheetField label="Amount to add *">
                <input value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 50000" className={sheetInputClass} />
              </SheetField>
              <SheetField label="As of *">
                <input type="date" value={adjustDate} onChange={(e) => setAdjustDate(e.target.value)} className={sheetInputClass} />
              </SheetField>
              <SheetField label="Note">
                <input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} className={sheetInputClass} />
              </SheetField>
              {debt && (
                <div className="rounded-lg border border-navy/10 bg-white px-3 py-2 text-xs font-semibold text-navy">
                  <div className="flex justify-between">
                    <span className="text-navy/50">Balance now</span>
                    <span>{money(debt.totalDueCents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-navy/50">Adding</span>
                    <span>+ {money(Math.max(0, priceTextToCents(adjustAmount) ?? 0))}</span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-navy/10 pt-1 text-sm font-bold">
                    <span>New balance</span>
                    <span>{money(debt.totalDueCents + Math.max(0, priceTextToCents(adjustAmount) ?? 0))}</span>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-navy/50">This ADDS to what they owe, it doesn&rsquo;t replace it. A &ldquo;Balance brought forward&rdquo; invoice: paid like any invoice, never counted as a sale. To correct a price on an order, edit that invoice instead.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setAdjusting(false)} className="rounded-lg border border-navy/15 py-2 text-xs font-bold text-navy">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveAdjustment()}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-blue py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                  Add to balance
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
    {openInvoiceId && (
      // Rendered outside the sheet (a fixed child of its animated panel would position against it)
      // and above it — this sheet is z-[60], the invoice view's own backdrop z-50.
      <div className="relative z-[70]">
        <DocumentDetailModal
          saleId={openInvoiceId}
          onClose={() => setOpenInvoiceId(null)}
          // A payment recorded on the invoice changes what's owed here — refresh the list behind it.
          onChanged={() => {
            loadDebt();
            onPaid();
          }}
          canManageDelivery={canCollect}
        />
      </div>
    )}
    </>
  );
}
