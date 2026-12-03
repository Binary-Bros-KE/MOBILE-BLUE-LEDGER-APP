"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { TeamDashboard } from "@/lib/types";
import { OverviewCard, type CardTone } from "../OverviewCard";
import type { TabKey } from "../nav/navigation";

type Card = { key: string; tone: CardTone; label: string; value: number; formula: string; tab: TabKey };

/** The dashboard for a custom role (one the business made itself): only the work its own
 * permissions open (SERVER team-dashboard-service.ts), never the business's money figures. Each
 * card opens where that work is done. */
export function TeamDashboardTab({ onNavigate }: { onNavigate: (tab: TabKey) => void }) {
  const [data, setData] = useState<TeamDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getTeamDashboard()
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "Couldn't load your dashboard"));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="rounded-lg border border-line bg-white px-4 py-3 text-sm font-semibold text-muted">{error}</p>;
  if (!data) return <p className="px-1 py-6 text-center text-sm font-semibold text-muted">Loading…</p>;

  const cards: Card[] = [];
  if (data.afterSales) {
    cards.push({
      key: "after-sales",
      tone: "navy",
      label: "Repairs to work on",
      value: data.afterSales.received + data.afterSales.repairing,
      formula: `${data.afterSales.received} received · ${data.afterSales.repairing} repairing · ${data.afterSales.repaired} ready for collection`,
      tab: "afterSales",
    });
  }
  if (data.orders) {
    cards.push({
      key: "orders",
      tone: "blue",
      label: "Orders waiting on you",
      value: data.orders.toApprove + data.orders.toRelease + data.orders.toDeliver + data.orders.toComplete,
      formula: `${data.orders.toApprove} to approve · ${data.orders.toRelease} to dispatch · ${data.orders.toDeliver} to deliver · ${data.orders.toComplete} to complete`,
      tab: "orderRequests",
    });
  }
  if (data.stock) {
    cards.push({ key: "stock", tone: "gold", label: "Low stock", value: data.stock.lowStockCount, formula: `${data.stock.outOfStockCount} out of stock`, tab: "products" });
  }
  if (data.requisitions) {
    cards.push({
      key: "requisitions",
      tone: "green",
      label: "My purchase requisitions",
      value: data.requisitions.pending,
      formula: `waiting · ${data.requisitions.approved} approved · ${data.requisitions.rejected} rejected`,
      tab: "purchases",
    });
  }
  if (data.expenses) {
    cards.push({ key: "expenses", tone: "red", label: "My expenses waiting", value: data.expenses.pending, formula: `${data.expenses.rejected} turned down`, tab: "expenses" });
  }

  if (cards.length === 0) {
    return <p className="rounded-lg border border-line bg-white px-4 py-3 text-sm font-semibold text-muted">Nothing waiting on you. Open the menu for your work.</p>;
  }
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {cards.map((card) => (
        <button key={card.key} type="button" onClick={() => onNavigate(card.tab)} className="text-left">
          <OverviewCard tone={card.tone} label={card.label} displayValue={String(card.value)} formula={card.formula} footnote="Tap to open" />
        </button>
      ))}
    </div>
  );
}
