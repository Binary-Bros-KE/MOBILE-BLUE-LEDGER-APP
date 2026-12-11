/** The "Sourced from another shop" cost field is typed as a per-unit price (matching the "Price"
 * override field right next to it) but stored/reported as the line's TOTAL cost (localCostCents —
 * mirrors DESKTOP's own money.ts pair exactly, same fix, same reasoning: the client reported a
 * cashier could silently understate a multi-unit line's true cost by typing per-unit while the
 * system treated it as the whole line's total). Keeps that split at the UI edges only — multiply
 * right before it leaves the form, divide right when an existing total is loaded back in. */
export function unitCostToTotalCents(unitCostText: string, quantity: number): number {
  const parsed = Number.parseFloat(unitCostText);
  const unitCents = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
  return Math.round(unitCents * quantity);
}

/** Inverse of unitCostToTotalCents — turns a stored TOTAL localCostCents back into the per-unit text
 * this field now expects, e.g. when opening an existing invoice/quotation for edit. Null/non-positive
 * quantity (shouldn't happen — every line always has at least 1) falls back to "". */
export function totalCentsToUnitCostText(totalCents: number | null, quantity: number): string {
  if (totalCents === null || !Number.isFinite(totalCents) || quantity <= 0) return "";
  return (Math.round(totalCents / quantity) / 100).toFixed(2);
}

/** Whole amounts read without decimals ("KES 1,250"); anything else shows its cents, and a unit price
 * its extra decimals (up to 4: KES 0.2213 a gram). */
export function formatCents(cents: number, currency: string): string {
  const value = Math.round(cents * 100) / 10_000;
  const digits = Number.isInteger(value) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 4 };
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, ...digits }).format(value);
  } catch {
    // Intl throws on an unrecognized currency code — fall back to a plain prefix rather than crash.
    return `${currency} ${value.toLocaleString("en-US", digits)}`;
  }
}

/** Price form fields are typed in whole currency units ("1250" or "1250.50") but stored as cents —
 * same convention DESKTOP's own product form uses. Blank/invalid → null so an optional price (e.g.
 * wholesale) can stay unset. */
export function priceTextToCents(text: string): number | null {
  const parsed = Number.parseFloat(text.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : null;
}

/** Like priceTextToCents, but keeps a fraction of a cent: a price converted to per-base-unit (KES 175/kg
 * = 17.5 cents per gram) must survive being stored — see lib/product-units.ts. */
export function priceTextToExactCents(text: string): number | null {
  const parsed = Number.parseFloat(text.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 1_000_000) / 10_000 : null;
}

/** A price back into its form field: "1250", "1250.50", or up to 4 decimals ("0.2213"). */
export function centsToPriceText(cents: number | null): string {
  if (cents === null) return "";
  const value = Math.round(cents * 100) / 10_000;
  return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/0{1,2}$/, "");
}
