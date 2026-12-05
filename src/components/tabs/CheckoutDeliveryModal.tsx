"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Plus, Trash2, Truck, X } from "lucide-react";
import type { MobileRider } from "@/lib/types";
import { profileDeliveryModes } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import { QuickCreateRiderModal } from "../QuickCreateRiderModal";

/** fee/cost are kept as the raw text the cashier typed (currency units, e.g. "250.00"), not cents —
 * converting through cents on every keystroke fights typing, same reasoning as CheckoutTab's own
 * discount/amount-received fields. Mirrors DESKTOP's own ExtraChargesSection DeliveryDraft shape. */
export type DeliveryDraft = {
  riderId: string | null;
  recipientName: string;
  country: string;
  town: string;
  physicalAddress: string;
  notes: string;
  fee: string;
  cost: string;
  /** The delivery note's Logistic Details (custom profile feature "formDeliveryNote"). */
  logistics?: DeliveryLogisticsDraft;
  /** Riders going out with the main one (custom profile feature "multipleRiders"). */
  otherRiderIds?: string[];
};

export type DeliveryLogisticsDraft = { mode: string; vehicleNo: string; driverName: string; deliveryDate: string; deliveryTime: string; customerPhone: string; customerPhone2: string; contactPhone: string; contactPhone2: string };

export const emptyLogistics: DeliveryLogisticsDraft = { mode: "", vehicleNo: "", driverName: "", deliveryDate: "", deliveryTime: "", customerPhone: "", customerPhone2: "", contactPhone: "", contactPhone2: "" };

/** A customer's phone to prefill a delivery contact with: imported customers with no number carry
 * placeholders (0700000001…), which are left out. */
export function realCustomerPhone(phone: string | null | undefined): string {
  return phone && !/^07000\d{5}$/.test(phone) ? phone : "";
}

