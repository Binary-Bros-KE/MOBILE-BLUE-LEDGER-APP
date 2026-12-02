/**
 * The phone's Back button (Android, installed app or Chrome) no longer closes the app by accident:
 *
 * 1. With a pop-up open (a sheet, a form, the side menu, a full-screen view), Back closes the one on
 *    top instead, by pressing its ✕ (every pop-up's close button is labelled "Close…") or, failing
 *    that, tapping its backdrop, exactly as the person would.
 * 2. With nothing open, the first Back only shows "Press back again to exit"; a second Back within
 *    two seconds leaves.
 *
 * It keeps one extra history entry on top of the app's own, and puts it back after every Back. The
 * URL never changes, so Next's router has nothing to do.
 */

const GUARD = { blBackGuard: true };
const EXIT_WINDOW_MS = 2000;

function visible(element: Element): boolean {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

/** The top-most open pop-up: the last full-screen fixed layer in the page. */
function topOverlay(): HTMLElement | null {
  const layers = Array.from(document.querySelectorAll<HTMLElement>(".fixed.inset-0")).filter(visible);
  return layers.at(-1) ?? null;
}

function closeTopOverlay(): boolean {
  const overlay = topOverlay();
  if (!overlay) return false;
  const closeButtons = Array.from(overlay.querySelectorAll<HTMLElement>('[aria-label^="Close"]')).filter(visible);
  const close = closeButtons[0];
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
  }, EXIT_WINDOW_MS);
}

/** Installs the guard; returns the function that removes it. */
export function installBackGuard(): () => void {
  if (typeof window === "undefined") return () => undefined;
  let exitArmedUntil = 0;
  let leaving = false;
  const arm = () => window.history.pushState({ ...(window.history.state ?? {}), ...GUARD }, "");
  arm();

  const onPopState = () => {
    if (leaving) return;
    if (closeTopOverlay()) {
      arm();
      return;
    }
    if (Date.now() < exitArmedUntil) {
      leaving = true;
      window.history.back();
      return;
    }
    exitArmedUntil = Date.now() + EXIT_WINDOW_MS;
    showExitHint();
    arm();
  };
  window.addEventListener("popstate", onPopState);
  return () => window.removeEventListener("popstate", onPopState);
}
