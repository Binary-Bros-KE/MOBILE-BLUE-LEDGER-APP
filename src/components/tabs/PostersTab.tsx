"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Image as ImageIcon, Loader2, Package, Search, Share2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatCents } from "@/lib/money";
import type { PosterProduct, PosterProducts } from "@/lib/types";
import { FilterChip } from "../FilterChip";

type Size = "square" | "portrait" | "story";

const SIZES: Array<{ key: Size; label: string; hint: string; aspect: string }> = [
  { key: "square", label: "Square", hint: "Feed posts, WhatsApp chats", aspect: "1 / 1" },
  { key: "portrait", label: "Portrait", hint: "Instagram feed", aspect: "4 / 5" },
  { key: "story", label: "Story", hint: "WhatsApp Status, Stories, TikTok", aspect: "9 / 16" },
];
const COLLECTION_MAX = 4;

/** Hands PNG files to the phone's share sheet (WhatsApp, Instagram, Facebook…); falls back to plain
 * downloads where sharing files isn't supported. */
async function sharePngs(files: File[]): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}

/**
 * Social posters: an empty poster frame on top — pick a product below and the frame fills with its
 * poster, drawn by the online store in the website's look at the WEBSITE price (NEXT/storefront
 * /poster). Only products on the website are listed: they're the only ones with a poster. "Several
 * on one poster" puts up to 4 products on one collection poster.
 */
