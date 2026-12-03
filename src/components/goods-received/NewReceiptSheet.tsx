"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import { allowsDecimals, amountToBase, formatQuantity, unitChoices } from "@/lib/product-units";
import type { GoodsReceiptRequest, GoodsReceivedDestination, GoodsReceivedNote, GoodsReceivedTarget, MobileLocation, ProductListItem } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";
import { UnitSwitch } from "../UnitSwitch";

const MAIN_STORE_TYPE = "distribution_center";
const NON_STOREFRONT_TYPES = new Set([MAIN_STORE_TYPE, "warehouse"]);

type Line = { productId: string; name: string; quantity: string; unitCode: string | null };

/**
 * New Goods Received — DESKTOP's "New Receipt": many products in one batch, one destination for the
 * whole batch. "Now → After" and "Available" come from SERVER for the exact destination chosen, so
 * the numbers match what the receipt will freeze. The receipt id is minted once per sheet, so a retry
 * can never record it twice. Destinations follow the viewer's grants (SERVER checks them again); a
 * branch-scoped employee receives only at, and sends only from, their own storefront.
 */
export function NewReceiptSheet({
  canReceiveIntoMainStore,
  canTransfer,
  branchScope: branchId,
  forApproval = false,
  onClose,
  onSaved,
  onSent,
}: {
  canReceiveIntoMainStore: boolean;
  canTransfer: boolean;
  branchScope: string | null;
  /** Custom profile "receiptApprovals": the note is sent for a Super Admin's approval, no stock moves yet. */
  forApproval?: boolean;
  onClose: () => void;
  onSaved: (receipt: GoodsReceivedNote) => void;
  onSent?: (request: GoodsReceiptRequest) => void;
}) {
  const [products, setProducts] = useState<ProductListItem[] | null>(null);
  const [locations, setLocations] = useState<MobileLocation[] | null>(null);
  const [destination, setDestination] = useState<GoodsReceivedDestination | null>(null);
  const [locationId, setLocationId] = useState(branchId ?? "");
  const [fromLocationId, setFromLocationId] = useState(branchId ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState("");
  const [figures, setFigures] = useState<Map<string, { current: number; available: number | null }>>(new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const receiptId = useRef(`sreceipt_${crypto.randomUUID()}`);

  useEffect(() => {
    Promise.all([api.listProducts(), api.listLocations()])
      .then(([p, l]) => {
        setProducts(p);
        setLocations(l);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load products and locations."));
  }, []);

  const mainStore = locations?.find((l) => l.locationType === MAIN_STORE_TYPE) ?? null;
  const storefronts = useMemo(() => (locations ?? []).filter((l) => !NON_STOREFRONT_TYPES.has(l.locationType ?? "")), [locations]);
  // Only a storefront branch pins where stock is received and sent from; someone whose branch is the
  // Main Store (a Factory storekeeper) chooses, like SERVER.
  const branchScope = branchId && (locations === null || storefronts.some((l) => l.id === branchId)) ? branchId : null;
  const productById = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);

  // Custom profile "storefrontNameLabels": a single storefront is called by its name ("Direct to OTC").
  const { profiles } = useOrderApprovals();
  const onlyStorefront = hasProfileFeature(profiles, "storefrontNameLabels") && storefronts.length === 1 ? storefronts[0]!.locationName : null;

  const options = useMemo(() => {
    const all: Array<{ key: GoodsReceivedDestination; label: string; show: boolean }> = [
      { key: "main_store", label: "Into Main Store", show: canReceiveIntoMainStore && Boolean(mainStore) },
      { key: "storefront", label: onlyStorefront ? `Direct to ${onlyStorefront}` : "Direct to storefront", show: true },
      { key: "main_store_transfer", label: "From Main Store", show: canTransfer && Boolean(mainStore) },
      { key: "location_transfer", label: "Between storefronts", show: canTransfer && storefronts.length > 1 && (!branchScope || storefronts.some((l) => l.id === branchScope)) },
      { key: "main_store_return", label: "Back to Main Store", show: canTransfer && Boolean(mainStore) },
    ];
    return all.filter((o) => o.show);
  }, [canReceiveIntoMainStore, canTransfer, mainStore, storefronts, branchScope, onlyStorefront]);

  const isTransfer = destination === "main_store_transfer" || destination === "location_transfer" || destination === "main_store_return";

  /** The request target, or null while a required location is still unchosen. */
  const target = useMemo<GoodsReceivedTarget | null>(() => {
    if (!destination || !options.some((o) => o.key === destination)) return null;
    switch (destination) {
      case "main_store":
        return { destination, allocationStorefrontId: null };
      case "storefront":
      case "main_store_transfer":
        return locationId ? { destination, locationId } : null;
      case "location_transfer":
        return locationId && fromLocationId && locationId !== fromLocationId ? { destination, locationId, fromLocationId } : null;
      case "main_store_return":
        return fromLocationId ? { destination, fromLocationId } : null;
    }
  }, [destination, locationId, fromLocationId, options]);

  // Live figures for the chosen destination, refreshed shortly after the target or the lines change.
  const productKey = lines.map((l) => l.productId).join(",");
  useEffect(() => {
    if (!target || !productKey) return;
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .previewGoodsReceived({ ...target, productIds: productKey.split(",") })
        .then((r) => {
          if (!cancelled) setFigures(new Map(r.items.map((i) => [i.productId, { current: i.current, available: i.available }])));
        })
        .catch(() => {
          if (!cancelled) setFigures(new Map());
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [target, productKey]);

  function chooseDestination(next: GoodsReceivedDestination): void {
    setDestination(next);
    setError(null);
    setFigures(new Map());
    // A branch-scoped employee is always the sender, and the receiver except between storefronts.
    setLocationId(branchScope && next !== "location_transfer" ? branchScope : "");
    setFromLocationId(branchScope ?? "");
  }

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term || !products) return [];
    const added = new Set(lines.map((l) => l.productId));
    return products
      .filter((p) => p.trackStock && p.status !== "inactive" && !p.stockSource && !added.has(p.id))
      .filter((p) => `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(term))
      .slice(0, 30);
  }, [products, search, lines]);

  function baseQuantity(line: Line): number | null {
    return amountToBase(line.quantity, productById.get(line.productId)?.unitConfig ?? null, line.unitCode);
  }

  async function handleSubmit(): Promise<void> {
    if (!destination) return setError("Choose how these goods are being received.");
    if (!target) {
      return setError(
        destination === "location_transfer" && locationId && locationId === fromLocationId
          ? "Choose two different storefronts."
          : destination === "main_store_return" || destination === "location_transfer"
            ? "Choose where the stock comes from and where it goes."
            : "Choose which storefront this receipt is for.",
      );
    }
    if (lines.length === 0) return setError("Add at least one product.");
    const items = [];
    for (const line of lines) {
      const quantity = baseQuantity(line);
      if (!quantity || quantity <= 0) return setError(`Enter a quantity for ${line.name}.`);
      const available = figures.get(line.productId)?.available;
      if (available != null && quantity > available) return setError(`Not enough stock to send for ${line.name}.`);
      items.push({ productId: line.productId, quantity });
    }
    setSaving(true);
    setError(null);
    try {
      const body = { ...target, id: receiptId.current, notes: notes.trim() || null, items };
      if (forApproval) onSent?.(await api.createGoodsReceiptRequest(body));
      else onSaved(await api.createGoodsReceived(body));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record the goods received.");
    } finally {
      setSaving(false);
    }
  }

  const storefrontSelect = (value: string, onChange: (v: string) => void, exclude?: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={sheetInputClass}>
      <option value="" disabled>
        Choose a storefront
      </option>
      {storefronts
        .filter((l) => l.id !== exclude)
        .map((l) => (
          <option key={l.id} value={l.id}>
            {l.locationName}
          </option>
        ))}
    </select>
  );
  const fixedName = (id: string) => (
    <input value={locations?.find((l) => l.id === id)?.locationName ?? "Your storefront"} disabled className={sheetInputClass} />
  );

  return (
    <BottomSheet title="New Goods Received" subtitle="Receive many products at once." onClose={onClose}>
      <div className="space-y-3">
        <SheetError message={error} />
        {!products && !error && <p className="py-6 text-center text-sm text-navy/50">Loading…</p>}

        {products && (
          <>
            {!destination && <p className="text-xs font-semibold text-navy/60">Choose how these goods are being received.</p>}
            {options.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5">
                {options.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => chooseDestination(o.key)}
                    className={`rounded-lg border px-2 py-2 text-xs font-bold ${destination === o.key ? "border-blue bg-blue text-white" : "border-navy/15 bg-white text-navy/70"}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}

            {(destination === "storefront" || destination === "main_store_transfer") && (
              <SheetField label="Storefront">{branchScope ? fixedName(branchScope) : storefrontSelect(locationId, setLocationId)}</SheetField>
            )}
            {(destination === "location_transfer" || destination === "main_store_return") && (
              <SheetField label="From storefront">{branchScope ? fixedName(branchScope) : storefrontSelect(fromLocationId, setFromLocationId)}</SheetField>
            )}
            {destination === "location_transfer" && <SheetField label="To storefront">{storefrontSelect(locationId, setLocationId, fromLocationId)}</SheetField>}
            {destination === "main_store_return" && (
              <p className="text-[11px] text-navy/50">Goes into the Main Store&apos;s unallocated stock.</p>
            )}
            {destination === "main_store_transfer" && (
              <p className="text-[11px] text-navy/50">Takes this storefront&apos;s earmarked Main Store stock first, then unallocated stock.</p>
            )}

            <div>
              <p className="text-[11px] font-semibold text-navy/50">Products</p>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
                <input disabled={!target} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product by name or SKU…" className={`${sheetInputClass} mt-0 pl-9`} />
              </div>
              {matches.length > 0 && (
                <div className="mt-1 max-h-56 divide-y divide-navy/10 overflow-y-auto rounded-lg border border-navy/15">
                  {matches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        // Starts empty (like DESKTOP) so a quantity is never recorded without being typed.
                        setLines((prev) => [...prev, { productId: p.id, name: p.name, quantity: "", unitCode: p.unitConfig?.defaultSaleUnit ?? null }]);
                        setSearch("");
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-cream-dark"
                    >
                      <span className="truncate font-bold text-navy">{p.name}</span>
                      <span className="flex-none text-navy/40">{p.sku}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {lines.map((line) => {
              const product = productById.get(line.productId);
              const config = product?.unitConfig ?? null;
              const unit = product?.unitOfMeasure ?? null;
              const decimals = allowsDecimals(config, line.unitCode);
              const quantity = baseQuantity(line) ?? 0;
              const f = figures.get(line.productId);
              const short = f?.available != null && quantity > f.available;
              return (
                <div key={line.productId} className={`rounded-lg border px-3 py-2 ${short ? "border-red/50" : "border-navy/15"}`}>
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-navy">{line.name}</p>
                      <UnitSwitch
                        choices={unitChoices(unit, config)}
                        value={line.unitCode}
                        onChange={(next) => setLines((prev) => prev.map((l) => (l.productId === line.productId ? { ...l, unitCode: next, quantity: "" } : l)))}
                      />
                    </div>
                    {/* Fixed-width wrapper — sheetInputClass is w-full. */}
                    <div className="w-16 flex-none">
                      <input
                        inputMode={decimals ? "decimal" : "numeric"}
                        aria-label={`Quantity of ${line.name}`}
                        placeholder="Qty"
                        value={line.quantity}
                        onChange={(e) => {
                          const digits = decimals ? e.target.value.replace(/[^\d.]/g, "") : e.target.value.replace(/\D/g, "");
                          setLines((prev) => prev.map((l) => (l.productId === line.productId ? { ...l, quantity: digits } : l)));
                        }}
                        className={`${sheetInputClass} mt-0 text-center`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((l) => l.productId !== line.productId))}
                      aria-label={`Remove ${line.name}`}
                      className="text-navy/30 hover:text-red"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  {f && (
                    <p className="mt-1 text-[11px] text-navy/50">
                      Now {formatQuantity(f.current, unit, config)} →{" "}
                      <span className="font-bold text-green">{formatQuantity(f.current + quantity, unit, config)}</span>
                      {f.available !== null && (
                        <span className={short ? "font-bold text-red" : ""}>
                          {" "}
                          · {formatQuantity(f.available, unit, config)} available to send
                        </span>
                      )}
                    </p>
                  )}
                </div>
              );
            })}

            <SheetField label="Notes (optional)">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. supplier or delivery note reference" className={sheetInputClass} />
            </SheetField>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {saving ? (forApproval ? "Sending…" : "Recording…") : forApproval ? "Send for approval" : isTransfer ? "Record transfer" : "Record receipt"}
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