/** Only the Logistic Details filled in, or undefined when none were. */
export function logisticsInput(logistics: DeliveryLogisticsDraft | undefined): Partial<DeliveryLogisticsDraft> | undefined {
  const entries = Object.entries(logistics ?? {}).map(([key, value]) => [key, value.trim()] as const).filter(([, value]) => value !== "");
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Delivery Mode: a dropdown of the business's profile modes (custom profile "deliveryModes"), else
 * typed freely. A mode saved before the list existed stays selectable. */
export function DeliveryModeInput({ value, onChange, placeholder, className }: { value: string; onChange: (value: string) => void; placeholder: string; className: string }) {
  const modes = profileDeliveryModes(useOrderApprovals().profiles);
  if (modes.length === 0) return <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} />;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${className} bg-white`}>
      <option value="">Select…</option>
      {[...modes, ...(value && !modes.includes(value) ? [value] : [])].map((mode) => (
        <option key={mode} value={mode}>
          {mode}
        </option>
      ))}
    </select>
  );
}

export function emptyDeliveryDraft(recipientName: string): DeliveryDraft {
  return { riderId: null, recipientName, country: "", town: "", physicalAddress: "", notes: "", fee: "", cost: "" };
}

/** A MODAL rather than DESKTOP's inline expanding panel (ExtraChargesSection) — mobile screen space
 * is tight, and a cashier adding delivery mid-sale benefits more from a focused full-screen form than
 * a growing scroll. Same fields as DESKTOP though: recipient/rider/address/notes/fee/cost, folding
 * fee into the sale's grand total (see CheckoutTab's grandTotalCents) — cost is internal-only, never
 * shown on the receipt. */
export function CheckoutDeliveryModal({
  initialDraft,
  riders,
  onRiderCreated,
  onSave,
  onRemove,
  onClose,
  showLogistics = false,
  showOtherRiders = false,
  hideRiders = false,
  hideCost = false,
  detailsRequired = false,
  inline = false,
  onChange,
}: {
  /** Drawn on the form itself instead of a pop-up (an order with custom profile "orderDeliveryRequired"):
   * initialDraft is then the live value and every change goes to onChange; onSave/onRemove/onClose are unused. */
  inline?: boolean;
  onChange?: (change: (prev: DeliveryDraft) => DeliveryDraft) => void;
  /** Customer contact and delivery mode are required (custom profile "orderDeliveryRequired"). */
  detailsRequired?: boolean;
  /** Let more than one rider go out with it (custom profile feature "multipleRiders"). */
  showOtherRiders?: boolean;
  /** No riders here: they are picked at dispatch (custom profile feature "ridersAtDispatch"). */
  hideRiders?: boolean;
  /** No delivery cost here: it is entered at dispatch (custom profile feature "deliveryCostAtDispatch"). */
  hideCost?: boolean;
  /** Also collect the delivery note's Logistic Details (an order request with "formDeliveryNote"). */
  showLogistics?: boolean;
  initialDraft: DeliveryDraft;
  riders: MobileRider[];
  onRiderCreated: (rider: MobileRider) => void;
  onSave: (draft: DeliveryDraft) => void;
  onRemove: (() => void) | null;
  onClose: () => void;
}) {
  const [localDraft, setLocalDraft] = useState<DeliveryDraft>(initialDraft);
  const draft = inline ? initialDraft : localDraft;
  function setDraft(change: (prev: DeliveryDraft) => DeliveryDraft): void {
    if (inline) onChange?.(change);
    else setLocalDraft(change);
  }
  const [riderModalOpen, setRiderModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(patch: Partial<DeliveryDraft>): void {
    setDraft((prev) => ({ ...prev, ...patch }));
  }

  function updateLogistics(patch: Partial<DeliveryLogisticsDraft>): void {
    setDraft((prev) => ({ ...prev, logistics: { ...emptyLogistics, ...prev.logistics, ...patch } }));
  }
  const logistics = draft.logistics ?? emptyLogistics;
  // Picked riders show as chips; the dropdown offers only the rest, so a long rider list stays one control.
  const otherIds = (draft.otherRiderIds ?? []).filter((id) => id !== draft.riderId);
  const pickedOthers = otherIds.map((id) => riders.find((rider) => rider.id === id)).filter((rider): rider is MobileRider => Boolean(rider));
  const otherChoices = riders.filter((rider) => rider.id !== draft.riderId && !otherIds.includes(rider.id));
  const inputClass = "mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none";

  function handleSave(e: React.FormEvent): void {
    e.preventDefault();
    if (!draft.recipientName.trim() || !draft.physicalAddress.trim()) {
      setError("Recipient name and delivery address are required.");
      return;
    }
    onSave(draft);
  }


  // Each part of the form, so an order with the delivery-note form can group them differently.
  const recipientField = (
    <label className="block">
      <span className="text-[11px] font-semibold text-navy/50">
        Recipient Name <span className="text-red" aria-hidden="true">*</span>
      </span>
      <input
        autoFocus={!inline}
        type="text"
        value={draft.recipientName}
        onChange={(e) => update({ recipientName: e.target.value })}
        placeholder="Who is receiving this?"
        className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
      />
    </label>
  );
  const riderFields = (
    <>
    <div>
      <span className="text-[11px] font-semibold text-navy/50">Rider</span>
      <div className="mt-1 flex gap-1.5">
        <select
          value={draft.riderId ?? ""}
          onChange={(e) => update({ riderId: e.target.value || null })}
          className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
        >
          <option value="">Select a rider…</option>
          {riders.map((rider) => (
            <option key={rider.id} value={rider.id}>
              {rider.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setRiderModalOpen(true)}
          className="grid h-10 w-10 flex-none place-items-center rounded-lg border border-navy/15 text-navy/60"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
    {showOtherRiders && draft.riderId && (pickedOthers.length > 0 || otherChoices.length > 0) && (
      <div>
        <span className="text-[11px] font-semibold text-navy/50">Other riders going with them</span>
        {pickedOthers.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {pickedOthers.map((rider) => (
              <span key={rider.id} className="inline-flex items-center gap-1 rounded-full bg-blue py-1 pr-1 pl-3 text-xs font-bold text-white" data-no-relabel>
                {rider.name}
                <button
                  type="button"
                  onClick={() => update({ otherRiderIds: otherIds.filter((id) => id !== rider.id) })}
                  aria-label={`Remove ${rider.name}`}
                  className="grid size-5 place-items-center rounded-full hover:bg-white/20"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
        {otherChoices.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const picked = e.target.value;
              if (picked) update({ otherRiderIds: [...otherIds, picked] });
            }}
            className="mt-1 h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
          >
            <option value="">{pickedOthers.length > 0 ? "Add another rider" : "Add a rider"}</option>
            {otherChoices.map((rider) => (
              <option key={rider.id} value={rider.id}>
                {rider.name}
              </option>
            ))}
          </select>
        )}
      </div>
    )}
    </>
  );
  const placeFields = (
    <>
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[11px] font-semibold text-navy/50">Country</span>
        <input
          type="text"
          value={draft.country}
          onChange={(e) => update({ country: e.target.value })}
          placeholder="e.g. Kenya"
          className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-semibold text-navy/50">Town</span>
        <input
          type="text"
          value={draft.town}
          onChange={(e) => update({ town: e.target.value })}
          placeholder="e.g. Westlands"
          className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
        />
      </label>
    </div>
    <label className="block">
      <span className="text-[11px] font-semibold text-navy/50">
        Physical Address <span className="text-red" aria-hidden="true">*</span>
      </span>
      <input
        type="text"
        value={draft.physicalAddress}
        onChange={(e) => update({ physicalAddress: e.target.value })}
        placeholder="Delivery address"
        className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
      />
    </label>
    <label className="block">
      <span className="text-[11px] font-semibold text-navy/50">Delivery Notes</span>
      <textarea
        value={draft.notes}
        onChange={(e) => update({ notes: e.target.value })}
        placeholder="Optional delivery instructions"
        rows={2}
        className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
      />
    </label>
    </>
  );

  const body = showLogistics ? (
            <>
              <div className="space-y-2 rounded-lg border border-navy/10 p-3">
                <p className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">Customer details</p>
                {recipientField}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Customer Contact{detailsRequired ? " *" : ""}</span>
                    <input type="tel" value={logistics.customerPhone} onChange={(e) => updateLogistics({ customerPhone: e.target.value })} placeholder="07…" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Secondary Contact</span>
                    <input type="tel" value={logistics.customerPhone2} onChange={(e) => updateLogistics({ customerPhone2: e.target.value })} placeholder="Optional" className={inputClass} />
                  </label>
                </div>
                {placeFields}
              </div>
              <div className="space-y-2 rounded-lg border border-navy/10 p-3">
                <p className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">Logistic details</p>
                <label className="block">
                  <span className="text-[11px] font-semibold text-navy/50">Delivery Mode{detailsRequired ? " *" : ""}</span>
                  <DeliveryModeInput value={logistics.mode} onChange={(mode) => updateLogistics({ mode })} placeholder="e.g. Company truck" className={inputClass} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Vehicle No.</span>
                    <input type="text" value={logistics.vehicleNo} onChange={(e) => updateLogistics({ vehicleNo: e.target.value.toUpperCase() })} placeholder="KDA 123A" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Driver Name</span>
                    <input type="text" value={logistics.driverName} onChange={(e) => updateLogistics({ driverName: e.target.value })} className={inputClass} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Logistics Contact</span>
                    <input type="tel" value={logistics.contactPhone} onChange={(e) => updateLogistics({ contactPhone: e.target.value })} placeholder="07…" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Secondary Contact</span>
                    <input type="tel" value={logistics.contactPhone2} onChange={(e) => updateLogistics({ contactPhone2: e.target.value })} placeholder="Optional" className={inputClass} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Delivery Date</span>
                    <input type="date" value={logistics.deliveryDate} onChange={(e) => updateLogistics({ deliveryDate: e.target.value })} className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-navy/50">Time of Delivery</span>
                    <input type="time" value={logistics.deliveryTime} onChange={(e) => updateLogistics({ deliveryTime: e.target.value })} className={inputClass} />
                  </label>
                </div>
              </div>
              {!hideRiders && (
                <div className="space-y-2 rounded-lg border border-navy/10 p-3">
                  <p className="text-[11px] font-bold tracking-wide text-navy/60 uppercase">Riders</p>
                  {riderFields}
                </div>
              )}
            </>
          ) : (
            <>
              {recipientField}
              {!hideRiders && riderFields}
              {placeFields}
            </>
          );

  const charges = (
    <>
      <div className={`grid gap-2 ${hideCost ? "grid-cols-1" : "grid-cols-2"}`}>
            <label className="block">
              <span className="text-[11px] font-semibold text-navy/50">Delivery Fee</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={draft.fee}
                onChange={(e) => update({ fee: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-right text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              />
            </label>
            {!hideCost && (
            <label className="block">
              <span className="text-[11px] font-semibold text-navy/50">Delivery Cost</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={draft.cost}
                onChange={(e) => update({ cost: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-lg border border-navy/15 px-3 py-2 text-right text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              />
            </label>
            )}
          </div>
          <p className="text-[10px] font-semibold text-navy/40">
            {hideCost ? "The delivery cost (paid to the rider) is entered when the order is dispatched." : "Cost is internal-only — never shown on the receipt."}
          </p>
    </>
  );

  const riderModal = riderModalOpen && (
    <QuickCreateRiderModal
          onClose={() => setRiderModalOpen(false)}
          onCreated={(rider) => {
            onRiderCreated(rider);
            update({ riderId: rider.id });
            setRiderModalOpen(false);
          }}
        />
  );

  if (inline) {
    return (
      <div className="mb-2 space-y-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-navy/60 uppercase">
          <Truck className="size-3.5 text-blue" aria-hidden="true" />
          Delivery Details
        </p>
        {body}
        {charges}
        {riderModal}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={onClose}>
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <p className="flex items-center gap-1.5 font-display text-lg text-navy">
              <Truck className="size-4 text-blue" aria-hidden="true" />
              Delivery Details
            </p>
            <p className="text-xs text-navy/50">Fee is added to this sale&apos;s total.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 flex-none place-items-center rounded-full text-navy/40 hover:bg-cream-dark hover:text-navy">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          {error && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{error}</p>}

          {body}

          {charges}

          <div className="flex items-center gap-2 pt-2">
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className="flex flex-none items-center gap-1.5 rounded-lg border border-red/30 px-3 py-3 text-xs font-bold text-red"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
            <button type="submit" className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white">
              Save Delivery
            </button>
          </div>
        </form>
      </motion.div>

      {riderModal}
    </div>
  );
}
