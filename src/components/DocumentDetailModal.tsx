"use client";


import { DualText } from "@/components/DualText";
import { invoiceNotesLabel } from "@/lib/custom-profiles";
import { presentDocumentPrices } from "@/lib/document-prices";
import { paymentDeadline } from "@/lib/payment-deadline";
import { usePaymentDay } from "@/lib/use-payment-day";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Ban, Download, Loader2, Package, Printer, Settings2, Share2, Trash2, Undo2, X } from "lucide-react";
import { api, ApiError, getShareDownloadUrl } from "@/lib/api";
import { useOrderApprovals } from "@/lib/order-approvals";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { groupItemsBySections } from "@/lib/document-sections";
import { formatCents } from "@/lib/money";
import { WITHHOLDING_VAT_METHOD_NAME } from "@/lib/withholding-vat";
import { taxBreakdownLabel } from "@/lib/tax";
import type { InvoiceStockSource, MobileCustomer, MpesaVerifications, PaymentMethodOption, QuotationStatusValue, QuotationStockCheckItem, SharedDocument } from "@/lib/types";
import { CheckboxField } from "./CheckboxField";
import { MpesaSaleCodeActions, MpesaVerifyControl, mpesaCodeKey, mpesaVerificationActive, mpesaVerificationStrict, useMpesaVerificationState } from "./mpesa/MpesaVerification";
import { canPrintReceipts, getPrinterSettings, printDocument, printerErrorMessage, type PrinterSettings } from "@/lib/printer";
import { DeliveryNoteModal } from "./DeliveryNoteModal";
import { PrinterSetupSheet } from "./PrinterSetupSheet";
import { ShareSheet } from "./ShareSheet";
import { CreditNotesSection } from "./CreditNotesSection";
import { RequestReturnModal } from "./RequestReturnModal";
import { CheckoutCustomerPickerModal } from "./tabs/CheckoutCustomerPickerModal";

const KIND_LABEL: Record<SharedDocument["documentKind"], string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  quotation: "Quotation",
};

const STATUS_TONE: Record<string, string> = {
  paid: "border-green text-green",
  overdue: "border-red text-red",
  partially_paid: "border-gold text-gold-text",
  unpaid: "border-blue text-blue",
  cancelled: "border-navy/30 text-navy/50",
  draft: "border-navy/30 text-navy/50",
  sent: "border-gold text-gold-text",
  accepted: "border-green text-green",
  rejected: "border-red text-red",
  expired: "border-red text-red",
  converted: "border-green text-green",
};

function formatStatus(status: string): string {
  return status.replace(/_/g, " ");
}

/** Bottom-sheet document viewer — same shell as PayslipModal, extended with Download and Share since
 * those weren't needed there. Shared by both the Sales and Invoices tabs (a Sale row IS an invoice
 * once invoiceNumber is set — same table, same `/mobile/sales/:id` endpoint, same shape) rather than
 * two near-identical components. Fetches the full document itself (the list only ever has summary
 * fields) via the SAME view-model SERVER's Share feature and DESKTOP's own downloaded PDF both
 * render from (buildSharedDocument, reused directly — see mobile-sales-service.ts), so the numbers
 * shown here can never drift from what Download produces.
 *
 * Download and Share both mint a fresh share-link token (mobile-auth-gated version of the same
 * createShareLink DESKTOP's ShareModal calls) and then:
 *  - Download hits SERVER's existing /share/:token/download directly — a real PDF via
 *    Content-Disposition: attachment, so it's a file save, not a page navigation. Byte-identical to
 *    what DESKTOP itself would generate, since it's the literal same generator.
 *  - Share uses the mobile Web Share API (the native OS share sheet) rather than rebuilding
 *    DESKTOP's phone-number-entry form — that's the idiomatic mobile pattern, and neither action
 *    ever navigates the page to a different origin, which matters for a PWA (see this app's own
 *    design notes on why the Owner App doesn't redirect to the SHARE app for viewing).
 *
 * `kind` picks the fetch endpoint and the share entity — a Quotation is its own table (unlike an
 * Invoice, which is just a Sale row), so it can't reuse GET /mobile/sales/:id. The rendered
 * SharedDocument shape is identical either way, so only the fetch/share plumbing branches.
 */
