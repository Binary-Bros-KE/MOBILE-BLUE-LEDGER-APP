"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import { centsToPriceText, priceTextToCents } from "@/lib/money";
import type { ExpenseListItem, MobileExpenseCategory, MobileLocation, PaymentMethodOption } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";

/** Today in the phone's own timezone as YYYY-MM-DD — toISOString() would roll over to tomorrow/
 * yesterday near midnight for anyone not on UTC. */
function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/**
 * Record or edit an expense — the same fields DESKTOP's own Expense form has (minus the attachment):
 * date, amount, category (with quick-add), how it was paid, which storefront it came out of, who
 * paid, reference, description. A branch-scoped employee's storefront is fixed to their own, same as
 * SERVER enforces. `expense` null = create (id minted once, so a retry can't double-record).
 */
export function ExpenseFormModal({
  expense,
  storefronts,
  branchScope,
  workingStorefrontId,
  viewerName,
  canCreateCategory,
  canApprove = false,
  onClose,
  onSaved,
}: {
  expense: ExpenseListItem | null;
  /** Storefront-type locations only — DESKTOP has no "General/Head Office" expense. */
  storefronts: MobileLocation[];
  branchScope: string | null;
  /** The viewer's assigned storefront (Super Admins included) — a NEW expense is booked there
   * without asking, same as Checkout. Editing keeps the expense's own storefront. */
  workingStorefrontId: string | null;
  /** The signed-in employee's name. */
  viewerName: string;
  canCreateCategory: boolean;
  /** Approvals → Approve: may also write the payment message (custom profile "expenseAdvanceFields"). */
  canApprove?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [categories, setCategories] = useState<MobileExpenseCategory[] | null>(null);
  const [methods, setMethods] = useState<PaymentMethodOption[] | null>(null);
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate ?? localToday());
  const [amount, setAmount] = useState(expense ? centsToPriceText(expense.amountCents) : "");
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? "");
  const [paymentMethodId, setPaymentMethodId] = useState(expense?.paymentMethodId ?? "");
  // Fixed when the viewer works at one storefront (branch scope or assignment) or there's only one:
  // a new expense goes there, and an existing one can't be moved to another storefront either.
  const worksAtOneStorefront = branchScope !== null || workingStorefrontId !== null || storefronts.length === 1;
  const fixedStorefrontId = !worksAtOneStorefront
    ? null
    : expense
      ? expense.storefrontId
      : (branchScope ?? workingStorefrontId ?? storefronts[0]?.id ?? null);
  const [storefrontId, setStorefrontId] = useState(expense?.storefrontId ?? fixedStorefrontId ?? "");
  // Always the signed-in employee on a new expense; an edit keeps whoever originally paid — same as
  // DESKTOP. SERVER applies the same rule, so this field is display-only.
  const paidBy = expense ? (expense.paidBy ?? "—") : viewerName;
  const [reference, setReference] = useState(expense?.reference ?? "");
  const [description, setDescription] = useState(expense?.description ?? "");
  // Custom profile feature "expenseServiceProvider": who was paid ("Kenya Bus Service", "Uber", the shop).
  const needsProvider = hasProfileFeature(useOrderApprovals().profiles, "expenseServiceProvider");
  const [serviceProvider, setServiceProvider] = useState(expense?.serviceProvider ?? "");
  // Custom profile feature "expenseAdvanceFields": salary advances, optional on every expense.
  const advanceFields = hasProfileFeature(useOrderApprovals().profiles, "expenseAdvanceFields");
  const [borrowedBefore, setBorrowedBefore] = useState(expense?.borrowedBeforeCents != null ? centsToPriceText(expense.borrowedBeforeCents) : "");
  const [amountAfter, setAmountAfter] = useState(expense?.amountAfterCents != null ? centsToPriceText(expense.amountAfterCents) : "");
  const [paymentMessage, setPaymentMessage] = useState(expense?.paymentMessage ?? "");
  const [newCategoryName, setNewCategoryName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expenseId = useRef(`expense_${crypto.randomUUID()}`);

  useEffect(() => {
    Promise.all([api.listExpenseCategories(), api.listPaymentMethods()])
      .then(([c, m]) => {
        setCategories(c);
        setMethods(m);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load categories and payment methods."));
  }, []);

  const method = methods?.find((m) => m.id === paymentMethodId) ?? null;

  async function handleCreateCategory(): Promise<void> {
    const name = newCategoryName?.trim();
    if (!name) return;
    try {
      const category = await api.createExpenseCategory(name);
      setCategories((prev) => [...(prev ?? []), category].sort((a, b) => a.name.localeCompare(b.name)));
      setCategoryId(category.id);
      setNewCategoryName(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create category.");
    }
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const amountCents = priceTextToCents(amount);
    if (!amountCents) return setError("Enter the amount.");
    if (!categoryId) return setError("Choose a category.");
    if (!paymentMethodId) return setError("Choose how it was paid.");
    if (!storefrontId) return setError("Choose the storefront.");
    if (method?.requiresReference && !reference.trim()) return setError(`${method.name} needs a reference.`);
    if (needsProvider && !serviceProvider.trim()) return setError("Enter the service provider (who was paid).");

    const body = {
      expenseDate,
      categoryId,
      amountCents,
      paymentMethodId,
      storefrontId,
      reference: reference.trim() || null,
      description: description.trim() || null,
      serviceProvider: serviceProvider.trim() || null,
      ...(advanceFields
        ? {
            borrowedBeforeCents: borrowedBefore.trim() ? priceTextToCents(borrowedBefore) : null,
            amountAfterCents: amountAfter.trim() ? priceTextToCents(amountAfter) : null,
            ...(canApprove ? { paymentMessage: paymentMessage.trim() || null } : {}),
          }
        : {}),
    };
    setSaving(true);
    setError(null);
    try {
      if (expense) await api.updateExpense(expense.id, body);
      else await api.createExpense({ ...body, id: expenseId.current });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save expense.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet title={expense ? "Edit Expense" : "Record Expense"} subtitle={expense?.expenseNumber} onClose={onClose}>
      {!categories || !methods ? (
        error ? <SheetError message={error} /> : <p className="py-10 text-center text-sm text-navy/50">Loading…</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <SheetError message={error} />
          {expense?.sourceType && (
            <p className="rounded border border-gold/40 bg-gold/10 px-3 py-2 text-xs font-semibold text-gold-text">
              This expense was created automatically by a {expense.sourceType === "purchase" ? "purchase" : "sale"} — edit with care.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <SheetField label="Amount">
              <input autoFocus={!expense} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required className={sheetInputClass} />
            </SheetField>
            <SheetField label="Date">
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} required className={sheetInputClass} />
            </SheetField>
          </div>

          {newCategoryName === null ? (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <SheetField label="Category">
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={sheetInputClass}>
                    <option value="" disabled>
                      Choose a category
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </SheetField>
              </div>
              {canCreateCategory && (
                <button
                  type="button"
                  onClick={() => setNewCategoryName("")}
                  aria-label="New category"
                  className="grid size-[38px] flex-none place-items-center rounded-lg border border-navy/15 text-navy/60 hover:bg-cream-dark"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <SheetField label="New category name">
                  <input autoFocus value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className={sheetInputClass} />
                </SheetField>
              </div>
              <button type="button" onClick={() => void handleCreateCategory()} className="h-[38px] rounded-lg bg-navy px-3 text-xs font-bold text-white">
                Add
              </button>
              <button type="button" onClick={() => setNewCategoryName(null)} className="h-[38px] rounded-lg px-2 text-xs font-bold text-navy/50">
                Cancel
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <SheetField label="Paid with">
              <select value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)} className={sheetInputClass}>
                <option value="" disabled>
                  Choose
                </option>
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </SheetField>
            <SheetField label="Storefront">
              <select value={storefrontId} onChange={(e) => setStorefrontId(e.target.value)} disabled={fixedStorefrontId !== null} className={sheetInputClass}>
                <option value="" disabled>
                  Choose
                </option>
                {storefronts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.locationName}
                  </option>
                ))}
              </select>
            </SheetField>
          </div>

          {needsProvider && (
            <SheetField label="Service provider">
              <input
                value={serviceProvider}
                onChange={(e) => setServiceProvider(e.target.value)}
                placeholder="Who was paid, e.g. Kenya Bus Service, Uber, the shop"
                maxLength={150}
                className={sheetInputClass}
              />
            </SheetField>
          )}

          <div className="grid grid-cols-2 gap-3">
            <SheetField label={method?.requiresReference ? "Reference" : "Reference (optional)"}>
              <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. M-Pesa code" className={sheetInputClass} />
            </SheetField>
            <SheetField label="Paid by">
              <input value={paidBy} disabled readOnly className={sheetInputClass} />
            </SheetField>
          </div>

          <SheetField label="Description (optional)">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={sheetInputClass} />
          </SheetField>

          {advanceFields && (
            <div className="grid grid-cols-2 gap-3">
              <SheetField label="Borrowed before (optional)">
                <input inputMode="decimal" value={borrowedBefore} onChange={(e) => setBorrowedBefore(e.target.value)} placeholder="0" className={sheetInputClass} />
              </SheetField>
              <SheetField label="Amount after (optional)">
                <input inputMode="decimal" value={amountAfter} onChange={(e) => setAmountAfter(e.target.value)} placeholder="0" className={sheetInputClass} />
              </SheetField>
            </div>
          )}
          {advanceFields && canApprove && (
            <SheetField label="Payment message (optional)">
              <textarea
                value={paymentMessage}
                onChange={(e) => setPaymentMessage(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Paste the payment confirmation, e.g. the M-Pesa message"
                className={sheetInputClass}
              />
            </SheetField>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {saving ? "Saving…" : expense ? "Save Changes" : "Record Expense"}
          </button>
        </form>
      )}
    </BottomSheet>
  );
}