export function PostersTab({ currency }: { currency: string }) {
  const [search, setSearch] = useState("");
  const [data, setData] = useState<PosterProducts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<PosterProduct[]>([]);
  const [several, setSeveral] = useState(false);
  const [title, setTitle] = useState("New arrivals");
  const [size, setSize] = useState<Size>("square");
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Bumped by "try again" so the same poster URL loads afresh.
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const requestId = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);

  // Typing waits a moment before searching.
  useEffect(() => {
    const t = setTimeout(
      () => {
        const id = ++requestId.current;
        setLoading(true);
        api
          .listPosterProducts(search.trim() || undefined)
          .then((r) => {
            if (id !== requestId.current) return;
            setData(r);
            setError(null);
          })
          .catch((err) => {
            if (id === requestId.current) setError(err instanceof ApiError ? err.message : "Could not load your website's products.");
          })
          .finally(() => {
            if (id === requestId.current) setLoading(false);
          });
      },
      search ? 350 : 0,
    );
    return () => clearTimeout(t);
  }, [search]);

  const poster = useMemo(() => {
    if (!data?.storeUrl || picked.length === 0) return null;
    const base = `${data.storeUrl}/poster`;
    if (picked.length === 1) {
      return { name: `${picked[0]!.slug}-${size}.png`, url: `${base}?slug=${encodeURIComponent(picked[0]!.slug)}&size=${size}` };
    }
    const slugs = picked.map((p) => encodeURIComponent(p.slug)).join(",");
    return { name: `collection-${size}.png`, url: `${base}?slugs=${slugs}&title=${encodeURIComponent(title.trim() || "Shop now")}&size=${size}` };
  }, [data, picked, size, title]);

  // A new poster URL shows the spinner until that image arrives (or fails).
  const drawing = Boolean(poster) && loadedUrl !== poster?.url && failedUrl !== poster?.url;
  const drawFailed = Boolean(poster) && failedUrl === poster?.url;

  function pick(product: PosterProduct): void {
    if (several) {
      setPicked((prev) =>
        prev.some((p) => p.productId === product.productId)
          ? prev.filter((p) => p.productId !== product.productId)
          : prev.length >= COLLECTION_MAX
            ? prev
            : [...prev, product],
      );
    } else {
      setPicked([product]);
    }
    // The frame is at the top — bring it into view so the poster is seen filling in.
    frameRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleSeveral(): void {
    setSeveral((on) => {
      if (on) setPicked((prev) => prev.slice(0, 1));
      return !on;
    });
  }

  async function share(): Promise<void> {
    if (!poster) return;
    setSharing(true);
    setError(null);
    try {
      const res = await fetch(poster.url);
      if (!res.ok) throw new Error(await res.text());
      await sharePngs([new File([await res.blob()], poster.name, { type: "image/png" })]);
    } catch {
      setError("Could not make the poster — check your connection and try again.");
    } finally {
      setSharing(false);
    }
  }

  const sizeInfo = SIZES.find((s) => s.key === size)!;
  const noStore = data !== null && !data.storeUrl;

  return (
    <div className="space-y-4 px-4 py-4 pb-10">
      {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
      {noStore && (
        <div className="rounded border border-gold/50 bg-gold/10 px-4 py-3 text-sm font-semibold text-navy">
          Posters are drawn by your online store — set up the online store first.
        </div>
      )}

      {/* The poster frame: empty until a product is picked. */}
      <div ref={frameRef} className="scroll-mt-[76px]">
        <div
          className="relative mx-auto w-full overflow-hidden rounded-lg border-2 border-dashed border-navy/20 bg-white"
          style={{ aspectRatio: sizeInfo.aspect, maxWidth: size === "story" ? "18rem" : undefined }}
        >
          {poster ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`${poster.url}#${attempt}`}
                src={poster.url}
                alt={picked.map((p) => p.name).join(", ")}
                onLoad={() => setLoadedUrl(poster.url)}
                onError={() => setFailedUrl(poster.url)}
                className="absolute inset-0 size-full object-contain"
              />
              {drawing && (
                <div className="absolute inset-0 grid place-items-center bg-white/70">
                  <span className="flex items-center gap-2 text-xs font-bold text-navy/60">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Drawing poster…
                  </span>
                </div>
              )}
              {drawFailed && (
                <button
                  type="button"
                  onClick={() => {
                    setFailedUrl(null);
                    setAttempt((n) => n + 1);
                  }}
                  className="absolute inset-0 grid place-items-center bg-white p-6 text-center text-sm font-semibold text-red"
                >
                  Could not draw this poster — check your connection, then tap to try again.
                </button>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-navy/40">
              <ImageIcon className="size-10" aria-hidden="true" />
              <p className="text-sm font-semibold">Pick a product below — its poster appears here.</p>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="flex flex-wrap gap-1.5">
          {SIZES.map((s) => (
            <FilterChip key={s.key} label={s.label} active={size === s.key} onClick={() => setSize(s.key)} />
          ))}
        </div>
        <p className="mt-1 text-[11px] text-navy/40">{sizeInfo.hint}</p>
      </div>

      <button
        type="button"
        onClick={() => void share()}
        disabled={!poster || sharing || drawing || drawFailed}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
      >
        {sharing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
        Share poster
      </button>

      {!noStore && (
        <div className="space-y-2 border-t border-navy/10 pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-navy">Products on your website</p>
            <FilterChip label={`Several on one poster (max ${COLLECTION_MAX})`} active={several} onClick={toggleSeveral} />
          </div>
          {several && picked.length > 1 && (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={40}
              placeholder="Poster title"
              className="w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
            />
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products…"
              className="w-full rounded-lg border border-navy/15 bg-white py-2 pl-9 pr-9 text-sm text-navy placeholder:text-navy/30 focus:border-blue focus:outline-none"
            />
            {loading && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-navy/30" aria-hidden="true" />}
          </div>

          {!data && !error && <p className="py-6 text-center text-sm text-navy/50">Loading…</p>}
          {data && data.products.length === 0 && (
            <p className="py-6 text-center text-sm text-navy/50">{search.trim() ? "No website products match." : "No products on your website yet."}</p>
          )}
          <div className="space-y-2">
            {data?.products.map((product) => {
              const isPicked = picked.some((p) => p.productId === product.productId);
              return (
                <button
                  key={product.productId}
                  type="button"
                  onClick={() => pick(product)}
                  className={`flex w-full items-center gap-3 rounded-lg bg-white p-3 text-left shadow-sm ${isPicked ? "ring-2 ring-blue" : ""}`}
                >
                  <div className="relative flex-none">
                    {product.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={product.photoUrl} alt="" loading="lazy" className="size-12 rounded-lg border border-navy/10 bg-white object-contain" />
                    ) : (
                      <div className="grid size-12 place-items-center rounded-lg bg-navy text-white">
                        <Package className="size-5" aria-hidden="true" />
                      </div>
                    )}
                    {isPicked && (
                      <span className="absolute -left-1.5 -top-1.5 grid size-5 place-items-center rounded-full border-2 border-white bg-blue text-white shadow">
                        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-navy">{product.name}</p>
                    <p className="text-xs font-semibold text-navy/60">
                      {formatCents(product.priceCents, currency)}
                      <span className="ml-1.5 text-[10px] font-normal text-navy/40">website price</span>
                    </p>
                    {!product.photoUrl && <p className="text-[10px] text-gold-text">No photo — the poster gets a plain placeholder</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
