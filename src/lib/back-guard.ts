/**
 * The phone's Back button (Android, installed app or Chrome) no longer closes the app by accident:
 *
 * 1. With pop-ups open (a sheet, a form, the side menu, a full-screen view, one on top of another),
 *    each Back closes the one on top, by pressing its ✕ (every pop-up's close button is labelled
 *    "Close…") or, failing that, tapping its backdrop, exactly as the person would.
 * 2. With nothing open, the first Back only shows "Press back again to exit"; the next Back leaves.
 *
 * How: the app keeps one history entry per open pop-up plus one spare above its own. Chrome ignores
 * (skips on Back) entries a page adds without a recent tap, so entries are only ever added right
 * after a tap, topped up to "open pop-ups + 1", never while handling Back. Extra entries left by a
 * pop-up closed with its ✕ are taken off on the next tap. The URL never changes.
 */

const GUARD = { blBackGuard: true };
/** After a tap: long enough for the pop-up it opened to be on screen, well inside Chrome's ~5s
 * "recent tap" window. */
const SETTLE_MS = 350;

function visible(element: Element): boolean {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

/** Every open pop-up: full-screen fixed layers, in page order (the last is on top). */
function openOverlays(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".fixed.inset-0")).filter(visible);
}

function closeTopOverlay(): boolean {
  const overlay = openOverlays().at(-1);
  if (!overlay) return false;
  const close = Array.from(overlay.querySelectorAll<HTMLElement>('[aria-label^="Close"]')).filter(visible)[0];
  if (close) close.click();
  else overlay.click(); // its backdrop
  return true;
}

let toast: HTMLDivElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function showExitHint(): void {
  if (!toast) {
    toast = document.createElement("div");
    toast.setAttribute("role", "status");
    toast.style.cssText =
      "position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:9999;padding:10px 16px;border-radius:999px;" +
      "background:rgba(15,23,42,0.92);color:#fff;font:600 13px/1.2 system-ui,sans-serif;pointer-events:none;transition:opacity .2s";
    document.body.appendChild(toast);
  }
  toast.textContent = "Press back again to exit";
  toast.style.opacity = "1";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toast) toast.style.opacity = "0";
  }, 2000);
}

/** Installs the guard; returns the function that removes it. */
export function installBackGuard(): () => void {
  if (typeof window === "undefined") return () => undefined;
  /** Guard entries above the app's own. */
  let depth = 0;
  /** Popstates caused by our own trimming, not by Back. */
  let ignore = 0;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;

  // Only ever called just after a tap.
  const sync = () => {
    const want = openOverlays().length + 1;
    while (depth < want) {
      window.history.pushState({ ...(window.history.state ?? {}), ...GUARD }, "");
      depth += 1;
    }
    if (depth > want) {
      ignore += 1;
      window.history.go(want - depth);
      depth = want;
    }
  };
  const onTap = () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(sync, SETTLE_MS);
  };

  const onPopState = () => {
    if (ignore > 0) {
      ignore -= 1;
      return;
    }
    depth = Math.max(0, depth - 1);
    if (closeTopOverlay()) return;
    // Nothing open: this Back is spent on the hint; the next one leaves.
    showExitHint();
  };

  document.addEventListener("click", onTap, true);
  window.addEventListener("popstate", onPopState);
  return () => {
    clearTimeout(settleTimer);
    document.removeEventListener("click", onTap, true);
    window.removeEventListener("popstate", onPopState);
  };
}
