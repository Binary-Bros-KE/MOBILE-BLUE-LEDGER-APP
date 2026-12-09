"use client";

import { presentLinePrice } from "@/lib/document-prices";

import { useEffect, useState } from "react";
import { useOrderApprovals } from "@/lib/order-approvals";
import { hasProfileFeature, invoiceNotesLabel } from "@/lib/custom-profiles";
import { motion } from "framer-motion";
import { ChevronRight, Eye, Loader2, Wrench, Truck, UserRound, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { buildCartFromEditableItems, computeCartTotals, effectiveUnitPriceCents, lineAmountInSaleUnit, linePriceInSaleUnitCents, linePriceOverrideCents, lineSaleUnitLabel, serviceChargeDraftsToInputs, serviceChargeInputsToDrafts, sumServiceChargeDraftFeeCents } from "@/lib/cart-totals";
import { formatCents, unitCostToTotalCents } from "@/lib/money";
import type { TenantTaxConfig } from "@/lib/tax";
import type {
  CheckoutCartLine,
  InvoiceStockSource,
  MobileCustomer,
  MobileEditableDelivery,
  MobileEditableItem,
  MobileLocation,
  MobileRider,
  MobileSupplier,
  MpesaVerifications,
  OrderPaymentTermsInput,
  OrderRequestDetail,
  PaymentMethodOption,
  ProductListItem,
  ServiceChargeDraft,
  CustomerCreditStanding,
} from "@/lib/types";
import { CheckboxField } from "../CheckboxField";
import { MpesaVerifyControl, mpesaCodeKey, mpesaVerificationActive, mpesaVerificationStrict, useMpesaVerificationState } from "../mpesa/MpesaVerification";
import { ServiceChargesModal } from "../ServiceChargesModal";
import { OrderPreviewSheet, type OrderPreviewData } from "./OrderPreviewSheet";
import { CheckoutCustomerPickerModal } from "../tabs/CheckoutCustomerPickerModal";
import { CheckoutDeliveryModal, emptyDeliveryDraft, emptyLogistics, logisticsInput, realCustomerPhone, type DeliveryDraft } from "../tabs/CheckoutDeliveryModal";
import { CartItemsEditor } from "./CartItemsEditor";

function deliveryDraftFromEditable(d: MobileEditableDelivery, logistics?: Partial<DeliveryDraft["logistics"]> | null, otherRiderIds?: string[]): DeliveryDraft {
  return {
    ...(otherRiderIds && otherRiderIds.length > 0 ? { otherRiderIds } : {}),
    ...(logistics ? { logistics: { ...emptyLogistics, ...logistics } } : {}),
    riderId: d.riderId,
    recipientName: d.recipientName,
    country: d.country,
    town: d.town,
    physicalAddress: d.physicalAddress,
    notes: d.notes,
    fee: d.feeCents > 0 ? (d.feeCents / 100).toFixed(2) : "",
    cost: d.costCents > 0 ? (d.costCents / 100).toFixed(2) : "",
  };
}

/** A stored order request line as the edit form's cart expects it (its unit price was frozen by
 * SERVER when the request was saved). */
function editableFromRequestItem(item: OrderRequestDetail["payload"]["items"][number]): MobileEditableItem {
  return {
    productId: item.productId,
    variantKey: item.variantKey ?? null,
    variantLabel: null,
    sectionLabel: item.sectionLabel ?? null,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents ?? 0,
    unitCode: item.unitCode ?? null,
    discountAmountCents: item.discountAmountCents ?? 0,
    isLocallySourced: item.isLocallySourced ?? false,
    localCostCents: item.localCostCents ?? null,
    localSupplierId: item.localSupplierId ?? null,
  };
}

/** Creates a new Invoice, or edits an existing unpaid one when `editId` is given — a credit sale:
 * goods/services are considered delivered now, payment can follow over time. Mirrors DESKTOP's own
 * Invoice form: a customer is REQUIRED (unlike Checkout/Quotation's walk-in option — an invoice is a
 * credit document, needs someone real to bill), plus a due date. Reuses the exact same cart/
 * customer/delivery building blocks Checkout already established.
 *
 * Edit mode fetches GET /mobile/invoices/:id/edit (raw items — see MobileEditableItem, not the
 * display-only SharedDocument shape) and rebuilds the cart against CURRENT product data
 * (buildCartFromEditableItems) — matching what updateInvoice will actually re-validate against on
 * submit. The initial-payment section is hidden entirely in edit mode: DESKTOP's own updateInvoice
 * never touches payment (an edit is only reachable at all while amountPaidCents is still 0), so
 * there's nothing to collect here. */
export function InvoiceFormModal({
  branchId,
  branchName,
  currency,
  tenantTaxConfig,
  editId,
  defaultIncludeBusinessInfo,
  allowMainStoreStock = false,
  orderRequest,
  onClose,
  onCreated,
}: {
  branchId: string | null;
  branchName: string | null;
  currency: string;
  tenantTaxConfig: TenantTaxConfig;
  editId?: string;
  /** Only used on create — see Location["defaultIncludeBusinessInfo"]'s own doc comment. Edit mode
   * always reads the document's own already-saved includeBusinessInfo instead (see the edit-data
   * fetch below). Null/undefined (no storefront default, or none assigned yet) falls back to true. */
  defaultIncludeBusinessInfo?: boolean | null;
  /** Admin "Invoice stock from Main Store" toggle — shows the Stock From picker. */
  allowMainStoreStock?: boolean;
  /** Customer Order Requests (lib/order-approvals.ts): places a request instead of an invoice, or with
   * `editId` (then a request id) changes a pending one. No payment here, and ONE stock source for the
   * whole order (Store or Main Store), chosen by whoever places it. An approver can also create and
   * approve in one step. */
  orderRequest?: { canApprove: boolean };
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [products, setProducts] = useState<ProductListItem[] | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[] | null>(null);
  const [customers, setCustomers] = useState<MobileCustomer[]>([]);
  const [riders, setRiders] = useState<MobileRider[]>([]);
  const [suppliers, setSuppliers] = useState<MobileSupplier[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prefilled, setPrefilled] = useState(!editId);

  const [cart, setCart] = useState<CheckoutCartLine[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [transactionType, setTransactionType] = useState<"invoice" | "wholesale_sale">("invoice");
  const [dueDate, setDueDate] = useState("");
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [delivery, setDelivery] = useState<DeliveryDraft | null>(null);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [serviceCharges, setServiceCharges] = useState<ServiceChargeDraft[]>([]);
  const [serviceChargesModalOpen, setServiceChargesModalOpen] = useState(false);
  const [includeTaxBreakdown, setIncludeTaxBreakdown] = useState(true);
  const [includeBusinessInfo, setIncludeBusinessInfo] = useState(defaultIncludeBusinessInfo ?? true);

  const [collectInitialPayment, setCollectInitialPayment] = useState(false);
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [initialPaymentAmount, setInitialPaymentAmount] = useState("");
  const [initialPaymentReference, setInitialPaymentReference] = useState("");
  const [mpesaVerifications, setMpesaVerifications] = useState<MpesaVerifications>({});
  const [mpesaClaimKey] = useState(() => `claim_${crypto.randomUUID()}`);

  // Customer Order Requests only. A plain flag for effects (the prop is a new object every render).
  const requestMode = Boolean(orderRequest);
  const businessProfiles = useOrderApprovals().profiles;
  // Custom profile feature "plainOrderDocuments": every invoice (and order) is plain, never offered.
  const plainOrder = hasProfileFeature(businessProfiles, "plainOrderDocuments");
  // Custom profile feature "formDeliveryNote": an order's delivery also takes the Logistic Details,
  // which the storekeeper finds prefilled when dispatching.
  const formNote = requestMode && hasProfileFeature(businessProfiles, "formDeliveryNote");
  // Custom profile feature "multipleRiders": an order's delivery can name more than one rider.
  const multipleRiders = requestMode && hasProfileFeature(businessProfiles, "multipleRiders");
  // Custom profile feature "ridersAtDispatch": riders are picked by whoever dispatches the order.
  const ridersLater = requestMode && hasProfileFeature(businessProfiles, "ridersAtDispatch");
  // Custom profile feature "deliveryCostAtDispatch": the delivery cost is entered at dispatch.
  const costLater = requestMode && hasProfileFeature(businessProfiles, "deliveryCostAtDispatch");
  // Custom profile feature "orderDeliveryRequired": the delivery details are part of every order, so
  // they sit on the form itself instead of behind the delivery button.
  const deliveryOnForm = requestMode && hasProfileFeature(businessProfiles, "orderDeliveryRequired");
  const [stockSource, setStockSource] = useState<InvoiceStockSource>("storefront");
  const [requestId] = useState(() => crypto.randomUUID());
  const [storefronts, setStorefronts] = useState<MobileLocation[] | null>(null);
  const [storefrontId, setStorefrontId] = useState("");
  // A branch-less employee (a travelling salesperson) picks the storefront the order is billed from.
  const locationId = branchId ?? (storefrontId || null);
  const locationName = branchName ?? storefronts?.find((location) => location.id === storefrontId)?.locationName ?? null;
  const mpesaVerification = useMpesaVerificationState(locationId);
  // How a request is paid: Cash before delivery (the full total now) or within N days.
  const [payMode, setPayMode] = useState<"cash_before_delivery" | "pay_later">("cash_before_delivery");
  const [payDays, setPayDays] = useState<number | "custom">(7);
  const [customDays, setCustomDays] = useState("");
  // Editing an order already paid before delivery: its payment is fixed.
  const [paidLocked, setPaidLocked] = useState<{ paymentMethodId: string; methodName: string; reference: string | null; amountCents: number } | null>(null);
  // When the form opened — the "Due …" preview counts from it (SERVER works out the real due date).
  const [openedAt] = useState(() => Date.now());
  const termDays = payDays === "custom" ? Number(customDays) : payDays;
  const termDaysValid = Number.isInteger(termDays) && termDays >= 1 && termDays <= 365;
  // When the goods are planned to reach the customer.
  const [deliveryDate, setDeliveryDate] = useState("");
  // "B/C before delivery": what the chosen customer owes right now (looked up per customer).
  const [owing, setOwing] = useState<{ customerId: string; owesCents: number; credit: CustomerCreditStanding | null } | null>(null);
  // The edited order's total when it was opened: an edit that doesn't raise it passes the credit limit.
  const [originalTotalCents, setOriginalTotalCents] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // "Preview Order": the order on one screen, for a screenshot the customer confirms on WhatsApp.
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    Promise.all([api.listSellableProducts(), api.listPaymentMethods(), api.listCustomers(), api.listRiders(), api.listSuppliers()])
      .then(([productList, methods, customerList, riderList, supplierList]) => {
        setProducts(productList);
        setPaymentMethods(methods);
        setCustomers(customerList);
        setRiders(riderList);
        setSuppliers(supplierList);
        if (!requestMode && methods.length > 0) setPaymentMethodId((current) => current || (methods[0] as PaymentMethodOption).id);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load products or payment methods."));
  }, [requestMode]);

  useEffect(() => {
    if (!requestMode || !customerId) return;
    let cancelled = false;
    api
      .getOrderCustomerBalance(customerId, editId)
      .then((result) => {
        if (!cancelled) setOwing({ customerId, owesCents: result.owesCents, credit: result.credit ?? null });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [requestMode, customerId, editId]);

  // Custom profile "customerPaymentTerms": a customer with default terms is always ordered on them;
  // nobody changes them here (SERVER refuses anything else). An older pay-later order of a cash
  // customer stays as it is on edit (payment can't be taken on an edit).
  const customerTermsDays =
    requestMode && !paidLocked && hasProfileFeature(businessProfiles, "customerPaymentTerms")
      ? (customers.find((c) => c.id === customerId)?.paymentTermsDays ?? null)
      : null;
  const lockedTerms = customerTermsDays !== null && !(editId && customerTermsDays === 0) ? customerTermsDays : null;

  // Applied while rendering (not in an effect), once each time the locked terms change.
  const [appliedTerms, setAppliedTerms] = useState<number | null>(null);
  if (lockedTerms !== appliedTerms) {
    setAppliedTerms(lockedTerms);
    if (lockedTerms === 0) setPayMode("cash_before_delivery");
    else if (lockedTerms !== null) {
      setPayMode("pay_later");
      if ([7, 14, 21, 30].includes(lockedTerms)) setPayDays(lockedTerms);
      else {
        setPayDays("custom");
        setCustomDays(String(lockedTerms));
      }
    }
  }

  useEffect(() => {
    if (!requestMode || branchId) return;
    api
      .listStorefronts()
      .then((list) => {
        setStorefronts(list);
        if (list.length === 1) setStorefrontId((current) => current || (list[0] as MobileLocation).id);
      })
      .catch(() => setStorefronts([]));
  }, [requestMode, branchId]);

  // Editing a pending order request: its stored content, against the CURRENT catalogue.
  useEffect(() => {
    if (!requestMode || !editId || !products) return;
    api
      .getOrderRequest(editId)
      .then((detail) => {
        const p = detail.payload;
        setOriginalTotalCents(detail.totalCents);
        setCustomerId(p.customerId);
        setTransactionType(p.transactionType);
        setDueDate(p.dueDate);
        setDeliveryDate(p.deliveryDate ?? "");
        if (p.paymentTerms.kind === "cash_before_delivery") {
          setPayMode("cash_before_delivery");
          setPaidLocked({
            paymentMethodId: p.paymentTerms.paymentMethodId,
            methodName: p.paymentTerms.paymentMethodName,
            reference: p.paymentTerms.reference,
            amountCents: p.paymentTerms.amountCents,
          });
        } else {
          const days = p.paymentTerms.days;
          setPayMode("pay_later");
          if ([7, 14, 21, 30].includes(days)) setPayDays(days);
          else {
            setPayDays("custom");
            setCustomDays(String(days));
          }
        }
        setInvoiceNotes(p.invoiceNotes ?? "");
        setCart(buildCartFromEditableItems(p.items.map(editableFromRequestItem), products));
        setDelivery(
          p.delivery
            ? deliveryDraftFromEditable({
                riderId: p.delivery.riderId ?? null,
                recipientName: p.delivery.recipientName,
                country: p.delivery.country ?? "",
                town: p.delivery.town ?? "",
                physicalAddress: p.delivery.physicalAddress,
                notes: p.delivery.notes ?? "",
                feeCents: p.delivery.feeCents ?? 0,
                costCents: p.delivery.costCents ?? 0,
              }, p.delivery.logistics, p.delivery.otherRiderIds)
            : null,
        );
        setServiceCharges(serviceChargeInputsToDrafts(p.serviceCharges ?? []));
        setIncludeTaxBreakdown(p.includeTaxBreakdown ?? true);
        setIncludeBusinessInfo(p.includeBusinessInfo ?? true);
        setStockSource(p.stockSource);
        setStorefrontId(detail.locationId);
        setPrefilled(true);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load this order request."));
  }, [requestMode, editId, products]);

  // Prefill waits for products to load first — buildCartFromEditableItems needs the CURRENT catalog
  // to resolve each line's live taxType/pricesTaxInclusive/minimumPriceCents, not just its own
  // frozen unitPriceCents.
  useEffect(() => {
    if (!editId || !products || requestMode) return;
    api
      .getInvoiceEditData(editId)
      .then((data) => {
        setCustomerId(data.customerId);
        setTransactionType(data.transactionType);
        setDueDate(data.dueDate);
        setInvoiceNotes(data.invoiceNotes ?? "");
        setCart(buildCartFromEditableItems(data.items, products));
        setDelivery(data.delivery ? deliveryDraftFromEditable(data.delivery) : null);
        setServiceCharges(serviceChargeInputsToDrafts(data.serviceCharges));
        setIncludeTaxBreakdown(data.includeTaxBreakdown);
        setIncludeBusinessInfo(data.includeBusinessInfo);
        setPrefilled(true);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load this invoice for editing."));
  }, [editId, products, requestMode]);

  const selectedPaymentMethod = paymentMethods?.find((m) => m.id === paymentMethodId) ?? null;
  const customerLabel = customerId ? (customers.find((c) => c.id === customerId)?.name ?? "") : "";
  const totals = computeCartTotals(cart, tenantTaxConfig);
  const deliveryFeeCents = delivery?.fee.trim() ? Math.round(Number(delivery.fee) * 100) : 0;
  const serviceChargeFeeCents = sumServiceChargeDraftFeeCents(serviceCharges);
  const grandTotalCents = totals.itemsGrandTotalCents + deliveryFeeCents + serviceChargeFeeCents;

  // Custom profile "creditLimitEnforced": what this order puts on credit, and whether that goes past the
  // customer's limit (SERVER refuses it too; checking here keeps the form as it is).
  const creditCents = requestMode && !paidLocked && payMode !== "cash_before_delivery" ? grandTotalCents : 0;
  const credit = owing?.customerId === customerId ? owing.credit : null;
  const overCreditLimit =
    credit !== null &&
    credit.enforced &&
    credit.limitCents !== null &&
    creditCents > 0 &&
    credit.usedCents + creditCents > credit.limitCents &&
    !(editId && originalTotalCents !== null && creditCents <= originalTotalCents);

  /** The delivery note's customer contact starts as the customer's own phone (changeable). */
  function withCustomerContact(draft: DeliveryDraft): DeliveryDraft {
    if (!formNote || draft.logistics?.customerPhone) return draft;
    const phone = realCustomerPhone(customers.find((c) => c.id === customerId)?.phone);
    return phone ? { ...draft, logistics: { ...emptyLogistics, ...draft.logistics, customerPhone: phone } } : draft;
  }

  function orderPreview(): OrderPreviewData {
    const customer = customers.find((c) => c.id === customerId);
    const methodName = paymentMethods?.find((m) => m.id === paymentMethodId)?.name;
    return {
      storeName: locationName,
      customerName: customer?.name ?? "",
      customerPhone: realCustomerPhone(customer?.phone),
      customerCompany: customer?.companyName || null,
      customerLocation: [customer?.physicalAddress, customer?.salesRegion].filter(Boolean).join(", ") || null,
      stockName: stockSource === "main_store" ? "Main Store" : locationName,
      balanceBeforeCents: orderRequest && owing?.customerId === customerId ? owing.owesCents : null,
      balanceAfterCents: orderRequest && owing?.customerId === customerId
        ? owing.owesCents + grandTotalCents - (paidLocked ? paidLocked.amountCents : payMode === "cash_before_delivery" ? grandTotalCents : 0)
        : null,
      dueDate: orderRequest
        ? paidLocked || payMode === "cash_before_delivery"
          ? new Date(openedAt).toISOString()
          : termDaysValid ? new Date(openedAt + termDays * 86_400_000).toISOString() : null
        : dueDate || null,
      paymentRecorded: Boolean(paidLocked),
      deliveryDate: deliveryDate || null,
      lines: cart.map((line, index) => {
        const unit = lineSaleUnitLabel(line);
        const shown = presentLinePrice({ quantity: line.quantity, unitPriceCents: effectiveUnitPriceCents(line), discountAmountCents: line.discountAmountCents, lineTotalCents: totals.lineTaxResults[index]?.grossCents ?? 0 });
        return {
          name: line.name,
          quantity: `${Math.round(lineAmountInSaleUnit(line) * 1000) / 1000}${unit ? ` ${unit}` : ""}`,
          unitPriceCents: linePriceInSaleUnitCents(line, shown.unitPriceCents),
          discountAmountCents: shown.discountAmountCents,
          totalCents: totals.lineTaxResults[index]?.grossCents ?? 0,
        };
      }),
      taxCents: plainOrder || !includeTaxBreakdown ? 0 : totals.taxAmountCents,
      taxIncluded: true,
      deliveryFeeCents,
      serviceChargeCents: serviceChargeFeeCents,
      totalCents: grandTotalCents,
      payment: paidLocked
        ? `PAID · ${paidLocked.methodName}`
        : payMode === "cash_before_delivery"
          ? `Cash before delivery${methodName ? ` · ${methodName}` : ""}`
          : termDaysValid
            ? `Pay within ${termDays} days`
            : "Pay later",
      deliverTo: delivery ? [delivery.physicalAddress, delivery.town, delivery.country].filter((part) => part.trim()).join(", ") || null : null,
      notes: invoiceNotes.trim() || null,
    };
  }

  async function handleSubmit(approveNow = false): Promise<void> {
    if (!locationId) {
      setSubmitError(orderRequest ? "Choose the storefront this order is billed from." : "Choose a storefront first — your account has no branch assigned.");
      return;
    }
    if (!customerId) {
      setSubmitError("Select a customer — an invoice needs someone to bill.");
      return;
    }
    if (cart.length === 0) {
      setSubmitError("Add at least one item first.");
      return;
    }
    if (!orderRequest && !dueDate) {
      setSubmitError("Choose a due date.");
      return;
    }
    if (orderRequest && !deliveryDate) {
      setSubmitError("Choose the delivery date.");
      return;
    }
    // Custom profile "orderDeliveryRequired": the delivery details the cashier knows now (SERVER checks too).
    if (orderRequest && hasProfileFeature(businessProfiles, "orderDeliveryRequired")) {
      const missing = [
        !delivery?.recipientName.trim() && "recipient name",
        !delivery?.physicalAddress.trim() && "delivery address",
        !delivery?.logistics?.customerPhone.trim() && "customer phone",
        !delivery?.logistics?.mode.trim() && "delivery mode",
      ].filter(Boolean);
      if (missing.length > 0) {
        setSubmitError(`Add the delivery details first: ${missing.join(", ")}.`);
        return;
      }
    }
    if (orderRequest && !paidLocked) {
      if (payMode === "pay_later" && !termDaysValid) {
        setSubmitError("Enter how many days the customer has to pay (1–365).");
        return;
      }
      if (payMode === "cash_before_delivery") {
        if (!selectedPaymentMethod) {
          setSubmitError("Choose a payment method.");
          return;
        }
        if (selectedPaymentMethod?.requiresReference && !initialPaymentReference.trim()) {
          setSubmitError(`${selectedPaymentMethod.name} needs its reference.`);
          return;
        }
        if (
          selectedPaymentMethod?.code === "MPESA" &&
          mpesaVerificationStrict(mpesaVerification) &&
          mpesaVerifications[mpesaCodeKey(initialPaymentReference)]?.status !== "verified"
        ) {
          setSubmitError("This storefront requires a verified M-Pesa payment. Verify the code first.");
          return;
        }
      }
    }
    if (overCreditLimit && credit && credit.limitCents !== null) {
      setSubmitError(
        `Credit limit reached: this customer's limit is ${formatCents(credit.limitCents, currency)} and they already owe ${formatCents(credit.usedCents, currency)} (available ${formatCents(credit.availableCents ?? 0, currency)}). This order would add ${formatCents(creditCents, currency)}. Reduce the order or take payment before delivery.`,
      );
      return;
    }
    if (!editId && !orderRequest && collectInitialPayment) {
      if (!paymentMethodId) {
        setSubmitError("Choose a payment method for the initial payment.");
        return;
      }
      if (selectedPaymentMethod?.requiresReference && !initialPaymentReference.trim()) {
        setSubmitError(`${selectedPaymentMethod.name} requires a reference.`);
        return;
      }
      if (
        selectedPaymentMethod?.code === "MPESA" &&
        mpesaVerificationStrict(mpesaVerification) &&
        mpesaVerifications[mpesaCodeKey(initialPaymentReference)]?.status !== "verified"
      ) {
        setSubmitError("This storefront requires a verified M-Pesa payment. Verify the code before saving.");
        return;
      }
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = {
        mpesaClaimKey,
        customerId,
        transactionType,
        dueDate,
        invoiceNotes: invoiceNotes.trim() || undefined,
        // Custom profile feature "plainOrderDocuments": both off for an order request (SERVER enforces it too).
        includeTaxBreakdown: plainOrder ? false : includeTaxBreakdown,
        includeBusinessInfo: plainOrder ? false : includeBusinessInfo,
        items: cart.map((line) => ({
          productId: line.productId,
          variantKey: line.variantKey,
          sectionLabel: line.sectionLabel,
          quantity: line.quantity,
          discountAmountCents: line.discountAmountCents,
          unitPriceCents: linePriceOverrideCents(line),
          unitCode: line.unitCode ?? null,
          isLocallySourced: line.isLocallySourced,
          // line.localCost is what the user typed as the PER-UNIT cost — localCostCents itself is
          // still stored/reported as the line's total (see money.ts's own doc comment), so multiply
          // here rather than changing anything downstream.
          localCostCents: line.isLocallySourced && line.localCost.trim() ? unitCostToTotalCents(line.localCost, lineAmountInSaleUnit(line)) : undefined,
          localSupplierId: line.isLocallySourced ? (line.localSupplierId ?? undefined) : undefined,
          // Only sent when the per-line select is shown — omitted keeps an edited line's current source.
          stockSource: allowMainStoreStock && !orderRequest ? (line.stockSource ?? "storefront") : undefined,
        })),
        initialPayment:
          !editId && collectInitialPayment && initialPaymentAmount.trim()
            ? { paymentMethodId, amountCents: Math.round(Number(initialPaymentAmount) * 100), reference: initialPaymentReference.trim() || undefined }
            : null,
        delivery: delivery
          ? {
              riderId: delivery.riderId ?? undefined,
              recipientName: delivery.recipientName,
              country: delivery.country,
              town: delivery.town,
              physicalAddress: delivery.physicalAddress,
              notes: delivery.notes,
              feeCents: delivery.fee.trim() ? Math.round(Number(delivery.fee) * 100) : 0,
              costCents: delivery.cost.trim() ? Math.round(Number(delivery.cost) * 100) : 0,
              ...(formNote ? { logistics: logisticsInput(delivery.logistics) } : {}),
              ...(multipleRiders && delivery.riderId ? { otherRiderIds: (delivery.otherRiderIds ?? []).filter((id) => id !== delivery.riderId) } : {}),
            }
          : undefined,
        serviceCharges: serviceChargeDraftsToInputs(serviceCharges),
        locationId,
      };
      if (orderRequest) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a request carries no payment
        const { mpesaClaimKey: _claim, initialPayment: _payment, dueDate: _due, ...content } = body;
        const paymentTerms: OrderPaymentTermsInput = paidLocked
          ? { kind: "cash_before_delivery", paymentMethodId: paidLocked.paymentMethodId, reference: paidLocked.reference ?? undefined }
          : payMode === "cash_before_delivery"
            ? { kind: "cash_before_delivery", paymentMethodId, reference: initialPaymentReference.trim() || undefined, mpesaClaimKey }
            : { kind: "pay_later", days: termDays };
        const requestBody = { ...content, transactionType: "invoice" as const, stockSource, paymentTerms, deliveryDate };
        const result = editId
          ? await api.updateOrderRequest(editId, requestBody)
          : await api.createOrderRequest({ ...requestBody, id: requestId, approveNow });
        onCreated(result.id);
        return;
      }
      const result = editId ? await api.updateInvoice(editId, body) : await api.createInvoice(body);
      onCreated(result.id);
    } catch (err) {
      const what = orderRequest ? "order request" : "invoice";
      setSubmitError(err instanceof ApiError ? err.message : `Failed to ${editId ? "save" : "create"} ${what} — check your connection and try again.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-deep/60 sm:items-center" onClick={onClose}>
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-sm flex-col overflow-hidden rounded-t-2xl bg-white sm:rounded-2xl"
      >
        <div className="flex items-start justify-between p-5 pb-3">
          <div>
            <p className="font-display text-lg text-navy">
              {orderRequest ? (editId ? "Edit Order Request" : "New Order Request") : editId ? "Edit Invoice" : "New Invoice"}
            </p>
            {locationName && <p className="text-xs text-navy/50">Billed from {locationName}</p>}
            {orderRequest && !editId && <p className="text-xs text-navy/50">No stock is taken until the goods are dispatched.</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 flex-none place-items-center rounded-full text-navy/40 hover:bg-cream-dark hover:text-navy">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {loadError && <p className="mb-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{loadError}</p>}
          {!prefilled && !loadError && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}

          {prefilled && (
          <>
          <button
            type="button"
            onClick={() => setCustomerPickerOpen(true)}
            className="mb-2 flex w-full items-center gap-1.5 rounded-lg border border-dashed border-navy/15 bg-white px-3 py-2.5 text-left"
          >
            <UserRound className="size-4 flex-none text-blue" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-sm font-bold text-navy">{customerLabel || "Select a customer"}</span>
            <ChevronRight className="size-4 flex-none text-navy/30" aria-hidden="true" />
          </button>

          {/* Every order request is a Customer Order Request: no Type, and its due date follows from its payment terms. */}
          {!orderRequest && (
          <div className="mb-2 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-semibold text-navy/50">Type</span>
              <select
                value={transactionType}
                onChange={(e) => setTransactionType(e.target.value as "invoice" | "wholesale_sale")}
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
              >
                <option value="invoice">Invoice</option>
                <option value="wholesale_sale">Wholesale Sale</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-navy/50">Due Date</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
              />
            </label>
          </div>
          )}

          {orderRequest && !branchId && (
            <label className="mb-2 block">
              <span className="text-[11px] font-semibold text-navy/50">Storefront</span>
              <select
                value={storefrontId}
                onChange={(e) => setStorefrontId(e.target.value)}
                disabled={Boolean(editId)}
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none disabled:opacity-60"
              >
                <option value="">{storefronts ? "Choose a storefront" : "Loading…"}</option>
                {(storefronts ?? []).map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.locationName}
                  </option>
                ))}
              </select>
            </label>
          )}

          {orderRequest && (
            <div className="mb-2">
              <span className="text-[11px] font-semibold text-navy/50">Stock from</span>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-cream-dark p-1">
                {(["storefront", "main_store"] as const).map((source) => (
                  <button
                    key={source}
                    type="button"
                    onClick={() => setStockSource(source)}
                    disabled={source === "main_store" && !allowMainStoreStock}
                    className={`truncate rounded-md px-2 py-2 text-xs font-bold disabled:opacity-40 ${stockSource === source ? "bg-white text-navy shadow-sm" : "text-navy/50"}`}
                  >
                    {source === "storefront" ? (locationName ?? "Storefront") : "Main Store"}
                  </button>
                ))}
              </div>
              {!allowMainStoreStock && (
                <p className="mt-1 text-[11px] text-navy/40">Main Store orders need the admin &quot;Invoice stock from Main Store&quot; setting.</p>
              )}
            </div>
          )}

          {orderRequest && (
            <div className="mb-2 flex min-w-0 items-end gap-2">
              <label className="block min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-navy/50">Delivery date</span>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="mt-1 h-11 min-w-0 w-full max-w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                />
              </label>
              {!deliveryOnForm && (
              <button
                type="button"
                onClick={() => setDeliveryModalOpen(true)}
                aria-label={delivery ? "Edit delivery" : "Add delivery"}
                aria-haspopup="dialog"
                title={delivery ? `Delivery to ${delivery.town || delivery.physicalAddress} - ${formatCents(deliveryFeeCents, currency)}` : "Add delivery"}
                className={`relative grid size-11 flex-none place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${delivery ? "border-blue/30 bg-blue/5 text-blue" : "border-dashed border-navy/15 bg-white text-navy/50"}`}
              >
                <Truck className="size-4" aria-hidden="true" />
                {delivery && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-blue" aria-hidden="true" />}
              </button>
              )}
              <button
                type="button"
                onClick={() => setServiceChargesModalOpen(true)}
                aria-label={serviceCharges.length > 0 ? "Edit service charges" : "Add a service charge"}
                aria-haspopup="dialog"
                title={serviceCharges.length > 0 ? `${serviceCharges.length} service charge${serviceCharges.length > 1 ? "s" : ""} - ${formatCents(serviceChargeFeeCents, currency)}` : "Add a service charge"}
                className={`relative grid size-11 flex-none place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${serviceCharges.length > 0 ? "border-blue/30 bg-blue/5 text-blue" : "border-dashed border-navy/15 bg-white text-navy/50"}`}
              >
                <Wrench className="size-4" aria-hidden="true" />
                {serviceCharges.length > 0 && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-blue" aria-hidden="true" />}
              </button>
            </div>
          )}

          {allowMainStoreStock && !orderRequest && (
            <p className="mt-2.5 text-[11px] font-semibold text-navy/50">
              Each product line can take its stock from this storefront or straight from the Main Store (this storefront&apos;s earmarked stock first, then unallocated) — use the line&apos;s &quot;Stock from&quot; select.
            </p>
          )}

          {!orderRequest && (
          <>
          {delivery ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => setDeliveryModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setDeliveryModalOpen(true);
              }}
              className="mb-2 flex w-full cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-blue/30 bg-blue/5 px-3 py-2.5 text-left"
            >
              <Truck className="size-4 flex-none text-blue" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-navy">
                Delivery to {delivery.town || delivery.physicalAddress}
                {deliveryFeeCents > 0 && <span className="text-navy/50"> · {formatCents(deliveryFeeCents, currency)}</span>}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDelivery(null);
                }}
                aria-label="Remove delivery"
                className="grid size-6 flex-none place-items-center rounded-full text-navy/40 hover:bg-white hover:text-red"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDeliveryModalOpen(true)}
              className="mb-2 flex w-full items-center gap-1.5 rounded-lg border border-dashed border-navy/15 bg-white px-3 py-2.5 text-left"
            >
              <Truck className="size-4 flex-none text-navy/40" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-navy/50">Add delivery for this invoice</span>
              <ChevronRight className="size-4 flex-none text-navy/30" aria-hidden="true" />
            </button>
          )}

          {serviceCharges.length > 0 ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => setServiceChargesModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setServiceChargesModalOpen(true);
              }}
              className="mb-2 flex w-full cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-blue/30 bg-blue/5 px-3 py-2.5 text-left"
            >
              <Wrench className="size-4 flex-none text-blue" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-navy">
                {serviceCharges.length} service charge{serviceCharges.length > 1 ? "s" : ""}
                {serviceChargeFeeCents > 0 && <span className="text-navy/50"> · {formatCents(serviceChargeFeeCents, currency)}</span>}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setServiceCharges([]);
                }}
                aria-label="Remove service charges"
                className="grid size-6 flex-none place-items-center rounded-full text-navy/40 hover:bg-white hover:text-red"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setServiceChargesModalOpen(true)}
              className="mb-2 flex w-full items-center gap-1.5 rounded-lg border border-dashed border-navy/15 bg-white px-3 py-2.5 text-left"
            >
              <Wrench className="size-4 flex-none text-navy/40" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-navy/50">Add a service charge</span>
              <ChevronRight className="size-4 flex-none text-navy/30" aria-hidden="true" />
            </button>
          )}

          </>
          )}

          <CartItemsEditor
            products={products}
            cart={cart}
            onCartChange={setCart}
            suppliers={suppliers}
            onSuppliersChange={setSuppliers}
            currency={currency}
            tenantTaxConfig={tenantTaxConfig}
            locationId={locationId}
            allowMainStoreStock={allowMainStoreStock && !orderRequest}
          />

          <label className="mt-3 block">
            {/* Custom profile "paymentInfoNotes": these notes are the order's Payment Information. */}
            <span className="text-[11px] font-semibold text-navy/50">{invoiceNotesLabel(businessProfiles)}</span>
            <textarea
              value={invoiceNotes}
              onChange={(e) => setInvoiceNotes(e.target.value)}
              placeholder={hasProfileFeature(businessProfiles, "paymentInfoNotes") ? "e.g. M-Pesa to till 123456, cheque on delivery…" : "Optional notes for this invoice"}
              rows={2}
              className="mt-1 w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm font-semibold text-navy focus:border-blue focus:outline-none"
            />
          </label>

          {cart.length > 0 && (
            <div className="mt-3 rounded-lg border border-dashed border-navy/15 bg-cream-dark/40 p-3">
              {totals.taxAmountCents > 0 && (
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-navy/50">
                  <span>Subtotal</span>
                  <span>{formatCents(totals.netSubtotalCents, currency)}</span>
                </div>
              )}
              {totals.taxAmountCents > 0 && (
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-navy/50">
                  <span>Tax</span>
                  <span>{formatCents(totals.taxAmountCents, currency)}</span>
                </div>
              )}
              {deliveryFeeCents > 0 && (
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-navy/50">
                  <span>Delivery Fee</span>
                  <span>{formatCents(deliveryFeeCents, currency)}</span>
                </div>
              )}
              {serviceChargeFeeCents > 0 && (
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-navy/50">
                  <span>Service Charges</span>
                  <span>{formatCents(serviceChargeFeeCents, currency)}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-navy/60">Total</span>
                <span className="font-display text-lg text-navy">{formatCents(grandTotalCents, currency)}</span>
              </div>
            </div>
          )}

          {/* Live order balance and payment terms follow the products and total. */}
          {orderRequest && cart.length > 0 && customerId && owing?.customerId === customerId && (
            <div className="mt-3 mb-2 grid grid-cols-2 gap-2 rounded-lg bg-cream-dark/60 p-3 text-xs">
              <div>
                <p className="font-semibold text-navy/50">B/C before delivery</p>
                <p className="font-bold text-navy">{formatCents(owing.owesCents, currency)}</p>
              </div>
              <div>
                <p className="font-semibold text-navy/50">B/C after delivery</p>
                <p className="font-bold text-navy">
                  {formatCents(owing.owesCents + grandTotalCents - (paidLocked ? paidLocked.amountCents : payMode === "cash_before_delivery" ? grandTotalCents : 0), currency)}
                </p>
              </div>
            </div>
          )}

          {credit?.enforced && credit.limitCents !== null && (
            <div className={`mb-2 rounded-lg p-3 text-xs ${overCreditLimit ? "bg-red/10 text-red" : "bg-cream-dark/60 text-navy"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold opacity-70">Credit limit</span>
                <span className="font-bold">{formatCents(credit.limitCents, currency)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold opacity-70">Available credit</span>
                <span className="font-bold">{formatCents(credit.availableCents ?? 0, currency)}</span>
              </div>
              {overCreditLimit && (
                <p className="mt-1 font-bold">
                  This order goes {formatCents(credit.usedCents + creditCents - credit.limitCents, currency)} over the limit. Reduce it or take payment before delivery.
                </p>
              )}
            </div>
          )}

          {orderRequest && cart.length > 0 && (
            <div className="mb-2 rounded-lg border border-navy/10 bg-white p-3">
              <span className="text-[11px] font-semibold text-navy/50">Payment</span>
              {paidLocked ? (
                <p className="mt-1 text-xs font-bold text-green">
                  Paid before delivery · {paidLocked.methodName}
                  {paidLocked.reference ? ` · ${paidLocked.reference}` : ""} · {formatCents(paidLocked.amountCents, currency)}. The total can&apos;t change.
                </p>
              ) : (
                <>
                  {lockedTerms !== null && (
                    <p className="mt-1 rounded-lg bg-blue/5 px-3 py-2 text-xs font-bold text-blue">
                      {lockedTerms === 0 ? "Cash before delivery" : `Pay within ${lockedTerms} days`} · this customer&apos;s terms
                    </p>
                  )}
                  <div className={`mt-1 grid grid-cols-2 gap-1 rounded-lg bg-cream-dark p-1 ${lockedTerms !== null ? "hidden" : ""}`}>
                    {(
                      [
                        ["cash_before_delivery", "Cash before delivery"],
                        ["pay_later", "Pay later"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={Boolean(editId) && mode === "cash_before_delivery"}
                        onClick={() => {
                          if (mode === "cash_before_delivery" && mode !== payMode) {
                            setPaymentMethodId("");
                            setInitialPaymentReference("");
                            setMpesaVerifications({});
                          }
                          setPayMode(mode);
                        }}
                        className={`rounded-md px-2 py-2 text-xs font-bold disabled:opacity-40 ${payMode === mode ? "bg-white text-navy shadow-sm" : "text-navy/50"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {payMode === "pay_later" ? (
                    <div className="mt-2">
                      <div className={`flex flex-wrap gap-1.5 ${lockedTerms !== null ? "hidden" : ""}`}>
                        {[7, 14, 21, 30].map((days) => (
                          <button
                            key={days}
                            type="button"
                            onClick={() => setPayDays(days)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-bold ${payDays === days ? "border-blue bg-blue text-white" : "border-navy/15 text-navy"}`}
                          >
                            {days} days
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setPayDays("custom")}
                          className={`rounded-full border px-3 py-1.5 text-xs font-bold ${payDays === "custom" ? "border-blue bg-blue text-white" : "border-navy/15 text-navy"}`}
                        >
                          Custom
                        </button>
                      </div>
                      {payDays === "custom" && lockedTerms === null && (
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={customDays}
                          onChange={(e) => setCustomDays(e.target.value)}
                          placeholder="Number of days"
                          className="mt-2 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                        />
                      )}
                      {termDaysValid && (
                        <p className="mt-1.5 text-[11px] font-semibold text-navy/50">
                          Due {new Date(openedAt + termDays * 86_400_000).toLocaleDateString("en-GB")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <p className="text-xs font-semibold text-navy/70">The customer pays the full {formatCents(grandTotalCents, currency)} now.</p>
                      <select
                        aria-label="Payment method"
                        required
                        value={paymentMethodId}
                        onChange={(e) => setPaymentMethodId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                      >
                        <option value="" disabled>Choose payment method</option>
                        {(paymentMethods ?? []).map((method) => (
                          <option key={method.id} value={method.id}>
                            {method.name}
                          </option>
                        ))}
                      </select>
                      {selectedPaymentMethod?.requiresReference && (
                        <input
                          type="text"
                          value={initialPaymentReference}
                          onChange={(e) => setInitialPaymentReference(e.target.value)}
                          placeholder={`${selectedPaymentMethod.name} reference`}
                          className="h-9 w-full rounded-lg border border-navy/15 px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                        />
                      )}
                      {selectedPaymentMethod?.code === "MPESA" && locationId && mpesaVerification && mpesaVerificationActive(mpesaVerification) && (
                        <MpesaVerifyControl
                          locationId={locationId}
                          state={mpesaVerification}
                          amountCents={grandTotalCents}
                          code={initialPaymentReference}
                          claimKey={mpesaClaimKey}
                          verifications={mpesaVerifications}
                          currency={currency}
                          onUseCode={setInitialPaymentReference}
                          onVerified={(code, record) => setMpesaVerifications((prev) => ({ ...prev, [mpesaCodeKey(code)]: record }))}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {!plainOrder && (
            <>
              <CheckboxField
                label="Include tax information"
                description="Shows the Tax Breakdown section on this invoice's print, download, and share"
                checked={includeTaxBreakdown}
                onChange={setIncludeTaxBreakdown}
              />

              <CheckboxField
                label="Include storefront information"
                description="Shows the shop name, logo, address, contacts and header/footer text on this invoice"
                checked={includeBusinessInfo}
                onChange={setIncludeBusinessInfo}
              />
            </>
          )}

          {!editId && !orderRequest && (
          <label className="mt-3 flex cursor-pointer items-center gap-1.5 text-xs font-bold text-navy/60">
            <input type="checkbox" checked={collectInitialPayment} onChange={() => setCollectInitialPayment((v) => !v)} className="size-3.5 accent-blue" />
            Collect an initial payment now
          </label>
          )}

          {!editId && !orderRequest && collectInitialPayment && (
            <div className="mt-2 space-y-2 rounded-lg bg-cream-dark/60 p-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={paymentMethodId}
                  onChange={(e) => setPaymentMethodId(e.target.value)}
                  className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                >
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
                  value={initialPaymentAmount}
                  onChange={(e) => setInitialPaymentAmount(e.target.value)}
                  placeholder="Amount"
                  className="h-9 rounded-lg border border-navy/15 px-2.5 text-right text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                />
              </div>
              {selectedPaymentMethod?.requiresReference && (
                <input
                  type="text"
                  value={initialPaymentReference}
                  onChange={(e) => setInitialPaymentReference(e.target.value)}
                  placeholder={`${selectedPaymentMethod.name} reference`}
                  className="h-9 w-full rounded-lg border border-navy/15 px-2.5 text-xs font-semibold text-navy focus:border-blue focus:outline-none"
                />
              )}
              {selectedPaymentMethod?.code === "MPESA" && branchId && mpesaVerification && mpesaVerificationActive(mpesaVerification) && (
                <MpesaVerifyControl
                  locationId={branchId}
                  state={mpesaVerification}
                  amountCents={initialPaymentAmount.trim() ? Math.round(Number(initialPaymentAmount) * 100) : null}
                  code={initialPaymentReference}
                  claimKey={mpesaClaimKey}
                  verifications={mpesaVerifications}
                  currency={currency}
                  onUseCode={setInitialPaymentReference}
                  onVerified={(code, record) => setMpesaVerifications((prev) => ({ ...prev, [mpesaCodeKey(code)]: record }))}
                />
              )}
            </div>
          )}

          {deliveryOnForm && prefilled && (
            <div className="mt-4">
            <CheckoutDeliveryModal
              inline
              initialDraft={delivery ?? withCustomerContact(emptyDeliveryDraft(customerLabel))}
              onChange={(change) => setDelivery((prev) => change(prev ?? withCustomerContact(emptyDeliveryDraft(customerLabel))))}
              showLogistics={formNote}
              detailsRequired
              showOtherRiders={multipleRiders}
              hideRiders={ridersLater}
              hideCost={costLater}
              riders={riders}
              onRiderCreated={(rider) => setRiders((prev) => [...prev, rider])}
              onSave={setDelivery}
              onRemove={null}
              onClose={() => undefined}
            />
            </div>
          )}

          {submitError && <p className="mt-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{submitError}</p>}

          {orderRequest ? (
            <div className="mt-4 space-y-2">
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue/30 bg-blue/5 py-3 text-sm font-bold text-blue"
                >
                  <Eye className="size-4" aria-hidden="true" />
                  Preview Order
                </button>
              )}
              {orderRequest.canApprove && !editId && (
                <button
                  type="button"
                  onClick={() => void handleSubmit(true)}
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  Create &amp; Approve
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSubmit(false)}
                disabled={submitting}
                className={`flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold disabled:opacity-50 ${
                  orderRequest.canApprove && !editId ? "border border-navy/15 bg-white text-navy" : "bg-blue text-white"
                }`}
              >
                {editId ? "Save Changes" : "Submit for Approval"}
              </button>
            </div>
          ) : (
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-blue py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {submitting ? (editId ? "Saving…" : "Creating…") : editId ? "Save Changes" : "Create Invoice"}
          </button>
          )}
          </>
          )}
        </div>
      </motion.div>

      {previewOpen && <OrderPreviewSheet order={orderPreview()} currency={currency} onClose={() => setPreviewOpen(false)} />}

      {customerPickerOpen && (
        <CheckoutCustomerPickerModal
          customers={customers}
          selectedCustomerId={customerId}
          allowWalkIn={false}
          onSelect={(id) => {
            setCustomerId(id);
            setCustomerPickerOpen(false);
            // Details already started on the form: fill the recipient and contact still blank.
            const picked = customers.find((c) => c.id === id);
            if (deliveryOnForm && picked) {
              const phone = formNote ? realCustomerPhone(picked.phone) : "";
              setDelivery((prev) =>
                prev
                  ? {
                      ...prev,
                      recipientName: prev.recipientName || picked.name,
                      ...(phone && !prev.logistics?.customerPhone ? { logistics: { ...emptyLogistics, ...prev.logistics, customerPhone: phone } } : {}),
                    }
                  : prev,
              );
            }
          }}
          onCustomerCreated={(customer) => setCustomers((prev) => [...prev, customer])}
          onClose={() => setCustomerPickerOpen(false)}
        />
      )}

      {deliveryModalOpen && (
        <CheckoutDeliveryModal
          initialDraft={withCustomerContact(delivery ?? emptyDeliveryDraft(customerLabel))}
          showLogistics={formNote}
          detailsRequired={requestMode && hasProfileFeature(businessProfiles, "orderDeliveryRequired")}
          showOtherRiders={multipleRiders}
              hideRiders={ridersLater}
              hideCost={costLater}
          riders={riders}
          onRiderCreated={(rider) => setRiders((prev) => [...prev, rider])}
          onSave={(draft) => {
            setDelivery(draft);
            setDeliveryModalOpen(false);
          }}
          onRemove={
            delivery
              ? () => {
                  setDelivery(null);
                  setDeliveryModalOpen(false);
                }
              : null
          }
          onClose={() => setDeliveryModalOpen(false)}
        />
      )}

      {serviceChargesModalOpen && (
        <ServiceChargesModal
          initialDrafts={serviceCharges}
          onSave={(drafts) => {
            setServiceCharges(drafts);
            setServiceChargesModalOpen(false);
          }}
          onClose={() => setServiceChargesModalOpen(false)}
        />
      )}
    </div>
  );
}
