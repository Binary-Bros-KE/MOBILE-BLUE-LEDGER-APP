"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Share2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { PosterLinks } from "@/lib/types";
import { BottomSheet, SheetError, sheetInputClass } from "../BottomSheet";
import { FilterChip } from "../FilterChip";

type Size = "square" | "portrait" | "story";
type Mode = "each" | "collection";

const SIZES: Array<{ key: Size; label: string; hint: string }> = [
  { key: "square", label: "Square", hint: "Feed posts, WhatsApp chats" },
  { key: "portrait", label: "Portrait", hint: "Instagram feed" },
  { key: "story", label: "Story", hint: "WhatsApp Status, Stories, TikTok" },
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
 * Social posters for one or more products, drawn by the online store in its own look (website price,
 * photo, name, WhatsApp line and a QR to the product). Several products can go out as one poster each
 * or — up to 4 — as one collection poster.
 */
export function PosterSheet({ productIds, onClose }: { productIds: string[]; onClose: () => void }) {
  const [links, setLinks] = useState<PosterLinks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<Size>("square");
  const [mode, setMode] = useState<Mode>("each");
  const [title, setTitle] = useState("New arrivals");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getPosterLinks(productIds)
      .then((r) => {
        if (!cancelled) setLinks(r);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load posters.");
      });
    return () => {
      cancelled = true;
    };
  }, [productIds]);

  const ready = useMemo(() => links?.items.filter((i) => i.slug) ?? [], [links]);
  const missing = useMemo(() => links?.items.filter((i) => !i.slug) ?? [], [links]);
  const collection = mode === "collection" && ready.length > 1 && ready.length <= COLLECTION_MAX;

  const posters = useMemo(() => {
    if (!links?.storeUrl || ready.length === 0) return [];
    const base = `${links.storeUrl}/poster`;
    if (collection) {
      const slugs = ready.map((i) => encodeURIComponent(i.slug!)).join(",");
      return [{ name: `collection-${size}.png`, url: `${base}?slugs=${slugs}&title=${encodeURIComponent(title.trim() || "Shop now")}&size=${size}` }];
    }
    return ready.map((i) => ({ name: `${i.slug}-${size}.png`, url: `${base}?slug=${encodeURIComponent(i.slug!)}&size=${size}` }));
  }, [links, ready, collection, size, title]);

  async function share(): Promise<void> {
    setError(null);
    setSharing(true);
    try {
      const files = await Promise.all(
        posters.map(async (p) => {
          const res = await fetch(p.url);
          if (!res.ok) throw new Error(await res.text());
          return new File([await res.blob()], p.name, { type: "image/png" });
        }),
      );
      await sharePngs(files);
    } catch {
      setError("Could not make the poster — check your connection and try again.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <BottomSheet title={productIds.length > 1 ? `Posters · ${productIds.length} products` : "Poster"} subtitle="In your website's look, with the website price" onClose={onClose}>
      <div className="space-y-4">
        <SheetError message={error} />
        {!links && !error && <p className="py-6 text-center text-sm text-navy/50">Loading…</p>}
        {links && !links.storeUrl && <SheetError message="Posters are drawn by your online store — set up the online store first." />}
        {links?.storeUrl && (
          <>
            {missing.length > 0 && (
              <p className="rounded border border-gold/50 bg-gold/10 px-3 py-2 text-xs text-navy/70">
                Not on your website, so no poster: {missing.map((m) => m.name).join(", ")}. Publish them online first.
              </p>
            )}
            {ready.some((i) => !i.hasPhoto) && (
              <p className="text-[11px] text-navy/50">Products without a photo get a plain placeholder — add a photo for a better poster.</p>
            )}

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-navy/50">Size</p>
              <div className="flex flex-wrap gap-1.5">
                {SIZES.map((s) => (
                  <FilterChip key={s.key} label={s.label} active={size === s.key} onClick={() => setSize(s.key)} />
                ))}
              </div>
              <p className="mt-1 text-[11px] text-navy/40">{SIZES.find((s) => s.key === size)?.hint}</p>
            </div>

            {ready.length > 1 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-navy/50">Layout</p>
                <div className="flex flex-wrap gap-1.5">
                  <FilterChip label="One poster each" active={mode === "each"} onClick={() => setMode("each")} />
                  <FilterChip
                    label={`All on one poster${ready.length > COLLECTION_MAX ? ` (max ${COLLECTION_MAX})` : ""}`}
                    active={mode === "collection"}
                    onClick={() => setMode("collection")}
                  />
                </div>
                {mode === "collection" && ready.length > COLLECTION_MAX && (
                  <p className="mt-1 text-[11px] text-red">One poster fits up to {COLLECTION_MAX} products — select fewer, or use one poster each.</p>
                )}
                {collection && (
                  <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} placeholder="Poster title" className={sheetInputClass} />
                )}
              </div>
            )}

            {posters.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {posters.map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={p.url}
                    src={p.url}
                    alt=""
                    className={`flex-none rounded-lg border border-navy/10 bg-cream-dark object-contain ${posters.length === 1 ? "w-full" : "w-40"}`}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void share()}
              disabled={sharing || posters.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {sharing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
              {posters.length > 1 ? `Share ${posters.length} posters` : "Share poster"}
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
