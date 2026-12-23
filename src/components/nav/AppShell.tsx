"use client";
import { AfterSalesTab } from "../tabs/AfterSalesTab";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Menu } from "lucide-react";
import {
  notificationPath,
  orderNotificationFromUrl,
} from "@/lib/order-notification-link";
import { api, isOfflineError } from "@/lib/api";
import { loadWithOfflineFallback } from "@/lib/offline-cache";
import { setActiveProfiles, startRelabeling } from "@/lib/relabel";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { setOrderApprovalsState } from "@/lib/order-approvals";
import { useAuth } from "@/lib/auth-context";
import type { MobileSessionInfo, OrderRequestAttention } from "@/lib/types";
import { OfflineStatusBar } from "../OfflineStatusBar";
import { OrderNotificationsPrompt } from "../OrderNotificationsPrompt";
import { ApprovalsTab } from "../tabs/ApprovalsTab";
import { CashUpTab } from "../tabs/CashUpTab";
import { CheckoutTab } from "../tabs/CheckoutTab";
import { CustomersTab } from "../tabs/CustomersTab";
import { DashboardTab } from "../tabs/DashboardTab";
import { EmployeesTab } from "../tabs/EmployeesTab";
import { RolesTab } from "../tabs/RolesTab";
import { ExpensesTab } from "../tabs/ExpensesTab";
import { InvoicesTab } from "../tabs/InvoicesTab";
import { OrderRequestsTab } from "../tabs/OrderRequestsTab";
import { ProductsTab } from "../tabs/ProductsTab";
import { strictMarkPoint } from "@/lib/mark-point";
import { PurchasesTab } from "../tabs/PurchasesTab";
import { OnlineOrdersTab } from "../tabs/OnlineOrdersTab";
import { PostersTab } from "../tabs/PostersTab";
import { GoodsReceivedTab } from "../tabs/GoodsReceivedTab";
import { PaymentsTab } from "../tabs/PaymentsTab";
import { BillingNotice } from "../billing/BillingNotice";
import { QuotationsTab } from "../tabs/QuotationsTab";
import { ReportsTab } from "../tabs/ReportsTab";
import { RidersTab } from "../tabs/RidersTab";
import { SubscriptionsTab } from "../tabs/SubscriptionsTab";
import { SalesTab } from "../tabs/SalesTab";
import { SettingsTab } from "../tabs/SettingsTab";
import { StockLedgerTab } from "../tabs/StockLedgerTab";
import { SuppliersTab } from "../tabs/SuppliersTab";
import { TransactionsTab } from "../tabs/TransactionsTab";
import { WorkingHoursTab } from "../tabs/WorkingHoursTab";
import { ShiftsTab } from "../tabs/ShiftsTab";
import { ShiftClockCard } from "../shifts/ShiftClockCard";
import { ShiftGate } from "../shifts/ShiftGate";
import { useShift } from "@/lib/use-shift";
import { BOTTOM_NAV_HEIGHT_PX, BottomNav } from "./BottomNav";
import { navGroups, visibleNavGroups, type TabKey } from "./navigation";
import { Sidebar } from "./Sidebar";
import { installBackGuard } from "@/lib/back-guard";

const TAB_LABELS: Record<TabKey, string> = Object.fromEntries(
  navGroups.flatMap((group) =>
    group.items.map((item) => [item.key, item.label]),
  ),
) as Record<TabKey, string>;

const ACTIVE_TAB_STORAGE_KEY = "bl_owner_active_tab";

function isTabKey(value: string | null): value is TabKey {
  return value !== null && value in TAB_LABELS;
}

/** A notification's link (`/?tab=order-requests&order=<id>`, SERVER order-request-service.ts) → the
 * order to open, or null. */
function orderFromUrl(url: string): string | null {
  const params = new URL(url, "http://x").searchParams;
  return params.get("tab") === "order-requests"
    ? (params.get("order") ?? "")
    : null;
}

/** A payment notification's link (`/?tab=customers&customer=<id>&view=history`, SERVER
 * invoice-payment-notification-service.ts) → the customer whose balance history to open. */
function customerHistoryFromUrl(url: string): string | null {
  const params = new URL(url, "http://x").searchParams;
  return params.get("tab") === "customers" && params.get("view") === "history" ? params.get("customer") || null : null;
}

