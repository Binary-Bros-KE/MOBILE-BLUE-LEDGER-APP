"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronRight, CreditCard, PackageX } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { getDashboardVariant } from "@/lib/dashboard-role";
import { formatCents } from "@/lib/money";
import type { MobileLocation, MobileSessionInfo, OwnerDashboard } from "@/lib/types";
import { FilterChip } from "../FilterChip";
import { SalesReportSection } from "../SalesReportSection";
import type { TabKey } from "../nav/navigation";
import { CashierDashboardTab } from "./CashierDashboardTab";
import { StorekeeperDashboardTab } from "./StorekeeperDashboardTab";
import { TeamDashboardTab } from "./TeamDashboardTab";

const ALL_FILTER = "__all__";

/** Thin dispatcher — mirrors DESKTOP's own DashboardRoute.tsx + dashboard-role.ts. Cashier and
 * Storekeeper each get their own narrow, role-appropriate variant (below); everyone else (Admin/
 * Manager/Super Admin) falls through to this same component's own original content — mobile
 * collapses DESKTOP's separate Super Admin/Manager split into one variant since every mobile query
 * is already branch-scoped for a non-Super-Admin (see getDashboardVariant's own doc comment). */
export function DashboardTab({ session, onNavigate }: { session: MobileSessionInfo | null; onNavigate: (tab: TabKey) => void }) {
  const variant = getDashboardVariant(session);
  if (variant === "team") return <TeamDashboardTab onNavigate={onNavigate} />;
  if (variant === "cashier") {
    return <CashierDashboardTab branchId={session?.branchId ?? null} branchName={session?.branchName ?? null} onNavigate={onNavigate} />;
  }
  if (variant === "storekeeper") {
    return <StorekeeperDashboardTab
        branchId={session?.branchId ?? null}
        branchName={session?.branchName ?? null}
        onNavigate={onNavigate}
        // Same grant SERVER's GET /mobile/purchases needs (a custom profile can take Purchases away).
        canViewPurchases={(session?.isSuperAdmin ?? false) || ["purchases", "local_credit_purchases"].some((m) => session?.permissions?.[m]?.includes("view"))}
      />;
  }
  // Same rule as AppShell's own can(): a Super Admin passes every check.
  const can = (module: string, action: string) => (session?.isSuperAdmin ?? false) || (session?.permissions?.[module]?.includes(action) ?? false);
  return (
    <AdminDashboardTab
      onOpenProducts={can("products", "view") ? () => onNavigate("products") : undefined}
      onOpenCustomers={can("customers", "view") ? () => onNavigate("customers") : undefined}
    />
  );
}

/** The alert cards link straight to where they're acted on (restock in Products, collect in
 * Customers) — each link only when the viewer can open that tab. */
function AdminDashboardTab({ onOpenProducts, onOpenCustomers }: { onOpenProducts?: () => void; onOpenCustomers?: () => void }) {
  const [locations, setLocations] = useState<MobileLocation[] | null>(null);
  const [locationFilter, setLocationFilter] = useState(ALL_FILTER);
  const [dashboard, setDashboard] = useState<OwnerDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listLocations().then(setLocations).catch(() => {
      // Filter chips just fall back to "All only" — not worth failing the whole tab over.
    });
  }, []);

  const locationId = locationFilter === ALL_FILTER ? undefined : locationFilter;

  useEffect(() => {
    api
      .getDashboard("today", locationId)
      .then(setDashboard)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not reach the API. Check your connection."));
  }, [locationId]);

  /** Clears the old storefront's results on a chip tap so they never flash under the new one. */
  function selectLocation(next: string): void {
    setDashboard(null);
    setError(null);
    setLocationFilter(next);
  }

  return (
    <div className="pb-10">
      {locations && locations.length > 1 && (
        <div className="sticky top-[60px] z-10 flex gap-1.5 overflow-x-auto border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <FilterChip label="All" active={locationFilter === ALL_FILTER} onClick={() => selectLocation(ALL_FILTER)} />
          {locations.map((location) => (
            <FilterChip
              key={location.id}
              label={location.locationName}
              active={locationFilter === location.id}
              onClick={() => selectLocation(location.id)}
            />
          ))}
        </div>
      )}

      <div className="space-y-4 px-4 py-4">
        <SalesReportSection locationId={locationId} />

        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {dashboard && (
          <>
            <StockCard dashboard={dashboard} onOpen={onOpenProducts} />
            <CreditCard_ dashboard={dashboard} currency={dashboard.currency} onOpen={onOpenCustomers} />
          </>
        )}
      </div>
    </div>
  );
}

