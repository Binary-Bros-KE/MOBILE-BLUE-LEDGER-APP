"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Package,
  Printer,
  RotateCcw,
  Settings2,
  Share2,
  X,
} from "lucide-react";
import { api, ApiError, getShareDownloadUrl } from "@/lib/api";
import {
  getPrinterSettings,
  printDeliveryNote,
  printerErrorMessage,
  type PrinterSettings,
} from "@/lib/printer";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { useOrderApprovals } from "@/lib/order-approvals";
import type { MobileDeliveryNote } from "@/lib/types";
import { PrinterSetupSheet } from "./PrinterSetupSheet";
import { FormDeliveryNote } from "./FormDeliveryNote";
import { ShareSheet } from "./ShareSheet";

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="border-b border-dotted border-navy/15 py-1">
      <span className="block text-[9px] font-extrabold uppercase tracking-wide text-navy/40">
        {label}
      </span>
      <span className="text-sm font-bold text-navy">{value}</span>
    </div>
  );
}

/** View + share a delivery note attached to a receipt/invoice/quotation — mirrors
 * DocumentDetailModal's own Download/Share handlers exactly, just pointed at the "*_delivery" share
 * entity instead of the parent document, and DESKTOP's own DeliveryNotePreview for which fields to
 * show, including the "Mark as Delivered" toggle (DeliveryNotePreview.tsx's own
 * handleToggleDelivered). canManageDelivery gates the button the same way DESKTOP gates it with
 * "sales":"edit" — SERVER still enforces the real permission regardless. */
