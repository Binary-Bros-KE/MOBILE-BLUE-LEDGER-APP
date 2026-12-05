/**
 * The phone's model, sent as X-Client-Device so the server can record which phone made each approval
 * (SERVER lib/decision-device.ts). Chrome's plain user agent hides the model ("Android 10; K"); its
 * client hints still give it. Read once, in the background; until then (or on browsers without client
 * hints) nothing is sent and the server falls back to the user agent.
 */
let device: string | null = null;
let started = false;

type HighEntropy = { model?: string; platform?: string; platformVersion?: string; fullVersionList?: Array<{ brand: string; version: string }> };
type UserAgentData = { getHighEntropyValues?: (hints: string[]) => Promise<HighEntropy> };

function start(): void {
  started = true;
  if (typeof navigator === "undefined") return;
  const uaData = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  if (!uaData?.getHighEntropyValues) return;
  uaData
    .getHighEntropyValues(["model", "platform", "platformVersion", "fullVersionList"])
    .then((v) => {
      const browser = v.fullVersionList?.find((b) => /Chrome|Edge|Opera|Samsung/i.test(b.brand) && !/Chromium/i.test(b.brand));
      const parts = [
        v.model?.trim() || null,
        v.platform ? `${v.platform}${v.platformVersion ? ` ${v.platformVersion.split(".")[0]}` : ""}` : null,
        browser ? `${browser.brand.replace("Google ", "")} ${browser.version.split(".")[0]}` : null,
      ].filter(Boolean);
      device = parts.length ? parts.join(" · ").slice(0, 160) : null;
    })
    .catch(() => undefined);
}

/** Headers to add to an API request (empty until the model is known). */
export function clientDeviceHeaders(): Record<string, string> {
  if (!started) start();
  return device ? { "X-Client-Device": device } : {};
}
