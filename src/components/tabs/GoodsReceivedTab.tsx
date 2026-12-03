"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, PackageCheck, Plus, RefreshCw, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { GoodsReceiptRequest, GoodsReceivedListItem, GoodsReceivedNote } from "@/lib/types";
import { BottomSheet } from "../BottomSheet";
import { NewReceiptSheet } from "../goods-received/NewReceiptSheet";
import { ReceiptApprovals } from "../goods-received/ReceiptApprovals";

/**
 * Goods Received — DESKTOP's Goods Received page: every batch of stock received or moved with a
 * receipt of record (GRN), desktop and phone alike, newest first. Branch-scoped employees see only
 * their own storefront's (SERVER filters). "New Receipt" needs inventory.edit.
 */

function dateText(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function SourcePill({ receipt }: { receipt: GoodsReceivedListItem }) {
  if (receipt.sourceType === "purchase") return null;
  return (
    <span className="rounded-full border border-dashed border-gold px-2 py-0.5 text-[10px] font-bold text-gold-text">
      From {receipt.transferFromLocationName ?? "Main Store"}
    </span>
  );
}

export function GoodsReceivedTab({
  canCreate,
  canReceiveIntoMainStore,
  canTransfer,
  branchScope,
  forApproval = false,
  approvals = false,
}: {
  /** inventory.edit (inventory.view when notes go for approval) */
  canCreate: boolean;
  /** Custom profile "receiptApprovals" and not a Super Admin: New Receipt sends the note for approval. */
  forApproval?: boolean;
  /** Custom profile "receiptApprovals": the notes sent for approval are listed above. */
  approvals?: boolean;
  /** main_store.edit — "Into Main Store" */
  canReceiveIntoMainStore: boolean;
  /** stock_transfers.create — the three transfer destinations */
  canTransfer: boolean;
  /** the viewer's own storefront when branch-scoped (non-Super-Admin with a branch) */
  branchScope: string | null;
}) {
  const [search, setSearch] = useState("");
  const [receipts, setReceipts] = useState<GoodsReceivedListItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<GoodsReceivedNote | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const requestId = useRef(0);
  const [requests, setRequests] = useState<GoodsReceiptRequest[]>([]);

  // Waiting ones first, then the latest rejected (a sender sees why). An approved one is its Goods
  // Received note in the list below, so it isn't shown twice.
  const loadRequests = useCallback(async () => {
    if (!approvals) return;
    try {
      const all = await api.listGoodsReceiptRequests();
      setRequests([...all.filter((r) => r.status === "pending"), ...all.filter((r) => r.status === "rejected").slice(0, 5)]);
    } catch {
      setRequests([]);
    }
  }, [approvals]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const result = await api.listGoodsReceived({ search: search.trim() || undefined, page: nextPage });
        if (id !== requestId.current) return;
        setTotal(result.total);
        setPage(nextPage);
        setReceipts((prev) => (nextPage === 1 ? result.receipts : [...(prev ?? []), ...result.receipts]));
      } catch (err) {
        if (id === requestId.current) setError(err instanceof ApiError ? err.message : "Could not load goods received.");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(1), search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  async function openReceipt(id: string): Promise<void> {
    setOpening(id);
    try {
      setOpen(await api.getGoodsReceived(id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open this receipt.");
    } finally {
      setOpening(null);
    }
  }

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 flex items-center gap-2 border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Receipt number…"
            className="w-full rounded-lg border border-navy/15 bg-white py-2 pl-9 pr-3 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            void load(1);
            void loadRequests();
          }}
          aria-label="Refresh" className="grid size-9 flex-none place-items-center rounded-lg bg-white text-navy shadow-sm">
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-3 px-4 py-4">
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setCreating(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white"
          >
            <Plus className="size-4" aria-hidden="true" />
            {forApproval ? "New Receipt for approval" : "New Receipt"}
          </button>
        )}
        {notice && <div className="rounded border border-green/30 bg-green/10 px-4 py-3 text-sm font-semibold text-green">{notice}</div>}
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        <ReceiptApprovals
          requests={requests}
          onChanged={(message) => {
            setNotice(message);
            void loadRequests();
            void load(1);
          }}
        />
        {!receipts && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {receipts && receipts.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-navy/50">
            <PackageCheck className="size-8" aria-hidden="true" />
            <p className="text-sm">{search.trim() ? "No receipts match." : "No goods received yet — receive many products at once with New Receipt."}</p>
          </div>
        )}

        <div className="space-y-2">
          {receipts?.map((receipt) => (
            <button
              key={receipt.id}
              type="button"
              onClick={() => void openReceipt(receipt.id)}
              className="block w-full rounded-lg bg-white p-4 text-left shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-navy">{receipt.receiptNumber}</p>
                  <p className="text-[11px] text-navy/50">{dateText(receipt.createdAt)}</p>
                </div>
                {opening === receipt.id ? (
                  <Loader2 className="size-4 flex-none animate-spin text-navy/40" aria-hidden="true" />
                ) : (
                  <span className="flex-none text-xs font-bold text-navy/60">
                    {receipt.itemCount} item{receipt.itemCount === 1 ? "" : "s"} · {receipt.totalQuantityReceived} unit{receipt.totalQuantityReceived === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-navy">{receipt.locationName}</span>
                {receipt.allocationStorefrontName && (
                  <span className="rounded-full border border-dashed border-blue/50 px-2 py-0.5 text-[10px] font-bold text-blue">For {receipt.allocationStorefrontName}</span>
                )}
                <SourcePill receipt={receipt} />
              </div>
              <p className="mt-1 text-[11px] text-navy/50">Received by {receipt.receivedByName}</p>
            </button>
          ))}
        </div>

        {receipts && receipts.length < total && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(page + 1)}
            className="w-full rounded-lg border border-navy/15 bg-white py-2.5 text-sm font-bold text-navy disabled:opacity-50"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        )}
      </div>

      {creating && (
        <NewReceiptSheet
          canReceiveIntoMainStore={canReceiveIntoMainStore}
          canTransfer={canTransfer}
          branchScope={branchScope}
          forApproval={forApproval}
          onSent={(request) => {
            setCreating(false);
            setNotice(`${request.requestNumber} sent for approval`);
            void loadRequests();
          }}
          onClose={() => setCreating(false)}
          onSaved={(receipt) => {
            setCreating(false);
            setNotice(`${receipt.receiptNumber} recorded — ${receipt.itemCount} product${receipt.itemCount === 1 ? "" : "s"}, ${receipt.totalQuantityReceived} units.`);
            setOpen(receipt);
            void load(1);
          }}
        />
      )}

      {open && (
        <BottomSheet title={open.receiptNumber} subtitle={`${dateText(open.createdAt)} · by ${open.receivedByName}`} onClose={() => setOpen(null)}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-navy px-2 py-0.5 text-[10px] font-bold text-white">{open.locationName}</span>
              {open.allocationStorefrontName && (
                <span className="rounded-full border border-dashed border-blue/50 px-2 py-0.5 text-[10px] font-bold text-blue">For {open.allocationStorefrontName}</span>
              )}
              <SourcePill receipt={open} />
            </div>
            <p className="text-[11px] text-navy/50">Quantities as they were at the moment of receiving.</p>
            <div className="divide-y divide-navy/10 rounded-lg border border-navy/15">
              {open.items.map((item) => (
                <div key={item.productId} className="px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-navy">{item.productName}</p>
                      <p className="text-[10px] text-navy/40">{item.sku}</p>
                    </div>
                    <span className="flex-none text-sm font-extrabold text-navy">+{item.quantityReceived}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-navy/60">
                    {open.allocationStorefrontName ? `Earmarked for ${open.allocationStorefrontName}` : open.locationName}: {item.previousQuantity} → <span className="font-bold text-green">{item.newQuantity}</span>
                  </p>
                  {item.mainStorePreviousQuantity !== null && (
                    <p className="text-[11px] text-navy/60">
                      {open.transferFromLocationName ?? "Main Store"}: {item.mainStorePreviousQuantity} →{" "}
                      <span className="font-bold text-red">{item.mainStoreNewQuantity}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
            {open.notes && (
              <div className="rounded-lg bg-cream-dark px-3 py-2">
                <p className="text-[10px] font-bold uppercase text-navy/40">Notes</p>
                <p className="text-sm text-navy">{open.notes}</p>
              </div>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
