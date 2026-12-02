"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { History, Loader2, Minus, Plus, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import type { CustomerBalanceHistory } from "@/lib/types";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/**
 * A customer's balance history (SERVER customer-balance-history-service.ts): carry-over balances,
 * orders and invoices add (+), payments and credit notes take away (−), each with the balance after
 * it. Oldest at the top, latest at the bottom, where it opens. SERVER sends the latest 150 lines;
 * anything older is the opening balance.
 */
export function BalanceHistoryModal({ customerId, currency, onClose }: { customerId: string; currency: string; onClose: () => void }) {
  const [history, setHistory] = useState<CustomerBalanceHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const money = (cents: number) => formatCents(cents, currency);

  useEffect(() => {
    let cancelled = false;
    api
      .getCustomerBalanceHistory(customerId)
      .then((result) => {
        if (!cancelled) setHistory(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load the balance history.");
      });
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  // Opens on the latest line.
  useLayoutEffect(() => {
    if (history && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [history]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-cream">
      <div className="flex items-start justify-between gap-3 border-b border-navy/10 bg-white px-4 pt-4 pb-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-navy/50 uppercase">
            <History className="size-3.5" aria-hidden="true" />
            Balance history
          </p>
          <p className="font-display text-lg leading-tight text-navy [overflow-wrap:anywhere]" data-no-relabel>
            {history?.customerName ?? "…"}
          </p>
          {history && (
            <p className={`text-sm font-bold ${history.balanceCents > 0 ? "text-red" : "text-green"}`}>
              {history.balanceCents > 0 ? `Owes ${money(history.balanceCents)}` : history.balanceCents < 0 ? `In credit ${money(-history.balanceCents)}` : "Nothing owed"}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 flex-none place-items-center rounded-full text-navy/40 hover:bg-cream-dark">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3">
        {error && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-sm font-semibold text-red">{error}</p>}
        {!history && !error && (
          <div className="grid place-items-center py-16">
            <Loader2 className="size-5 animate-spin text-navy/30" aria-hidden="true" />
          </div>
        )}
        {history && history.entries.length === 0 && <p className="py-16 text-center text-sm text-navy/50">No invoices or payments yet.</p>}
        {history && history.entries.length > 0 && (
          <ol className="space-y-2">
            {history.olderCount > 0 && (
              <li className="rounded-lg border border-dashed border-navy/20 px-3 py-2 text-xs text-navy/60">
                {history.olderCount} earlier {history.olderCount === 1 ? "entry" : "entries"} not shown · opening balance{" "}
                <span className="font-bold text-navy">{money(history.openingBalanceCents)}</span>
              </li>
            )}
            {history.entries.map((entry, index) => {
              const adds = entry.amountCents > 0;
              return (
                <li key={`${entry.at}-${index}`} className="flex gap-3 rounded-lg bg-white px-3 py-2.5 shadow-sm">
                  <span className={`mt-0.5 grid size-6 flex-none place-items-center rounded-full ${adds ? "bg-navy/10 text-navy" : "bg-green/15 text-green"}`}>
                    {adds ? <Plus className="size-3.5" aria-hidden="true" /> : <Minus className="size-3.5" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug font-bold text-navy" data-no-relabel>
                      {entry.title}
                    </p>
                    {entry.detail && (
                      <p className="text-[11px] leading-snug text-navy/60 [overflow-wrap:anywhere]" data-no-relabel>
                        {entry.detail}
                      </p>
                    )}
                    <p className="text-[11px] text-navy/40">
                      {when(entry.at)}
                      {entry.byName ? ` · ${entry.byName}` : ""}
                    </p>
                  </div>
                  <div className="flex-none text-right">
                    <p className={`text-sm font-bold ${adds ? "text-navy" : "text-green"}`}>
                      {adds ? "+" : "−"} {money(Math.abs(entry.amountCents))}
                    </p>
                    <p className="text-[11px] text-navy/50">Bal {money(entry.balanceAfterCents)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
