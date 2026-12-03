"use client";

export function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-11 flex-none whitespace-nowrap rounded px-3.5 py-2 text-xs font-bold tracking-wide uppercase transition ${
        active ? "bg-navy text-white" : "bg-white text-navy/60"
      }`}
    >
      {/* Capitals by CSS, not toUpperCase(): the text stays as written so a custom profile's wording
          ("Main Store" → "Factory", lib/relabel.ts) still finds it. */}
      {label}
    </button>
  );
}
