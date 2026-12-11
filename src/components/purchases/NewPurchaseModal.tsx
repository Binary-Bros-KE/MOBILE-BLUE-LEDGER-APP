"use client";

import { DualText } from "@/components/DualText";
import { formatDual } from "@/lib/currency";
import { UsdAmountInput } from "../UsdAmountInput";
import { useEffect, useMemo, useRef, useState } from "react";
import { UnitSwitch } from "../UnitSwitch";
import { allowsDecimals, amountToBase, baseToAmount, type ProductUnitConfig, unitChoices, unitFactor } from "@/lib/product-units";
import { ChevronDown, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { centsToPriceText, formatCents, priceTextToCents, priceTextToExactCents } from "@/lib/money";
import { sellingFromBuying } from "@/lib/mark-point";
import type { MobileLocation, MobileSupplier, ProductListItem, PurchaseDetail } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";
import { QuickCreateSupplierModal } from "../QuickCreateSupplierModal";

type Line = {
  productId: string;
  name: string;
  sku: string;
  taxType: string;
  /** quantity, unitCost and sellingPrice are all typed in this unit — see lib/product-units.ts. */
  unitOfMeasure?: string | null;
  unitConfig?: ProductUnitConfig | null;
  unitCode?: string | null;
  quantity: string;
  unitCost: string;
  sellingPrice: string;
  /** Someone typed this line's selling price: strict Mark Point stops filling it from the cost. */
  sellingTyped?: boolean;
};

/** Text fields of a purchase line re-expressed in another unit: 25000 g at 0.14 -> 25 kg at 140. */
function lineInUnit(line: Line, baseQuantity: number, baseCostCents: number | null, baseSellCents: number | null, code: string | null): Line {
  const config = line.unitConfig ?? null;
  const factor = unitFactor(config, code);
  return {
    ...line,
    unitCode: code,
    quantity: String(baseToAmount(baseQuantity, config, code)),
    unitCost: baseCostCents === null ? "" : centsToPriceText(Math.round(baseCostCents * factor)),
    sellingPrice: baseSellCents === null ? "" : centsToPriceText(Math.round(baseSellCents * factor)),
  };
}

/**
 * New purchase order — supplier, where the goods will be received, and the product lines (quantity,
 * unit cost, optional new selling price). "Place Order" commits it straight away: SERVER re-prices
 * the products and books any shipping cost as an expense, exactly like DESKTOP. "Save Draft" changes
 * nothing yet. Stock only moves later, on Receive Goods. Line tax is computed server-side from each
 * product's own tax category — the total shown here is cost × quantity only. The purchase id is
 * minted once when the sheet opens, so a retry after a dropped connection can't create it twice.
 *
 * Each new line's unit cost starts at the product's last buying price (a separate lookup, so cost
 * prices never reach staff who can't buy stock). With `editing` set, the same form re-opens a DRAFT
 * purchase and saves over it (Save Draft) or places it (Place Order).
 */
/** Opening the sheet to APPROVE a requisition: lines pre-filled from it, "Receive into" locked to its
 * storefront, and saving goes through approveRequisition so the purchase and the approval are
 * recorded together on SERVER. Everything else (supplier, costs, prices) works like a new purchase. */
export type PurchaseFromRequisition = {
  requisitionId: string;
  requisitionNumber: string;
  location: MobileLocation;
  items: Array<{ productId: string; name: string; sku: string; taxType: string; sellingPriceCents: number | null; quantity: number }>;
};

export function NewPurchaseModal({
  locations,
  currency,
  editing = null,
  fromRequisition = null,
  localOnly = false,
  canChooseSupplierType = true,
  canReceiveNow = false,
  strictMarkPoint = null,
  onClose,
  onCreated,
}: {
  /** Where this viewer may receive goods (already narrowed for a branch-scoped employee). */
  locations: MobileLocation[];
  currency: string;
  /** A draft purchase to edit instead of creating a new one. */
  editing?: PurchaseDetail | null;
  fromRequisition?: PurchaseFromRequisition | null;
  /** Goods on credit from a local supplier: buying price only, no drafts or shipping expense (SERVER enforces). */
  localOnly?: boolean;
  canChooseSupplierType?: boolean;
  /** Offers "Create & Receive" on a new purchase: ordered and every line received in one go. */
  canReceiveNow?: boolean;
  /** Strict Mark Point (Business Profile): a new cost fills the line's selling price. */
  strictMarkPoint?: number | null;
  onClose: () => void;
  onCreated: (purchaseId: string) => void;
}) {
  const [suppliers, setSuppliers] = useState<MobileSupplier[] | null>(null);
  const [products, setProducts] = useState<ProductListItem[] | null>(null);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [supplierId, setSupplierId] = useState(editing?.supplierId ?? "");
  const sheetLocations = fromRequisition ? [fromRequisition.location] : locations;
  const [locationId, setLocationId] = useState(
    fromRequisition?.location.id ?? editing?.locationId ?? (locations.length === 1 ? locations[0]!.id : ""),
  );
  const [lines, setLines] = useState<Line[]>(() =>
    fromRequisition
      ? fromRequisition.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          taxType: item.taxType,
          quantity: String(item.quantity),
          unitCost: "",
          sellingPrice: centsToPriceText(item.sellingPriceCents),
        }))
      : (editing?.items ?? []).map((item) => ({
      productId: item.productId,
      name: item.productName,
      sku: item.sku ?? "",
      taxType: item.taxType,
      quantity: String(item.orderedQuantity),
      unitCost: centsToPriceText(item.unitCostCents),
      sellingPrice: centsToPriceText(item.sellingPriceCents),
    })),
  );
  const [search, setSearch] = useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState(editing?.supplierInvoiceNumber ?? "");
  const [shippingFee, setShippingFee] = useState(editing && editing.shippingCostCents > 0 ? centsToPriceText(editing.shippingCostCents) : "");
  const [shippingCost, setShippingCost] = useState(editing && editing.shippingExpenseCents > 0 ? centsToPriceText(editing.shippingExpenseCents) : "");
  const [notes, setNotes] = useState(editing?.notes ?? (fromRequisition ? `From requisition ${fromRequisition.requisitionNumber}` : ""));
  const [showMore, setShowMore] = useState(false);
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [saving, setSaving] = useState<"draft" | "ordered" | "received" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A USD supplier's purchase (lib/currency.ts): the rate it's recorded at, today's by default.
  const [exchangeRate, setExchangeRate] = useState(editing?.exchangeRate ? String(editing.exchangeRate) : "");
  useEffect(() => {
    if (editing?.exchangeRate) return;
    api
      .getExchangeRate()
      .then((quote) => {
        if (quote) setExchangeRate((current) => current || String(quote.rate));
      })
      .catch(() => undefined);
  }, [editing?.exchangeRate]);
  const purchaseId = useRef(`purchase_${crypto.randomUUID()}`);

  useEffect(() => {
    // Costs are pre-fill only — without access to buying prices the lines just start blank.
    Promise.all([api.listSuppliers(), api.listProducts(), api.listProductCosts().catch((): Record<string, number> => ({}))])
      .then(([s, p, loaded]) => {
        setSuppliers(s);
        setProducts(p);
        setCosts(loaded);
        const byId = new Map(p.map((product) => [product.id, product]));
        const editedById = new Map((editing?.items ?? []).map((item) => [item.productId, item]));
        const requestedById = new Map((fromRequisition?.items ?? []).map((item) => [item.productId, item]));
        // Lines from a draft or requisition start in base units; put them in each product's usual unit.
        // Requisition lines also arrive without a cost — start each at the product's last buying price.
        setLines((prev) =>
          prev.map((line) => {
            const product = byId.get(line.productId);
            const edited = editedById.get(line.productId);
            const requested = requestedById.get(line.productId);
            const baseCost = edited ? edited.unitCostCents : (loaded[line.productId] ?? null);
            const baseSell = edited ? edited.sellingPriceCents : (requested?.sellingPriceCents ?? null);
            const baseQuantity = edited ? edited.orderedQuantity : (requested?.quantity ?? Number.parseInt(line.quantity, 10));
            const withUnits = { ...line, unitOfMeasure: product?.unitOfMeasure ?? null, unitConfig: product?.unitConfig ?? null };
            return lineInUnit(withUnits, baseQuantity, baseCost, baseSell, product?.unitConfig?.defaultSaleUnit ?? null);
          }),
        );
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load suppliers and products."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!products || !term) return [];
    const inCart = new Set(lines.map((l) => l.productId));
    return products.filter((p) => p.trackStock && !inCart.has(p.id) && `${p.name} ${p.sku}`.toLowerCase().includes(term)).slice(0, 6);
  }, [products, search, lines]);

  const usdSupplier = suppliers?.find((s) => s.id === supplierId)?.currency === "USD";
  const rate = usdSupplier && Number(exchangeRate) > 0 ? Number(exchangeRate) : null;
  const totalCents = lines.reduce((sum, l) => sum + Math.round((priceTextToExactCents(l.unitCost) ?? 0) * (Number.parseFloat(l.quantity) || 0)), 0);

  function addLine(product: ProductListItem): void {
    const code = product.unitConfig?.defaultSaleUnit ?? null;
    const blank: Line = {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      taxType: product.taxType,
      unitOfMeasure: product.unitOfMeasure,
      unitConfig: product.unitConfig,
      quantity: "1",
      unitCost: "",
      sellingPrice: "",
    };
    // The current selling price, so buying vs selling is visible side by side — edit it right here
    // when the cost has moved. Left as-is, the order just re-saves the same price.
    const line = lineInUnit(blank, unitFactor(product.unitConfig, code), costs[product.id] ?? null, product.sellingPriceCents > 0 ? product.sellingPriceCents : null, code);
    setLines((prev) => [...prev, line]);
    setSearch("");
  }

  /** Same amounts, new unit: 25 kg at 140 becomes 25000 g at 0.14. */
  function switchLineUnit(line: Line, next: string | null): void {
    const current = unitFactor(line.unitConfig ?? null, line.unitCode);
    const baseQuantity = Math.round((Number.parseFloat(line.quantity) || 0) * current);
    const baseCost = priceTextToExactCents(line.unitCost);
    const baseSell = priceTextToExactCents(line.sellingPrice);
    updateLine(line.productId, lineInUnit(line, baseQuantity, baseCost === null ? null : baseCost / current, baseSell === null ? null : baseSell / current, next));
  }

  /** Strict Mark Point: a new cost fills the selling price until someone types one (SERVER does the
   * same for a line saved without one — mobile-purchases-service.ts). Both are per the line's unit. */
  function costChange(line: Line, unitCost: string): Partial<Line> {
    const costCents = priceTextToExactCents(unitCost) ?? 0;
    if (strictMarkPoint === null || line.sellingTyped || costCents <= 0) return { unitCost };
    return { unitCost, sellingPrice: centsToPriceText(sellingFromBuying(costCents, strictMarkPoint)) };
  }

  function updateLine(productId: string, patch: Partial<Line>): void {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
  }

  async function submit(intent: "draft" | "ordered" | "received"): Promise<void> {
    if (!supplierId) return setError("Choose a supplier.");
    if (!locationId) return setError("Choose where the goods will be received.");
    if (lines.length === 0) return setError("Add at least one product.");
    const items = [];
    for (const line of lines) {
      // Typed per the line's unit; SERVER stores whole base units and the price per base unit.
      const factor = unitFactor(line.unitConfig ?? null, line.unitCode);
      const orderedQuantity = amountToBase(line.quantity, line.unitConfig ?? null, line.unitCode ?? null);
      const typedCostCents = priceTextToExactCents(line.unitCost);
      const typedSellCents = line.sellingPrice.trim() ? priceTextToExactCents(line.sellingPrice) : null;
      if (!orderedQuantity || orderedQuantity <= 0) return setError(`Enter a quantity for ${line.name}.`);
      if (typedCostCents === null) return setError(`Enter the unit cost for ${line.name}.`);
      items.push({
        productId: line.productId,
        orderedQuantity,
        unitCostCents: typedCostCents / factor,
        sellingPriceCents: typedSellCents === null ? null : typedSellCents / factor,
        taxType: line.taxType,
      });
    }

    setSaving(intent);
    setError(null);
    try {
      const body = {
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim() || null,
        locationId,
        shippingCostCents: priceTextToCents(shippingFee) ?? 0,
        shippingExpenseCents: priceTextToCents(shippingCost) ?? 0,
        ...(rate ? { exchangeRate: rate } : {}),
        notes: notes.trim() || null,
        items,
        intent: intent === "draft" ? ("draft" as const) : ("ordered" as const),
      };
      if (fromRequisition) {
        const result = await api.approveRequisition(fromRequisition.requisitionId, { ...body, id: purchaseId.current });
        onCreated(result.purchaseId);
        return;
      }
      const result = editing ? await api.updateDraftPurchase(editing.id, body) : await api.createPurchase({ ...body, id: purchaseId.current, receiveNow: intent === "received" });
      onCreated(result.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save purchase.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <BottomSheet
        title={
          fromRequisition ? `Approve ${fromRequisition.requisitionNumber}` : editing ? `Edit Draft ${editing.purchaseNumber}` : "New Purchase"
        }
        subtitle={fromRequisition ? "Choose the supplier and costs — this becomes the purchase." : "Stock is added when you receive the goods."}
        onClose={onClose}
      >
        {!suppliers || !products ? (
          error ? (
            <SheetError message={error} />
          ) : (
            <p className="py-10 text-center text-sm text-navy/50">Loading…</p>
          )
        ) : (
          <div className="space-y-3">
            <SheetError message={error} />

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <SheetField label="Supplier">
                  <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={sheetInputClass}>
                    <option value="" disabled>
                      Choose a supplier
                    </option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.businessName}
                      </option>
                    ))}
                  </select>
                </SheetField>
                {usdSupplier && (
                  <div className="mt-2">
                    <SheetField label="Exchange rate (Ksh per $1)">
                      <input inputMode="decimal" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} placeholder="e.g. 130.20" className={sheetInputClass} />
                    </SheetField>
                    <p className="mt-1 text-[11px] text-navy/50">This supplier trades in US dollars: type costs in either box, the other fills in.</p>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCreatingSupplier(true)}
                aria-label="New supplier"
                className="grid size-[38px] flex-none place-items-center rounded-lg border border-navy/15 text-navy/60 hover:bg-cream-dark"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>

            <SheetField label="Receive into">
              <select value={locationId} onChange={(e) => setLocationId(e.target.value)} disabled={sheetLocations.length === 1} className={sheetInputClass}>
                <option value="" disabled>
                  Choose a location
                </option>
                {sheetLocations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.locationName}
                  </option>
                ))}
              </select>
            </SheetField>

            <div>
              <p className="text-[11px] font-semibold text-navy/50">Products</p>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy/30" aria-hidden="true" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search to add a product…"
                  className={`${sheetInputClass} mt-0 pl-9`}
                />
              </div>
              {matches.length > 0 && (
                <div className="mt-1 divide-y divide-navy/10 rounded-lg border border-navy/15">
                  {matches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addLine(p)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-cream-dark"
                    >
                      <span className="truncate font-bold text-navy">{p.name}</span>
                      <span className="flex-none text-navy/40">{p.sku}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {lines.map((line) => (
              <div key={line.productId} className="rounded-lg border border-navy/15 p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-navy">{line.name}</p>
                    <p className="text-[11px] text-navy/40">{line.sku}</p>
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
                {line.unitConfig && (
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-navy/50">Buying in</span>
                    <UnitSwitch
                      choices={unitChoices(line.unitOfMeasure ?? null, line.unitConfig)}
                      value={line.unitCode ?? null}
                      onChange={(next) => switchLineUnit(line, next)}
                    />
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <SheetField label={line.unitCode ? `Qty (${line.unitCode})` : "Qty"}>
                    <input
                      inputMode={allowsDecimals(line.unitConfig ?? null, line.unitCode ?? null) ? "decimal" : "numeric"}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(line.productId, {
                          quantity: allowsDecimals(line.unitConfig ?? null, line.unitCode ?? null) ? e.target.value.replace(/[^\d.]/g, "") : e.target.value.replace(/\D/g, ""),
                        })
                      }
                      className={sheetInputClass}
                    />
                  </SheetField>
                  <SheetField label={line.unitCode ? `Cost/${line.unitCode}` : "Unit cost"}>
                    <input
                      inputMode="decimal"
                      value={line.unitCost}
                      onChange={(e) => updateLine(line.productId, costChange(line, e.target.value))}
                      className={sheetInputClass}
                    />
                    {rate && (
                      <UsdAmountInput
                        kesText={line.unitCost}
                        onKesChange={(kes) => updateLine(line.productId, costChange(line, kes))}
                        rate={rate}
                        className="mt-1"
                        ariaLabel="Unit cost in US dollars"
                      />
                    )}
                  </SheetField>
                  {!localOnly && (
                    <SheetField label={line.unitCode ? `Sell/${line.unitCode}` : "Sell price"}>
                      <input
                        inputMode="decimal"
                        value={line.sellingPrice}
                        onChange={(e) =>
                          updateLine(line.productId, {
                            sellingPrice: e.target.value,
                            sellingTyped: true,
                          })
                        }
                        placeholder="Keep"
                        className={sheetInputClass}
                      />
                    </SheetField>
                  )}
                </div>
              </div>
            ))}

            <button type="button" onClick={() => setShowMore((v) => !v)} className="flex items-center gap-1 text-xs font-bold text-blue">
              <ChevronDown className={`size-3.5 transition ${showMore ? "rotate-180" : ""}`} aria-hidden="true" />
              Invoice number, shipping & notes
            </button>
            {showMore && (
              <div className="space-y-3 rounded-lg bg-cream-dark/50 p-3">
                <SheetField label="Supplier's invoice number">
                  <input value={supplierInvoiceNumber} onChange={(e) => setSupplierInvoiceNumber(e.target.value)} className={sheetInputClass} />
                </SheetField>
                <div className="grid grid-cols-2 gap-3">
                  <SheetField label="Shipping fee (owed to supplier)">
                    <input
                      inputMode="decimal"
                      value={shippingFee}
                      onChange={(e) => setShippingFee(e.target.value)}
                      placeholder="0"
                      className={sheetInputClass}
                    />
                    {rate && <UsdAmountInput kesText={shippingFee} onKesChange={setShippingFee} rate={rate} className="mt-1" ariaLabel="Shipping fee in US dollars" />}
                  </SheetField>
                  {!localOnly && (
                    <SheetField label="Shipping cost (our expense)">
                      <input
                        inputMode="decimal"
                        value={shippingCost}
                        onChange={(e) => setShippingCost(e.target.value)}
                        placeholder="0"
                        className={sheetInputClass}
                      />
                      {rate && <UsdAmountInput kesText={shippingCost} onKesChange={setShippingCost} rate={rate} className="mt-1" ariaLabel="Shipping cost in US dollars" />}
                    </SheetField>
                  )}
                </div>
                <SheetField label="Notes">
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={sheetInputClass} />
                </SheetField>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-dashed border-navy/15 pt-3 text-sm">
              <span className="text-navy/60">Items total (before tax)</span>
              <span className="font-display text-navy">{rate ? <DualText text={formatDual(totalCents, rate, currency)} /> : formatCents(totalCents, currency)}</span>
            </div>

            <div className={`grid gap-2 ${localOnly ? "grid-cols-1" : "grid-cols-2"}`}>
              {!localOnly && (
                <button
                  type="button"
                  disabled={saving !== null}
                  onClick={() => void submit("draft")}
                  className="flex items-center justify-center gap-2 rounded-lg border border-navy/20 py-3 text-sm font-bold text-navy disabled:opacity-50"
                >
                  {saving === "draft" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  Save Draft
                </button>
              )}
              <button
                type="button"
                disabled={saving !== null}
                onClick={() => void submit("ordered")}
                className="flex items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving === "ordered" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                Place Order
              </button>
            </div>
            {canReceiveNow && !editing && !fromRequisition && (
              <button
                type="button"
                disabled={saving !== null}
                onClick={() => void submit("received")}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-green py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving === "received" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                Create &amp; Receive
              </button>
            )}
          </div>
        )}
      </BottomSheet>

      {creatingSupplier && (
        <QuickCreateSupplierModal
          canChooseType={canChooseSupplierType}
          onClose={() => setCreatingSupplier(false)}
          onCreated={(supplier) => {
            setSuppliers((prev) => [...(prev ?? []), supplier]);
            setSupplierId(supplier.id);
            setCreatingSupplier(false);
          }}
        />
      )}
    </>
  );
}
