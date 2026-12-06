"use client";

import { useMemo, useState } from "react";
import { FileBarChart, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { MobileCustomer } from "@/lib/types";
import { StatementDetailModal } from "./StatementDetailModal";
import { useOrderApprovals } from "@/lib/order-approvals";

/** "Statement" — pick a customer, see every invoice they haven't fully paid off yet. Lives on the
 * Invoices tab (and, for a business running Customer Order Requests, on the Orders tab that
 * replaces it), the same toolbar action as DESKTOP's InvoicesRoute. */
export function StatementButton({ className = "" }: { className?: string } = {}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customers, setCustomers] = useState<MobileCustomer[] | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  // Custom profile "superAdminExports": only a Super Admin generates or sees a statement.
  const { mayExport } = useOrderApprovals();

  function openPicker(): void {
    setCustomerSearch("");
    setPickerOpen(true);
    if (!customers) {
      api.listCustomers().then(setCustomers).catch(() => {
        // The picker just shows "no customers found" either way — not worth a dedicated error state.
      });
    }
  }

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    const term = customerSearch.trim().toLowerCase();
    if (!term) return customers.slice(0, 30);
    return customers.filter((c) => `${c.name} ${c.companyName ?? ""} ${c.phone}`.toLowerCase().includes(term)).slice(0, 30);
  }, [customers, customerSearch]);

  if (!mayExport) return null;
  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        className={`flex items-center justify-center gap-1.5 rounded-lg border border-navy/15 bg-white px-3 py-1.5 text-xs font-bold text-navy ${className}`}
      >
        <FileBarChart className="size-3.5" aria-hidden="true" />
        Statement
      </button>

      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setPickerOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[80vh] w-full max-w-sm overflow-hidden rounded-t-2xl bg-white sm:rounded-2xl">
            <div className="border-b border-navy/10 p-4">
              <p className="font-display text-base text-navy">Generate Statement</p>
              <p className="text-xs text-navy/50">Search for a customer to see every invoice they haven&apos;t fully paid off yet.</p>
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
                <input
                  autoFocus
                  type="text"
                  value={customerSearch}
                  onChange={(event) => setCustomerSearch(event.target.value)}
                  placeholder="Search customers..."
                  className="h-10 w-full rounded-lg border border-navy/15 bg-cream-dark/40 pr-3 pl-9 text-sm outline-none focus:border-blue"
                />
              </div>
            </div>
            <div className="max-h-[50vh] space-y-1 overflow-y-auto p-3">
              {!customers && <p className="py-8 text-center text-xs text-navy/50">Loading…</p>}
              {customers && filteredCustomers.length === 0 && <p className="py-8 text-center text-xs text-navy/50">No customers found</p>}
              {filteredCustomers.map((customer) => (
                <button
                  key={customer.id}
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    setCustomerId(customer.id);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left hover:bg-cream-dark"
                >
                  <span className="text-sm font-bold text-navy">{customer.name}</span>
                  <span className="text-xs text-navy/50">{customer.phone}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {customerId && <StatementDetailModal customerId={customerId} onClose={() => setCustomerId(null)} />}
    </>
  );
}