function Card({ title, icon, accent, children }: { title: string; icon: React.ReactNode; accent: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg bg-white shadow-sm">
      <div className={`flex items-center gap-2 px-4 py-3 text-white ${accent}`}>
        {icon}
        <h2 className="text-xs font-bold tracking-wide uppercase">{title}</h2>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function CardLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-3 flex w-full items-center justify-between border-t border-navy/10 pt-3 text-xs font-bold text-blue">
      {label}
      <ChevronRight className="size-4" aria-hidden="true" />
    </button>
  );
}

function StockCard({ dashboard, onOpen }: { dashboard: OwnerDashboard; onOpen?: () => void }) {
  const { stock } = dashboard;
  const hasAlerts = stock.lowStockCount > 0 || stock.outOfStockCount > 0;
  return (
    <Card title="Stock Alerts" icon={<PackageX className="size-4" aria-hidden="true" />} accent={hasAlerts ? "bg-gold" : "bg-green"}>
      <div className="flex gap-4">
        <div>
          <p className="font-display text-xl text-navy">{stock.outOfStockCount}</p>
          <p className="text-[11px] text-navy/50 uppercase">Out of stock</p>
        </div>
        <div>
          <p className="font-display text-xl text-navy">{stock.lowStockCount}</p>
          <p className="text-[11px] text-navy/50 uppercase">Low stock</p>
        </div>
      </div>

      {!hasAlerts && <p className="mt-2 text-xs text-navy/50">All tracked products are stocked above their reorder level.</p>}

      {stock.outOfStockProducts.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-navy/10 pt-3 text-xs text-navy/70">
          {stock.outOfStockProducts.slice(0, 5).map((p) => (
            <li key={p.productId} className="flex items-center gap-1.5">
              <AlertTriangle className="size-3 text-red" aria-hidden="true" />
              {p.productName}
            </li>
          ))}
        </ul>
      )}
      {hasAlerts && onOpen && <CardLink label="Restock in Products" onClick={onOpen} />}
    </Card>
  );
}

function CreditCard_({ dashboard, currency, onOpen }: { dashboard: OwnerDashboard; currency: string; onOpen?: () => void }) {
  const { credit } = dashboard;
  return (
    <Card
      title="Outstanding Customer Credit"
      icon={<CreditCard className="size-4" aria-hidden="true" />}
      accent={credit.customersOverLimit.length > 0 ? "bg-red" : "bg-blue"}
    >
      <p className="font-display text-2xl text-navy">{formatCents(credit.totalOutstandingCents, currency)}</p>
      <p className="text-xs text-navy/50">
        Owed by {credit.debtorCount} customer{credit.debtorCount === 1 ? "" : "s"}
      </p>

      {credit.customersOverLimit.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-navy/10 pt-3">
          <p className="text-[11px] font-bold tracking-wide text-red uppercase">Over credit limit</p>
          {credit.customersOverLimit.map((c) => (
            <div key={c.customerId} className="flex items-center justify-between text-xs">
              <span className="text-navy/70">{c.customerName}</span>
              <span className="font-semibold text-red">
                {formatCents(c.outstandingCents, currency)} / {formatCents(c.creditLimitCents, currency)}
              </span>
            </div>
          ))}
        </div>
      )}
      {credit.debtorCount > 0 && onOpen && <CardLink label="Collect from customers" onClick={onOpen} />}
    </Card>
  );
}