export function DocumentDetailModal({
  saleId,
  kind = "sale",
  onClose,
  onChanged,
  onEdit,
  canApprove = false,
  canManageDelivery = false,
  allowMainStoreStock = false,
  autoPrint = false,
}: {
  saleId: string;
  kind?: "sale" | "quotation";
  onClose: () => void;
  /** Fired after any mutating action below (payment recorded, status changed, converted, cancelled,
   * deleted) — lets the parent tab refresh its own list (balances/statuses shown there would
   * otherwise go stale until the next natural reload). */
  onChanged?: () => void;
  /** Present only when the parent tab can open its own InvoiceFormModal/QuotationFormModal in edit
   * mode — this modal doesn't own branchId/currency/tenantTaxConfig itself, so editing is delegated
   * back up rather than duplicating that plumbing here. Omitted entirely (no Edit button shown) for
   * a context that can't edit, e.g. read-only surfaces. */
  onEdit?: () => void;
  /** Whether the signed-in employee has approvals.approve — the same permission DESKTOP's own
   * cancelInvoiceDirect requires. True shows the existing self-approved "Cancel Invoice" flow; false
   * shows "Request Cancellation" instead (asks a reason, sits pending until someone with this
   * permission decides it from the Approvals tab). */
  canApprove?: boolean;
  /** sales:edit — gates the "Mark as Delivered" button inside DeliveryNoteModal, mirroring DESKTOP's
   * own single permission gate for a delivery regardless of sale/quotation ownership. */
  canManageDelivery?: boolean;
  /** Admin "Invoice stock from Main Store" toggle — Convert to Invoice then offers Stock From. */
  allowMainStoreStock?: boolean;
  /** Set by Checkout for a sale it just completed — prints once as soon as the document loads, if
   * this phone has a receipt printer set up with "print every sale" on. */
  autoPrint?: boolean;
}) {
  usePaymentDay();
  // Customer Order Requests: someone who must place a request can't Convert to Invoice.
  const { directInvoicing, enabled: orderApprovals, profiles, recordsPayments } = useOrderApprovals();
  const [doc, setDoc] = useState<SharedDocument | null>(null);
  // A withholding customer's invoice with no withholding VAT taken yet (lib/withholding-vat.ts).
  const takesWithholding = doc?.withholding?.suggestedCents != null;
  // Custom profile feature "plainOrderDocuments": every invoice and quotation is plain, never offered.
  const plainOrderDocument = hasProfileFeature(profiles, "plainOrderDocuments");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printerSetupOpen, setPrinterSetupOpen] = useState(false);
  const autoPrintedRef = useRef(false);
  const [downloading, setDownloading] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[] | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  // Record Payment asks once more before saving: the amount starts at the full balance, and a payment
  // can only be undone by cancelling the whole invoice.
  const [confirmPayment, setConfirmPayment] = useState(false);
  const [convertSaleOpen, setConvertSaleOpen] = useState(false);
  const [convertInvoiceOpen, setConvertInvoiceOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [requestCancelOpen, setRequestCancelOpen] = useState(false);
  const [requestCancelReason, setRequestCancelReason] = useState("");
  const [requestCancelNotes, setRequestCancelNotes] = useState("");
  const [requestCancelSent, setRequestCancelSent] = useState(false);
  const [requestReturnOpen, setRequestReturnOpen] = useState(false);
  const [requestReturnSent, setRequestReturnSent] = useState(false);
  const [creditNotesKey, setCreditNotesKey] = useState(0);
  const [creditNoteCount, setCreditNoteCount] = useState(0);
  /** null = closed; otherwise the reason being typed for a void. */
  const [voidReason, setVoidReason] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [deliveryNoteOpen, setDeliveryNoteOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [stockCheck, setStockCheck] = useState<QuotationStockCheckItem[] | null>(null);
  /** Convert to Invoice's per-line stock source, keyed by productId. */
  const [convertLineSources, setConvertLineSources] = useState<Record<string, InvoiceStockSource>>({});

  // Convert to Invoice with the Main Store toggle on needs the line list (with both availabilities)
  // to offer a per-line source — fetch it as the sheet opens if Check Stock hasn't been run yet.
  useEffect(() => {
    if (!convertInvoiceOpen || !allowMainStoreStock || stockCheck) return;
    void api
      .checkQuotationStock(saleId)
      .then(setStockCheck)
      .catch(() => undefined);
  }, [convertInvoiceOpen, allowMainStoreStock, stockCheck, saleId]);

  const [paymentAmount, setPaymentAmount] = useState("");
  // Withholding VAT the customer keeps with this payment (pre-filled 2% for a withholding customer).
  const [withheldVat, setWithheldVat] = useState("");
  const [withholdingCertificate, setWithholdingCertificate] = useState("");
  const [certificateDraft, setCertificateDraft] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  const [convertPaymentMethodId, setConvertPaymentMethodId] = useState("");
  const [convertAmountReceived, setConvertAmountReceived] = useState("");
  const [convertReference, setConvertReference] = useState("");
  /** Walk-in quotation -> invoice: the customer to bill, chosen in the convert sheet (SERVER's
   * convertQuotationToInvoice takes it as customerId — an invoice always needs someone to bill). */
  const [billCustomers, setBillCustomers] = useState<MobileCustomer[] | null>(null);
  const [billCustomerId, setBillCustomerId] = useState<string | null>(null);
  const [billPickerOpen, setBillPickerOpen] = useState(false);
  const [convertDueDate, setConvertDueDate] = useState("");
  const mpesaVerification = useMpesaVerificationState(doc?.locationId);
  /** Codes verified in the Record Payment / Convert forms, reserved under this key until they're used. */
  const [formVerifications, setFormVerifications] = useState<MpesaVerifications>({});
  const [mpesaClaimKey] = useState(() => `claim_${crypto.randomUUID()}`);

  /** True (and says so) when strict needs a verified code this form doesn't have. */
  function mpesaStrictUnmet(methodCode: string | null | undefined, reference: string): boolean {
    if (methodCode !== "MPESA" || !mpesaVerificationStrict(mpesaVerification)) return false;
    if (formVerifications[mpesaCodeKey(reference)]?.status === "verified") return false;
    setActionError("This storefront requires a verified M-Pesa payment. Verify the code first.");
    return true;
  }

  function renderMpesaVerify(methodCode: string | null | undefined, amountCents: number | null, code: string, onUseCode: (code: string) => void) {
    if (methodCode !== "MPESA" || !doc?.locationId || !mpesaVerification || !mpesaVerificationActive(mpesaVerification)) return null;
    return (
      <MpesaVerifyControl
        locationId={doc.locationId}
        state={mpesaVerification}
        amountCents={amountCents}
        code={code}
        claimKey={mpesaClaimKey}
        verifications={formVerifications}
        currency={doc.currency}
        onUseCode={onUseCode}
        onVerified={(verifiedCode, record) => setFormVerifications((prev) => ({ ...prev, [mpesaCodeKey(verifiedCode)]: record }))}
      />
    );
  }

  function reload(): void {
    const fetchDoc = kind === "quotation" ? api.getQuotation(saleId) : api.getSale(saleId);
    fetchDoc.then(setDoc).catch(() => undefined);
  }

  useEffect(() => {
    let cancelled = false;
    const fetchDoc = kind === "quotation" ? api.getQuotation(saleId) : api.getSale(saleId);
    fetchDoc
      .then((result) => {
        if (!cancelled) setDoc(presentDocumentPrices(result));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Could not load this document.");
      });
    return () => {
      cancelled = true;
    };
  }, [saleId, kind]);

  async function printWith(settings: PrinterSettings, document: SharedDocument): Promise<void> {
    setPrinting(true);
    setActionError(null);
    try {
      await printDocument(document, settings);
      setNotice("Sent to the printer.");
    } catch (err) {
      setActionError(printerErrorMessage(err));
    } finally {
      setPrinting(false);
    }
  }

  /** First time on this phone: pick the printer, then print. */
  function handlePrint(): void {
    const settings = getPrinterSettings();
    if (!settings || !doc) {
      setPrinterSetupOpen(true);
      return;
    }
    void printWith(settings, doc);
  }

  // Auto-print a just-completed sale once, when its document arrives (deferred a tick so the printing
  // state isn't set inside the effect body itself).
  useEffect(() => {
    if (!autoPrint || !doc || autoPrintedRef.current || !canPrintReceipts()) return;
    const settings = getPrinterSettings();
    if (!settings?.autoPrint) return;
    autoPrintedRef.current = true;
    const timer = window.setTimeout(() => void printWith(settings, doc), 0);
    return () => window.clearTimeout(timer);
  }, [autoPrint, doc]);

  /** Void straight away when the viewer can approve (stock back now), otherwise request it. */
  async function handleVoid(): Promise<void> {
    if (!voidReason?.trim()) {
      setActionError("Enter a reason for the void.");
      return;
    }
    setVoiding(true);
    setActionError(null);
    try {
      const result = await api.requestSaleVoid(saleId, { reason: voidReason.trim(), approveNow: canApprove });
      setVoidReason(null);
      setNotice(result.status === "approved" ? "Sale voided — the items are back in stock." : "Void requested — awaiting approval.");
      reload();
      onChanged?.();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not void this sale.");
    } finally {
      setVoiding(false);
    }
  }

  function ensurePaymentMethods(): void {
    if (paymentMethods) return;
    api.listPaymentMethods().then(setPaymentMethods).catch(() => undefined);
  }

  async function runAction(name: string, action: () => Promise<unknown>): Promise<void> {
    setBusyAction(name);
    setActionError(null);
    try {
      await action();
      onChanged?.();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That action failed — check your connection and try again.");
    } finally {
      setBusyAction(null);
    }
  }

  function handleCodeVerified(): void {
    reload();
    onChanged?.();
  }

  async function handleRecordPayment(): Promise<void> {
    if (!paymentMethodId || !paymentAmount.trim()) {
      setActionError("Choose a payment method and amount.");
      return;
    }
    if (mpesaStrictUnmet(paymentMethods?.find((m) => m.id === paymentMethodId)?.code, paymentReference)) return;
    if (!confirmPayment) {
      setActionError(null);
      setConfirmPayment(true);
      return;
    }
    await runAction("payment", async () => {
      const withheldVatCents = takesWithholding && withheldVat.trim() ? Math.round(Number(withheldVat) * 100) : 0;
      await api.recordInvoicePayment(saleId, {
        paymentMethodId,
        amountCents: Math.round(Number(paymentAmount) * 100),
        reference: paymentReference.trim() || undefined,
        mpesaClaimKey,
        ...(withheldVatCents > 0 ? { withheldVatCents, withholdingCertificate: withholdingCertificate.trim() || undefined } : {}),
      });
      setPaymentModalOpen(false);
      setPaymentAmount("");
      setWithheldVat("");
      setWithholdingCertificate("");
      setPaymentReference("");
      setFormVerifications({});
      reload();
    });
  }

  async function handleSaveCertificate(): Promise<void> {
    if (!certificateDraft.trim()) return;
    await runAction("certificate", async () => {
      await api.setWithholdingCertificate(saleId, certificateDraft.trim());
      setCertificateDraft("");
      reload();
    });
  }

  async function handleCancel(): Promise<void> {
    await runAction("cancel", async () => {
      await api.cancelInvoice(saleId);
      setConfirmCancel(false);
      reload();
    });
  }

  async function handleRequestCancel(): Promise<void> {
    if (!requestCancelReason.trim()) {
      setActionError("A reason is required.");
      return;
    }
    await runAction("requestCancel", async () => {
      await api.requestInvoiceCancellation(saleId, { reason: requestCancelReason.trim(), notes: requestCancelNotes.trim() || undefined });
      setRequestCancelOpen(false);
      setRequestCancelSent(true);
    });
  }

  async function handleSetStatus(status: QuotationStatusValue): Promise<void> {
    await runAction(`status:${status}`, async () => {
      await api.setQuotationStatus(saleId, status);
      reload();
    });
  }

  async function handleCheckStock(): Promise<void> {
    await runAction("stockCheck", async () => {
      const result = await api.checkQuotationStock(saleId);
      setStockCheck(result);
    });
  }

  // A sale is always paid in full (part-payment is an invoice's deposit). The only amount asked is the
  // CASH handed over, so the change can be worked out — SERVER rejects anything below the total.
  const convertMethod = paymentMethods?.find((m) => m.id === convertPaymentMethodId) ?? null;
  const convertIsCash = convertMethod?.code === "CASH";
  const convertCashCents = convertIsCash && convertAmountReceived.trim() ? Math.round(Number(convertAmountReceived) * 100) : null;

  async function handleConvertToSale(): Promise<void> {
    if (!convertPaymentMethodId || !convertMethod) {
      setActionError("Choose a payment method.");
      return;
    }
    if (convertMethod.requiresReference && !convertReference.trim()) {
      setActionError(`Enter the ${convertMethod.name} reference.`);
      return;
    }
    if (mpesaStrictUnmet(convertMethod.code, convertReference)) return;
    if (doc && convertCashCents !== null && convertCashCents < doc.grandTotalCents) {
      setActionError("Cash received can't be less than the total — a sale is paid in full.");
      return;
    }
    await runAction("convertSale", async () => {
      const result = await api.convertQuotationToSale(saleId, {
        paymentMethodId: convertPaymentMethodId,
        paymentReference: convertMethod.requiresReference ? convertReference.trim() : undefined,
        amountReceivedCents: convertCashCents,
        mpesaClaimKey,
      });
      setConvertSaleOpen(false);
      setNotice("Converted to a completed sale — find it in your Sales list.");
      void result;
    });
  }

  async function handleConvertToInvoice(): Promise<void> {
    if (!convertDueDate) {
      setActionError("Choose a due date.");
      return;
    }
    if (!doc?.customerName && !billCustomerId) {
      setActionError("Choose the customer to bill.");
      return;
    }
    await runAction("convertInvoice", async () => {
      const result = await api.convertQuotationToInvoice(saleId, {
        dueDate: convertDueDate,
        customerId: doc?.customerName ? undefined : (billCustomerId ?? undefined),
        stockSources: allowMainStoreStock
          ? Object.entries(convertLineSources).map(([productId, stockSource]) => ({ productId, stockSource }))
          : undefined,
      });
      setConvertInvoiceOpen(false);
      setNotice("Converted to an invoice — find it in your Invoices list.");
      void result;
    });
  }

  async function handleDelete(): Promise<void> {
    await runAction("delete", async () => {
      await api.deleteQuotation(saleId);
      onClose();
    });
  }

  async function handleDownload(): Promise<void> {
    setDownloading(true);
    setActionError(null);
    setNotice(null);
    try {
      const link = await api.createShareLink(kind, saleId, true);
      const token = link.url.split("/").pop() as string;
      const anchor = document.createElement("a");
      anchor.href = getShareDownloadUrl(token);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setNotice("Downloading — check your device's Downloads.");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't prepare the download.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleToggleTaxBreakdown(next: boolean): Promise<void> {
    await runAction("toggleTax", async () => {
      await api.setIncludeTaxBreakdown(kind, saleId, next);
      reload();
    });
  }

  async function handleToggleBusinessInfo(next: boolean): Promise<void> {
    await runAction("toggleBusinessInfo", async () => {
      await api.setIncludeBusinessInfo(kind, saleId, next);
      reload();
    });
  }

  const documentLabel = doc ? `${KIND_LABEL[doc.documentKind]} ${doc.documentNumber ?? ""}`.trim() : "Document";
  const money = (cents: number | null) => (doc && cents !== null ? formatCents(cents, doc.currency) : "-");
  const statusValue = doc?.quotationStatus ?? doc?.paymentStatus ?? null;
  const deadline = doc?.documentKind === "invoice" && statusValue && !["paid","cancelled"].includes(statusValue) ? paymentDeadline(doc.dueDate) : null;
  const statusTone = deadline ? deadline.overdue ? "border-red bg-red text-white" : "border-blue bg-blue text-white" : statusValue ? (STATUS_TONE[statusValue] ?? "border-navy/30 text-navy/50") : null;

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
            <div className="flex items-center gap-2">
              <p className="font-display text-lg text-navy">{documentLabel}</p>
              {statusValue && statusTone && (
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${statusTone}`}>
                  {deadline?.label ?? formatStatus(statusValue)}
                </span>
              )}
            </div>
            {doc && <p className="text-xs text-navy/50">{new Date(doc.dateLabel).toLocaleString()}</p>}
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

        {doc && (doc.hasDeliveryNote || doc.documentKind === "receipt") && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {doc.hasDeliveryNote && (
              <span
                className={`inline-flex items-center rounded-full border border-dashed px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${
                  doc.deliveryIsDelivered ? "border-green text-green" : "border-gold text-gold-text"
                }`}
              >
                {doc.deliveryIsDelivered ? "Delivered" : "Pending Delivery"}
              </span>
            )}
            {doc.documentKind === "receipt" && (
              <>
                {doc.approvedVoid && (
                  <span className="inline-flex items-center rounded-full border border-dashed border-red px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-red uppercase">
                    Voided
                  </span>
                )}
                {doc.approvedReturn && (
                  <span className="inline-flex items-center rounded-full border border-dashed border-gold px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-gold-text uppercase">
                    Returned
                  </span>
                )}
                {(doc.pendingVoid || doc.pendingReturn) && (
                  <span className="inline-flex items-center rounded-full border border-dashed border-blue px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-blue uppercase">
                    Pending Approval
                  </span>
                )}
                {doc.rejectedVoid && (
                  <span className="inline-flex items-center rounded-full border border-dashed border-navy/30 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-navy/50 uppercase">
                    Void Rejected
                  </span>
                )}
                {doc.rejectedReturn && (
                  <span className="inline-flex items-center rounded-full border border-dashed border-navy/30 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-navy/50 uppercase">
                    Return Rejected
                  </span>
                )}
              </>
            )}
          </div>
        )}

        {loadError && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{loadError}</p>}
        {!doc && !loadError && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}

        {doc && (
          <>
            <div className="rounded-lg border border-dashed border-navy/15 bg-cream-dark/40 p-4 text-sm">
              <div className="text-center">
                <p className="font-bold text-navy">{doc.businessName}</p>
                {doc.physicalAddress && <p className="text-xs text-navy/50">{doc.physicalAddress}</p>}
                {doc.primaryPhone && <p className="text-xs text-navy/50">{doc.primaryPhone}</p>}
                {doc.receiptHeader && <p className="mt-1 text-xs text-navy/50">{doc.receiptHeader}</p>}
              </div>

              <div className="my-3 border-t border-dashed border-navy/15" />
              <div className="space-y-0.5 text-xs text-navy/70">
                {doc.includeBusinessInfo && (
                  <Row label="Served by" value={doc.branchName ? `${doc.employeeName} · ${doc.branchName}` : doc.employeeName} />
                )}
                {doc.customerName && <Row label="Customer" value={doc.customerName} />}
                {doc.dueDate && <Row label="Due" value={new Date(doc.dueDate).toLocaleDateString()} />}
                {doc.validUntil && <Row label="Valid until" value={new Date(doc.validUntil).toLocaleDateString()} />}
              </div>

              <div className="my-3 border-t border-dashed border-navy/15" />
              <div className="space-y-3">
                {groupItemsBySections(doc.items).map((group) => (
                  <div key={group.label ?? "__ungrouped"}>
                    {group.label && (
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-navy/50">{group.label}</p>
                    )}
                    <div className="space-y-2">
                      {group.items.map((item, index) => (
                        <div key={index} className="flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-navy">{item.name}</p>
                            <p className="text-navy/40">
                              {item.quantity} x {money(item.unitPriceCents)}{item.discountAmountCents > 0 && ` - ${money(item.discountAmountCents)} discount`}
                            </p>
                          </div>
                          <p className="flex-none font-bold text-navy">{money(item.lineTotalCents)}</p>
                        </div>
                      ))}
                    </div>
                    {group.label && (
                      <div className="mt-1 flex justify-between text-xs font-bold text-navy">
                        <span>{group.label} Subtotal</span>
                        <span>{money(group.subtotalCents)}</span>
                      </div>
                    )}
                  </div>
                ))}
                {doc.extraLines.map((item, index) => (
                  <div key={`extra-${index}`} className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-navy">{item.name}</p>
                      <p className="text-navy/40">
                        {item.quantity} x {money(item.unitPriceCents)}
                      </p>
                    </div>
                    <p className="flex-none font-bold text-navy">{money(item.lineTotalCents)}</p>
                  </div>
                ))}
              </div>

              <div className="my-3 border-t border-dashed border-navy/15" />
              <div className="space-y-1 text-xs">
                <Row label="Subtotal" value={money(doc.subtotalCents)} />
                {doc.discountAmountCents > 0 && <Row label="Discount" value={`-${money(doc.discountAmountCents)}`} />}
                {doc.includeTaxBreakdown && doc.addedTaxCents > 0 && <Row label="Total Tax" value={money(doc.addedTaxCents)} />}
                <Row label="Total" value={money(doc.grandTotalCents)} strong />
                {doc.creditedCents ? <Row label="Credit Notes" value={`-${money(doc.creditedCents)}`} /> : null}
                {doc.balanceDueCents !== null && doc.balanceDueCents > 0 && (
                  <Row label="Balance Due" value={money(doc.balanceDueCents)} strong className="text-red" />
                )}
              </div>

              {doc.includeTaxBreakdown && doc.taxBreakdown.length > 0 && (
                <>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-navy/50">Tax Breakdown</p>
                  <div className="space-y-1 text-xs">
                    {doc.taxBreakdown.map((entry) => (
                      <div key={`${entry.taxType}:${entry.pricingMode ?? ""}`} className="flex justify-between gap-2">
                        <span className="font-bold text-navy">
                          {taxBreakdownLabel(entry.taxType, doc.vatRatePercent, entry.pricingMode)}
                        </span>
                        <span className="text-navy/70">
                          Net {money(entry.netCents)} / Tax {money(entry.taxCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {doc.documentKind === "invoice" && doc.payments.length > 0 && (
                <>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-navy/50">Payment History</p>
                  <div className="space-y-1.5">
                    {doc.payments.map((payment, index) => (
                      <div key={index} className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-navy">
                            {payment.paymentMethodName}
                            {payment.reference ? ` · ${payment.reference}` : ""}
                          </p>
                          <p className="text-[10px] text-navy/50">
                            {new Date(payment.receivedAt).toLocaleString()} · {payment.receivedByName}
                          </p>
                          {payment.reference && payment.paymentMethodName !== WITHHOLDING_VAT_METHOD_NAME && (
                            <MpesaSaleCodeActions saleId={saleId} code={payment.reference} verifications={doc.mpesaVerifications} canReplace={canApprove} onChanged={handleCodeVerified} />
                          )}
                          {payment.paymentMethodName === WITHHOLDING_VAT_METHOD_NAME && (
                            <p className="text-[10px] font-semibold text-gold-text">Kept by the customer for KRA, not cash received{payment.reference ? "" : " · certificate not added yet"}</p>
                          )}
                        </div>
                        <p className="flex-none text-xs font-bold text-green">{money(payment.amountCents)}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {doc.withholding && doc.withholding.takenCents > 0 && !doc.withholding.certificate && recordsPayments && (
                <div className="mt-2 flex gap-1.5">
                  <input
                    value={certificateDraft}
                    onChange={(e) => setCertificateDraft(e.target.value)}
                    placeholder="KRA withholding certificate no."
                    className="h-9 min-w-0 flex-1 rounded-lg border border-navy/15 px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveCertificate()}
                    disabled={!certificateDraft.trim() || busyAction === "certificate"}
                    className="rounded-lg bg-navy px-3 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              )}

              {(doc.paymentMethodName || doc.paymentReference) && (
                <>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <div className="space-y-0.5 text-xs text-navy/70">
                    {doc.paymentMethodName && <Row label="Payment" value={doc.paymentMethodName} />}
                    {doc.paymentReference && <Row label="Ref" value={doc.paymentReference} />}
                    {doc.documentKind === "receipt" &&
                      Object.keys(doc.mpesaVerifications ?? {}).map((code, _index, codes) => (
                        <MpesaSaleCodeActions
                          key={code}
                          saleId={saleId}
                          code={code}
                          verifications={doc.mpesaVerifications}
                          canReplace={canApprove}
                          showCode={codes.length > 1}
                          onChanged={handleCodeVerified}
                        />
                      ))}
                  </div>
                </>
              )}

              {doc.notes && (
                <>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-navy/50">{kind === "sale" ? invoiceNotesLabel(profiles) : "Notes"}</p>
                  <p className="whitespace-pre-line text-xs text-navy">{doc.notes}</p>
                </>
              )}

              {doc.notesSections.map((section, index) => (
                <div key={index}>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-navy/50">{section.title}</p>
                  <p className="whitespace-pre-line text-xs text-navy">{section.body}</p>
                </div>
              ))}

              {doc.receiptFooter && (
                <>
                  <div className="my-3 border-t border-dashed border-navy/15" />
                  <p className="text-center text-xs text-navy/50">{doc.receiptFooter}</p>
                </>
              )}
            </div>

            {doc && !plainOrderDocument && (
              <CheckboxField
                label="Include tax information"
                description="Shows the Tax Breakdown section on this document's print, download, and share"
                checked={doc.includeTaxBreakdown}
                onChange={(checked) => void handleToggleTaxBreakdown(checked)}
              />
            )}

            {doc && !plainOrderDocument && (
              <CheckboxField
                label="Include storefront information"
                description="Shows the shop name, logo, address, contacts and header/footer text. Turn off for a fully anonymous document."
                checked={doc.includeBusinessInfo}
                onChange={(checked) => void handleToggleBusinessInfo(checked)}
              />
            )}

            {actionError && (
              <p className="mt-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{actionError}</p>
            )}
            {notice && <p className="mt-3 text-center text-xs text-navy/50">{notice}</p>}

            {canPrintReceipts() && (
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={printing}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue py-3 text-xs font-bold text-white disabled:opacity-50"
                >
                  {printing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Printer className="size-4" aria-hidden="true" />}
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPrinterSetupOpen(true)}
                  aria-label="Printer settings"
                  className="grid w-11 flex-none place-items-center rounded-lg border border-navy/20 bg-white text-navy/60"
                >
                  <Settings2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className={`${canPrintReceipts() ? "mt-2" : "mt-4"} grid grid-cols-2 gap-2`}>
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="flex items-center justify-center gap-2 rounded-lg border border-navy/20 bg-white py-3 text-xs font-bold text-navy disabled:opacity-50"
              >
                {downloading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                Download
              </button>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="flex items-center justify-center gap-2 rounded-lg bg-navy py-3 text-xs font-bold text-white"
              >
                <Share2 className="size-4" aria-hidden="true" />
                Share
              </button>
            </div>

            {doc.hasDeliveryNote && (
              <button
                type="button"
                onClick={() => setDeliveryNoteOpen(true)}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy"
              >
                <Package className="size-3.5" aria-hidden="true" />
                View Delivery Note
              </button>
            )}

            {kind === "sale" && <CreditNotesSection saleId={saleId} currency={doc.currency} refreshKey={creditNotesKey} onLoaded={setCreditNoteCount} />}

            {doc.documentKind === "invoice" && doc.paymentStatus !== "cancelled" && (
              <div className="mt-3 space-y-2 border-t border-dashed border-navy/15 pt-3">
                <button
                  type="button"
                  onClick={() => setRequestReturnOpen(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red"
                >
                  <Undo2 className="size-3.5" aria-hidden="true" />
                  {canApprove ? "Issue Credit Note" : "Request Credit Note"}
                </button>
                {recordsPayments && doc.balanceDueCents !== null && doc.balanceDueCents > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      ensurePaymentMethods();
                      // A withholding customer pays the balance less the 2% they keep (lib/withholding-vat.ts).
                      const withheld = doc.withholding?.suggestedCents ?? 0;
                      setWithheldVat(withheld > 0 ? (withheld / 100).toFixed(2) : "");
                      setWithholdingCertificate("");
                      setPaymentAmount((((doc.balanceDueCents as number) - withheld) / 100).toFixed(2));
                      setActionError(null);
                      setConfirmPayment(false);
                      setPaymentModalOpen(true);
                    }}
                    className="w-full rounded-lg border border-blue/30 bg-blue/5 py-2.5 text-xs font-bold text-blue"
                  >
                    Record Payment
                  </button>
                )}
                {onEdit && doc.payments.length === 0 && creditNoteCount === 0 && (
                  <button
                    type="button"
                    onClick={onEdit}
                    className="w-full rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy"
                  >
                    Edit Invoice
                  </button>
                )}
                <div className="grid gap-2">
                  {canApprove ? (
                    !confirmCancel ? (
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(true)}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        Cancel Invoice
                      </button>
                    ) : (
                      <div className="col-span-2 flex gap-2">
                        <button type="button" onClick={() => setConfirmCancel(false)} className="flex-1 rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy">
                          Never mind
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCancel()}
                          disabled={busyAction === "cancel"}
                          className="flex-1 rounded-lg bg-red py-2.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {busyAction === "cancel" ? "Cancelling…" : "Confirm Cancel"}
                        </button>
                      </div>
                    )
                  ) : requestCancelSent ? (
                    <p className="col-span-2 text-center text-[11px] font-semibold text-navy/50">Cancellation requested — awaiting approval.</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRequestCancelReason("");
                        setRequestCancelNotes("");
                        setActionError(null);
                        setRequestCancelOpen(true);
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Request Cancellation
                    </button>
                  )}
                </div>
              </div>
            )}

            {doc.documentKind === "receipt" && !doc.approvedVoid && (
              <div className="mt-3 space-y-2 border-t border-dashed border-navy/15 pt-3">
                {requestReturnSent && <p className="text-center text-[11px] font-semibold text-navy/50">Return requested — awaiting approval.</p>}
                {voidReason !== null ? (
                  <div className="space-y-2 rounded-lg border border-red/30 bg-red/5 p-3">
                    <input
                      autoFocus
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Why is this sale being voided?"
                      className="w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setVoidReason(null)} className="rounded-lg border border-navy/20 bg-white py-2.5 text-xs font-bold text-navy">
                        Keep Sale
                      </button>
                      <button
                        type="button"
                        disabled={voiding}
                        onClick={() => void handleVoid()}
                        className="flex items-center justify-center gap-1.5 rounded-lg bg-red py-2.5 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {voiding && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                        {canApprove ? "Void Now" : "Send Request"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {!requestReturnSent && (
                      <button
                        type="button"
                        onClick={() => setRequestReturnOpen(true)}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red"
                      >
                        <Undo2 className="size-3.5" aria-hidden="true" />
                        {canApprove ? "Return Items" : "Request Return"}
                      </button>
                    )}
                    {!doc.pendingVoid && (
                      <button
                        type="button"
                        onClick={() => setVoidReason("")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red ${requestReturnSent ? "col-span-2" : ""}`}
                      >
                        <Ban className="size-3.5" aria-hidden="true" />
                        {canApprove ? "Void Sale" : "Request Void"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {doc.documentKind === "quotation" && doc.quotationStatus && (
              <div className="mt-3 space-y-2 border-t border-dashed border-navy/15 pt-3">
                {(doc.quotationStatus === "draft" || doc.quotationStatus === "sent") && (
                  <div className="grid grid-cols-2 gap-2">
                    {doc.quotationStatus === "draft" && (
                      <button
                        type="button"
                        onClick={() => void handleSetStatus("sent")}
                        disabled={busyAction === "status:sent"}
                        className="rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy disabled:opacity-50"
                      >
                        Mark Sent
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSetStatus("accepted")}
                      disabled={busyAction === "status:accepted"}
                      className="rounded-lg border border-green/30 bg-green/5 py-2.5 text-xs font-bold text-green disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSetStatus("rejected")}
                      disabled={busyAction === "status:rejected"}
                      className="rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {doc.quotationStatus === "rejected" && (
                  <button
                    type="button"
                    onClick={() => void handleSetStatus("draft")}
                    disabled={busyAction === "status:draft"}
                    className="w-full rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy disabled:opacity-50"
                  >
                    Back to Draft
                  </button>
                )}

                {doc.quotationStatus === "accepted" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCheckStock()}
                      disabled={busyAction === "stockCheck"}
                      className="w-full rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy disabled:opacity-50"
                    >
                      {busyAction === "stockCheck" ? "Checking…" : "Check Stock"}
                    </button>

                    {stockCheck && (
                      <div className="space-y-1 rounded-lg bg-cream-dark/60 p-2.5 text-xs">
                        {stockCheck.length === 0 && <p className="text-navy/50">No stock-tracked items to check.</p>}
                        {stockCheck.map((item) => (
                          <div key={item.productId} className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-navy">{item.productName}</span>
                            <span className={item.sufficient ? "text-green" : "font-bold text-red"}>
                              {item.availableQuantity} / {item.requestedQuantity} available
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {!orderApprovals && (
                      <button
                        type="button"
                        onClick={() => {
                          ensurePaymentMethods();
                          setActionError(null);
                          setConvertSaleOpen(true);
                        }}
                        className="rounded-lg bg-blue py-2.5 text-xs font-bold text-white"
                      >
                        Convert to Sale
                      </button>
                      )}
                      {directInvoicing && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          // A walk-in quotation picks who to bill inside the convert sheet.
                          if (!doc.customerName && !billCustomers) {
                            api
                              .listCustomers()
                              .then(setBillCustomers)
                              .catch(() => setBillCustomers([]));
                          }
                          setConvertInvoiceOpen(true);
                        }}
                        className="rounded-lg border border-blue/30 bg-blue/5 py-2.5 text-xs font-bold text-blue"
                      >
                        Convert to Invoice
                      </button>
                      )}
                    </div>
                  </>
                )}

                {doc.quotationStatus === "draft" && (
                  <>
                    {onEdit && (
                      <button
                        type="button"
                        onClick={onEdit}
                        className="w-full rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy"
                      >
                        Edit Quotation
                      </button>
                    )}
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-white py-2.5 text-xs font-bold text-red"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        Delete Draft
                      </button>
                    ) : (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setConfirmDelete(false)} className="flex-1 rounded-lg border border-navy/15 bg-white py-2.5 text-xs font-bold text-navy">
                          Never mind
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete()}
                          disabled={busyAction === "delete"}
                          className="flex-1 rounded-lg bg-red py-2.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {busyAction === "delete" ? "Deleting…" : "Confirm Delete"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </motion.div>

      {paymentModalOpen && doc && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setPaymentModalOpen(false)}>
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl bg-white p-5 sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-lg text-navy">Record Payment</p>
              <button type="button" onClick={() => setPaymentModalOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full text-navy/40 hover:bg-cream-dark">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2.5">
              <select
                value={paymentMethodId}
                onChange={(e) => {
                  setPaymentMethodId(e.target.value);
                  setConfirmPayment(false);
                }}
                className="h-10 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              >
                <option value="">Select a payment method…</option>
                {(paymentMethods ?? []).map((method) => (
                  <option key={method.id} value={method.id}>
                    {method.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step="0.01"
                value={paymentAmount}
                onChange={(e) => {
                  setPaymentAmount(e.target.value);
                  setConfirmPayment(false);
                }}
                placeholder="Amount"
                className="h-10 w-full rounded-lg border border-navy/15 px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              />
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Reference (if required)"
                className="h-10 w-full rounded-lg border border-navy/15 px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              />
              {renderMpesaVerify(
                paymentMethods?.find((m) => m.id === paymentMethodId)?.code,
                paymentAmount.trim() ? Math.round(Number(paymentAmount) * 100) : null,
                paymentReference,
                setPaymentReference,
              )}
              {takesWithholding && (
                <div className="rounded-lg border border-gold/40 bg-gold/10 p-2.5">
                  <p className="text-[11px] font-bold text-navy">Withholding VAT kept by the customer (2%)</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={withheldVat}
                      onChange={(e) => {
                        // The cash due moves with it, so the two always add up to the balance.
                        const withheld = e.target.value;
                        setWithheldVat(withheld);
                        setPaymentAmount(Math.max(0, ((doc.balanceDueCents ?? 0) - Math.round((Number(withheld) || 0) * 100)) / 100).toFixed(2));
                        setConfirmPayment(false);
                      }}
                      placeholder="Amount"
                      className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                    />
                    <input
                      value={withholdingCertificate}
                      onChange={(e) => setWithholdingCertificate(e.target.value)}
                      placeholder="Certificate no. (later is fine)"
                      className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-navy/60">Settles that much of the invoice; it isn&apos;t cash received. Set it to 0 if they didn&apos;t withhold.</p>
                </div>
              )}
              {actionError && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{actionError}</p>}
              {confirmPayment && (() => {
                const amountCents = Math.round(Number(paymentAmount) * 100);
                const withheldCents = takesWithholding && withheldVat.trim() ? Math.round(Number(withheldVat) * 100) : 0;
                const balanceAfterCents = Math.max(0, (doc.balanceDueCents ?? 0) - amountCents - withheldCents);
                return (
                  <div className="rounded-lg border border-blue/30 bg-blue/5 px-3 py-2.5 text-xs font-semibold text-navy">
                    <p className="font-bold">Record this payment?</p>
                    <p className="mt-1">
                      {money(amountCents)} from {doc.customerName ?? "the customer"} by{" "}
                      {paymentMethods?.find((m) => m.id === paymentMethodId)?.name ?? "the selected method"}.
                    </p>
                    {withheldCents > 0 && <p className="mt-0.5">Plus {money(withheldCents)} withholding VAT kept by the customer.</p>}
                    <p className="mt-0.5">
                      Balance after: {money(balanceAfterCents)}
                      {balanceAfterCents === 0 ? " (fully paid)" : ""}
                    </p>
                  </div>
                );
              })()}
              <div className="flex gap-2">
                {confirmPayment && (
                  <button
                    type="button"
                    onClick={() => setConfirmPayment(false)}
                    className="flex-1 rounded-lg border border-navy/15 bg-white py-3 text-sm font-bold text-navy"
                  >
                    Go Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleRecordPayment()}
                  disabled={busyAction === "payment"}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {busyAction === "payment" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {busyAction === "payment" ? "Recording…" : confirmPayment ? "Yes, Record It" : "Record Payment"}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {requestCancelOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setRequestCancelOpen(false)}>
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl bg-white p-5 sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-lg text-navy">Request Cancellation</p>
              <button type="button" onClick={() => setRequestCancelOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full text-navy/40 hover:bg-cream-dark">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mb-3 text-xs text-navy/50">Nothing changes until someone with approval rights reviews this.</p>
            <div className="space-y-2.5">
              <label className="block">
                <span className="text-[11px] font-semibold text-navy/50">Reason</span>
                <textarea
                  autoFocus
                  value={requestCancelReason}
                  onChange={(e) => setRequestCancelReason(e.target.value)}
                  placeholder="Why should this invoice be cancelled?"
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-navy/15 px-2.5 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-navy/50">Notes (optional)</span>
                <textarea
                  value={requestCancelNotes}
                  onChange={(e) => setRequestCancelNotes(e.target.value)}
                  placeholder="Anything else the approver should know"
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-navy/15 px-2.5 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                />
              </label>
              {actionError && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{actionError}</p>}
              <button
                type="button"
                onClick={() => void handleRequestCancel()}
                disabled={busyAction === "requestCancel"}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-red py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {busyAction === "requestCancel" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {busyAction === "requestCancel" ? "Sending…" : "Send Request"}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {requestReturnOpen && doc && (
        <RequestReturnModal
          saleId={saleId}
          currency={doc.currency}
          approveNow={canApprove}
          creditNote={doc.documentKind === "invoice"}
          onClose={() => setRequestReturnOpen(false)}
          onRequested={() => {
            setRequestReturnOpen(false);
            setCreditNotesKey((key) => key + 1);
            if (doc.documentKind === "invoice") {
              setNotice(canApprove ? "Credit note issued — stock is back and the invoice is updated." : "Credit note sent for approval.");
              reload();
              onChanged?.();
            } else if (canApprove) {
              setNotice("Returned — the items are back in stock.");
              reload();
              onChanged?.();
            } else {
              setRequestReturnSent(true);
            }
          }}
        />
      )}

      {printerSetupOpen && (
        // Stops a tap on the sheet's own backdrop from also closing this document underneath.
        <div onClick={(e) => e.stopPropagation()}>
          <PrinterSetupSheet
            onClose={() => setPrinterSetupOpen(false)}
            onSaved={(settings) => {
              setPrinterSetupOpen(false);
              if (doc) void printWith(settings, doc);
            }}
          />
        </div>
      )}

      {shareOpen && (
        <div onClick={(e) => e.stopPropagation()}>
          <ShareSheet
            entity={kind}
            entityId={saleId}
            documentLabel={documentLabel}
            deliveryEntity={doc?.hasDeliveryNote ? (kind === "quotation" ? "quotation_delivery" : "sale_delivery") : undefined}
            onClose={() => setShareOpen(false)}
          />
        </div>
      )}

      {deliveryNoteOpen && (
        <DeliveryNoteModal
          saleId={saleId}
          kind={kind}
          canManageDelivery={canManageDelivery}
          onClose={() => setDeliveryNoteOpen(false)}
          onDeliveredChange={() => reload()}
        />
      )}

      {convertSaleOpen && doc && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setConvertSaleOpen(false)}>
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl bg-white p-5 sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-lg text-navy">Convert to Sale</p>
              <button type="button" onClick={() => setConvertSaleOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full text-navy/40 hover:bg-cream-dark">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mb-3 flex items-center justify-between rounded-lg bg-cream-dark/60 px-3 py-2.5">
              <span className="text-xs font-bold text-navy/60">Total (paid in full)</span>
              <span className="font-display text-lg text-navy">{money(doc.grandTotalCents)}</span>
            </div>
            <div className="space-y-2.5">
              <select
                value={convertPaymentMethodId}
                onChange={(e) => {
                  setConvertPaymentMethodId(e.target.value);
                  setConvertAmountReceived("");
                  setConvertReference("");
                  setActionError(null);
                }}
                className="h-10 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
              >
                <option value="">Select a payment method…</option>
                {(paymentMethods ?? []).map((method) => (
                  <option key={method.id} value={method.id}>
                    {method.name}
                  </option>
                ))}
              </select>
              {convertMethod?.requiresReference && (
                <input
                  value={convertReference}
                  onChange={(e) => setConvertReference(e.target.value)}
                  placeholder={`${convertMethod.name} reference`}
                  className="h-10 w-full rounded-lg border border-navy/15 px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                />
              )}
              {renderMpesaVerify(convertMethod?.code, doc.grandTotalCents, convertReference, setConvertReference)}
              {convertIsCash && (
                <>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={convertAmountReceived}
                    onChange={(e) => setConvertAmountReceived(e.target.value)}
                    placeholder="Cash received (optional, for change)"
                    className="h-10 w-full rounded-lg border border-navy/15 px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                  />
                  {convertCashCents !== null && convertCashCents >= doc.grandTotalCents && (
                    <p className="text-xs font-bold text-green">Change: {money(convertCashCents - doc.grandTotalCents)}</p>
                  )}
                </>
              )}
              {actionError && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{actionError}</p>}
              <button
                type="button"
                onClick={() => void handleConvertToSale()}
                disabled={busyAction === "convertSale"}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {busyAction === "convertSale" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {busyAction === "convertSale" ? "Converting…" : "Confirm Sale"}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {billPickerOpen && billCustomers && (
        // Above the convert sheet (z-[60]); the picker's own backdrop is z-50.
        <div className="relative z-[70]" onClick={(e) => e.stopPropagation()}>
          <CheckoutCustomerPickerModal
            customers={billCustomers}
            selectedCustomerId={billCustomerId}
            allowWalkIn={false}
            onSelect={(id) => {
              setBillCustomerId(id);
              setBillPickerOpen(false);
            }}
            onCustomerCreated={(customer) => setBillCustomers((prev) => [...(prev ?? []), customer])}
            onClose={() => setBillPickerOpen(false)}
          />
        </div>
      )}

      {convertInvoiceOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={() => setConvertInvoiceOpen(false)}>
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-2xl bg-white p-5 sm:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="font-display text-lg text-navy">Convert to Invoice</p>
              <button type="button" onClick={() => setConvertInvoiceOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-full text-navy/40 hover:bg-cream-dark">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2.5">
              {doc && !doc.customerName && (
                <div className="block">
                  <span className="text-[11px] font-semibold text-navy/50">Bill to</span>
                  <button
                    type="button"
                    onClick={() => setBillPickerOpen(true)}
                    disabled={!billCustomers}
                    className="mt-1 flex h-10 w-full items-center justify-between rounded-lg border border-navy/15 bg-white px-2.5 text-left text-sm font-semibold text-navy disabled:opacity-50"
                  >
                    <span className="truncate">
                      {!billCustomers
                        ? "Loading customers…"
                        : (billCustomers.find((c) => c.id === billCustomerId)?.name ?? "Choose a customer…")}
                    </span>
                  </button>
                  <p className="mt-1 text-[11px] text-navy/50">This quotation was for a walk-in — an invoice needs a customer to bill.</p>
                </div>
              )}
              <label className="block">
                <span className="text-[11px] font-semibold text-navy/50">Due Date</span>
                <input
                  type="date"
                  value={convertDueDate}
                  onChange={(e) => setConvertDueDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
                />
              </label>
              {allowMainStoreStock && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-navy/50">Stock from (per line)</span>
                  {!stockCheck && <p className="text-xs text-navy/50">Loading lines…</p>}
                  {stockCheck?.map((item) => {
                    const source = convertLineSources[item.productId] ?? "storefront";
                    const available = source === "main_store" ? (item.mainStoreAvailableQuantity ?? 0) : item.availableQuantity;
                    return (
                      <div key={item.productId} className="flex items-center justify-between gap-2 rounded-lg bg-cream-dark/60 px-2.5 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-navy">{item.productName}</p>
                          <p className={available >= item.requestedQuantity ? "text-green" : "font-bold text-red"}>
                            {available} / {item.requestedQuantity} available
                          </p>
                        </div>
                        <select
                          value={source}
                          onChange={(e) => setConvertLineSources((prev) => ({ ...prev, [item.productId]: e.target.value as InvoiceStockSource }))}
                          aria-label={`Stock source for ${item.productName}`}
                          className="h-8 flex-none rounded-md border border-navy/15 bg-white px-1.5 text-[11px] font-semibold text-navy focus:border-blue focus:outline-none"
                        >
                          <option value="storefront">Storefront ({item.availableQuantity})</option>
                          <option value="main_store">Main Store ({item.mainStoreAvailableQuantity ?? 0})</option>
                        </select>
                      </div>
                    );
                  })}
                  <p className="text-[11px] text-navy/50">Taken straight from the Main Store — this storefront&apos;s earmarked stock first, then unallocated. No transfer needed.</p>
                </div>
              )}
              {actionError && <p className="rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{actionError}</p>}
              <button
                type="button"
                onClick={() => void handleConvertToInvoice()}
                disabled={busyAction === "convertInvoice"}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {busyAction === "convertInvoice" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {busyAction === "convertInvoice" ? "Converting…" : "Confirm Invoice"}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

export function Row({ label, value, strong, className }: { label: string; value: string; strong?: boolean; className?: string }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${className ?? ""}`}>
      <span className={strong ? "font-bold text-navy" : "text-navy/50"}>{label}</span>
      <span className={strong ? "font-bold text-navy" : "font-semibold text-navy"}>
        <DualText text={value} />
      </span>
    </div>
  );
}