/** Tabs a notification can open with ?tab=…: an expense to approve (mobile-expenses-service.ts),
 * stock moved (stock-transfer-notification-service.ts). */
const LINKED_TABS = new Set<TabKey>(["approvals", "goodsReceived", "shifts"]);

/** A shift notification's link (`/?tab=shifts&shift=<id>`, SERVER shift-service.ts) → the shift. */
function shiftFromUrl(url: string): string | null {
  const params = new URL(url, "http://x").searchParams;
  return params.get("tab") === "shifts" ? params.get("shift") || null : null;
}

function linkedTab(url: string): TabKey | null {
  const tab = new URL(url, "http://x").searchParams.get("tab");
  return tab && LINKED_TABS.has(tab as TabKey) ? (tab as TabKey) : null;
}

export function AppShell() {
  const { logout } = useAuth();
  const router = useRouter();

  // Restored from localStorage so a refresh (or the PWA relaunching) lands back on whatever tab
  // the owner was last looking at, instead of always resetting to Dashboard.
  const [activeTab, setActiveTabState] = useState<TabKey>(() => {
    if (typeof window === "undefined") return "dashboard";
    if (orderFromUrl(window.location.href) !== null) return "orderRequests";
    if (customerHistoryFromUrl(window.location.href)) return "customers";
    // An expense waiting for approval, stock moved (SERVER notifications).
    const linked = linkedTab(window.location.href);
    if (linked) return linked;
    const stored = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    return isTabKey(stored) ? stored : "dashboard";
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Back closes the pop-up on top, and only a second Back leaves the app (lib/back-guard.ts).
  useEffect(() => installBackGuard(), []);
  // A customer whose balance history to open from a payment notification.
  const [historyCustomerId, setHistoryCustomerId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : customerHistoryFromUrl(window.location.href),
  );
  const closeCustomerHistory = useCallback(() => {
    setHistoryCustomerId(null);
    if (customerHistoryFromUrl(window.location.href)) window.history.replaceState(null, "", "/");
  }, []);
  // An order to open from a notification tap (the app's own URL on launch, or a message from sw.js).
  const [openOrderId, setOpenOrderId] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : orderFromUrl(window.location.href) || null,
  );
  const [openDeliveryNote, setOpenDeliveryNote] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(orderNotificationFromUrl(window.location.href)?.deliveryNote),
  );
  const clearOpenOrder = useCallback(() => {
    setOpenOrderId(null);
    setOpenDeliveryNote(false);
    if (orderFromUrl(window.location.href) !== null)
      window.history.replaceState(null, "", "/");
  }, []);
  const [attention, setAttention] = useState<OrderRequestAttention | null>(
    null,
  );
  const [session, setSession] = useState<MobileSessionInfo | null>(null);
  const [openShiftId, setOpenShiftId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : shiftFromUrl(window.location.href),
  );
  const clearOpenShift = useCallback(() => setOpenShiftId(null), []);

  // Offline, the last known session keeps the menu and permissions working (OfflineStatusBar makes it
  // obvious the phone is offline); SERVER re-checks everything once requests go through again.
  const loadSession = useCallback(() => {
    loadWithOfflineFallback("me", () => api.getMe(), isOfflineError)
      .then((r) => setSession(r.data))
      .catch(() => {
        // The sidebar footer just falls back to a generic label — not worth failing the whole shell
        // over a display-only nicety.
      });
  }, []);

  // Also reload whenever the app comes back to the foreground, so the billing banner catches up with
  // a payment made in the M-Pesa app or recorded from the admin panel.
  useEffect(() => {
    loadSession();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadSession();
    };
    const timer = setInterval(loadSession, 30_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadSession]);

  // A custom profile's own wording (lib/custom-profiles.ts) on every screen, receipt and message.
  const profileCodes = (session?.customProfiles ?? []).join(",");
  useEffect(
    () =>
      startRelabeling(
        setActiveProfiles(profileCodes ? profileCodes.split(",") : []),
      ),
    [profileCodes],
  );

  // Customer Order Requests (custom profile "orderApprovals"): who may invoice directly, the menu badge,
  // and notification taps that open an order.
  const orderApprovals = hasProfileFeature(
    session?.customProfiles,
    "orderApprovals",
  );
  // Shifts (custom profile "shiftTracking"): everyone but a Super Admin starts one before using the app.
  const shiftTracking = hasProfileFeature(session?.customProfiles, "shiftTracking");
  const shift = useShift(shiftTracking && !(session?.isSuperAdmin ?? false));
  // Goods Received notes wait for a Super Admin's approval; stock changes by hand are theirs only.
  const receiptApprovals = hasProfileFeature(session?.customProfiles, "receiptApprovals");
  useEffect(() => {
    setOrderApprovalsState(
      session?.customProfiles ?? [],
      (session?.isSuperAdmin ?? false) ||
        (session?.permissions?.order_requests?.includes("approve") ?? false),
      session?.isSuperAdmin ?? false,
    );
  }, [session]);

  const refreshAttention = useCallback(() => {
    if (!orderApprovals) return;
    api
      .getOrderRequestAttention()
      .then(setAttention)
      .catch(() => {
        // A badge is a nicety; the tab itself shows the real state.
      });
  }, [orderApprovals]);

  useEffect(() => {
    if (!orderApprovals) return;
    refreshAttention();
    const timer = setInterval(refreshAttention, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshAttention();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [orderApprovals, refreshAttention]);

  // Anyone with a part in order requests gets their notifications on by default.
  const hasOrderDuty =
    orderApprovals &&
    ((session?.isSuperAdmin ?? false) ||
      ["view", "create", "edit", "approve"].some((action) =>
        session?.permissions?.order_requests?.includes(action),
      ) ||
      (session?.permissions?.order_fulfilment?.includes("edit") ?? false));
  const orderBadge =
    orderApprovals && attention
      ? attention.toApprove +
        attention.toRelease +
        attention.toDeliver +
        attention.toComplete
      : 0;

  useEffect(() => {
    // Keep order targets until opened so an expired session can resume them after sign-in.
    if (linkedTab(window.location.href)) {
      window.history.replaceState(null, "", "/");
    }
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== "open-url" || !data.url) return;
      const historyFor = customerHistoryFromUrl(data.url);
      if (historyFor) {
        setActiveTabState("customers");
        localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, "customers");
        setHistoryCustomerId(historyFor);
        return;
      }
      const linked = linkedTab(data.url);
      if (linked) {
        setOpenShiftId(shiftFromUrl(data.url));
        setActiveTabState(linked);
        localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, linked);
        return;
      }
      const orderId = orderFromUrl(data.url);
      if (orderId === null) return;
      setActiveTabState("orderRequests");
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, "orderRequests");
      setOpenOrderId(orderId || null);
      setOpenDeliveryNote(
        Boolean(orderNotificationFromUrl(data.url)?.deliveryNote),
      );
      const targetPath = notificationPath(data.url);
      if (targetPath) window.history.replaceState(null, "", targetPath);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  // Only Dashboard shows until real permissions arrive — no flash of tabs this employee doesn't
  // actually have access to while /mobile/me is still loading.
  const groups = visibleNavGroups(
    session?.permissions,
    session?.isSuperAdmin ?? false,
    session?.onlineStore ?? false,
    session?.postersEnabled ?? false,
    orderApprovals,
    shiftTracking,
  );
  // Super Admin passes every check by definition — see visibleNavGroups.
  const can = (module: string, action: string): boolean =>
    (session?.isSuperAdmin ?? false) ||
    (session?.permissions?.[module]?.includes(action) ?? false);

  // A tab restored from localStorage (see setActiveTab below) can outlive the permission that made
  // it visible — a role edited since the last visit, or a different employee's saved tab surviving
  // on a shared device. Fall back to Dashboard rather than rendering a blank pane for a tab that's
  // no longer in `groups`.
  useEffect(() => {
    if (!session) return;
    const stillVisible = groups.some((group) =>
      group.items.some((item) => item.key === activeTab),
    );
    if (!stillVisible) setActiveTab("dashboard");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  function setActiveTab(tab: TabKey) {
    // Every way in (menu, dashboard cards, notification links) goes through here: a menu tab this
    // employee can't see never opens, whatever links to it.
    const isMenuTab = navGroups.some((group) =>
      group.items.some((item) => item.key === tab),
    );
    if (
      session &&
      isMenuTab &&
      !groups.some((group) => group.items.some((item) => item.key === tab))
    )
      return;
    setActiveTabState(tab);
    if (typeof window !== "undefined")
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, tab);
  }

  function handleSignOut() {
    logout();
    router.replace("/login");
  }

  // Until today's shift is started nothing else opens (SERVER answers SHIFT_REQUIRED meanwhile).
  if (shiftTracking && !shift.loaded) {
    return <div className="min-h-screen bg-navy" />;
  }
  if (shift.gated && shift.state) {
    return (
      <ShiftGate
        state={shift.state}
        employeeName={session?.employeeName ?? ""}
        onChanged={shift.setState}
        onRefresh={shift.reload}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    // --bottom-nav-h lets anything else pinned to the bottom (Checkout's cart bar) sit above BottomNav.
    // overflow-x-clip: nothing in a tab can ever widen the page (clip, not hidden, so sticky bars still work).
    <div
      className="min-h-screen overflow-x-clip bg-cream-dark"
      style={
        { "--bottom-nav-h": `${BOTTOM_NAV_HEIGHT_PX}px` } as React.CSSProperties
      }
    >
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-navy px-4 py-4 text-white">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          className="relative grid size-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
        >
          <Menu className="size-5" aria-hidden="true" />
          {orderBadge > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-red ring-2 ring-navy"
              aria-hidden="true"
            />
          )}
        </button>
        <img src="/BLUE_LEDGER.png" alt="" className="size-6" />
        <span className="font-display text-sm">{TAB_LABELS[activeTab]}</span>
      </header>
      <OfflineStatusBar currency={session?.currency ?? "KES"} />
      <BillingNotice
        billing={session?.billing}
        currency={session?.currency ?? "KES"}
        onOpenPayments={
          session?.isSuperAdmin ? () => setActiveTab("payments") : undefined
        }
      />

      {hasOrderDuty && <OrderNotificationsPrompt />}

      <Sidebar
        open={drawerOpen}
        navGroups={groups}
        activeTab={activeTab}
        badges={{ orderRequests: orderBadge }}
        employeeName={session?.employeeName ?? "Owner"}
        roleName={session?.roleName ?? "Super Admin"}
        onSelect={setActiveTab}
        onClose={() => setDrawerOpen(false)}
        onSignOut={handleSignOut}
      />

      <AnimatePresence mode="wait">
        <motion.main
          key={activeTab}
          className="pb-[calc(var(--bottom-nav-h)_+_env(safe-area-inset-bottom))]"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.2 }}
        >
          {activeTab === "dashboard" && shift.onShift && (
            <ShiftClockCard shift={shift.onShift} onChanged={shift.setState} />
          )}
          {activeTab === "dashboard" && (
            <DashboardTab session={session} onNavigate={setActiveTab} />
          )}
          {activeTab === "checkout" && (
            <CheckoutTab
              branchId={session?.branchId ?? null}
              branchName={session?.branchName ?? null}
              currency={session?.currency ?? "KES"}
              tenantTaxConfig={{
                vatRatePercent: session?.vatRatePercent ?? 0,
                pricesTaxInclusive: session?.pricesTaxInclusive ?? false,
              }}
              defaultIncludeBusinessInfo={session?.defaultIncludeBusinessInfo}
            />
          )}
          {activeTab === "employees" && (
            <EmployeesTab
              currency={session?.currency ?? "KES"}
              currentEmployeeId={session?.employeeId ?? null}
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              viewerBranchId={session?.branchId ?? null}
              canCreate={can("employees", "create")}
              canEdit={can("employees", "edit")}
            />
          )}
          {activeTab === "roles" && (
            <RolesTab
              canCreate={can("roles", "create")}
              canEdit={can("roles", "edit")}
            />
          )}
          {activeTab === "sales" && (
            <SalesTab
              canManageDelivery={can("sales", "edit")}
              canApprove={can("approvals", "approve")}
            />
          )}
          {activeTab === "invoices" && (
            <InvoicesTab
              branchId={session?.branchId ?? null}
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              branchName={session?.branchName ?? null}
              currency={session?.currency ?? "KES"}
              tenantTaxConfig={{
                vatRatePercent: session?.vatRatePercent ?? 0,
                pricesTaxInclusive: session?.pricesTaxInclusive ?? false,
              }}
              canApprove={can("approvals", "approve")}
              canManageDelivery={can("sales", "edit")}
              invoiceEditsDisabled={session?.invoiceEditsDisabled ?? false}
              invoiceStockFromMainStore={
                session?.invoiceStockFromMainStore ?? false
              }
              defaultIncludeBusinessInfo={session?.defaultIncludeBusinessInfo}
            />
          )}
          {activeTab === "orderRequests" && (
            <OrderRequestsTab
              branchId={session?.branchId ?? null}
              branchName={session?.branchName ?? null}
              currency={session?.currency ?? "KES"}
              tenantTaxConfig={{
                vatRatePercent: session?.vatRatePercent ?? 0,
                pricesTaxInclusive: session?.pricesTaxInclusive ?? false,
              }}
              allowMainStoreStock={session?.invoiceStockFromMainStore ?? false}
              defaultIncludeBusinessInfo={session?.defaultIncludeBusinessInfo}
              canCreate={can("order_requests", "create")}
              canApprove={can("order_requests", "approve")}
              canManageDelivery={can("sales", "edit")}
              canApproveDocuments={can("approvals", "approve")}
              openOrderId={openOrderId}
              openDeliveryNote={openDeliveryNote}
              onOpened={clearOpenOrder}
              onChanged={refreshAttention}
            />
          )}
          {activeTab === "quotations" && (
            <QuotationsTab
              invoiceStockFromMainStore={
                session?.invoiceStockFromMainStore ?? false
              }
              branchId={session?.branchId ?? null}
              branchName={session?.branchName ?? null}
              currency={session?.currency ?? "KES"}
              tenantTaxConfig={{
                vatRatePercent: session?.vatRatePercent ?? 0,
                pricesTaxInclusive: session?.pricesTaxInclusive ?? false,
              }}
              canManageDelivery={can("sales", "edit")}
              defaultIncludeBusinessInfo={session?.defaultIncludeBusinessInfo}
            />
          )}
          {activeTab === "transactions" && <TransactionsTab />}
          {activeTab === "customers" && (
            <CustomersTab
              currency={session?.currency ?? "KES"}
              canCollect={can("sales", "edit")}
              canEdit={can("customers", "edit")}
              openHistoryFor={historyCustomerId}
              onHistoryClosed={closeCustomerHistory}
            />
          )}
          {activeTab === "afterSales" && (
            <AfterSalesTab
              canCreate={Boolean(
                session?.isSuperAdmin || session?.afterSalesCrud,
              )}
              canEdit={Boolean(
                session?.isSuperAdmin || session?.afterSalesCrud,
              )}
            />
          )}
          {activeTab === "riders" && <RidersTab />}
          {activeTab === "subscriptions" && (
            <SubscriptionsTab
              currency={session?.currency ?? "KES"}
              businessName={session?.branchName ?? "our shop"}
              canCreate={can("subscriptions", "create")}
              canEdit={can("subscriptions", "edit")}
            />
          )}
          {activeTab === "products" && (
            <ProductsTab
              currency={session?.currency ?? "KES"}
              canCreate={can("products", "create")}
              canEdit={can("products", "edit")}
              // Custom profile "receiptApprovals": stock changes by hand are a Super Admin's only.
              canAdjustStock={can("inventory", "edit") && (!receiptApprovals || (session?.isSuperAdmin ?? false))}
              noOpeningStock={receiptApprovals && !session?.isSuperAdmin}
              // Custom profile feature: transfers only through Goods Received (always a receipt).
              canTransferStock={
                can("stock_transfers", "create") &&
                !hasProfileFeature(
                  session?.customProfiles,
                  "receiptOnlyTransfers",
                )
              }
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              viewerBranchId={session?.branchId ?? null}
              vatRatePercent={session?.vatRatePercent ?? 0}
              strictMarkPoint={strictMarkPoint(session)}
            />
          )}
          {activeTab === "reports" && (
            <ReportsTab viewerIsSuperAdmin={session?.isSuperAdmin ?? false} />
          )}
          {activeTab === "cashUp" && (
            <CashUpTab
              canSeeEveryone={can("reports", "view")}
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              currentEmployeeId={session?.employeeId ?? null}
            />
          )}
          {activeTab === "settings" && (
            <SettingsTab
              isSuperAdmin={session?.isSuperAdmin ?? false}
              canSeeBusiness={
                (session?.isSuperAdmin ?? false) ||
                ["business_profile", "locations", "payment_methods"].some((m) => (session?.permissions?.[m]?.length ?? 0) > 0)
              }
              canEditProfile={can("business_profile", "edit")}
              canEditStorefronts={can("locations", "edit")}
              canCreatePaymentMethod={can("payment_methods", "create")}
              canEditPaymentMethods={can("payment_methods", "edit")}
            />
          )}
          {activeTab === "suppliers" && (
            <SuppliersTab
              currency={session?.currency ?? "KES"}
              canCreate={can("suppliers", "create")}
              canAdjust={can("suppliers", "edit")}
              seesInternational={can("international_suppliers", "view")}
            />
          )}
          {activeTab === "purchases" && (
            <PurchasesTab
              currency={session?.currency ?? "KES"}
              canCreate={
                can("purchases", "create") ||
                can("local_credit_purchases", "create")
              }
              canEdit={can("purchases", "edit")}
              // Whoever records purchases receives them too, at their own storefront (SERVER checks).
              canReceive={
                can("purchases", "edit") ||
                can("purchases", "create") ||
                can("local_credit_purchases", "create") ||
                can("local_credit_purchases", "edit")
              }
              canViewPurchases={
                can("purchases", "view") ||
                can("local_credit_purchases", "view")
              }
              localOnly={
                !can("purchases", "view") &&
                can("local_credit_purchases", "view")
              }
              seesInternational={can("international_suppliers", "view")}
              canViewRequisitions={can("purchase_requisitions", "view")}
              canCreateRequisition={can("purchase_requisitions", "create")}
              canApproveRequisitions={can("purchase_requisitions", "approve")}
              canCreateProduct={can("products", "create")}
              viewerEmployeeId={session?.employeeId ?? null}
              vatRatePercent={session?.vatRatePercent ?? 16}
              strictMarkPoint={strictMarkPoint(session)}
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              viewerBranchId={session?.branchId ?? null}
            />
          )}
          {activeTab === "expenses" && (
            <ExpensesTab
              canCreate={can("expenses", "create")}
              canEdit={can("expenses", "edit")}
              canArchive={can("expenses", "delete")}
              canApproveExpenses={can("approvals", "approve")}
              canCreateCategory={can("expense_categories", "create")}
              viewerIsSuperAdmin={session?.isSuperAdmin ?? false}
              viewerBranchId={session?.branchId ?? null}
              viewerName={session?.employeeName ?? ""}
            />
          )}
          {activeTab === "stockLedger" && <StockLedgerTab />}
          {activeTab === "goodsReceived" && (
            <GoodsReceivedTab
              // Custom profile "receiptApprovals": anyone with Goods Received sends notes for approval
              // (the destination grants are then the approving Super Admin's).
              canCreate={receiptApprovals && !session?.isSuperAdmin ? can("inventory", "view") : can("inventory", "edit")}
              canReceiveIntoMainStore={(receiptApprovals && !session?.isSuperAdmin) || can("main_store", "edit")}
              canTransfer={(receiptApprovals && !session?.isSuperAdmin) || can("stock_transfers", "create")}
              forApproval={receiptApprovals && !session?.isSuperAdmin}
              approvals={receiptApprovals}
              branchScope={
                session?.isSuperAdmin ? null : (session?.branchId ?? null)
              }
            />
          )}
          {activeTab === "approvals" && <ApprovalsTab />}
          {activeTab === "workingHours" && <WorkingHoursTab />}
          {activeTab === "shifts" && (
            <ShiftsTab
              isSuperAdmin={session?.isSuperAdmin ?? false}
              openShiftId={openShiftId}
              onOpened={clearOpenShift}
            />
          )}
          {activeTab === "onlineOrders" && (
            <OnlineOrdersTab currency={session?.currency ?? "KES"} />
          )}
          {activeTab === "posters" && (
            <PostersTab currency={session?.currency ?? "KES"} />
          )}
          {activeTab === "payments" && (
            <PaymentsTab
              licenseStatus={session?.billing?.licenseStatus ?? null}
              onBillingChanged={loadSession}
            />
          )}
        </motion.main>
      </AnimatePresence>

      <BottomNav
        navGroups={groups}
        activeTab={activeTab}
        onSelect={setActiveTab}
        onMore={() => setDrawerOpen(true)}
      />
    </div>
  );
}
