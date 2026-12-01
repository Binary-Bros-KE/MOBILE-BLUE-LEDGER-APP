/** Notification targets contain order IDs only; the authenticated order lookup resolves its sale. */
export function orderNotificationFromUrl(url: string): { orderId: string; deliveryNote: boolean } | null {
  try {
    const target = new URL(url, "https://blue-ledger.invalid");
    const orderId = target.searchParams.get("order");
    if (target.pathname !== "/" || target.searchParams.get("tab") !== "order-requests" || !orderId) return null;
    return { orderId, deliveryNote: target.searchParams.get("view") === "delivery-note" };
  } catch { return null; }
}

/** Canonical local path, preserving only the notification fields the app understands. */
export function notificationPath(url: string): string | null {
  try {
    const target = new URL(url, "https://blue-ledger.invalid");
    if (target.pathname !== "/") return null;
    if (target.searchParams.get("tab") === "approvals") return "/?tab=approvals";
    const order = orderNotificationFromUrl(url);
    if (!order) return null;
    const params = new URLSearchParams({ tab: "order-requests", order: order.orderId });
    if (order.deliveryNote) params.set("view", "delivery-note");
    return "/?" + params.toString();
  } catch { return null; }
}

export function notificationLoginPath(url: string): string {
  const next = notificationPath(url);
  return next ? "/login?next=" + encodeURIComponent(next) : "/login";
}

export function notificationReturnPath(loginUrl: string): string {
  try {
    const login = new URL(loginUrl, "https://blue-ledger.invalid");
    const next = login.searchParams.get("next");
    if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
    const target = new URL(next, login);
    if (target.origin !== login.origin) return "/";
    return notificationPath(target.href) ?? "/";
  } catch { return "/"; }
}
