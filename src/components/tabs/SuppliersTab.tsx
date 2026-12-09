"use client";

import { formatUsd } from "@/lib/currency";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Phone, Plus, Search, Truck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import { SUPPLIER_TYPE_LABEL, type MobileSupplierWithBalance, type SupplierType } from "@/lib/types";
import { FilterChip } from "../FilterChip";
import { QuickCreateSupplierModal } from "../QuickCreateSupplierModal";
import { SupplierBalanceModal } from "../suppliers/SupplierBalanceModal";
import { SupplierEditModal } from "../suppliers/SupplierEditModal";

/** Supplier directory with what's owed to each — biggest balance first. Tap a supplier for its
 * balance history and (suppliers.edit) Adjust Balance. Same grants as DESKTOP's Suppliers screen. */
export function SuppliersTab({
  currency,
  canCreate,
  canAdjust,
  seesInternational,
}: {
  currency: string;
  canCreate: boolean;
  canAdjust: boolean;
  /** Without it SERVER only sends local suppliers, so there's nothing to tell apart. */
  seesInternational: boolean;
}) {
  const [suppliers, setSuppliers] = useState<MobileSupplierWithBalance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | SupplierType>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<MobileSupplierWithBalance | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

  const loadSuppliers = useCallback(() => {
    api
      .listSupplierBalances()
      .then(setSuppliers)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load suppliers."));
  }, []);

  useEffect(loadSuppliers, [loadSuppliers]);

  const owedTo = (type: SupplierType) => (suppliers ?? []).filter((s) => s.supplierType === type).reduce((sum, s) => sum + s.balanceCents, 0);
  const owedLocalCents = owedTo("local");
  const owedInternationalCents = owedTo("international");

  const filtered = useMemo(() => {
    if (!suppliers) return null;
    const term = search.trim().toLowerCase();
    const ofType = typeFilter === "all" ? suppliers : suppliers.filter((s) => s.supplierType === typeFilter);
    if (!term) return ofType;
    return ofType.filter((s) => `${s.businessName} ${s.phone1} ${s.supplierCode}`.toLowerCase().includes(term));
  }, [suppliers, search, typeFilter]);

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 flex items-center gap-2 border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search suppliers…"
            className="w-full rounded-lg border border-navy/15 bg-white py-2 pr-3 pl-9 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
          />
        </div>
        {canCreate && (
          <button type="button" onClick={() => setCreateOpen(true)} className="flex flex-none items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-bold text-white">
            <Plus className="size-3.5" aria-hidden="true" />
            New
          </button>
        )}
      </div>

      <div className="px-4 py-4">
        {owedLocalCents + owedInternationalCents > 0 && (
          <div className={`mb-3 grid gap-2 ${seesInternational ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <p className="text-[10px] font-extrabold tracking-wide text-navy/50 uppercase">We owe locally</p>
              <p className="mt-0.5 font-display text-sm text-red">{formatCents(owedLocalCents, currency)}</p>
            </div>
            {seesInternational && (
              <div className="rounded-lg bg-white p-3 shadow-sm">
                <p className="text-[10px] font-extrabold tracking-wide text-navy/50 uppercase">We owe internationally</p>
                <p className="mt-0.5 font-display text-sm text-red">{formatCents(owedInternationalCents, currency)}</p>
              </div>
            )}
          </div>
        )}
        {seesInternational && (
          <div className="mb-3 flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <FilterChip label="All" active={typeFilter === "all"} onClick={() => setTypeFilter("all")} />
            <FilterChip label="Local" active={typeFilter === "local"} onClick={() => setTypeFilter("local")} />
            <FilterChip label="International" active={typeFilter === "international"} onClick={() => setTypeFilter("international")} />
          </div>
        )}
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!suppliers && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {filtered && filtered.length === 0 && <p className="py-10 text-center text-sm text-navy/50">No suppliers match.</p>}

        {filtered && filtered.length > 0 && (
          <div className="space-y-2">
            {filtered.map((supplier) => (
              <button
                key={supplier.id}
                type="button"
                onClick={() => setSelected(supplier)}
                className="flex w-full items-center gap-3 rounded-lg bg-white p-3 text-left shadow-sm"
              >
                <div className="grid size-10 flex-none place-items-center rounded-full bg-navy/10 text-navy">
                  <Truck className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-navy">{supplier.businessName}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-navy/50">
                    <Phone className="size-3 flex-none" aria-hidden="true" />
                    {supplier.phone1}
                  </p>
                  {seesInternational && <span className="mt-1 inline-block rounded-full border border-dashed border-blue/60 bg-blue/5 px-2 py-0.5 text-[10px] font-bold tracking-wide text-blue uppercase">{SUPPLIER_TYPE_LABEL[supplier.supplierType]}</span>}
                </div>
                {supplier.balanceCents !== 0 ? (
                  <span className={`flex-none font-display text-sm ${supplier.balanceCents > 0 ? "text-red" : "text-green"}`}>
                    {formatCents(Math.abs(supplier.balanceCents), currency)}
                    {supplier.balanceUsd != null && <span className="block text-right font-sans text-xs font-extrabold text-blue">{formatUsd(Math.abs(supplier.balanceUsd))}</span>}
                  </span>
                ) : (
                  <span className="flex-none rounded-full border border-dashed border-navy/25 px-2 py-0.5 text-[10px] font-bold text-navy/60">
                    {supplier.supplierCode}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {createOpen && (
        <QuickCreateSupplierModal
          canChooseType={seesInternational}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            loadSuppliers();
          }}
        />
      )}
      {selected && (
        <SupplierBalanceModal
          supplier={selected}
          currency={currency}
          canAdjust={canAdjust}
          onEdit={
            canAdjust
              ? () => {
                  setEditId(selected.id);
                  setSelected(null);
                }
              : undefined
          }
          onClose={() => setSelected(null)}
          onChanged={loadSuppliers}
        />
      )}
      {editId && (
        <SupplierEditModal
          supplierId={editId}
          canChooseType={seesInternational}
          onClose={() => setEditId(null)}
          onSaved={() => {
            setEditId(null);
            loadSuppliers();
          }}
        />
      )}
    </div>
  );
}
