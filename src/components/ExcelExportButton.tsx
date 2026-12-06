"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { shareExcelFile } from "@/lib/csv-export";
import { useOrderApprovals } from "@/lib/order-approvals";

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * "Excel" next to Statement (Invoices, and the Orders screen that replaces it): every invoice with
 * full customer details, or the client's daily debtors sheet for a date (SERVER
 * customer-export-service.ts builds both, so the phone and the desktop export the same file).
 */
export function ExcelExportButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [day, setDay] = useState(today());
  const [busy, setBusy] = useState<"invoices" | "debtors" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { mayExport } = useOrderApprovals();

  async function run(kind: "invoices" | "debtors"): Promise<void> {
    setBusy(kind);
    setError(null);
    try {
      await shareExcelFile(kind === "invoices" ? await api.exportInvoicesExcel(from || undefined, to || undefined) : await api.exportDebtorsExcel(day));
      setOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not export.");
    } finally {
      setBusy(null);
    }
  }

  const input = "h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm text-navy focus:border-blue focus:outline-none";
  if (!mayExport) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={`flex items-center justify-center gap-1.5 rounded-lg border border-green/40 bg-white px-3 py-1.5 text-xs font-bold text-green ${className}`}
      >
        <FileSpreadsheet className="size-3.5" aria-hidden="true" />
        Excel
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-t-2xl bg-white p-5 sm:rounded-2xl">
            <div>
              <p className="font-display text-base text-navy">Export to Excel</p>
              <p className="text-xs text-navy/50">With customer, region, location, salesperson, delivery and overdue details.</p>
            </div>
            <div className="space-y-2 rounded-lg border border-navy/10 p-3">
              <p className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">All invoices</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] font-semibold text-navy/50">From (optional)</span>
                  <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-navy/50">To (optional)</span>
                  <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
                </label>
              </div>
              <button type="button" disabled={busy !== null} onClick={() => void run("invoices")} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-green py-2.5 text-xs font-bold text-white disabled:opacity-50">
                {busy === "invoices" && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                Export invoices
              </button>
            </div>
            <div className="space-y-2 rounded-lg border border-navy/10 p-3">
              <p className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">Debtors sheet</p>
              <label className="block">
                <span className="text-[11px] font-semibold text-navy/50">Date</span>
                <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={input} />
              </label>
              <button type="button" disabled={busy !== null} onClick={() => void run("debtors")} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-navy py-2.5 text-xs font-bold text-white disabled:opacity-50">
                {busy === "debtors" && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                Export debtors sheet
              </button>
            </div>
            {error && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{error}</p>}
          </div>
        </div>
      )}
    </>
  );
}
