"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Phone, RefreshCw, Search, ShoppingBag, Smartphone, Truck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import { normalizePhoneForWhatsApp } from "@/lib/phone";
import type { OnlineOrder, OnlineOrderList, OnlineOrderStatus } from "@/lib/types";
import { BottomSheet } from "../BottomSheet";
import { FilterChip } from "../FilterChip";

/**
 * The website's orders, read-only (SERVER mobile-online-orders-service.ts): who ordered what, how
 * it reaches them, and what's paid — including M-Pesa paid online at checkout. Confirming, shipping
 * and completing stay on the POS, which sets the stock aside as the order moves.
 */

const STATUS: Record<OnlineOrderStatus, { label: string; className: string }> = {
  NEW: { label: "Pending", className: "bg-navy text-white" },
  CONFIRMED: { label: "Confirmed", className: "bg-blue text-white" },
  READY: { label: "Ready", className: "bg-gold text-navy" },
  SHIPPED: { label: "Shipped", className: "bg-gold text-navy" },
  PICKED_UP: { label: "Picked up", className: "bg-green/15 text-green" },
  DELIVERED: { label: "Delivered", className: "bg-green/15 text-green" },
  COMPLETED: { label: "Completed", className: "bg-green text-white" },
  CANCELLED: { label: "Cancelled", className: "bg-red/10 text-red" },
};

const FILTERS: { key: string; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "NEW", label: "Pending" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "COMPLETED", label: "Completed" },
  { key: "CANCELLED", label: "Cancelled" },
];

function paidOnline(order: OnlineOrder): boolean {
  return order.payments.some((p) => p.receivedBy === "online");
}

function PaymentBadge({ order }: { order: OnlineOrder }) {
  if (order.totalCents > 0 && order.balanceCents === 0) {
    return (
      <span className="flex items-center gap-1 rounded-full bg-green/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-green">
        {paidOnline(order) && <Smartphone className="size-3" aria-hidden="true" />}
        {paidOnline(order) ? "Paid online" : "Paid"}
      </span>
    );
  }
  if (order.paidCents > 0) {
    return <span className="rounded-full bg-gold/30 px-2 py-0.5 text-[10px] font-extrabold uppercase text-navy">Part-paid</span>;
  }
  return <span className="rounded-full border border-dashed border-red/40 px-2 py-0.5 text-[10px] font-extrabold uppercase text-red">Unpaid</span>;
}

