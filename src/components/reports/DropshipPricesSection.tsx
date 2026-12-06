"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Download, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { centsForCsv, exportCsv } from "@/lib/csv-export";
import { formatCents } from "@/lib/money";
import { timezoneOffsetMinutes } from "@/lib/period";
import type { DropshipPriceReport, DropshipPriceReportRow } from "@/lib/types";
import { FilterChip } from "../FilterChip";
import { useOrderApprovals } from "@/lib/order-approvals";

type Direction = "all" | "raised" | "lowered";
type Outcome = "all" | "updated" | "kept";

function percentChange([before, after]: [number, number]): string {
  if (before === 0) return "";
  const pct = ((after - before) / before) * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(Math.abs(pct) < 10 ? 1 : 0)}%`;
}

function Change({ label, value, currency }: { label: string; value: [number, number]; currency: string }) {
  const [before, after] = value;
  const moved = before !== after;
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold tracking-wide text-navy/40 uppercase">{label}</p>
      {moved ? (
        <p className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-navy/40 line-through">{formatCents(before, currency)}</span>
          <ArrowRight className="size-3 text-navy/30" aria-hidden="true" />
          <span className="font-bold text-navy">{formatCents(after, currency)}</span>
          <span className={`text-[10px] font-extrabold ${after > before ? "text-red" : "text-green"}`}>{percentChange(value)}</span>
        </p>
      ) : (
        <p className="text-xs font-semibold text-navy/60">{formatCents(after, currency)} · same</p>
      )}
    </div>
  );
}

function outcomeLabel(row: DropshipPriceReportRow): { text: string; className: string } {
  if (row.kind === "rule_applied") return { text: "Rule applied", className: "border-blue/40 text-blue" };
  return row.outcome === "updated" ? { text: "Updated", className: "border-green/40 text-green" } : { text: "Kept the same", className: "border-gold/60 text-navy/60" };
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Dropship-only Reports view: every price change the supplier made on a linked product and whether
 * this store's own price moved with it (store-wide — prices aren't per branch). Same data as DESKTOP's
 * Supplier Prices report.
 */
export function DropshipPricesSection({ range }: { range: { startDate: string; endDate: string } }) {
  const { mayExport } = useOrderApprovals();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<Direction>("all");
  const [outcome, setOutcome] = useState<Outcome>("all");
  const [report, setReport] = useState<DropshipPriceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = { ...range, timezoneOffsetMinutes: timezoneOffsetMinutes(), search, direction, outcome };

  useEffect(() => {
    let cancelled = false;
    api
      .getDropshipPriceReport({ ...range, timezoneOffsetMinutes: timezoneOffsetMinutes(), search, direction, outcome })
      .then((r) => {
        if (cancelled) return;
        setError(null);
        setReport(r);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load the report.");
      });
    return () => {
      cancelled = true;
    };
  }, [range, search, direction, outcome]);

  async function loadMore(): Promise<void> {
    if (!report) return;
    setLoadingMore(true);
    try {
      const next = await api.getDropshipPriceReport({ ...query, offset: report.rows.length });
      setReport({ ...next, rows: [...report.rows, ...next.rows] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load more.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <>
      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/40" aria-hidden="true" />
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search product or SKU"
          className="w-full rounded-lg border border-navy/15 bg-white py-2.5 pr-3 pl-9 text-sm outline-none focus:border-blue"
        />
      </label>
      <div className="flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <FilterChip label="All" active={direction === "all" && outcome === "all"} onClick={() => (setDirection("all"), setOutcome("all"))} />
        <FilterChip label="Supplier raised" active={direction === "raised"} onClick={() => setDirection(direction === "raised" ? "all" : "raised")} />
        <FilterChip label="Supplier lowered" active={direction === "lowered"} onClick={() => setDirection(direction === "lowered" ? "all" : "lowered")} />
        <FilterChip label="My price updated" active={outcome === "updated"} onClick={() => setOutcome(outcome === "updated" ? "all" : "updated")} />
        <FilterChip label="My price kept" active={outcome === "kept"} onClick={() => setOutcome(outcome === "kept" ? "all" : "kept")} />
      </div>

      {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
      {!report && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
      {report && (
        <>
          <section className="space-y-1 rounded-lg bg-white p-3 shadow-sm">
            {report.suppliers.map((s) => (
              <p key={s.name} className="text-[11px] text-navy/60">
                <span className="font-bold text-navy">{s.name}</span>
                {s.followPrices
                  ? ` — your prices follow theirs: buying = their buying price, selling = their selling + ${s.sellingMarkupBp / 100}%${s.priceRoundingCents > 100 ? `, rounded up to ${formatCents(s.priceRoundingCents, report.currency)}` : ""}.`
                  : " — your prices are your own; their changes are listed but not applied."}
              </p>
            ))}
          </section>

          <section className="grid grid-cols-3 gap-2">
            <Tile label="Changes" value={report.summary.supplierChanges} />
            <Tile label="Raised" value={report.summary.raised} icon={<ArrowUpRight className="size-3.5 text-red" aria-hidden="true" />} />
            <Tile label="Lowered" value={report.summary.lowered} icon={<ArrowDownRight className="size-3.5 text-green" aria-hidden="true" />} />
            <Tile label="Mine updated" value={report.summary.updated} />
            <Tile label="Mine kept" value={report.summary.kept} />
            <Tile label="Rule applied" value={report.summary.ruleApplied} />
          </section>

          <section className="rounded-lg bg-white p-4 shadow-sm">
            {report.rows.length === 0 && <p className="py-4 text-center text-xs text-navy/50">No supplier price changes in this period.</p>}
            <div className="divide-y divide-navy/10">
              {report.rows.map((row) => {
                const badge = outcomeLabel(row);
                return (
                  <div key={row.id} className="space-y-2 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy">{row.productName}</p>
                        <p className="text-[11px] text-navy/50">{[row.sku, row.supplierName, when(row.at)].filter(Boolean).join(" · ")}</p>
                      </div>
                      <span className={`flex-none rounded border border-dashed px-1.5 py-0.5 text-[10px] font-bold ${badge.className}`}>{badge.text}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Change label="Their selling" value={row.supplierSellingCents} currency={report.currency} />
                      <Change label="My selling" value={row.sellingCents} currency={report.currency} />
                      <Change label="My buying" value={row.buyingCents} currency={report.currency} />
                    </div>
                  </div>
                );
              })}
            </div>
            {report.total > report.rows.length && (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="mt-2 w-full rounded-lg border border-navy/15 py-2 text-xs font-bold text-navy disabled:opacity-60"
              >
                {loadingMore ? "Loading…" : `Show more (${report.rows.length} of ${report.total})`}
              </button>
            )}
          </section>

          {report.rows.length > 0 && mayExport && (
            <button
              type="button"
              onClick={() =>
                void exportCsv(
                  `supplier-prices-${report.startDate}-to-${report.endDate}.csv`,
                  ["Date", "Product", "SKU", "Supplier", "Their selling before", "Their selling after", "My selling before", "My selling after", "My buying before", "My buying after", "Outcome"],
                  report.rows.map((r) => [
                    r.at,
                    r.productName,
                    r.sku ?? "",
                    r.supplierName,
                    centsForCsv(r.supplierSellingCents[0]),
                    centsForCsv(r.supplierSellingCents[1]),
                    centsForCsv(r.sellingCents[0]),
                    centsForCsv(r.sellingCents[1]),
                    centsForCsv(r.buyingCents[0]),
                    centsForCsv(r.buyingCents[1]),
                    outcomeLabel(r).text,
                  ]),
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-navy/20 bg-white py-3 text-sm font-bold text-navy"
            >
              <Download className="size-4" aria-hidden="true" />
              Export CSV
            </button>
          )}
        </>
      )}
    </>
  );
}

function Tile({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-white p-3 shadow-sm">
      <p className="flex items-center gap-1 text-[10px] font-bold tracking-wide text-navy/50 uppercase">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 font-display text-base text-navy">{value.toLocaleString()}</p>
    </div>
  );
}
