"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

/** Chrome / Edge / Android: the event the browser fires when the app can be installed. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/**
 * A round download icon, bottom right, that installs the app (the user's request: icon only, no
 * text). Chrome-family browsers get their own install dialog; iPhone Safari has no install API, so
 * there it shows how to add it from the Share menu. Gone once the app runs installed.
 */
export function InstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState<"available" | "open" | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setIosHint(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // iPhone / iPad Safari never fires beforeinstallprompt.
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const timer = setTimeout(() => {
      if (isIos) setIosHint("available");
    }, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!installEvent && !iosHint) return null;

  async function handleClick(): Promise<void> {
    if (installEvent) {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      // A prompt can only be used once; the browser fires a fresh one if it can be offered again.
      if (outcome === "accepted") setInstallEvent(null);
      return;
    }
    setIosHint((current) => (current === "open" ? "available" : "open"));
  }

  return (
    <div className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-2">
      {iosHint === "open" && (
        <div className="flex max-w-[15rem] items-start gap-2 rounded-xl bg-navy px-3 py-2.5 text-xs font-semibold text-white shadow-lg">
          <span>
            Tap <Share className="inline size-3.5 align-text-bottom" aria-label="Share" /> then &ldquo;Add to Home Screen&rdquo;.
          </span>
          <button type="button" onClick={() => setIosHint("available")} aria-label="Close install hint" className="flex-none text-white/70">
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Install the app"
        title="Install the app"
        className="grid size-12 place-items-center rounded-full bg-blue text-white shadow-lg shadow-navy/25 transition active:scale-95"
      >
        <Download className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
