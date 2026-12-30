"use client";

import { useEffect, useState } from "react";
import { Globe, Loader2, Search } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import { displayPriceCents } from "@/lib/product-units";
import type { CatalogueProduct } from "@/lib/types";

/**
 * Add Product's "Search the catalogue": products other businesses already set up (SERVER
 * lib/product-catalogue.ts). Picking one only fills the form; nothing is added until it's saved.
 * Needs the internet, like every other server call.
 */
export function CatalogueSearch({
  currency,
  onPick,
}: {
  currency: string;
  onPick: (product: CatalogueProduct) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogueProduct[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      setError(null);
      api
        .searchCatalogue(term)
        .then((found) => {
          if (!cancelled) setResults(found);
        })
        .catch((err) => {
          if (!cancelled)
            setError(
              err instanceof ApiError
                ? err.message
                : "No internet: the catalogue can't be searched right now.",
            );
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const showResults = query.trim().length >= 2;

  return (
    <div className="rounded-lg border border-blue/25 bg-blue/5 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-blue uppercase">
        <Globe className="size-3.5" aria-hidden="true" />
        Search the catalogue
      </p>
      <div className="relative mt-2">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/40"
          aria-hidden="true"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Panadol, Coca-Cola 500ml"
          className="w-full rounded-lg border border-navy/15 bg-white py-2 pr-9 pl-9 text-sm outline-none focus:border-blue"
        />
        {searching && (
          <Loader2
            className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-navy/40"
            aria-hidden="true"
          />
        )}
      </div>
      {showResults && error && (
        <p className="mt-2 text-xs font-semibold text-red">{error}</p>
      )}
      {showResults && !error && results !== null && (
        <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
          {results.length === 0 && !searching && (
            <p className="py-2 text-center text-xs text-navy/50">
              Nothing found. Type it in below.
            </p>
          )}
          {results.map((product) => (
            <button
              key={product.id}
              type="button"
              onClick={() => {
                onPick(product);
                setQuery("");
                setResults(null);
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-navy/10 bg-white p-2 text-left hover:border-blue"
            >
              {product.image ? (
                <img
                  src={product.image.thumbUrl ?? product.image.url}
                  alt=""
                  className="size-10 flex-none rounded object-cover"
                />
              ) : (
                <span className="grid size-10 flex-none place-items-center rounded bg-cream-dark text-xs font-bold text-navy/40">
                  {product.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-navy">
                  {product.name}
                </span>
                <span className="block truncate text-[11px] text-navy/55">
                  {[
                    product.brand,
                    product.categoryName,
                    product.unitConfig?.priceUnit ?? product.unitOfMeasure,
                    `${product.shopCount} shop${product.shopCount === 1 ? "" : "s"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {product.alreadyYours && (
                  <span className="text-[10px] font-bold text-gold-text">
                    Already in your products
                  </span>
                )}
              </span>
              <span className="flex-none text-right text-xs font-bold text-navy">
                {formatCents(
                  displayPriceCents(
                    product.sellingPriceCents,
                    product.unitConfig,
                  ),
                  currency,
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
