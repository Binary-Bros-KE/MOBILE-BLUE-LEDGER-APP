"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { CUSTOMER_PAYMENT_TERMS, customerPaymentTermsLabel, hasProfileFeature, profileSalesRegions } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import { centsToPriceText, priceTextToCents } from "@/lib/money";
import type { MobileCustomerDetail } from "@/lib/types";
import { BottomSheet, SheetError, SheetField, sheetInputClass } from "../BottomSheet";

const CUSTOMER_TYPES = [
  { value: "retail", label: "Retail" },
  { value: "wholesale", label: "Wholesale" },
  { value: "corporate", label: "Corporate" },
  { value: "walk_in", label: "Walk-In" },
  { value: "personal", label: "Personal" },
] as const;

/** Edit a customer's details and credit limit, or deactivate them — DESKTOP's customer form, same
 * fields and the same "phone must be unique" rule (SERVER enforces it). A credit limit is what the
 * dashboard's "over credit limit" warning checks against; blank = no limit. */
export function CustomerEditModal({ customerId, onClose, onSaved }: { customerId: string; onClose: () => void; onSaved: () => void }) {
  const { profiles } = useOrderApprovals();
  const regions = profileSalesRegions(profiles);
  // Custom profile "customerPaymentTerms": the boss picks the customer's terms; orders then always use them.
  const termsOn = hasProfileFeature(profiles, "customerPaymentTerms");
  const [detail, setDetail] = useState<MobileCustomerDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [active, setActive] = useState(true);
  // A KRA withholding VAT agent (lib/withholding-vat.ts).
  const [withholdsVat, setWithholdsVat] = useState(false);
  // Who handles this customer (ownRecordsOnly); editable by admins / approvers only.
  const [salesPersonIds, setSalesPersonIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getCustomerDetail(customerId)
      .then((d) => {
        setDetail(d);
        setActive(d.status === "active");
        setWithholdsVat(d.withholdsVat ?? false);
        setSalesPersonIds((d.salesPeople ?? []).map((person) => person.id));
        setForm({
          name: d.name,
          phone: d.phone,
          customerType: d.customerType,
          companyName: d.companyName ?? "",
          salesRegion: d.salesRegion ?? "",
          email: d.email ?? "",
          kraPin: d.kraPin ?? "",
          physicalAddress: d.physicalAddress ?? "",
          creditLimit: centsToPriceText(d.creditLimitCents),
          paymentTermsDays: d.paymentTermsDays == null ? "" : String(d.paymentTermsDays),
          notes: d.notes ?? "",
        });
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load this customer."));
  }, [customerId]);

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const text = (key: string) => form[key]?.trim() || null;

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.updateCustomer(customerId, {
        name: form.name!.trim(),
        phone: form.phone!.trim(),
        customerType: form.customerType as MobileCustomerDetail["customerType"],
        companyName: text("companyName"),
        ...(regions.length > 0 ? { salesRegion: text("salesRegion") } : {}),
        email: text("email"),
        kraPin: text("kraPin"),
        physicalAddress: text("physicalAddress"),
        creditLimitCents: form.creditLimit?.trim() ? priceTextToCents(form.creditLimit) : null,
        notes: text("notes"),
        withholdsVat,
        status: active ? "active" : "inactive",
        ...(detail?.assignableSalesPeople ? { salesPersonIds } : {}),
        ...(termsOn && detail?.assignableSalesPeople ? { paymentTermsDays: form.paymentTermsDays ? Number(form.paymentTermsDays) : null } : {}),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save customer.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet title="Edit Customer" subtitle={detail?.customerCode} onClose={onClose}>
      {!detail ? (
        error ? <SheetError message={error} /> : <p className="py-10 text-center text-sm text-navy/50">Loading…</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <SheetError message={error} />
          <SheetField label="Name">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} required className={sheetInputClass} />
          </SheetField>
          <div className="grid grid-cols-2 gap-3">
            <SheetField label="Phone">
              <input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} required className={sheetInputClass} />
            </SheetField>
            <SheetField label="Type">
              <select value={form.customerType} onChange={(e) => set("customerType", e.target.value)} className={sheetInputClass}>
                {CUSTOMER_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </SheetField>
          </div>
          {regions.length > 0 && (
            <SheetField label="Sales region">
              <select value={form.salesRegion} onChange={(e) => set("salesRegion", e.target.value)} className={sheetInputClass}>
                <option value="">Not set</option>
                {regions.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </SheetField>
          )}
          {detail.assignableSalesPeople && (
            <SheetField label="Salespeople who handle this customer">
              {salesPersonIds.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {salesPersonIds.map((id) => {
                    const person = detail.assignableSalesPeople?.find((p) => p.id === id) ?? detail.salesPeople?.find((p) => p.id === id);
                    return (
                      <span key={id} className="inline-flex items-center gap-1 rounded-full bg-blue py-1 pl-3 pr-1 text-xs font-bold text-white" data-no-relabel>
                        {person?.name ?? "Unknown"}
                        <button
                          type="button"
                          onClick={() => setSalesPersonIds((ids) => ids.filter((other) => other !== id))}
                          aria-label={`Remove ${person?.name ?? ""}`}
                          className="grid size-5 place-items-center rounded-full hover:bg-white/20"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              {detail.assignableSalesPeople.some((p) => !salesPersonIds.includes(p.id)) && (
                <select
                  value=""
                  onChange={(e) => {
                    const picked = e.target.value;
                    if (picked) setSalesPersonIds((ids) => [...ids, picked]);
                  }}
                  className={sheetInputClass}
                >
                  <option value="">Add a salesperson</option>
                  {detail.assignableSalesPeople
                    .filter((p) => !salesPersonIds.includes(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              )}
            </SheetField>
          )}
          <SheetField label="Company (optional)">
            <input value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="e.g. Eakha Company Ltd" className={sheetInputClass} />
          </SheetField>
          <div className="grid grid-cols-2 gap-3">
            <SheetField label="Credit limit">
              <input inputMode="decimal" value={form.creditLimit} onChange={(e) => set("creditLimit", e.target.value)} placeholder="No limit" className={sheetInputClass} />
            </SheetField>
            {termsOn ? (
              <SheetField label="Credit days">
                <select
                  value={form.paymentTermsDays}
                  onChange={(e) => set("paymentTermsDays", e.target.value)}
                  disabled={!detail.assignableSalesPeople}
                  className={`${sheetInputClass} disabled:opacity-60`}
                >
                  <option value="">Chosen on each order</option>
                  {CUSTOMER_PAYMENT_TERMS.map((days) => (
                    <option key={days} value={String(days)}>
                      {days === 0 ? "Cash" : customerPaymentTermsLabel(days)}
                    </option>
                  ))}
                </select>
              </SheetField>
            ) : (
              <SheetField label="KRA PIN">
                <input value={form.kraPin} onChange={(e) => set("kraPin", e.target.value.toUpperCase())} className={sheetInputClass} />
              </SheetField>
            )}
          </div>
          {termsOn && (
            <SheetField label="KRA PIN">
              <input value={form.kraPin} onChange={(e) => set("kraPin", e.target.value.toUpperCase())} className={sheetInputClass} />
            </SheetField>
          )}
          <SheetField label="Email">
            <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={sheetInputClass} />
          </SheetField>
          <SheetField label="Address">
            <input value={form.physicalAddress} onChange={(e) => set("physicalAddress", e.target.value)} className={sheetInputClass} />
          </SheetField>
          <SheetField label="Notes">
            <textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={2} className={sheetInputClass} />
          </SheetField>
          <label className="flex items-start gap-2 text-sm font-semibold text-navy">
            <input type="checkbox" checked={withholdsVat} onChange={(e) => setWithholdsVat(e.target.checked)} className="mt-0.5 size-4 flex-none accent-blue" />
            <span>
              Withholds VAT (2%)
              <span className="block text-[11px] font-normal text-navy/55">
                A KRA withholding agent (government, large companies): their payments keep 2% of the pre-VAT value for KRA.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-navy">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-blue" />
            Active (untick to hide this customer from pickers)
          </label>
          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {saving ? "Saving…" : "Save Customer"}
          </button>
        </form>
      )}
    </BottomSheet>
  );
}
