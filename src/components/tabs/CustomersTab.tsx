"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Phone, Plus, Search, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import type { MobileCustomerWithBalance } from "@/lib/types";
import { BalanceHistoryModal } from "../customers/BalanceHistoryModal";
import { CustomerDebtModal } from "../customers/CustomerDebtModal";
import { CustomerEditModal } from "../customers/CustomerEditModal";
import { StatementButton } from "../StatementButton";
import { FilterChip } from "../FilterChip";
import { QuickCreateCustomerModal } from "../QuickCreateCustomerModal";

/** Customer directory with what each one owes — debtors first. Tapping a customer who owes opens
 * their unpaid invoices and (with sales.edit, the same grant as paying a single invoice) Collect
 * Payment, which SERVER spreads across those invoices oldest first. */
export function CustomersTab({
  currency,
  canCollect,
  canEdit,
  openHistoryFor = null,
  onHistoryClosed,
}: {
  currency: string;
  canCollect: boolean;
  canEdit: boolean;
  /** A payment notification's customer: their balance history opens straight away. */
  openHistoryFor?: string | null;
  onHistoryClosed?: () => void;
}) {
  const [customers, setCustomers] = useState<MobileCustomerWithBalance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [owingOnly, setOwingOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [debtFor, setDebtFor] = useState<MobileCustomerWithBalance | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

  const loadCustomers = useCallback(() => {
    api
      .listCustomerBalances()
      .then(setCustomers)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load customers."));
  }, []);

  useEffect(loadCustomers, [loadCustomers]);

  const totalOwedCents = useMemo(() => (customers ?? []).reduce((sum, c) => sum + c.balanceDueCents, 0), [customers]);

  const filtered = useMemo(() => {
    if (!customers) return null;
    const term = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (owingOnly && c.balanceDueCents <= 0) return false;
      return !term || `${c.name} ${c.companyName ?? ""} ${c.phone} ${c.customerCode}`.toLowerCase().includes(term);
    });
  }, [customers, search, owingOnly]);

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 flex items-center gap-2 border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers…"
            className="w-full rounded-lg border border-navy/15 bg-white py-2 pl-9 pr-3 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="flex flex-none items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-bold text-white"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          New
        </button>
      </div>
      <div className="px-4 pt-3"><StatementButton /></div>
      {totalOwedCents > 0 && (
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <FilterChip label="Owing" active={owingOnly} onClick={() => setOwingOnly((v) => !v)} />
          <p className="text-xs text-navy/60">
            Customers owe <span className="font-bold text-red">{formatCents(totalOwedCents, currency)}</span>
          </p>
        </div>
      )}

      <div className="px-4 py-4">
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!customers && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {filtered && filtered.length === 0 && <p className="py-10 text-center text-sm text-navy/50">No customers match.</p>}

        {filtered && filtered.length > 0 && (
          <div className="space-y-2">
            {filtered.map((customer) => (
              <button
                key={customer.id}
                type="button"
                onClick={() => setDebtFor(customer)}
                className="flex w-full min-w-0 flex-col gap-3 rounded-lg bg-white p-4 text-left shadow-sm"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="grid size-10 flex-none place-items-center rounded-full bg-navy/10 text-navy">
                    <UserRound className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base leading-snug font-bold text-navy [overflow-wrap:anywhere]" data-no-relabel>{customer.name}</p>
                    {customer.companyName && <p className="mt-1 text-xs leading-relaxed font-semibold text-navy/60 [overflow-wrap:anywhere]" data-no-relabel>{customer.companyName}</p>}
                    {/* The salespeople handling this customer. */}
                    {(customer.salesPeople ?? []).length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1" data-no-relabel>
                        {(customer.salesPeople ?? []).map((name) => (
                          <span key={name} className="rounded-full bg-blue/10 px-2 py-0.5 text-[10px] font-bold text-blue">
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="w-full min-w-0 space-y-2 border-t border-navy/10 pt-3">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <p className="flex min-w-0 items-start gap-1.5 text-xs leading-relaxed text-navy/60">
                      <Phone className="mt-0.5 size-3.5 flex-none" aria-hidden="true" />
                      <span className="min-w-0 [overflow-wrap:anywhere]" data-no-relabel>{customer.phone}</span>
                    </p>
                    <span className="max-w-full rounded-full border border-dashed border-navy/25 px-2 py-0.5 text-[10px] font-bold text-navy/60 [overflow-wrap:anywhere]" data-no-relabel>{customer.customerCode}</span>
                  </div>
                  {customer.creditLimitCents != null && customer.creditAvailableCents != null && (
                    // What the salespeople can still sell them on credit (the client: they didn't know how to check).
                    <div
                      className={`flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 ${
                        customer.creditAvailableCents > 0 ? "bg-blue/5" : "bg-red/10"
                      }`}
                    >
                      <span className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">Credit left</span>
                      <span className={`font-display text-sm ${customer.creditAvailableCents > 0 ? "text-blue" : "text-red"}`}>
                        {formatCents(customer.creditAvailableCents, currency)}
                        <span className="ml-1 font-sans text-[11px] text-navy/50">of {formatCents(customer.creditLimitCents, currency)}</span>
                      </span>
                    </div>
                  )}
                  {customer.balanceDueCents > 0 && (
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="max-w-full font-display text-sm text-red [overflow-wrap:anywhere]">{formatCents(customer.balanceDueCents, currency)}</span>
                      <span className="min-w-0 text-xs leading-relaxed text-navy/60">
                        {customer.unpaidInvoiceCount} unpaid {customer.unpaidInvoiceCount === 1 ? "invoice" : "invoices"}
                      </span>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <QuickCreateCustomerModal
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            loadCustomers();
          }}
        />
      )}
      {debtFor && (
        <CustomerDebtModal
          customer={debtFor}
          currency={currency}
          canCollect={canCollect}
          canAdjust={canEdit}
          onEdit={
            canEdit
              ? () => {
                  setEditId(debtFor.id);
                  setDebtFor(null);
                }
              : undefined
          }
          onClose={() => setDebtFor(null)}
          onPaid={loadCustomers}
        />
      )}
      {openHistoryFor && <BalanceHistoryModal customerId={openHistoryFor} currency={currency} onClose={() => onHistoryClosed?.()} />}
      {editId && (
        <CustomerEditModal
          customerId={editId}
          onClose={() => setEditId(null)}
          onSaved={() => {
            setEditId(null);
            loadCustomers();
          }}
        />
      )}
    </div>
  );
}
