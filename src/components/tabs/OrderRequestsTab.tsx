"use client";

import { presentLinePrice } from "@/lib/document-prices";
import { displayLine } from "@/lib/product-units";

import { paymentDeadline } from "@/lib/payment-deadline";
import { usePaymentDay } from "@/lib/use-payment-day";
import { orderNeedsAttention as needsMe } from "@/lib/order-request-attention";

import { PaymentDateFilter } from "../PaymentDateFilter";
import { initialPaymentDateSelection, localDateKey, paymentDateRange } from "@/lib/payment-date-filter";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ClipboardList, Clock, FileText, Loader2, PackageCheck, Plus, SlidersHorizontal, Store, Truck, X, XCircle, type LucideIcon } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import type { TenantTaxConfig } from "@/lib/tax";
import { hasProfileFeature, invoiceNotesLabel } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import type { InvoiceListItem, MobileRider, OrderReleaseRequest, OrderRequestDetail, OrderRequestListItem, OrderRequestStatus } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";
import { DeliveryNoteModal } from "../DeliveryNoteModal";
import { DocumentDetailModal } from "../DocumentDetailModal";
import { InvoiceFormModal } from "../documents/InvoiceFormModal";
import { FilterChip } from "../FilterChip";
import { InvoiceCard } from "../InvoiceCard";
import { StatementButton } from "../StatementButton";
import { ExcelExportButton } from "../ExcelExportButton";
import { DeliveryModeInput, realCustomerPhone } from "./CheckoutDeliveryModal";
import { DeliveryProofsSection } from "./DeliveryProofsSection";
import { OrderCommentsSection } from "./OrderCommentsSection";

/**
 * Customer Order Requests (custom profile "orderApprovals"; SERVER order-request-service.ts):
 *
 *   placed → awaiting approval → approved (invoice made) → released with a delivery (stock taken)
 *   note → delivered → completed;  or rejected with a reason.
 *
 * Every button shown is one SERVER said this employee may press right now (`actions`), and SERVER
 * re-checks it: if someone else got there first, the message says what happened and the order is
 * reloaded. Push notifications open an order here directly (`openOrderId`).
 */

type Filter = "mine" | OrderRequestStatus | "all" | "today";

const STATUS_LABEL: Record<OrderRequestStatus, string> = {
  pending: "New · awaiting approval",
  approved: "Approved · to dispatch",
  released: "Dispatched",
  delivered: "Delivered",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** One colour per stage, the same as the notification headlines (SERVER order-request-service.ts
 * HEADLINE): orange new, green approved, blue dispatched, purple delivered, grey completed, red
 * rejected — so an order's stage reads at a glance. */
const STATUS_STYLE: Record<OrderRequestStatus, { pill: string; bar: string; circle: string; icon: LucideIcon }> = {
  pending: { pill: "border-orange-500 bg-orange-500/10 text-orange-600", bar: "border-l-orange-500", circle: "bg-orange-500", icon: ClipboardList },
  approved: { pill: "border-green bg-green/10 text-green", bar: "border-l-green", circle: "bg-green", icon: CheckCircle2 },
  released: { pill: "border-blue bg-blue/10 text-blue", bar: "border-l-blue", circle: "bg-blue", icon: Truck },
  delivered: { pill: "border-purple-600 bg-purple-600/10 text-purple-700", bar: "border-l-purple-600", circle: "bg-purple-600", icon: PackageCheck },
  completed: { pill: "border-navy/30 bg-navy/5 text-navy/60", bar: "border-l-navy/30", circle: "bg-navy/40", icon: CheckCircle2 },
  rejected: { pill: "border-red bg-red/10 text-red", bar: "border-l-red", circle: "bg-red", icon: XCircle },
  cancelled: { pill: "border-red-900 bg-red-900/10 text-red-900", bar: "border-l-red-900", circle: "bg-red-900", icon: XCircle },
};

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "mine", label: "Needs me" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "To dispatch" },
  { key: "released", label: "Dispatched" },
  { key: "delivered", label: "Delivered" },
  { key: "completed", label: "Completed" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
];

const EVENT_LABEL: Record<string, string> = {
  requested: "Placed",
  edited: "Changed",
  approved: "Approved",
  rejected: "Rejected",
  released: "Dispatched with delivery note",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refund recorded",
  proof_added: "Signed delivery note photo attached",
  proof_removed: "Signed delivery note photo removed",
  payment: "Payment received",
};

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Paid indicator or live payment deadline, shared by cards and the detail sheet. */
function PaymentLine({ order }: { order: OrderRequestListItem }) {
  usePaymentDay();
  if (!order.payment) return null;
  const prepaid = order.payment.kind === "cash_before_delivery";
  const paid = prepaid || order.invoicePaymentStatus === "paid";
  if (!prepaid && (order.invoiceCancelled || order.status === "cancelled" || order.status === "rejected")) return null;
  const fallback = new Date(order.requestedAt);
  if (order.payment.kind === "pay_later") fallback.setDate(fallback.getDate() + order.payment.days);
  const deadline = !paid ? paymentDeadline(order.dueDate ?? (Number.isFinite(fallback.getTime()) ? fallback.toISOString() : null)) : null;
  const Icon = paid ? CheckCircle2 : Clock;
  const tone = paid ? "border-green text-green bg-transparent" : deadline?.overdue ? "border-red bg-red text-white" : "border-blue bg-blue text-white";
  const label = order.payment.kind === "cash_before_delivery" ? "PAID \u00b7 " + order.payment.methodName.toUpperCase().replace(/M-PESA/g, "MPESA") : paid ? "PAID" : deadline?.label ?? "Pay later";
  return <span className={"my-1 inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold " + tone}><Icon className="size-3.5 flex-none" aria-hidden="true" /><span>{label}</span></span>;
}

