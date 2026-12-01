"use client";

import { useEffect, useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { currentPushSubscription, salePushSupport, subscribeThisPhone } from "@/lib/sale-push";

const OPT_OUT_KEY = "bl_order_push_off";
const DISMISSED_KEY = "bl_order_push_prompt_dismissed";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    // Private mode: the prompt may simply show again next time.
  }
}

/** Called when someone switches this phone's notifications off (or back on), so the default below
 * never switches them on again behind their back. */
export function setOrderPushOptOut(off: boolean): void {
  writeFlag(OPT_OUT_KEY, off);
  if (!off) writeFlag(DISMISSED_KEY, false);
}

/**
 * Order notifications are on by default for anyone with a part in Customer Order Requests (Super
 * Admins, salespeople, storekeepers): a browser only lets an app notify after the person allowed it
 * once, so —
 *  - if this phone has already allowed notifications, they're switched on here silently ("orders" only:
 *    new-sale notifications stay a separate choice in Settings);
 *  - otherwise one tap on this banner allows them.
 * Switching them off (Settings or the Order Requests screen) is remembered and wins; "Not now" hides
 * the banner on this phone.
 */
export function OrderNotificationsPrompt() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (salePushSupport() !== "ok" || readFlag(OPT_OUT_KEY)) return;
    let cancelled = false;
    (async () => {
      const existing = await currentPushSubscription();
      const status = await api.getSalePushStatus(existing?.endpoint);
      if (cancelled || !status.available || !status.publicKey || status.subscribed) return;
      if (Notification.permission === "granted") {
        const subscription = await subscribeThisPhone(status.publicKey);
        await api.subscribeSalePush({ subscription: subscription.toJSON(), scope: "orders" });
        return;
      }
      if (Notification.permission === "default" && !readFlag(DISMISSED_KEY)) setPublicKey(status.publicKey);
    })().catch(() => {
      // Best effort: the switch on the Order Requests screen is always there.
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!publicKey) return null;

  async function turnOn(): Promise<void> {
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const subscription = await subscribeThisPhone(publicKey);
      await api.subscribeSalePush({ subscription: subscription.toJSON(), scope: "orders" });
      setPublicKey(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Notifications couldn't be switched on.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-start gap-3 border-b border-blue/20 bg-blue/10 px-4 py-3">
      <BellRing className="mt-0.5 size-4 flex-none text-blue" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-navy">Get notified as orders move: new requests, approvals, release, delivery</p>
        {error && <p className="mt-0.5 text-[11px] font-semibold text-red">{error}</p>}
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => void turnOn()}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-lg bg-blue px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            Turn on
          </button>
          <button
            type="button"
            onClick={() => {
              writeFlag(DISMISSED_KEY, true);
              setPublicKey(null);
            }}
            className="rounded-lg px-3 py-1.5 text-xs font-bold text-navy/50"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