export function DeliveryNoteModal({
  saleId,
  kind,
  canManageDelivery,
  onClose,
  onDeliveredChange,
  previewOrderId,
}: {
  saleId: string;
  /** A Customer Order Request still waiting for approval: shows what its delivery note will look like
   * (nothing issued yet, so no print, share or delivered switch). saleId is ignored. */
  previewOrderId?: string;
  kind: "sale" | "quotation";
  canManageDelivery: boolean;
  onClose: () => void;
  onDeliveredChange?: (isDelivered: boolean) => void;
}) {
  const [note, setNote] = useState<MobileDeliveryNote | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [togglingDelivered, setTogglingDelivered] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printerSetupOpen, setPrinterSetupOpen] = useState(false);

  const formNote = hasProfileFeature(
    useOrderApprovals().profiles,
    "formDeliveryNote",
  );
  const entity = kind === "quotation" ? "quotation_delivery" : "sale_delivery";

  useEffect(() => {
    let cancelled = false;
    const fetchNote = previewOrderId
      ? api.previewOrderDeliveryNote(previewOrderId)
      : kind === "quotation"
        ? api.getQuotationDeliveryNote(saleId)
        : api.getSaleDeliveryNote(saleId);
    fetchNote
      .then((result) => {
        if (!cancelled) setNote(result);
      })
      .catch((err) => {
        if (!cancelled)
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Could not load this delivery note.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [saleId, kind, previewOrderId]);

  /** The same thermal printer the receipts use (PrinterSetupSheet), chosen once per phone. */
  async function printWith(
    settings: PrinterSettings,
    deliveryNote: MobileDeliveryNote,
  ): Promise<void> {
    setPrinting(true);
    setActionError(null);
    try {
      await printDeliveryNote(deliveryNote, settings, formNote);
      setNotice("Sent to the printer.");
    } catch (err) {
      setActionError(printerErrorMessage(err));
    } finally {
      setPrinting(false);
    }
  }

  function handlePrint(): void {
    const settings = getPrinterSettings();
    if (!settings || !note) {
      setPrinterSetupOpen(true);
      return;
    }
    void printWith(settings, note);
  }

  async function handleDownload(): Promise<void> {
    setDownloading(true);
    setActionError(null);
    setNotice(null);
    try {
      const link = await api.createShareLink(entity, saleId, true);
      const token = link.url.split("/").pop() as string;
      const anchor = document.createElement("a");
      anchor.href = getShareDownloadUrl(token);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setNotice("Downloading — check your device's Downloads.");
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Couldn't prepare the download.",
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleToggleDelivered(): Promise<void> {
    if (!note) return;
    setTogglingDelivered(true);
    setActionError(null);
    try {
      const next = !note.isDelivered;
      await api.setDeliveryDelivered(kind, saleId, next);
      setNote((prev) =>
        prev
          ? {
              ...prev,
              isDelivered: next,
              deliveredAt: next ? new Date().toISOString() : null,
            }
          : prev,
      );
      onDeliveredChange?.(next);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Failed to update delivery status.",
      );
    } finally {
      setTogglingDelivered(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-navy-deep/60 sm:items-center"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-sm flex-col overflow-hidden rounded-t-2xl bg-white sm:rounded-2xl"
      >
        <div className="flex items-start justify-between p-5 pb-3">
          <div>
            <p className="flex items-center gap-1.5 font-display text-lg text-navy">
              <Package className="size-4 text-blue" aria-hidden="true" />
              Delivery Note
            </p>
            {note && (
              <p className="text-xs text-navy/50">{note.deliveryNoteNumber}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 flex-none place-items-center rounded-full text-navy/40 hover:bg-cream-dark hover:text-navy"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {loadError && (
            <p className="mb-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">
              {loadError}
            </p>
          )}
          {!note && !loadError && (
            <p className="py-10 text-center text-sm text-navy/50">Loading…</p>
          )}

          {note && (
            <div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                  note.isDelivered
                    ? "border-green text-green"
                    : "border-gold text-gold-text"
                }`}
              >
                {note.isDelivered ? (
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                ) : (
                  <Clock className="size-3" aria-hidden="true" />
                )}
                {previewOrderId ? "Preview · issued when approved" : note.isDelivered ? "Delivered" : "Pending Delivery"}
              </span>

              {canManageDelivery && !previewOrderId && (
                <button
                  type="button"
                  onClick={() => void handleToggleDelivered()}
                  disabled={togglingDelivered}
                  className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold disabled:opacity-50 ${
                    note.isDelivered
                      ? "border border-navy/15 bg-white text-navy"
                      : "bg-green text-white"
                  }`}
                >
                  {togglingDelivered ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : note.isDelivered ? (
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  )}
                  {note.isDelivered
                    ? "Mark as Not Delivered"
                    : "Mark as Delivered"}
                </button>
              )}

              {formNote ? (
                // The business's own delivery-note form (custom profile feature "formDeliveryNote").
                <div className="mt-3 rounded-lg border border-navy/10 p-3">
                  <FormDeliveryNote note={note} />
                </div>
              ) : (
                <>
                  <div className="mt-3 rounded-lg border border-navy/10 bg-cream-dark/40 p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-navy/40">
                      Deliver To
                    </p>
                    <div className="mt-1 space-y-0.5">
                      <Field label="Recipient" value={note.recipientName} />
                      <Field label="Address" value={note.deliveryAddress} />
                      <Field
                        label="Town"
                        value={
                          [note.town, note.country]
                            .filter(Boolean)
                            .join(", ") || null
                        }
                      />
                      <Field label="Notes" value={note.deliveryNotes} />
                    </div>
                  </div>

                  {(note.goods ?? []).length > 0 && (
                    <div className="mt-2 rounded-lg border border-navy/10 bg-cream-dark/40 p-3">
                      <p className="text-[10px] font-extrabold uppercase tracking-wide text-navy/40">
                        Goods
                      </p>
                      <div className="mt-1 divide-y divide-dotted divide-navy/15">
                        {(note.goods ?? []).map((good, index) => (
                          <div
                            key={index}
                            className="flex items-baseline justify-between gap-3 py-1"
                            data-no-relabel
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-navy">
                                {good.name}
                              </p>
                              {good.detail && (
                                <p className="text-[11px] font-semibold text-navy/50">
                                  {good.detail}
                                </p>
                              )}
                            </div>
                            <p className="flex-none text-sm font-bold text-blue">
                              {good.quantity}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {note.riderName && (
                    <div className="mt-2 rounded-lg border border-navy/10 bg-cream-dark/40 p-3">
                      {[
                        {
                          name: note.riderName,
                          phone: note.riderPhone,
                          company: note.riderCompany,
                          vehicleDescription: note.riderVehicleDescription,
                        },
                        ...(note.otherRiderDetails ?? []),
                      ].map((rider, index, all) => (
                        <div
                          key={index}
                          className={
                            index > 0
                              ? "mt-2 border-t border-dashed border-navy/15 pt-2"
                              : ""
                          }
                        >
                          <p className="text-[10px] font-extrabold uppercase tracking-wide text-navy/40">
                            {all.length > 1 ? `Rider ${index + 1}` : "Rider"}
                          </p>
                          <div className="mt-1 space-y-0.5">
                            <Field label="Name" value={rider.name} />
                            <Field label="Phone" value={rider.phone} />
                            <Field label="Company" value={rider.company} />
                            <Field
                              label="Vehicle"
                              value={rider.vehicleDescription}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              <p className="mt-3 text-[11px] font-semibold text-navy/50">
                {note.sourceDocumentLabel}: {note.sourceDocumentNumber ?? "—"}
              </p>

              {notice && (
                <p className="mt-3 rounded border border-green/30 bg-green/10 px-3 py-2 text-xs font-bold text-green">
                  {notice}
                </p>
              )}
              {actionError && (
                <p className="mt-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">
                  {actionError}
                </p>
              )}

              {!previewOrderId && (<>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={printing}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {printing ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Printer className="size-3.5" aria-hidden="true" />
                  )}
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPrinterSetupOpen(true)}
                  aria-label="Printer settings"
                  className="grid w-10 flex-none place-items-center rounded-lg border border-navy/15 bg-white text-navy/60"
                >
                  <Settings2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy disabled:opacity-50"
                >
                  {downloading ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Download className="size-3.5" aria-hidden="true" />
                  )}
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-blue py-2.5 text-xs font-bold text-white"
                >
                  <Share2 className="size-3.5" aria-hidden="true" />
                  Share
                </button>
              </div>
              </>)}
            </div>
          )}
        </div>
      </motion.div>
      {printerSetupOpen && (
        // Stops a tap on the sheet's own backdrop from also closing this delivery note underneath.
        <div onClick={(e) => e.stopPropagation()}>
          <PrinterSetupSheet
            onClose={() => setPrinterSetupOpen(false)}
            onSaved={(settings) => {
              setPrinterSetupOpen(false);
              if (note) void printWith(settings, note);
            }}
          />
        </div>
      )}
      {shareOpen && (
        <div onClick={(e) => e.stopPropagation()}>
          <ShareSheet
            entity={entity}
            entityId={saleId}
            documentLabel={`Delivery Note ${note?.deliveryNoteNumber ?? ""}`.trim()}
            onClose={() => setShareOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
