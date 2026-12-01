"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useOrderApprovals } from "@/lib/order-approvals";
import { currentPushSubscription, salePushSupport, subscribeThisPhone, unsubscribeThisPhone, type SalePushSupport } from "@/lib/sale-push";
import { setOrderPushOptOut } from "../OrderNotificationsPrompt";
import type { SalePushScope, SalePushStatus } from "@/lib/types";

const SUPPORT_MESSAGE: Record<Exclude<SalePushSupport, "ok">, string> = {
  "native-app": "Not available in the Android app yet. Open the app in Chrome (or install it from Chrome) to get sale notifications.",
  "ios-needs-install": "On iPhone, add this app to your Home Screen first (Share → Add to Home Screen), then open it from there.",
  unsupported: "This browser can't show notifications. Use Chrome on Android, or Safari from the Home Screen on iPhone.",
};

/** A notification on this phone whenever a sale or invoice is made (Super Admins, Settings), or —
 * `variant="orders"`, on the Order Requests screen — whenever a Customer Order Request needs this
 * employee. One subscription per phone serves both; SERVER decides who gets which. */
export function SaleNotificationsCard({ variant = "sales" }: { variant?: "sales" | "orders" }) {
  const orderApprovals = useOrderApprovals();
  const [support, setSupport] = useState<SalePushSupport>("ok");
  const [status, setStatus] = useState<SalePushStatus | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    const supported = salePushSupport();
    return (supported === "ok" ? currentPushSubscription() : Promise.resolve(null))
      .then(async (subscription) => {
        setSupport(supported);
        setEndpoint(subscription?.endpoint ?? null);
        setStatus(await api.getSalePushStatus(subscription?.endpoint));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load notification settings."));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const switchOn = (scope: SalePushScope) =>
    run(async () => {
      if (!status?.publicKey) throw new Error("Sale notifications aren't set up on the server yet.");
      const subscription = await subscribeThisPhone(status.publicKey);
      setEndpoint(subscription.endpoint);
      setStatus(await api.subscribeSalePush({ subscription: subscription.toJSON(), scope }));
      setOrderPushOptOut(false);
    });

  const switchOff = () =>
    run(async () => {
      // Sale notifications off at a business with order requests: keep this phone's order ones.
      if (variant === "sales" && orderApprovals.enabled) {
        const current = await currentPushSubscription();
        if (current) {
          setStatus(await api.subscribeSalePush({ subscription: current.toJSON(), scope: "orders" }));
          return;
        }
      }
      setOrderPushOptOut(true);
      const gone = await unsubscribeThisPhone();
      if (gone) setStatus(await api.unsubscribeSalePush(gone));
      setEndpoint(null);
      await load();
    });

  const test = () =>
    run(async () => {
      if (!endpoint) return;
      await api.testSalePush(endpoint);
      setNotice("Test sent — it should appear in a few seconds.");
    });

  // An "orders"-only subscription isn't sale notifications being on.
  const on = Boolean(status?.subscribed) && (variant === "orders" || status?.scope !== "orders");
  const scopeToSwitchOn = (current: SalePushScope): SalePushScope =>
    variant === "orders" ? (status?.subscribed ? current : "orders") : current === "orders" ? "all" : current;

  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      <h2 className="mb-2 flex items-center gap-2 text-[11px] font-extrabold tracking-wide text-navy/50 uppercase">
        <BellRing className="size-3.5" aria-hidden="true" />
        {variant === "orders" ? "Order Notifications" : "Sale Notifications"}
      </h2>
      <p className="text-xs text-navy/70">
        {variant === "orders"
          ? "Get a notification on this phone when an order needs you, and as your orders are approved, released, delivered and completed — even when the app is closed."
          : "Get a notification on this phone whenever a sale or invoice is made — even when the app is closed."}
      </p>

      {support !== "ok" ? (
        <p className="mt-3 rounded border border-gold/40 bg-gold/10 px-3 py-2 text-xs font-semibold text-gold-text">{SUPPORT_MESSAGE[support]}</p>
      ) : !status ? (
        <p className="mt-3 text-xs text-navy/50">{error ?? "Loading…"}</p>
      ) : !status.available ? (
        <p className="mt-3 text-xs font-semibold text-navy/50">Not available yet — the server isn&apos;t set up for notifications.</p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-navy">{on ? "On for this phone" : "Off for this phone"}</span>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              disabled={busy}
              onClick={() => (on ? void switchOff() : void switchOn(scopeToSwitchOn(status.scope)))}
              className={`relative h-6 w-11 flex-none rounded-full transition disabled:opacity-50 ${on ? "bg-blue" : "bg-navy/20"}`}
            >
              <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>

          {on && variant === "orders" && (
            <button type="button" disabled={busy} onClick={() => void test()} className="text-xs font-bold text-blue disabled:opacity-50">
              Send a test notification
            </button>
          )}

          {on && variant === "sales" && (
            <>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-navy/5 p-1">
                {(
                  [
                    ["all", "All sales"],
                    ["phone", "Phone sales only"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={busy}
                    onClick={() => value !== status.scope && void switchOn(value)}
                    className={`rounded-md py-1.5 text-xs font-bold ${status.scope === value ? "bg-white text-navy shadow-sm" : "text-navy/50"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-navy/50">
                {status.scope === "phone"
                  ? "Only sales and invoices made in this app (e.g. by salesmen on their phones)."
                  : "Phone sales as they happen, desktop sales when the till syncs."}{" "}
                Your own sales aren&apos;t notified.
              </p>
              <button type="button" disabled={busy} onClick={() => void test()} className="text-xs font-bold text-blue disabled:opacity-50">
                Send a test notification
              </button>
            </>
          )}

          {busy && <Loader2 className="size-4 animate-spin text-navy/40" aria-hidden="true" />}
          {notice && <p className="text-xs font-semibold text-green">{notice}</p>}
          {error && <p className="text-xs font-semibold text-red">{error}</p>}
        </div>
      )}
    </section>
  );
}