function OrderStatusIcon({ status }: { status: OrderRequestStatus }) {
  const { circle, icon: Icon } = STATUS_STYLE[status];
  return (
    <div className={`grid size-11 flex-none place-items-center rounded-full text-white ${circle}`}>
      <Icon className="size-5" aria-hidden="true" />
    </div>
  );
}

/** Orders still moving come first, then every finished one (completed or rejected) together; each
 * group by order number, highest first, so ORQ-0001 sits at the bottom and an order is easy to find. */
const STAGE_ORDER: Record<OrderRequestStatus, number> = { pending: 0, approved: 0, released: 0, delivered: 0, completed: 1, rejected: 1, cancelled: 1 };

function byStage(a: OrderRequestListItem, b: OrderRequestListItem): number {
  return STAGE_ORDER[a.status] - STAGE_ORDER[b.status] || b.requestNumber.localeCompare(a.requestNumber, undefined, { numeric: true });
}

function StatusPill({ status }: { status: OrderRequestStatus }) {
  return (
    <span className={`whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${STATUS_STYLE[status].pill}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function OrderRequestsTab({
  branchId,
  branchName,
  currency,
  tenantTaxConfig,
  allowMainStoreStock,
  defaultIncludeBusinessInfo,
  canCreate,
  canApprove,
  canManageDelivery,
  canApproveDocuments,
  openOrderId,
  openDeliveryNote = false,
  onOpened,
  onChanged,
}: {
  branchId: string | null;
  branchName: string | null;
  currency: string;
  tenantTaxConfig: TenantTaxConfig;
  allowMainStoreStock: boolean;
  defaultIncludeBusinessInfo?: boolean | null;
  canCreate: boolean;
  canApprove: boolean;
  canManageDelivery: boolean;
  /** approvals.approve — how a document's cancellation works (DocumentDetailModal). */
  canApproveDocuments: boolean;
  /** An order to open straight away (from a notification). */
  openOrderId: string | null;
  /** A dispatched-order notification opens its delivery note before its order details. */
  openDeliveryNote?: boolean;
  onOpened: () => void;
  /** Something changed — AppShell refreshes the menu badge. */
  onChanged: () => void;
}) {
  usePaymentDay();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [paymentDateSelection, setPaymentDateSelection] = useState(initialPaymentDateSelection);
  const paymentToday = localDateKey();
  const paymentRange = useMemo(() => paymentDateRange(paymentDateSelection, new Date(paymentToday + "T12:00:00")), [paymentDateSelection, paymentToday]);
  const loadSequence = useRef(0);
  const [orders, setOrders] = useState<OrderRequestListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  // Documents made before (or without) an order request: shown after the orders, so nothing is lost.
  const [invoices, setInvoices] = useState<InvoiceListItem[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formTarget, setFormTarget] = useState<"new" | string | null>(null);
  // The order's invoice/delivery note, opened from its sheet (which closes meanwhile and reopens after).
  const [documentOf, setDocumentOf] = useState<{ orderId: string | null; saleId: string } | null>(null);

  // preview: an order still waiting for approval, whose delivery note isn't issued yet.
  const [deliveryNoteOf, setDeliveryNoteOf] = useState<{ orderId: string; saleId: string; preview?: boolean } | null>(null);
  const [deliveryNoteError, setDeliveryNoteError] = useState<{ orderId: string; message: string } | null>(null);
  const openingDeliveryNote = Boolean(openOrderId && openDeliveryNote);

  useEffect(() => {
    if (!openOrderId || !openDeliveryNote) return;
    let cancelled = false;
    void api.getOrderRequest(openOrderId).then(order => {
      if (cancelled) return;
      if (!order.saleId || order.invoiceCancelled || !["released", "delivered", "completed"].includes(order.status)) {
        throw new Error("The delivery note is unavailable. Open the order to check its current status.");
      }
      setDeliveryNoteError(null);
      setDeliveryNoteOf({ orderId: order.id, saleId: order.saleId });
      setSelectedId(null);
      setDocumentOf(null);
      setFormTarget(null);
      onOpened();
    }).catch(err => {
      if (!cancelled) setDeliveryNoteError({ orderId: openOrderId, message: err instanceof Error ? err.message : "Could not open the delivery note. Open the order to try again." });
    });
    return () => { cancelled = true; };
  }, [openOrderId, openDeliveryNote, onOpened]);

  const refresh = useCallback(() => {
    const sequence = ++loadSequence.current;
    api.listOrderRequests(undefined, paymentRange)
      .then((list) => { if (sequence === loadSequence.current) { setOrders(list); setError(null); } })
      .catch((err) => { if (sequence === loadSequence.current) setError(err instanceof ApiError ? err.message : "Could not load order requests."); });
    api.listInvoices(undefined, paymentRange)
      .then((list) => { if (sequence === loadSequence.current) setInvoices(list); })
      .catch(() => { if (sequence === loadSequence.current) setInvoices([]); });
  }, [paymentRange]);

  useEffect(() => {
    refresh();
    return () => { loadSequence.current += 1; };
  }, [refresh]);

  // A notification's order wins over whatever was open; closing either clears both.
  const shownId = openOrderId ?? selectedId;
  function closeOrder(): void {
    setSelectedId(null);
    setDeliveryNoteOf(null);
    setDeliveryNoteError(null);
    setDocumentOf(null);
    setFormTarget(null);
    onOpened();
  }

  const visible = useMemo(() => {
    if (!orders) return null;
    const list = filter === "all" ? orders : filter === "today" ? orders.filter((order) => localDateKey(new Date(order.requestedAt)) === paymentToday) : filter === "mine" ? orders.filter(needsMe) : orders.filter((order) => order.status === filter);
    return [...list].sort(byStage);
  }, [orders, filter, paymentToday]);

  const earlierDocuments = useMemo(() => {
    if (!invoices || !orders) return [];
    const fromOrders = new Set(orders.map((order) => order.saleId).filter(Boolean));
    return invoices.filter((invoice) => !fromOrders.has(invoice.id));
  }, [invoices, orders]);

  function changed(): void {
    refresh();
    onChanged();
  }

  return (
    <div>
      <div className="sticky top-16 z-20 min-w-0 bg-cream-dark">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
          <h1 className="w-full min-w-0 font-display text-xl leading-snug text-navy sm:w-auto">Customer Order Request</h1>
          <div className="flex min-w-0 items-center gap-1.5">
            {canCreate && (
              <button
                type="button"
                onClick={() => setFormTarget("new")}
                className="flex min-h-11 flex-none items-center justify-center gap-1.5 rounded-lg bg-blue px-3 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="size-4" aria-hidden="true" />
                New
              </button>
            )}
            <StatementButton className="min-h-11 flex-none px-3 py-2.5" />
            <ExcelExportButton className="min-h-11 flex-none px-3 py-2.5" />
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-controls="cor-list-filters"
              onClick={() => setFiltersOpen((open) => !open)}
              className={"flex min-h-11 flex-none items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-bold transition-colors " + (filtersOpen ? "border-blue bg-blue/10 text-blue" : "border-navy/15 bg-white text-navy")}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Filters
            </button>
          </div>
        </div>
        <div
          id="cor-list-filters"
          aria-hidden={!filtersOpen}
          inert={!filtersOpen}
          className={"grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none " + (filtersOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="px-4 pb-3">
              <PaymentDateFilter value={paymentDateSelection} onChange={(next) => { loadSequence.current += 1; setOrders(null); setInvoices(null); setError(null); setPaymentDateSelection(next); }} />
            </div>
            <div role="group" aria-label="Filter order requests by status" className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-3">
              {FILTERS.map((option) => {
                const count = option.key === "mine" ? (orders?.filter(needsMe).length ?? 0) : 0;
                return (
                  <FilterChip
                    key={option.key}
                    label={count > 0 ? `${option.label} (${count})` : option.label}
                    active={filter === option.key}
                    onClick={() => setFilter(option.key)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3 px-4 py-4">
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!orders && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}
        {visible && visible.length === 0 && (
          <p className="py-10 text-center text-sm text-navy/50">{filter === "mine" ? "Nothing is waiting for you." : filter === "today" ? "No orders placed today." : "No order requests here."}</p>
        )}
        {visible?.map((order) => (
          <button
            key={order.id}
            type="button"
            onClick={() => setSelectedId(order.id)}
            className={`flex w-full items-start gap-3 rounded-lg border-l-4 bg-white p-4 text-left shadow-sm ${STATUS_STYLE[order.status].bar}`}
          >
            <OrderStatusIcon status={order.status} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 text-sm font-bold break-all text-navy">{order.requestNumber}</p>
                <p className="ml-auto max-w-full font-display text-sm break-words text-navy">{formatCents(order.totalCents, currency)}</p>
              </div>
              <p className="mt-1 text-sm leading-snug font-semibold break-words text-navy" data-no-relabel>
                {order.customerName}
              </p>
              <p className="mt-1 text-xs leading-relaxed break-words text-navy/50">
                {order.requestedByName} · {when(order.requestedAt)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs font-bold text-blue">
                <Store className="size-3.5 flex-none" aria-hidden="true" />
                <span className="truncate">Stock from {order.stockSource === "main_store" ? "Main Store" : order.stockLocationName}</span>
              </p>
              <PaymentLine order={order} />
              {(order.customerSalesRegion || order.deliveryDate) && (
                <p className="text-xs text-navy/50">
                  {[order.customerSalesRegion, order.deliveryDate ? `Delivery ${new Date(order.deliveryDate).toLocaleDateString("en-GB")}` : null].filter(Boolean).join(" · ")}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <StatusPill status={order.status} />
                {order.invoiceNumber && <span className="min-w-0 text-[11px] font-bold break-all text-navy/60">{order.invoiceNumber}</span>}
                {order.invoiceCancelled && order.status !== "cancelled" && <span className="text-[11px] font-bold text-red">Invoice cancelled</span>}
              </div>
            </div>
          </button>
        ))}
      </div>

      {filter === "all" && earlierDocuments.length > 0 && (
        <div className="space-y-3 px-4 pb-4">
          <p className="pt-2 text-[11px] font-extrabold tracking-wide text-navy/50 uppercase">Earlier documents</p>
          {earlierDocuments.map((invoice) => (
            <InvoiceCard key={invoice.id} invoice={invoice} onSelect={() => setDocumentOf({ orderId: null, saleId: invoice.id })} />
          ))}
        </div>
      )}

      <div className="pb-10" />

      {openingDeliveryNote && (
        <BottomSheet title="Delivery Note" onClose={() => {
          const orderId = openOrderId;
          closeOrder();
          setSelectedId(orderId);
        }}>
          {deliveryNoteError?.orderId === openOrderId ? (
            <>
              <SheetError message={deliveryNoteError.message} />
              <button type="button" onClick={() => {
                const orderId = openOrderId;
                closeOrder();
                setSelectedId(orderId);
              }} className="mt-3 w-full rounded-lg bg-blue py-3 text-sm font-bold text-white">View order</button>
            </>
          ) : <p className="flex items-center justify-center gap-2 py-8 text-sm text-navy/50"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Opening delivery note...</p>}
        </BottomSheet>
      )}

      {deliveryNoteOf && !shownId && !openingDeliveryNote && (
        <DeliveryNoteModal
          key={deliveryNoteOf.orderId}
          saleId={deliveryNoteOf.saleId}
          {...(deliveryNoteOf.preview ? { previewOrderId: deliveryNoteOf.orderId } : {})}
          kind="sale"
          canManageDelivery={canManageDelivery}
          onDeliveredChange={changed}
          onClose={() => {
            setSelectedId(deliveryNoteOf.orderId);
            setDeliveryNoteOf(null);
          }}
        />
      )}

      {shownId && !openingDeliveryNote && (
        <OrderRequestSheet
          id={shownId}
          currency={currency}
          onClose={closeOrder}
          onOpenDocument={(saleId) => {
            closeOrder();
            setDocumentOf({ orderId: shownId, saleId });
          }}
          onOpenDeliveryNote={(saleId) => {
            closeOrder();
            setDeliveryNoteOf({ orderId: shownId, saleId });
          }}
          onPreviewDeliveryNote={() => {
            closeOrder();
            setDeliveryNoteOf({ orderId: shownId, saleId: "", preview: true });
          }}
          onEdit={(id) => {
            closeOrder();
            setFormTarget(id);
          }}
          onChanged={changed}
        />
      )}

      {documentOf && !openOrderId && (
        <DocumentDetailModal
          saleId={documentOf.saleId}
          canApprove={canApproveDocuments}
          canManageDelivery={canManageDelivery}
          onChanged={refresh}
          onClose={() => {
            setSelectedId(documentOf.orderId);
            setDocumentOf(null);
          }}
        />
      )}

      {formTarget && !openOrderId && (
        <InvoiceFormModal
          branchId={branchId}
          branchName={branchName}
          currency={currency}
          tenantTaxConfig={tenantTaxConfig}
          editId={formTarget === "new" ? undefined : formTarget}
          defaultIncludeBusinessInfo={defaultIncludeBusinessInfo}
          allowMainStoreStock={allowMainStoreStock}
          orderRequest={{ canApprove }}
          onClose={() => setFormTarget(null)}
          onCreated={(id) => {
            setFormTarget(null);
            changed();
            setSelectedId(id);
          }}
        />
      )}
    </div>
  );
}

/** One order: what was asked for, where it stands, its history, and this employee's next step. */
function OrderRequestSheet({
  id,
  currency,
  onClose,
  onOpenDocument,
  onOpenDeliveryNote,
  onPreviewDeliveryNote,
  onEdit,
  onChanged,
}: {
  id: string;
  currency: string;
  onClose: () => void;
  onOpenDocument: (saleId: string) => void;
  onOpenDeliveryNote: (saleId: string) => void;
  /** A pending order: see its delivery note before approving it. */
  onPreviewDeliveryNote: () => void;
  onEdit: (id: string) => void;
  onChanged: () => void;
}) {
  // Custom profile "paymentInfoNotes": the order's notes are its Payment Information.
  const notesLabel = invoiceNotesLabel(useOrderApprovals().profiles);
  const [order, setOrder] = useState<OrderRequestDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"approve" | "deliver" | "complete" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [releasing, setReleasing] = useState(false);

  const load = useCallback(() => {
    api
      .getOrderRequest(id)
      .then((detail) => {
        setOrder(detail);
        setLoadError(null);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load this order request."));
  }, [id]);

  useEffect(load, [load]);

  async function run(name: string, action: () => Promise<OrderRequestDetail>): Promise<boolean> {
    setBusy(name);
    setActionError(null);
    try {
      setOrder(await action());
      setConfirming(null);
      onChanged();
      return true;
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That didn't go through — check your connection and try again.");
      // Someone else may have acted on it meanwhile: show where it really stands now.
      load();
      onChanged();
      return false;
    } finally {
      setBusy(null);
    }
  }

  const money = (cents: number) => formatCents(cents, currency);
  const deliveryFeeCents = order?.delivery?.feeCents ?? 0;
  // Custom profile feature "deliveryProof": delivered / completed wait for a photo of the signed note.
  const needsProof = Boolean(order?.proofRequired) && (order?.deliveryProofs ?? []).length === 0;

  return (
    <>
    <BottomSheet title={order ? order.requestNumber : "Order Request"} subtitle={order ? `${order.requestedByName.trim().split(/\s+/)[0]} · ${when(order.requestedAt)}` : undefined} onClose={onClose}>
      {loadError && <SheetError message={loadError} />}
      {!order && !loadError && <p className="py-8 text-center text-sm text-navy/50">Loading…</p>}
      {order && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={order.status} />
            {order.edited && <span className="rounded-full bg-blue/10 px-1.5 py-0.5 text-[10px] font-bold text-blue">Changed before approval</span>}
            {order.invoiceCancelled && order.status !== "cancelled" && <span className="rounded-full bg-red/10 px-1.5 py-0.5 text-[10px] font-bold text-red">Invoice cancelled</span>}
          </div>

          {order.status === "pending" && order.stockProblem && (
            <div className="flex gap-2 rounded-lg border border-red/30 bg-red/10 px-3 py-2.5 text-xs font-semibold text-red">
              <AlertTriangle className="mt-0.5 size-4 flex-none" aria-hidden="true" />
              <span>Can&apos;t be approved yet: {order.stockProblem}</span>
            </div>
          )}
          {order.refundDueCents > 0 && (
            <div className="space-y-2 rounded-lg border-2 border-red bg-red/10 px-3 py-2.5 text-xs font-bold text-red">
              <p>
                Refund {money(order.refundDueCents)} to the customer: they paid before delivery
                {order.payment?.kind === "cash_before_delivery" ? ` (${order.payment.methodName}${order.payment.reference ? ` · ${order.payment.reference}` : ""})` : ""}.
              </p>
              {order.actions.markRefunded && (
                <button type="button" onClick={() => setRefunding(true)} className="rounded-lg bg-red px-3 py-1.5 text-xs font-bold text-white">
                  Mark refunded
                </button>
              )}
            </div>
          )}
          {order.refundedAt && (
            <div className="rounded-lg border border-green/30 bg-green/10 px-3 py-2.5 text-xs font-semibold text-green">
              Refunded on {new Date(order.refundedAt).toLocaleDateString("en-GB")}
              {order.refundReference ? ` · ${order.refundReference}` : ""}
            </div>
          )}
          {order.status === "cancelled" && (
            <div className="rounded-lg border border-navy/30 bg-navy/5 px-3 py-2.5 text-xs font-semibold text-navy">
              Cancelled by {order.cancelledByName}
              {order.cancelledAt ? ` on ${new Date(order.cancelledAt).toLocaleDateString("en-GB")}` : ""}: {order.cancelReason}. The stock went back
              {order.invoiceCancelled ? " and the invoice was cancelled" : ", and what the customer paid was refunded on a credit note (money out)"}.
            </div>
          )}
          {order.status === "rejected" && order.rejectReason && (
            <div className="rounded-lg border border-red/30 bg-red/10 px-3 py-2.5 text-xs font-semibold text-red">
              Rejected by {order.decidedByName}: {order.rejectReason}
            </div>
          )}

          <div className="rounded-lg bg-cream-dark/60 p-3">
            <p className="mb-3 text-lg leading-snug font-bold break-words text-navy" data-no-relabel>{order.customerName}</p>
            <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-xs">
              {order.deliveryDate && (
                <>
                  <dt className="text-navy/60">Delivery</dt>
                  <dd className="text-right font-bold text-navy">{new Date(order.deliveryDate).toLocaleDateString("en-GB")}</dd>
                </>
              )}
              {order.balanceBeforeCents !== null && order.balanceAfterCents !== null && (
                <>
                  <dt className="text-navy/60">B/C before delivery</dt>
                  <dd className="text-right font-bold break-words text-navy">{money(order.balanceBeforeCents)}</dd>
                  <dt className="text-navy/60">B/C after delivery</dt>
                  <dd className="text-right font-bold break-words text-navy">{money(order.balanceAfterCents)}</dd>
                </>
              )}
              <dt className="text-navy/60">Stock</dt>
              <dd className="text-right font-bold break-words text-blue">{order.stockSource === "main_store" ? "Main Store" : order.stockLocationName}</dd>
              {order.payment && (
                <>
                  <dt className="text-navy/60">Payment</dt>
                  <dd className="min-w-0 text-right"><PaymentLine order={order} /></dd>
                </>
              )}
              <dt className="text-navy/60">Due date</dt>
              <dd className="text-right font-bold text-navy">{new Date(order.dueDate).toLocaleDateString("en-GB")}</dd>
            </dl>
          </div>

          <div className="space-y-2">
            {order.lines.map((line, index) => (
              <div key={`${line.productId}-${index}`} className="flex items-start justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-bold text-navy" data-no-relabel>
                    {line.productName}
                  </p>
                  {(line.brand || line.categoryName) && (
                    <p className="text-[11px] font-semibold text-navy/50" data-no-relabel>
                      {[line.brand, line.categoryName].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <p className="text-xs text-navy/50">
                    {displayLine(presentLinePrice(line)).quantity}{line.unitCode ? ` ${line.unitCode}` : ""} × {money(displayLine(presentLinePrice(line)).unitPriceCents)}
                    {line.discountAmountCents > 0 && ` · −${money(presentLinePrice(line).discountAmountCents)}`}
                  </p>
                </div>
                <p className="flex-none font-bold text-navy">{money(line.lineTotalCents)}</p>
              </div>
            ))}
            {order.serviceCharges.map((charge, index) => (
              <div key={`charge-${index}`} className="flex justify-between text-sm">
                <span className="text-navy/70" data-no-relabel>
                  {charge.name}
                </span>
                <span className="font-bold text-navy">{money(charge.feeCents)}</span>
              </div>
            ))}
            {deliveryFeeCents > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-navy/70">Delivery Fee</span>
                <span className="font-bold text-navy">{money(deliveryFeeCents)}</span>
              </div>
            )}
            {/* How much is going out: products ordered and pieces in all. */}
            <div className="space-y-1 border-t border-dashed border-navy/15 pt-2 text-sm">
              <div className="flex justify-between">
                <span className="text-navy/60">Total products</span>
                <span className="font-bold text-navy">{order.lines.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-navy/60">Total pieces</span>
                <span className="font-bold text-navy">{order.lines.reduce((sum, line) => sum + displayLine(presentLinePrice(line)).quantity, 0).toLocaleString()}</span>
              </div>
            </div>
            <div className="flex justify-between border-t border-dashed border-navy/15 pt-2">
              <span className="text-sm font-semibold text-navy/60">Total</span>
              <span className="font-display text-lg text-navy">{money(order.totalCents)}</span>
            </div>
          </div>

          {order.invoiceNotes && (
            <div className="rounded-lg bg-cream-dark/60 p-3 text-xs">
              <p className="mb-1 text-[10px] font-extrabold tracking-wide text-navy/50 uppercase">{notesLabel}</p>
              <p className="whitespace-pre-line text-navy/70" data-no-relabel>
                {order.invoiceNotes}
              </p>
            </div>
          )}

          <details className="group rounded-lg border border-navy/10">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-bold text-navy/70 [&::-webkit-details-marker]:hidden">
              History
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ol className="mx-3 mb-3 space-y-1.5 border-l-2 border-dashed border-navy/15 pl-3">
              {order.events.map((event, index) => (
                <li key={`${event.at}-${index}`} className="text-xs text-navy/70">
                  <span className="font-bold text-navy">{EVENT_LABEL[event.action] ?? event.action}</span>{event.byName ? ` · ${event.byName}` : ""} · {when(event.at)}
                  {event.note && event.action !== "edited" && (
                    <span className="block text-navy/50" data-no-relabel>
                      {event.note}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </details>

          <OrderCommentsSection orderId={order.id} />

          <DeliveryProofsSection
            order={order}
            onChanged={(next) => {
              setOrder(next);
              onChanged();
            }}
          />

          <SheetError message={actionError} />

          <div className="space-y-2">
            {order.actions.approve &&
              (confirming === "approve" ? (
                <ConfirmRow
                  text="Approve? This creates the invoice. Stock is taken when the goods are dispatched."
                  confirmLabel="Approve"
                  busy={busy === "approve"}
                  onConfirm={() => void run("approve", () => api.approveOrderRequest(order.id))}
                  onCancel={() => setConfirming(null)}
                />
              ) : (
                <button type="button" onClick={() => setConfirming("approve")} className={primaryButton}>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Approve
                </button>
              ))}
            {order.status === "pending" && order.delivery && (
              <button type="button" onClick={onPreviewDeliveryNote} className={secondaryButton}>
                <Truck className="size-4" aria-hidden="true" />
                View delivery note
              </button>
            )}
            {order.actions.edit && (
              <button type="button" onClick={() => onEdit(order.id)} className={secondaryButton}>
                {order.actions.approve ? "Edit before approving" : "Edit request"}
              </button>
            )}
            {order.actions.reject && (
              <button type="button" onClick={() => setRejecting(true)} className={dangerButton}>
                <XCircle className="size-4" aria-hidden="true" />
                Reject
              </button>
            )}
            {order.actions.release && (
              <button type="button" onClick={() => setReleasing(true)} className={primaryButton}>
                <Truck className="size-4" aria-hidden="true" />
                Dispatch with delivery note
              </button>
            )}
            {order.actions.deliver &&
              (confirming === "deliver" ? (
                <ConfirmRow
                  text="Mark these goods delivered to the customer?"
                  confirmLabel="Delivered"
                  busy={busy === "deliver"}
                  onConfirm={() => void run("deliver", () => api.deliverOrderRequest(order.id))}
                  onCancel={() => setConfirming(null)}
                />
              ) : (
                <button type="button" onClick={() => setConfirming("deliver")} disabled={needsProof} className={`${primaryButton} disabled:opacity-40`}>
                  <Truck className="size-4" aria-hidden="true" />
                  Mark delivered
                </button>
              ))}
            {order.actions.complete &&
              (confirming === "complete" ? (
                <ConfirmRow
                  text="Complete this order? It closes the order."
                  confirmLabel="Complete"
                  busy={busy === "complete"}
                  onConfirm={() => void run("complete", () => api.completeOrderRequest(order.id))}
                  onCancel={() => setConfirming(null)}
                />
              ) : (
                <button type="button" onClick={() => setConfirming("complete")} disabled={needsProof} className={`${primaryButton} disabled:opacity-40`}>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Complete order
                </button>
              ))}
            {order.saleId && !order.invoiceCancelled && ["released", "delivered", "completed"].includes(order.status) && (
              <button type="button" onClick={() => onOpenDeliveryNote(order.saleId!)} className={secondaryButton}>
                <Truck className="size-4" aria-hidden="true" />
                Delivery note
              </button>
            )}
            {order.saleId && (
              <button type="button" onClick={() => onOpenDocument(order.saleId!)} className={secondaryButton} data-no-relabel>
                <FileText className="size-4" aria-hidden="true" />
                Open invoice
              </button>
            )}
            {/* Last, away from the everyday buttons. */}
            {order.actions.cancel && (
              <button type="button" onClick={() => setCancelling(true)} className={dangerButton}>
                <XCircle className="size-4" aria-hidden="true" />
                Cancel order
              </button>
            )}
          </div>
        </div>
      )}
    </BottomSheet>

      {order && rejecting && (
        <RejectSheet
          busy={busy === "reject"}
          onClose={() => setRejecting(false)}
          onReject={async (reason) => {
            if (await run("reject", () => api.rejectOrderRequest(order.id, reason))) setRejecting(false);
          }}
        />
      )}
      {order && cancelling && (
        <RejectSheet
          title="Cancel order"
          subtitle="The stock goes back where it left from. Anything the customer paid is refunded on a credit note (money out). Only cancel once the goods are back."
          buttonLabel="Cancel order"
          emptyMessage="Give a reason for cancelling it."
          busy={busy === "cancel"}
          onClose={() => setCancelling(false)}
          onReject={async (reason) => {
            if (await run("cancel", () => api.cancelOrderRequest(order.id, reason))) setCancelling(false);
          }}
        />
      )}
      {order && refunding && (
        <RejectSheet
          title="Mark refunded"
          subtitle={`Record that ${money(order.refundDueCents)} was handed back to the customer.`}
          buttonLabel="Mark refunded"
          fieldLabel="M-Pesa / bank reference (optional)"
          optional
          busy={busy === "refund"}
          onClose={() => setRefunding(false)}
          onReject={async (reference) => {
            if (await run("refund", () => api.markOrderRefunded(order.id, reference))) setRefunding(false);
          }}
        />
      )}
      {order && releasing && (
        <ReleaseSheet
          order={order}
          busy={busy === "release"}
          onClose={() => setReleasing(false)}
          onRelease={async (body) => {
            if (await run("release", () => api.releaseOrderRequest(order.id, body))) setReleasing(false);
          }}
        />
      )}
    </>
  );
}

const primaryButton = "flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50";
const secondaryButton = "flex w-full items-center justify-center gap-2 rounded-lg border border-navy/15 bg-white py-2.5 text-sm font-bold text-navy";
const dangerButton = "flex w-full items-center justify-center gap-2 rounded-lg border border-red/30 bg-red/5 py-2.5 text-sm font-bold text-red";

function ConfirmRow({
  text,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  text: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-blue/30 bg-blue/5 p-3">
      <p className="text-xs font-semibold text-navy">{text}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg border border-navy/20 bg-white py-2.5 text-sm font-bold text-navy disabled:opacity-50">
          Back
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className="flex items-center justify-center gap-2 rounded-lg bg-blue py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

/** One text, one button: Reject (a reason), Cancel order (a reason) or Mark refunded (an optional reference). */
function RejectSheet({
  busy,
  onClose,
  onReject,
  title = "Reject order request",
  subtitle = "The person who placed it sees your reason.",
  buttonLabel = "Reject",
  fieldLabel = "Reason",
  emptyMessage = "Give a reason for rejecting it.",
  optional = false,
}: {
  busy: boolean;
  onClose: () => void;
  onReject: (reason: string) => Promise<void>;
  title?: string;
  subtitle?: string;
  buttonLabel?: string;
  fieldLabel?: string;
  emptyMessage?: string;
  optional?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <BottomSheet title={title} subtitle={subtitle} onClose={onClose}>
      <div className="space-y-3">
        <SheetField label={fieldLabel}>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={`${sheetInputClass} h-auto py-2`} />
        </SheetField>
        <SheetError message={error} />
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!optional && !reason.trim()) return setError(emptyMessage);
            setError(null);
            void onReject(reason.trim());
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-red py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {buttonLabel}
        </button>
      </div>
    </BottomSheet>
  );
}

/** The stock location's release: who receives the goods and where — the delivery note that prints
 * with the invoice. Its fee was fixed when the order was approved. */
function ReleaseSheet({
  order,
  busy,
  onClose,
  onRelease,
}: {
  order: OrderRequestDetail;
  busy: boolean;
  onClose: () => void;
  onRelease: (body: OrderReleaseRequest) => Promise<void>;
}) {
  const multipleRiders = hasProfileFeature(useOrderApprovals().profiles, "multipleRiders");
  // Custom profile feature "ridersAtDispatch": the rider is picked here, and one is required.
  const riderRequired = hasProfileFeature(useOrderApprovals().profiles, "ridersAtDispatch");
  // Custom profile feature "deliveryCostAtDispatch": what the rider is paid, entered here.
  const costAtDispatch = hasProfileFeature(useOrderApprovals().profiles, "deliveryCostAtDispatch");
  const [deliveryCost, setDeliveryCost] = useState("");
  const [riders, setRiders] = useState<MobileRider[]>([]);
  const [riderId, setRiderId] = useState(order.delivery?.riderId ?? "");
  // Prefilled with the riders named when the order was placed.
  const [otherRiderIds, setOtherRiderIds] = useState<string[]>(order.delivery?.otherRiderIds ?? []);
  // Picked riders show as chips; the dropdown offers only the rest, so a long rider list stays one control.
  const pickedOthers = otherRiderIds.filter((id) => id !== riderId).map((id) => riders.find((rider) => rider.id === id)).filter((rider): rider is MobileRider => Boolean(rider));
  const otherChoices = riders.filter((rider) => rider.id !== riderId && !otherRiderIds.includes(rider.id));
  const [recipientName, setRecipientName] = useState(order.delivery?.recipientName ?? order.customerName);
  const [physicalAddress, setPhysicalAddress] = useState(order.delivery?.physicalAddress ?? "");
  const [town, setTown] = useState(order.delivery?.town ?? "");
  const [country, setCountry] = useState(order.delivery?.country ?? "");
  const [notes, setNotes] = useState(order.delivery?.notes ?? "");
  // The delivery note's Logistic Details (custom profile feature "formDeliveryNote").
  const formNote = hasProfileFeature(useOrderApprovals().profiles, "formDeliveryNote");
  // Prefilled from whatever was entered when the order was placed; the storekeeper may change it.
  const placed = order.delivery?.logistics;
  const [deliveryMode, setDeliveryMode] = useState(placed?.mode ?? "");
  const [vehicleNo, setVehicleNo] = useState(placed?.vehicleNo ?? "");
  const [driverName, setDriverName] = useState(placed?.driverName ?? "");
  const [logisticsDate, setLogisticsDate] = useState(placed?.deliveryDate || order.deliveryDate || "");
  const [deliveryTime, setDeliveryTime] = useState(placed?.deliveryTime ?? "");
  const [customerPhone, setCustomerPhone] = useState(placed?.customerPhone || realCustomerPhone(order.customerPhone));
  const [customerPhone2, setCustomerPhone2] = useState(placed?.customerPhone2 ?? "");
  const [contactPhone, setContactPhone] = useState(placed?.contactPhone ?? "");
  const [contactPhone2, setContactPhone2] = useState(placed?.contactPhone2 ?? "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRiders()
      .then(setRiders)
      .catch(() => setRiders([]));
  }, []);

  // Each part of the sheet, so the delivery-note form can group them: customer, logistics, riders.
  const recipientField = (
    <SheetField label="Recipient *">
      <input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} className={sheetInputClass} />
    </SheetField>
  );
  const placeFields = (
    <>
    <SheetField label="Delivery address *">
      <input value={physicalAddress} onChange={(e) => setPhysicalAddress(e.target.value)} className={sheetInputClass} />
    </SheetField>
    <div className="grid grid-cols-2 gap-2">
      <SheetField label="Town">
        <input value={town} onChange={(e) => setTown(e.target.value)} className={sheetInputClass} />
      </SheetField>
      <SheetField label="Country">
        <input value={country} onChange={(e) => setCountry(e.target.value)} className={sheetInputClass} />
      </SheetField>
    </div>
    </>
  );
  const riderFields = (
    <>
    <SheetField label={riderRequired ? "Rider *" : "Rider"}>
      <select value={riderId} onChange={(e) => setRiderId(e.target.value)} className={sheetInputClass}>
        <option value="">{riderRequired ? "Select a rider…" : "No rider"}</option>
        {riders.map((rider) => (
          <option key={rider.id} value={rider.id}>
            {rider.name}
          </option>
        ))}
      </select>
    </SheetField>
    {multipleRiders && riderId && (pickedOthers.length > 0 || otherChoices.length > 0) && (
      <SheetField label="Other riders going with them">
        {pickedOthers.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {pickedOthers.map((rider) => (
              <span key={rider.id} className="inline-flex items-center gap-1 rounded-full bg-blue py-1 pl-3 pr-1 text-xs font-bold text-white" data-no-relabel>
                {rider.name}
                <button
                  type="button"
                  onClick={() => setOtherRiderIds((ids) => ids.filter((id) => id !== rider.id))}
                  aria-label={`Remove ${rider.name}`}
                  className="grid size-5 place-items-center rounded-full hover:bg-white/20"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
        {otherChoices.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const picked = e.target.value;
              if (picked) setOtherRiderIds((ids) => [...ids, picked]);
            }}
            className={sheetInputClass}
          >
            <option value="">{pickedOthers.length > 0 ? "Add another rider" : "Add a rider"}</option>
            {otherChoices.map((rider) => (
              <option key={rider.id} value={rider.id}>
                {rider.name}
              </option>
            ))}
          </select>
        )}
      </SheetField>
    )}
    </>
  );
  const notesField = (
    <>
    {costAtDispatch && (
      <SheetField label="Delivery cost (paid to the rider)">
        <input
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          value={deliveryCost}
          onChange={(e) => setDeliveryCost(e.target.value)}
          placeholder="0.00"
          className={sheetInputClass}
        />
        <p className="mt-1 text-[10px] font-semibold text-navy/40">Recorded as a Delivery Costs expense, waiting for approval. Leave empty if nothing is paid.</p>
      </SheetField>
    )}
    <SheetField label="Notes">
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${sheetInputClass} h-auto py-2`} />
    </SheetField>
    </>
  );

  return (
    <BottomSheet title={`Dispatch ${order.requestNumber}`} subtitle="Attach the delivery note for these goods." onClose={onClose}>
      <div className="space-y-3">
        {formNote ? (
          <>
            <div className="space-y-3 rounded-lg border border-navy/10 p-3">
              <p className="text-[11px] font-extrabold tracking-wide text-navy/50 uppercase">Customer details</p>
              {recipientField}
              <div className="grid grid-cols-2 gap-2">
                <SheetField label="Customer contact">
                  <input type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="07…" className={sheetInputClass} />
                </SheetField>
                <SheetField label="Secondary contact">
                  <input type="tel" value={customerPhone2} onChange={(e) => setCustomerPhone2(e.target.value)} placeholder="Optional" className={sheetInputClass} />
                </SheetField>
              </div>
              {placeFields}
              {notesField}
            </div>
            <div className="space-y-3 rounded-lg border border-navy/10 p-3">
              <p className="text-[11px] font-extrabold tracking-wide text-navy/50 uppercase">Logistic details</p>
              <div className="grid grid-cols-2 gap-2">
                <SheetField label="Delivery mode">
                  <DeliveryModeInput value={deliveryMode} onChange={setDeliveryMode} placeholder="e.g. Company lorry" className={sheetInputClass} />
                </SheetField>
                <SheetField label="Vehicle no.">
                  <input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value.toUpperCase())} placeholder="e.g. KDA 456X" className={sheetInputClass} />
                </SheetField>
              </div>
              <SheetField label="Driver name">
                <input value={driverName} onChange={(e) => setDriverName(e.target.value)} className={sheetInputClass} />
              </SheetField>
              <div className="grid grid-cols-2 gap-2">
                <SheetField label="Logistics contact">
                  <input type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="07…" className={sheetInputClass} />
                </SheetField>
                <SheetField label="Secondary contact">
                  <input type="tel" value={contactPhone2} onChange={(e) => setContactPhone2(e.target.value)} placeholder="Optional" className={sheetInputClass} />
                </SheetField>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SheetField label="Delivery date">
                  <input type="date" value={logisticsDate} onChange={(e) => setLogisticsDate(e.target.value)} className={sheetInputClass} />
                </SheetField>
                <SheetField label="Time of delivery">
                  <input type="time" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value)} className={sheetInputClass} />
                </SheetField>
              </div>
            </div>
            <div className="space-y-3 rounded-lg border border-navy/10 p-3">
              <p className="text-[11px] font-extrabold tracking-wide text-navy/50 uppercase">Riders</p>
              {riderFields}
            </div>
          </>
        ) : (
          <>
            {recipientField}
            {placeFields}
            {riderFields}
            {notesField}
          </>
        )}
        <SheetError message={error} />
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!recipientName.trim() || !physicalAddress.trim()) return setError("Recipient and delivery address are required.");
            if (riderRequired && !riderId) return setError("Pick the rider taking this order.");
            const costCents = deliveryCost.trim() ? Math.round(Number(deliveryCost) * 100) : 0;
            if (!Number.isFinite(costCents) || costCents < 0) return setError("Enter a valid delivery cost.");
            setError(null);
            void onRelease({
              riderId: riderId || undefined,
              ...(costAtDispatch && costCents > 0 ? { deliveryCostCents: costCents } : {}),
              // Only riders still picked and never the main one (it may have changed since).
              ...(multipleRiders && riderId ? { otherRiderIds: otherRiderIds.filter((id) => id !== riderId) } : {}),
              recipientName: recipientName.trim(),
              physicalAddress: physicalAddress.trim(),
              town: town.trim(),
              country: country.trim(),
              notes: notes.trim(),
              ...(formNote
                ? {
                    logistics: {
                      mode: deliveryMode.trim(),
                      vehicleNo: vehicleNo.trim(),
                      driverName: driverName.trim(),
                      deliveryDate: logisticsDate,
                      deliveryTime,
                      customerPhone: customerPhone.trim(),
                      customerPhone2: customerPhone2.trim(),
                      contactPhone: contactPhone.trim(),
                      contactPhone2: contactPhone2.trim(),
                    },
                  }
                : {}),
            });
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Dispatch goods
        </button>
      </div>
    </BottomSheet>
  );
}