function dateText(iso: string): string {
  return new Date(iso).toLocaleString("en-KE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function OnlineOrdersTab({ currency }: { currency: string }) {
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<OnlineOrderList | null>(null);
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<OnlineOrder | null>(null);
  const requestId = useRef(0);

  const load = useCallback(
    async (page: number) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const result = await api.listOnlineOrders({ status: filter, search: search.trim() || undefined, page });
        if (id !== requestId.current) return; // a newer search/filter already replaced this one
        setData(result);
        setOrders((prev) => (page === 1 ? result.orders : [...prev, ...result.orders]));
      } catch (err) {
        if (id === requestId.current) setError(err instanceof ApiError ? err.message : "Could not load online orders.");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [filter, search],
  );

  // Typing waits a moment before searching; a filter change searches straight away.
  useEffect(() => {
    const t = setTimeout(() => void load(1), search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const money = (cents: number) => formatCents(cents, currency);
  const hasMore = data ? orders.length < data.total : false;

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 space-y-2 border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order no., customer or phone…"
              className="w-full rounded-lg border border-navy/15 bg-white py-2 pl-9 pr-3 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void load(1)}
            aria-label="Refresh"
            className="grid size-9 flex-none place-items-center rounded-lg bg-white text-navy shadow-sm"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto">
          {FILTERS.map((f) => (
            <FilterChip
              key={f.key}
              label={f.key === "ALL" || !data ? f.label : `${f.label} (${data.counts[f.key as OnlineOrderStatus] ?? 0})`}
              active={filter === f.key}
              onClick={() => setFilter(f.key)}
            />
          ))}
        </div>
      </div>

      <div className="px-4 py-4">
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!data && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {data && orders.length === 0 && <p className="py-10 text-center text-sm text-navy/50">No orders here yet.</p>}

        <div className="space-y-2">
          {orders.map((order) => {
            const status = STATUS[order.status] ?? STATUS.NEW;
            const count = order.items.reduce((s, i) => s + i.qty, 0);
            return (
              <button
                key={order.id}
                type="button"
                onClick={() => setOpen(order)}
                className="block w-full rounded-lg bg-white p-3 text-left shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-extrabold text-navy">
                      {!order.seen && <span className="size-2 flex-none rounded-full bg-blue" aria-label="New" />}
                      {order.orderNumber}
                    </p>
                    <p className="truncate text-xs text-navy/60">
                      {order.customerName} · {count} item{count === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex-none text-right">
                    <p className="text-sm font-extrabold text-navy">{money(order.totalCents)}</p>
                    <p className="text-[11px] text-navy/45">{dateText(order.createdAt)}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${status.className}`}>{status.label}</span>
                  <PaymentBadge order={order} />
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-navy/50">
                    {order.deliveryType === "pickup" ? <ShoppingBag className="size-3" aria-hidden="true" /> : <Truck className="size-3" aria-hidden="true" />}
                    {order.deliveryType === "pickup" ? "Pick up" : "Delivery"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {hasMore && (
          <button
            type="button"
            onClick={() => void load((data?.page ?? 1) + 1)}
            disabled={loading}
            className="mt-4 w-full rounded-lg bg-white py-3 text-sm font-bold text-navy shadow-sm disabled:opacity-60"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        )}
      </div>

      {open && <OnlineOrderSheet order={open} money={money} onClose={() => setOpen(null)} />}
    </div>
  );
}

function OnlineOrderSheet({ order: initial, money, onClose }: { order: OnlineOrder; money: (cents: number) => string; onClose: () => void }) {
  const [order, setOrder] = useState(initial);

  // The list row may be a minute old — show the latest (a payment may have just landed).
  useEffect(() => {
    api.getOnlineOrder(initial.id).then(setOrder).catch(() => undefined);
  }, [initial.id]);

  const status = STATUS[order.status] ?? STATUS.NEW;
  const phone = normalizePhoneForWhatsApp(order.customerPhone, "254");

  return (
    <BottomSheet title={order.orderNumber} subtitle={`${status.label} · placed ${dateText(order.createdAt)}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${status.className}`}>{status.label}</span>
          <PaymentBadge order={order} />
        </div>

        <section className="rounded-lg border border-navy/10 p-3">
          <p className="text-sm font-extrabold text-navy">{order.customerName}</p>
          <p className="text-xs text-navy/60">{order.customerPhone}</p>
          {order.customerEmail && <p className="text-xs text-navy/60">{order.customerEmail}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={`tel:${order.customerPhone}`} className="flex items-center justify-center gap-1.5 rounded-lg bg-navy py-2 text-xs font-bold text-white">
              <Phone className="size-3.5" aria-hidden="true" /> Call
            </a>
            <a
              href={`whatsapp://send?phone=${phone}&text=${encodeURIComponent(`Hi ${order.customerName.split(" ")[0]}, about your order ${order.orderNumber}: `)}`}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-green py-2 text-xs font-bold text-white"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" /> WhatsApp
            </a>
          </div>
        </section>

        <section className="rounded-lg border border-navy/10 p-3 text-xs text-navy/70">
          <p className="font-extrabold text-navy">{order.deliveryType === "pickup" ? "Pick up from the shop" : "Delivery"}</p>
          {order.deliveryType === "delivery" && (
            <>
              {order.deliveryMethodName && <p>{order.deliveryMethodName}</p>}
              {order.deliveryAddress && <p className="mt-0.5">{order.deliveryAddress}</p>}
              {order.riderName && <p className="mt-0.5">Rider: {order.riderName}</p>}
            </>
          )}
          {order.notes && <p className="mt-2 italic">“{order.notes}”</p>}
        </section>

        <section className="rounded-lg border border-navy/10">
          {order.items.map((it, i) => (
            <div key={`${it.productId}-${i}`} className="flex items-start justify-between gap-3 border-b border-navy/10 px-3 py-2 last:border-b-0">
              <span className="text-xs text-navy">
                {it.name} <span className="text-navy/40">× {it.qty}</span>
              </span>
              <span className="flex-none text-xs font-bold text-navy">{money(it.lineTotalCents)}</span>
            </div>
          ))}
          <div className="space-y-1 border-t border-navy/10 bg-cream-dark/50 px-3 py-2 text-xs">
            <div className="flex justify-between text-navy/60">
              <span>Subtotal</span>
              <span>{money(order.subtotalCents)}</span>
            </div>
            <div className="flex justify-between text-navy/60">
              <span>{order.deliveryType === "pickup" ? "Pick up" : "Delivery fee"}</span>
              <span>{order.deliveryFeeCents ? money(order.deliveryFeeCents) : "—"}</span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-navy">
              <span>Total</span>
              <span>{money(order.totalCents)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span className="text-green">Paid {money(order.paidCents)}</span>
              {order.balanceCents > 0 && <span className="text-red">Balance {money(order.balanceCents)}</span>}
            </div>
          </div>
        </section>

        {order.payments.length > 0 && (
          <section className="rounded-lg border border-navy/10">
            {order.payments.map((p) => (
              <div key={p.id} className="border-b border-navy/10 px-3 py-2 last:border-b-0">
                <div className="flex justify-between gap-3 text-xs">
                  <span className="font-bold text-navy">
                    {p.paymentMethodName}
                    {p.reference && <span className="ml-1.5 font-mono text-navy/50">{p.reference}</span>}
                  </span>
                  <span className="flex-none font-bold text-navy">{money(p.amountCents)}</span>
                </div>
                <p className="text-[11px] text-navy/50">
                  {dateText(p.receivedAt)} · {p.receivedByName}
                  {p.notes ? ` · ${p.notes}` : ""}
                </p>
              </div>
            ))}
          </section>
        )}

        {order.linkedReceiptNumber && <p className="text-xs font-semibold text-green">Completed as sale {order.linkedReceiptNumber}</p>}
        <p className="text-[11px] text-navy/45">Confirm, ship and complete orders on the POS — it sets the stock aside as the order moves.</p>
      </div>
    </BottomSheet>
  );
}
