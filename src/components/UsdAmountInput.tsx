"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The dollar twin of a shillings amount field, for a supplier who trades in USD (lib/currency.ts):
 * typing dollars fills the shillings field at `rate` (shillings per $1), and typing shillings there
 * refreshes this one. The shillings text stays the real value; this box only converts.
 */
export function UsdAmountInput({
  kesText,
  onKesChange,
  rate,
  className = "",
  ariaLabel = "Amount in US dollars",
}: {
  kesText: string;
  onKesChange: (kesText: string) => void;
  rate: number;
  className?: string;
  ariaLabel?: string;
}) {
  const toUsdText = (kes: string): string => {
    const value = Number(kes.replace(/,/g, ""));
    return kes.trim() && Number.isFinite(value) && rate > 0 ? String(Math.round((value / rate) * 100) / 100) : "";
  };
  const [usdText, setUsdText] = useState(() => toUsdText(kesText));
  const typing = useRef(false);

  // Follow the shillings field (and a changed rate) unless this box is the one being typed in.
  useEffect(() => {
    if (!typing.current) setUsdText(toUsdText(kesText));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kesText, rate]);

  return (
    <span className={`relative flex items-center ${className}`}>
      <span className="pointer-events-none absolute left-3 text-sm font-bold text-navy/40">$</span>
      <input
        inputMode="decimal"
        aria-label={ariaLabel}
        value={usdText}
        onFocus={() => (typing.current = true)}
        onBlur={() => {
          typing.current = false;
          setUsdText(toUsdText(kesText));
        }}
        onChange={(event) => {
          const text = event.target.value;
          setUsdText(text);
          const usd = Number(text.replace(/,/g, ""));
          onKesChange(text.trim() && Number.isFinite(usd) && rate > 0 ? String(Math.round(usd * rate * 100) / 100) : "");
        }}
        placeholder="0.00"
        className="w-full rounded-lg border border-navy/15 bg-cream-dark/40 py-2 pr-3 pl-7 text-right text-sm font-semibold text-navy focus:border-blue focus:outline-none"
      />
    </span>
  );
}
