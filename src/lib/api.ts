import { clientDeviceHeaders } from "./client-device";
import type { AfterSalesCase, AfterSalesLookups } from "./after-sales";
import type { PaymentDateRange } from "./payment-date-filter";
import { notificationLoginPath } from "./order-notification-link";
import type {
  CheckoutRequest,
  CollectCustomerPaymentInput,
  CollectCustomerPaymentResult,
  CheckoutResult,
  ConvertToInvoiceRequest,
  ConvertToSaleRequest,
  CreateCustomerInput,
  CreateEmployeeInput,
  CreateProductInput,
  CatalogueProduct,
  CreatePurchaseInput,
  CreateRequisitionInput,
  UpdateRequisitionInput,
  RequisitionDetail,
  RequisitionListItem,
  CreateInvoiceRequest,
  CreateQuotationRequest,
  CreateRiderInput,
  CreateSupplierInput,
  DocumentIdResult,
  Employee,
  ExpenseInput,
  ExpenseListItem,
  InvoiceCancellationApprovalItem,
  RecentApprovalDecision,
  InvoiceListItem,
  MarkPaidRequest,
  MpesaPaymentMatch,
  MpesaVerificationMode,
  MpesaVerificationState,
  MpesaVerifyResult,
  MobileBusinessProfile,
  MobileCashUp,
  MyShiftState,
  ShiftItem,
  ShiftList,
  ShiftSummary,
  OnlineOrder,
  OnlineOrderList,
  MobileCategory,
  MobileCustomer,
  CustomerBalanceHistory,
  MobileCustomerDebt,
  MobileCustomerDetail,
  MobileCustomerWithBalance,
  MobileExpenseCategory,
  MobileDeliveryNote,
  MobileInvoiceEditData,
  MobileLocation,
  MobilePendingSaleAdjustment,
  MobilePeriod,
  MobileQuotationEditData,
  MobileReturnableItem,
  MobileRider,
  MobileSubscription,
  MobileSubscriptionServiceSuggestion,
  CreateSubscriptionInput,
  MobileCreditNoteListItem,
  MobileRole,
  MobileRoleDetail,
  RoleInput,
  MobilePaymentMethodAdmin,
  MobileSettings,
  MobileStorefrontDetails,
  MobileSessionInfo,
  TeamDashboard,
  ExcelFile,
  OrderComment,
  Colleague,
  MobileSupplier,
  MobileSupplierBalanceEntry,
  MobileSupplierDetail,
  MobileSupplierWithBalance,
  MobileTaxReport,
  MpesaStatusResult,
  OwnerDashboard,
  PaymentMethodOption,
  ProductEditData,
  ProductInput,
  ProductListItem,
  DropshipPriceReport,
  PosterProducts,
  GoodsReceivedInput,
  GoodsReceiptRequest,
  GoodsReceiptRequestStatus,
  GoodsReceivedList,
  GoodsReceivedNote,
  GoodsReceivedPreview,
  GoodsReceivedTarget,
  ProductPerformanceReport,
  PurchaseDetail,
  PurchasePaymentInput,
  PurchaseListItem,
  QuotationListItem,
  QuotationStatusValue,
  QuotationStockCheckItem,
  RecordPaymentRequest,
  RequestSaleReturnInput,
  Salary,
  SaleListItem,
  SalesReportBreakdowns,
  SalesReportOverview,
  SalesReportPeriodInput,
  SalesTrendResult,
  ShareDocumentEntity,
  SharedDocument,
  SharedStatement,
  StockAdjustmentInput,
  StockValueReport,
  StockAdjustmentResult,
  ShareLinkResult,
  ShareRecipient,
  StockMovementRow,
  TransactionRow,
  UpdateEmployeeAccessInput,
  UpdateEmployeeDetailsInput,
  WorkingHoursListItem,
  WorkingHoursConfig,
  WorkingHoursUpsertInput,
  SalePushScope,
  SalePushStatus,
  OrderReleaseRequest,
  OrderRequestAttention,
  OrderRequestContent,
  OrderRequestDetail,
  OrderRequestListItem,
  OrderRequestStatus,
  CustomerCreditStanding,
} from "./types";
import { timezoneOffsetMinutes } from "./period";

// The only place this app knows the API's address — change NEXT_PUBLIC_API_URL in .env.local
// (or the real deployment env) and nothing else needs to change.
export const API_URL = process.env.NEXT_PUBLIC_API_URL;

export const TOKEN_STORAGE_KEY = "bl_owner_token";
// Deliberately a SEPARATE key from the session token, and never cleared on logout — the whole
// point is that a license key is a one-time "which business is this phone for" fact, not part of
// any one person's session. Logging out should only ever ask for employee code + PIN again.
export const LICENSE_KEY_STORAGE_KEY = "bl_owner_license_key";

export class ApiError extends Error {
  status: number;
  /** Set only when SERVER's error body includes one (see SERVER's HttpError) — lets a call site
   * tell a specific error apart from an ordinary same-status failure without string-matching
   * `message`. Currently only "WORKING_HOURS_LOCKED" sets this. */
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** Set on the ApiError a request throws when it never reached SERVER at all (no connection, DNS,
 * airplane mode) — what Checkout's offline queue and the offline caches key off. */
export const OFFLINE_ERROR_CODE = "OFFLINE";

export function isOfflineError(err: unknown): boolean {
  return err instanceof ApiError && err.code === OFFLINE_ERROR_CODE;
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

/** A 401 means the token is missing/expired/invalid, or the Owner App permission/employee status
 * changed server-side since login (requireOwnerAppAccess re-checks live on every request) — either
 * way there's no refresh flow, so the only correct move is to drop it and send the user back to
 * login. A hard reload guarantees every bit of stale in-memory state (AuthProvider included) resets
 * cleanly. */
function handleUnauthorized(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  if (window.location.pathname !== "/login") {
    window.location.href = notificationLoginPath(window.location.href);
  }
}

/** A 403 with this code means the system is locked outside working hours (see SERVER's
 * requireOwnerAppAccess) — unlike handleUnauthorized, the session itself is still valid and
 * temporarily blocked, not expired, so the token is deliberately NOT cleared here. The /locked page
 * self-polls and redirects back once it's no longer locked. */
/** A 403 with this code: this employee must start today's shift first (SERVER custom profile
 * "shiftTracking"). AppShell listens and shows the Start Shift screen. */
export const SHIFT_REQUIRED_EVENT = "bl:shift-required";

function handleWorkingHoursLocked(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname !== "/locked" && window.location.pathname !== "/login") {
    window.location.href = "/locked";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_URL) {
    throw new ApiError(0, "NEXT_PUBLIC_API_URL is not configured — check .env.local");
  }

  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...clientDeviceHeaders(),
        ...init?.headers,
      },
    });
  } catch {
    // fetch only rejects when the request never got a response — no connection, not an HTTP error.
    throw new ApiError(0, "You're offline — check your internet connection.", OFFLINE_ERROR_CODE);
  }

  const body = await res.json().catch(() => null);

  if (res.status === 401) {
    handleUnauthorized();
    throw new ApiError(401, body?.error ?? "Session expired");
  }

  if (res.status === 403 && body?.code === "WORKING_HOURS_LOCKED") {
    handleWorkingHoursLocked();
    throw new ApiError(403, body?.error ?? "This system is locked outside working hours", body.code);
  }

  if (res.status === 403 && body?.code === "SHIFT_REQUIRED" && typeof window !== "undefined") {
    window.dispatchEvent(new Event(SHIFT_REQUIRED_EVENT));
  }

  if (!res.ok) {
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`, body?.code);
  }

  return body as T;
}

/** An authenticated GET that returns the file itself (a photo), not JSON. */
async function requestBlob(path: string): Promise<Blob> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, "You're offline — check your internet connection.", OFFLINE_ERROR_CODE);
  }
  if (res.status === 401) {
    handleUnauthorized();
    throw new ApiError(401, "Session expired");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`, body?.code);
  }
  return res.blob();
}

// timezoneOffsetMinutes is appended here (not required on the caller-supplied SalesReportPeriodInput
// itself) so every call site gets it for free — SERVER resolves "today"/"this week"/etc. against
// THIS value, never the tenant's stored business-record timezone.
function periodQuery(period: SalesReportPeriodInput, locationId?: string): string {
  const tz = `timezoneOffsetMinutes=${timezoneOffsetMinutes()}`;
  const loc = locationId ? `&locationId=${encodeURIComponent(locationId)}` : "";
  if (period.mode === "custom") {
    return `mode=custom&startDate=${encodeURIComponent(period.startDate)}&endDate=${encodeURIComponent(period.endDate)}&${tz}${loc}`;
  }
  return `mode=${period.mode}&anchor=${encodeURIComponent(period.anchor)}&${tz}${loc}`;
}

export const api = {
  login: (licenseKey: string, employeeCode: string, pin: string) =>
    request<{ token: string }>("/mobile/login", {
      method: "POST",
      body: JSON.stringify({ licenseKey, employeeCode, pin }),
    }),
  getDashboard: (period: MobilePeriod, locationId?: string) =>
    request<OwnerDashboard>(
      `/mobile/dashboard?period=${period}&timezoneOffsetMinutes=${timezoneOffsetMinutes()}${locationId ? `&locationId=${encodeURIComponent(locationId)}` : ""}`,
    ),
  getMe: () => request<MobileSessionInfo>("/mobile/me"),
  getTeamDashboard: () => request<TeamDashboard>("/mobile/team-dashboard"),
  /** Excel exports with full details (SERVER customer-export-service.ts). */
  exportInvoicesExcel: (from?: string, to?: string) =>
    request<ExcelFile>(`/mobile/exports/invoices${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}` : ""}`),
  exportDebtorsExcel: (date?: string) => request<ExcelFile>(`/mobile/exports/debtors${date ? `?date=${date}` : ""}`),
  exportStatementExcel: (customerId: string) => request<ExcelFile>(`/mobile/exports/statement/${encodeURIComponent(customerId)}`),
  /** Order comments with @mentions (SERVER order-request-comment-service.ts). */
  listOrderComments: (orderId: string) => request<OrderComment[]>(`/mobile/order-requests/${encodeURIComponent(orderId)}/comments`),
  addOrderComment: (orderId: string, body: { id: string; body: string; mentionedIds: string[] }) =>
    request<OrderComment[]>(`/mobile/order-requests/${encodeURIComponent(orderId)}/comments`, { method: "POST", body: JSON.stringify(body) }),
  listColleagues: () => request<Colleague[]>("/mobile/order-requests/colleagues"),
  getSalePushStatus: (endpoint?: string) =>
    request<SalePushStatus>(`/mobile/push/sales${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ""}`),
  subscribeSalePush: (body: { subscription: PushSubscriptionJSON; scope: SalePushScope }) =>
    request<SalePushStatus>("/mobile/push/sales/subscribe", { method: "POST", body: JSON.stringify(body) }),
  unsubscribeSalePush: (endpoint: string) =>
    request<SalePushStatus>("/mobile/push/sales/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint }) }),
  testSalePush: (endpoint: string) => request<{ sent: boolean }>("/mobile/push/sales/test", { method: "POST", body: JSON.stringify({ endpoint }) }),
  listEmployees: () => request<Employee[]>("/mobile/employees"),
  getEmployeeSalaries: (employeeId: string) => request<Salary[]>(`/mobile/employees/${employeeId}/salaries`),
  listRoles: () => request<MobileRole[]>("/mobile/roles"),
  listManagedRoles: () => request<MobileRoleDetail[]>("/mobile/roles/manage"),
  createRole: (body: RoleInput) => request<{ id: string }>("/mobile/roles", { method: "POST", body: JSON.stringify(body) }),
  updateRole: (id: string, body: RoleInput) => request<{ id: string }>(`/mobile/roles/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  createEmployee: (body: CreateEmployeeInput) => request<DocumentIdResult>("/mobile/employees", { method: "POST", body: JSON.stringify(body) }),
  updateEmployeeDetails: (employeeId: string, body: UpdateEmployeeDetailsInput) =>
    request<DocumentIdResult>(`/mobile/employees/${employeeId}/details`, { method: "PATCH", body: JSON.stringify(body) }),
  updateEmployeeAccess: (employeeId: string, body: UpdateEmployeeAccessInput) =>
    request<DocumentIdResult>(`/mobile/employees/${employeeId}/access`, { method: "PATCH", body: JSON.stringify(body) }),
  resetEmployeePin: (employeeId: string, pin: string) =>
    request<DocumentIdResult>(`/mobile/employees/${employeeId}/pin`, { method: "POST", body: JSON.stringify({ pin }) }),
  listLocations: () => request<MobileLocation[]>("/mobile/locations"),
  /** Active, storefront-type locations only — backs Checkout's StorefrontPicker for a branch-less
   * employee, unlike listLocations above (which includes every location, for report filter chips). */
  listStorefronts: () => request<MobileLocation[]>("/mobile/storefronts"),
  listSales: (locationId?: string) =>
    request<SaleListItem[]>(`/mobile/sales${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  getSale: (id: string) => request<SharedDocument>(`/mobile/sales/${id}`),
  getSaleDeliveryNote: (id: string) => request<MobileDeliveryNote>(`/mobile/sales/${id}/delivery-note`),
  // Both toggle endpoints branch on `kind` since a receipt/invoice (Sale) and a Quotation are
  // separate tables/routes server-side — mirrors DocumentDetailModal's own kind-based branching for
  // getSale/getQuotation above.
  setIncludeTaxBreakdown: (kind: "sale" | "quotation", id: string, value: boolean) =>
    request<DocumentIdResult>(`/mobile/${kind === "quotation" ? "quotations" : "sales"}/${id}/include-tax-breakdown`, {
      method: "POST",
      body: JSON.stringify({ value }),
    }),
  setIncludeBusinessInfo: (kind: "sale" | "quotation", id: string, value: boolean) =>
    request<DocumentIdResult>(`/mobile/${kind === "quotation" ? "quotations" : "sales"}/${id}/include-business-info`, {
      method: "POST",
      body: JSON.stringify({ value }),
    }),
  setDeliveryDelivered: (kind: "sale" | "quotation", id: string, value: boolean) =>
    request<DocumentIdResult>(`/mobile/${kind === "quotation" ? "quotations" : "sales"}/${id}/delivery/delivered`, {
      method: "POST",
      body: JSON.stringify({ value }),
    }),
  // Receipts only — an invoice has its own separate Request Cancellation flow instead. Request-only:
  // approving/rejecting a return stays DESKTOP-only, never built on mobile.
  getSaleReturnableItems: (id: string) => request<MobileReturnableItem[]>(`/mobile/sales/${id}/returnable-items`),
  /** approveNow = void straight away (approvals.approve only). */
  requestSaleVoid: (id: string, body: { reason: string; notes?: string; approveNow?: boolean }) =>
    request<{ id: string; status: string }>(`/mobile/sales/${id}/request-void`, { method: "POST", body: JSON.stringify(body) }),
  listPendingSaleAdjustments: () => request<MobilePendingSaleAdjustment[]>("/mobile/approvals/sale-adjustments"),
  decideSaleAdjustment: (kind: "void" | "return", id: string, decision: "approve" | "reject", notes?: string) =>
    request<{ id: string; saleId: string }>(`/mobile/approvals/sale-adjustments/${kind}/${id}/${decision}`, { method: "POST", body: JSON.stringify({ notes }) }),
  listSaleCreditNotes: (saleId: string) => request<MobileCreditNoteListItem[]>(`/mobile/sales/${saleId}/credit-notes`),
  issueCreditNote: (returnId: string) =>
    request<{ id: string; creditNoteNumber: string }>(`/mobile/returns/${returnId}/credit-note`, { method: "POST" }),
  requestSaleReturn: (id: string, body: RequestSaleReturnInput) =>
    request<DocumentIdResult>(`/mobile/sales/${id}/request-return`, { method: "POST", body: JSON.stringify(body) }),
  listInvoices: (locationId?: string, paymentRange?: PaymentDateRange) => {
    const query = new URLSearchParams({ ...(locationId ? { locationId } : {}), ...paymentRange });
    return request<InvoiceListItem[]>("/mobile/invoices" + (query.size ? "?" + query.toString() : ""));
  },
  createInvoice: (body: CreateInvoiceRequest) => request<DocumentIdResult>("/mobile/invoices", { method: "POST", body: JSON.stringify(body) }),
  // Customer Order Requests — SERVER order-request-service.ts.
  listOrderRequests: (status?: OrderRequestStatus, paymentRange?: PaymentDateRange) => {
    const query = new URLSearchParams({ ...(status ? { status } : {}), ...paymentRange });
    return request<OrderRequestListItem[]>("/mobile/order-requests" + (query.size ? "?" + query.toString() : ""));
  },
  // credit: custom profile "creditLimitEnforced" (SERVER lib/credit-limit.ts); orderRequestId = the order being edited.
  getOrderCustomerBalance: (customerId: string, orderRequestId?: string | null) =>
    request<{ owesCents: number; credit?: CustomerCreditStanding }>(
      `/mobile/order-requests/customer-balance?customerId=${encodeURIComponent(customerId)}${orderRequestId ? `&orderRequestId=${encodeURIComponent(orderRequestId)}` : ""}`,
    ),
  getOrderRequestAttention: () => request<OrderRequestAttention>("/mobile/order-requests/attention"),
  getOrderRequest: (id: string) => request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}`),
  createOrderRequest: (body: OrderRequestContent & { id: string; approveNow?: boolean }) =>
    request<OrderRequestDetail>("/mobile/order-requests", { method: "POST", body: JSON.stringify(body) }),
  updateOrderRequest: (id: string, body: OrderRequestContent) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  approveOrderRequest: (id: string) => request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/approve`, { method: "POST", body: "{}" }),
  cancelOrderRequest: (id: string, reason: string) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
  markOrderRefunded: (id: string, reference: string) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/refunded`, { method: "POST", body: JSON.stringify({ reference }) }),
  rejectOrderRequest: (id: string, reason: string) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  releaseOrderRequest: (id: string, body: OrderReleaseRequest) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/release`, { method: "POST", body: JSON.stringify(body) }),
  deliverOrderRequest: (id: string) => request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/deliver`, { method: "POST", body: "{}" }),
  completeOrderRequest: (id: string) => request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/complete`, { method: "POST", body: "{}" }),
  /** A photo of the signed delivery note, as a JPEG data URL. */
  addDeliveryProof: (id: string, image: string) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/proofs`, { method: "POST", body: JSON.stringify({ image }) }),
  removeDeliveryProof: (id: string, proofId: string) =>
    request<OrderRequestDetail>(`/mobile/order-requests/${encodeURIComponent(id)}/proofs/${encodeURIComponent(proofId)}`, { method: "DELETE" }),
  deliveryProofImage: (id: string, proofId: string) => requestBlob(`/mobile/order-requests/${encodeURIComponent(id)}/proofs/${encodeURIComponent(proofId)}`),
  getInvoiceEditData: (id: string) => request<MobileInvoiceEditData>(`/mobile/invoices/${id}/edit`),
  updateInvoice: (id: string, body: CreateInvoiceRequest) => request<DocumentIdResult>(`/mobile/invoices/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  recordInvoicePayment: (id: string, body: RecordPaymentRequest) =>
    request<DocumentIdResult>(`/mobile/invoices/${id}/payments`, { method: "POST", body: JSON.stringify(body) }),
  setWithholdingCertificate: (id: string, certificate: string) =>
    request<DocumentIdResult>(`/mobile/invoices/${id}/withholding-certificate`, { method: "POST", body: JSON.stringify({ certificate }) }),
  markInvoicePaid: (id: string, body: MarkPaidRequest) =>
    request<DocumentIdResult>(`/mobile/invoices/${id}/mark-paid`, { method: "POST", body: JSON.stringify(body) }),
  cancelInvoice: (id: string, reason?: string) =>
    request<DocumentIdResult>(`/mobile/invoices/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),
  requestInvoiceCancellation: (id: string, body: { reason: string; notes?: string }) =>
    request<DocumentIdResult>(`/mobile/invoices/${id}/request-cancel`, { method: "POST", body: JSON.stringify(body) }),
  listRecentApprovalDecisions: () => request<RecentApprovalDecision[]>("/mobile/approvals/recent"),
  listPendingInvoiceCancellations: () => request<InvoiceCancellationApprovalItem[]>("/mobile/approvals/invoice-cancellations"),
  approveInvoiceCancellation: (id: string, notes?: string) =>
    request<DocumentIdResult>(`/mobile/approvals/invoice-cancellations/${id}/approve`, { method: "POST", body: JSON.stringify({ notes }) }),
  rejectInvoiceCancellation: (id: string, notes?: string) =>
    request<DocumentIdResult>(`/mobile/approvals/invoice-cancellations/${id}/reject`, { method: "POST", body: JSON.stringify({ notes }) }),
  listCustomers: () => request<MobileCustomer[]>("/mobile/customers"),
  getCustomerDetail: (id: string) => request<MobileCustomerDetail>(`/mobile/customers/${id}/detail`),
  updateCustomer: (
    id: string,
    body: Omit<MobileCustomerDetail, "id" | "customerCode" | "status" | "salesPeople" | "assignableSalesPeople"> & {
      status: "active" | "inactive";
      salesPersonIds?: string[];
    },
  ) =>
    request<DocumentIdResult>(`/mobile/customers/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  getSupplierDetail: (id: string) => request<MobileSupplierDetail>(`/mobile/suppliers/${id}/detail`),
  updateSupplier: (id: string, body: Omit<MobileSupplierDetail, "id" | "supplierCode" | "status"> & { status: "active" | "inactive" }) =>
    request<DocumentIdResult>(`/mobile/suppliers/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  listCustomerBalances: () => request<MobileCustomerWithBalance[]>("/mobile/customers/balances"),
  getCustomerDebt: (customerId: string) => request<MobileCustomerDebt>(`/mobile/customers/${customerId}/debt`),
  getCustomerBalanceHistory: (customerId: string) =>
    request<CustomerBalanceHistory>(`/mobile/customers/${encodeURIComponent(customerId)}/balance-history`),
  collectCustomerPayment: (customerId: string, body: CollectCustomerPaymentInput) =>
    request<CollectCustomerPaymentResult>(`/mobile/customers/${customerId}/payments`, { method: "POST", body: JSON.stringify(body) }),
  createCustomer: (body: CreateCustomerInput) =>
    request<MobileCustomer>("/mobile/customers", { method: "POST", body: JSON.stringify(body) }),
  getStatement: (customerId: string) => request<SharedStatement>(`/mobile/customers/${customerId}/statement`),
  listAfterSales: () => request<AfterSalesCase[]>("/mobile/after-sales"),
  afterSalesLookups: () => request<AfterSalesLookups>("/mobile/after-sales/lookups"),
  createAfterSales: (input: unknown) => request<AfterSalesCase>("/mobile/after-sales", { method: "POST", body: JSON.stringify(input) }),
  updateAfterSales: (input: unknown) => request<AfterSalesCase>("/mobile/after-sales", { method: "PATCH", body: JSON.stringify(input) }),
  advanceAfterSales: (input: unknown) => request<AfterSalesCase>("/mobile/after-sales/advance", { method: "POST", body: JSON.stringify(input) }),
  listRiders: () => request<MobileRider[]>("/mobile/riders"),
  createRider: (body: CreateRiderInput) => request<MobileRider>("/mobile/riders", { method: "POST", body: JSON.stringify(body) }),
  listSubscriptions: () => request<MobileSubscription[]>("/mobile/subscriptions"),
  listSubscriptionSuggestions: () => request<MobileSubscriptionServiceSuggestion[]>("/mobile/subscriptions/suggestions"),
  createSubscription: (body: CreateSubscriptionInput) =>
    request<MobileSubscription>("/mobile/subscriptions", { method: "POST", body: JSON.stringify(body) }),
  getSubscriptionRenewalDefaults: (id: string) =>
    request<{ startDate: string; periodDays: number; amountCents: number | null }>(`/mobile/subscriptions/${id}/renewal-defaults`),
  renewSubscription: (id: string, body: { id: string; startDate: string; periodDays: number; amountCents: number | null }) =>
    request<MobileSubscription>(`/mobile/subscriptions/${id}/renew`, { method: "POST", body: JSON.stringify(body) }),
  setSubscriptionStatus: (id: string, status: "active" | "cancelled") =>
    request<MobileSubscription>(`/mobile/subscriptions/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  recordSubscriptionNotice: (id: string, body: { id: string; stage: string; channel: string; recipient: string | null }) =>
    request<MobileSubscription>(`/mobile/subscriptions/${id}/notices`, { method: "POST", body: JSON.stringify(body) }),
  listSuppliers: () => request<MobileSupplier[]>("/mobile/suppliers"),
  listSupplierBalances: () => request<MobileSupplierWithBalance[]>("/mobile/suppliers/balances"),
  listSupplierBalanceEntries: (supplierId: string) => request<MobileSupplierBalanceEntry[]>(`/mobile/suppliers/${supplierId}/balance-entries`),
  /** `id` minted client-side, resent unchanged on retry. amountCents signed (negative = reduce). */
  /** Today's USD → KES rate (SERVER lib/exchange-rates.ts); null when none is known yet. */
  getExchangeRate: () => request<{ currency: "USD"; rate: number; rateDate: string } | null>("/mobile/exchange-rate"),
  adjustSupplierBalance: (supplierId: string, body: { id: string; amountCents: number; notes: string | null; exchangeRate?: number }) =>
    request<{ id: string; balanceCents: number }>(`/mobile/suppliers/${supplierId}/balance-adjustments`, { method: "POST", body: JSON.stringify(body) }),
  createSupplier: (body: CreateSupplierInput) =>
    request<MobileSupplier>("/mobile/suppliers", { method: "POST", body: JSON.stringify(body) }),
  listQuotations: (locationId?: string) =>
    request<QuotationListItem[]>(`/mobile/quotations${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  getQuotation: (id: string) => request<SharedDocument>(`/mobile/quotations/${id}`),
  getQuotationDeliveryNote: (id: string) => request<MobileDeliveryNote>(`/mobile/quotations/${id}/delivery-note`),
  createQuotation: (body: CreateQuotationRequest) => request<DocumentIdResult>("/mobile/quotations", { method: "POST", body: JSON.stringify(body) }),
  getQuotationEditData: (id: string) => request<MobileQuotationEditData>(`/mobile/quotations/${id}/edit`),
  updateQuotation: (id: string, body: CreateQuotationRequest) =>
    request<DocumentIdResult>(`/mobile/quotations/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteQuotation: (id: string) => request<DocumentIdResult>(`/mobile/quotations/${id}`, { method: "DELETE" }),
  setQuotationStatus: (id: string, status: QuotationStatusValue) =>
    request<DocumentIdResult>(`/mobile/quotations/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  checkQuotationStock: (id: string) => request<QuotationStockCheckItem[]>(`/mobile/quotations/${id}/stock-check`),
  convertQuotationToSale: (id: string, body: ConvertToSaleRequest) =>
    request<DocumentIdResult>(`/mobile/quotations/${id}/convert-to-sale`, { method: "POST", body: JSON.stringify(body) }),
  convertQuotationToInvoice: (id: string, body: ConvertToInvoiceRequest) =>
    request<DocumentIdResult>(`/mobile/quotations/${id}/convert-to-invoice`, { method: "POST", body: JSON.stringify(body) }),
  listTransactions: (locationId?: string) =>
    request<TransactionRow[]>(`/mobile/transactions${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  listProducts: (options?: { includeAll?: boolean }) =>
    request<ProductListItem[]>(`/mobile/products${options?.includeAll ? "?includeAll=1" : ""}`),
  /** What can be sold: never a raw material (custom profile feature "rawMaterials"); SERVER refuses one too. */
  /** A customer's balance brought forward (SERVER balance-forward-service.ts; Customers → Edit). */
  createBalanceForward: (customerId: string, body: { id: string; amountCents: number; asOfDate: string; notes: string }) =>
    request<{ id: string; invoiceNumber: string }>(`/mobile/customers/${encodeURIComponent(customerId)}/balance-forward`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listSellableProducts: () =>
    request<ProductListItem[]>("/mobile/products").then((products) => products.filter((product) => !product.isRawMaterial)),
  listCategories: () => request<MobileCategory[]>("/mobile/categories"),
  createCategory: (name: string) => request<MobileCategory>("/mobile/categories", { method: "POST", body: JSON.stringify({ name }) }),
  createProduct: (body: CreateProductInput) => request<{ id: string; sku: string }>("/mobile/products", { method: "POST", body: JSON.stringify(body) }),
  getProductEditData: (id: string) => request<ProductEditData>(`/mobile/products/${id}/edit`),
  searchCatalogue: (query: string) => request<CatalogueProduct[]>(`/mobile/catalogue/search?q=${encodeURIComponent(query)}`),
  updateProduct: (id: string, body: ProductInput) => request<DocumentIdResult>(`/mobile/products/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  setProductStatus: (id: string, status: "active" | "inactive") =>
    request<DocumentIdResult>(`/mobile/products/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  /** `id` minted client-side, resent unchanged on retry. */
  recordStockTransfer: (body: { id: string; fromLocationId: string; toLocationId: string; items: Array<{ productId: string; quantity: number }>; notes: string | null }) =>
    request<{ transferId: string; lineCount: number }>("/mobile/stock-transfers", { method: "POST", body: JSON.stringify(body) }),
  listGoodsReceived: (params: { search?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.page) q.set("page", String(params.page));
    return request<GoodsReceivedList>(`/mobile/goods-received${q.size ? `?${q}` : ""}`);
  },
  getGoodsReceived: (id: string) => request<GoodsReceivedNote>(`/mobile/goods-received/${encodeURIComponent(id)}`),
  previewGoodsReceived: (body: GoodsReceivedTarget & { productIds: string[] }) =>
    request<GoodsReceivedPreview>("/mobile/goods-received/preview", { method: "POST", body: JSON.stringify(body) }),
  /** `id` minted once per form, resent unchanged on retry. */
  createGoodsReceived: (body: GoodsReceivedInput) =>
    request<GoodsReceivedNote>("/mobile/goods-received", { method: "POST", body: JSON.stringify(body) }),
  /** Goods Received approvals (custom profile "receiptApprovals"): the same body, sent for approval. */
  createGoodsReceiptRequest: (body: GoodsReceivedInput) =>
    request<GoodsReceiptRequest>("/mobile/goods-receipt-requests", { method: "POST", body: JSON.stringify(body) }),
  listGoodsReceiptRequests: (status?: GoodsReceiptRequestStatus) =>
    request<GoodsReceiptRequest[]>(`/mobile/goods-receipt-requests${status ? `?status=${status}` : ""}`),
  getGoodsReceiptRequest: (id: string) => request<GoodsReceiptRequest>(`/mobile/goods-receipt-requests/${encodeURIComponent(id)}`),
  approveGoodsReceiptRequest: (id: string) =>
    request<GoodsReceiptRequest>(`/mobile/goods-receipt-requests/${encodeURIComponent(id)}/approve`, { method: "POST", body: "{}" }),
  rejectGoodsReceiptRequest: (id: string, reason: string) =>
    request<GoodsReceiptRequest>(`/mobile/goods-receipt-requests/${encodeURIComponent(id)}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  recordStockAdjustment: (body: StockAdjustmentInput) =>
    request<StockAdjustmentResult>("/mobile/stock-adjustments", { method: "POST", body: JSON.stringify(body) }),
  listPaymentMethods: () => request<PaymentMethodOption[]>("/mobile/payment-methods"),
  getStockValueReport: (locationId?: string) =>
    request<StockValueReport>(`/mobile/reports/stock-value${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  getProductPerformanceReport: (q: { startDate: string; endDate: string; timezoneOffsetMinutes: number; locationId?: string }) =>
    request<ProductPerformanceReport>(
      `/mobile/reports/product-performance?startDate=${q.startDate}&endDate=${q.endDate}&timezoneOffsetMinutes=${q.timezoneOffsetMinutes}${q.locationId ? `&locationId=${encodeURIComponent(q.locationId)}` : ""}`,
    ),
  listOnlineOrders: (q: { status?: string; search?: string; page?: number }) =>
    request<OnlineOrderList>(
      `/mobile/online-orders?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]])))}`,
    ),
  getOnlineOrder: (id: string) => request<OnlineOrder>(`/mobile/online-orders/${encodeURIComponent(id)}`),
  listPosterProducts: (search?: string) =>
    request<PosterProducts>(`/mobile/posters/products${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  getDropshipPriceReport: (q: { startDate: string; endDate: string; timezoneOffsetMinutes: number; search?: string; direction?: string; outcome?: string; offset?: number }) =>
    request<DropshipPriceReport>(
      `/mobile/reports/dropship-prices?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]])))}`,
    ),
  getCashUp: (q: { date: string; timezoneOffsetMinutes: number; locationId?: string; employeeId?: string }) =>
    request<MobileCashUp>(
      `/mobile/cash-up?date=${q.date}&timezoneOffsetMinutes=${q.timezoneOffsetMinutes}${q.locationId ? `&locationId=${encodeURIComponent(q.locationId)}` : ""}${q.employeeId ? `&employeeId=${encodeURIComponent(q.employeeId)}` : ""}`,
    ),
  getMpesaVerification: (locationId: string) => request<MpesaVerificationState>(`/mobile/mpesa/verification/${encodeURIComponent(locationId)}`),
  saveMpesaVerificationMode: (locationId: string, mode: MpesaVerificationMode) =>
    request<MpesaVerificationState>(`/mobile/mpesa/verification/${encodeURIComponent(locationId)}`, { method: "PUT", body: JSON.stringify({ mode }) }),
  connectMpesaVerification: (locationId: string) =>
    request<MpesaVerificationState>(`/mobile/mpesa/verification/${encodeURIComponent(locationId)}/connect`, { method: "POST" }),
  checkMpesaPayment: (body: { locationId: string; amountCents: number; claimKey: string }) =>
    request<MpesaPaymentMatch[]>("/mobile/mpesa/check-payment", { method: "POST", body: JSON.stringify(body) }),
  verifyMpesaCode: (body: { locationId: string; code: string; amountCents: number | null; claimKey: string }) =>
    request<MpesaVerifyResult>("/mobile/mpesa/verify", { method: "POST", body: JSON.stringify(body) }),
  verifyMpesaSaleCode: (body: { saleId: string; code: string; replacesCode: string | null }) =>
    request<MpesaVerifyResult>("/mobile/mpesa/verify-sale", { method: "POST", body: JSON.stringify(body) }),
  isMpesaConfigured: (locationId: string) =>
    request<{ configured: boolean }>(`/mobile/mpesa/configured?locationId=${encodeURIComponent(locationId)}`),
  sendMpesaPrompt: (body: { locationId: string; phone: string; amountCents: number }) =>
    request<{ checkoutRequestId: string; merchantRequestId: string }>("/mobile/mpesa/stk-push", { method: "POST", body: JSON.stringify(body) }),
  getMpesaStatus: (checkoutRequestId: string) =>
    request<MpesaStatusResult>("/mobile/mpesa/status", { method: "POST", body: JSON.stringify({ checkoutRequestId }) }),
  checkMpesaStatusNow: (checkoutRequestId: string) =>
    request<MpesaStatusResult>("/mobile/mpesa/status/check", { method: "POST", body: JSON.stringify({ checkoutRequestId }) }),
  getSettings: () => request<MobileSettings>("/mobile/settings"),
  updateBusinessProfile: (body: MobileBusinessProfile) =>
    request<{ success: true }>("/mobile/settings/business-profile", { method: "PUT", body: JSON.stringify(body) }),
  updateStorefrontDetails: (locationId: string, body: Omit<MobileStorefrontDetails, "id" | "locationName">) =>
    request<DocumentIdResult>(`/mobile/settings/storefronts/${locationId}`, { method: "PUT", body: JSON.stringify(body) }),
  createPaymentMethod: (body: { name: string; requiresReference: boolean }) =>
    request<MobilePaymentMethodAdmin>("/mobile/settings/payment-methods", { method: "POST", body: JSON.stringify(body) }),
  updatePaymentMethod: (id: string, body: { name?: string; isActive?: boolean; requiresReference?: boolean }) =>
    request<DocumentIdResult>(`/mobile/settings/payment-methods/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  /** Real, from-scratch checkout — SERVER recomputes every figure itself (see
   * mobile-checkout-service.ts), this body is a proposal, not a trusted total. `body.id` must be
   * minted client-side (crypto.randomUUID()) and resent UNCHANGED on any retry — that's the whole
   * idempotency mechanism, a retried id is a safe no-op rather than a second sale. */
  checkout: (body: CheckoutRequest) => request<CheckoutResult>("/mobile/sales", { method: "POST", body: JSON.stringify(body) }),
  listPurchases: (locationId?: string) =>
    request<PurchaseListItem[]>(`/mobile/purchases${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  getPurchase: (id: string) => request<PurchaseDetail>(`/mobile/purchases/${id}`),
  /** Rewrite a DRAFT purchase (intent "ordered" also places it). */
  updateDraftPurchase: (id: string, body: Omit<CreatePurchaseInput, "id">) =>
    request<{ id: string; status: string }>(`/mobile/purchases/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  /** productId → last buying price (purchases.create or products.edit only). */
  listProductCosts: () => request<Record<string, number>>("/mobile/products/costs"),
  createPurchase: (body: CreatePurchaseInput) =>
    request<{ id: string; purchaseNumber: string }>("/mobile/purchases", { method: "POST", body: JSON.stringify(body) }),
  markPurchaseOrdered: (id: string) => request<DocumentIdResult>(`/mobile/purchases/${id}/order`, { method: "POST" }),
  cancelPurchase: (id: string) => request<DocumentIdResult>(`/mobile/purchases/${id}/cancel`, { method: "POST" }),
  receivePurchaseGoods: (id: string, items: Array<{ purchaseItemId: string; receivingQuantity: number }>) =>
    request<DocumentIdResult>(`/mobile/purchases/${id}/receive`, { method: "POST", body: JSON.stringify({ items }) }),
  listRequisitions: () => request<RequisitionListItem[]>("/mobile/requisitions"),
  getRequisition: (id: string) => request<RequisitionDetail>(`/mobile/requisitions/${id}`),
  /** purchase_requisitions.approve only — the badge on the Requisitions tab. */
  countPendingRequisitions: () => request<{ pending: number }>("/mobile/requisitions/pending-count"),
  createRequisition: (body: CreateRequisitionInput) =>
    request<{ id: string; requisitionNumber: string }>("/mobile/requisitions", { method: "POST", body: JSON.stringify(body) }),
  updateRequisition: (id: string, body: UpdateRequisitionInput) =>
    request<RequisitionDetail>(`/mobile/requisitions/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  cancelRequisition: (id: string) => request<DocumentIdResult>(`/mobile/requisitions/${id}/cancel`, { method: "POST" }),
  rejectRequisition: (id: string, reason: string) =>
    request<DocumentIdResult>(`/mobile/requisitions/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  linkRequisitionItem: (id: string, itemId: string, productId: string) =>
    request<RequisitionDetail>(`/mobile/requisitions/${id}/link-item`, { method: "POST", body: JSON.stringify({ itemId, productId }) }),
  /** Same body as createPurchase — SERVER creates the purchase and approves the requisition together. */
  approveRequisition: (id: string, body: CreatePurchaseInput) =>
    request<{ id: string; purchaseId: string }>(`/mobile/requisitions/${id}/approve`, { method: "POST", body: JSON.stringify(body) }),
  /** A purchase credit note: some or all of one product off the purchase. */
  creditPurchaseLine: (id: string, body: { purchaseItemId: string; quantity: number; reason: string }) =>
    request<DocumentIdResult>(`/mobile/purchases/${id}/credit-notes`, { method: "POST", body: JSON.stringify(body) }),
  recordPurchasePayment: (id: string, body: PurchasePaymentInput) =>
    request<DocumentIdResult>(`/mobile/purchases/${id}/payments`, { method: "POST", body: JSON.stringify(body) }),
  listExpenseCategories: () => request<MobileExpenseCategory[]>("/mobile/expense-categories"),
  createExpenseCategory: (name: string) =>
    request<MobileExpenseCategory>("/mobile/expense-categories", { method: "POST", body: JSON.stringify({ name }) }),
  /** `id` minted client-side and resent unchanged on retry — SERVER treats a repeat as a no-op. */
  createExpense: (body: ExpenseInput & { id: string }) =>
    request<{ id: string; expenseNumber: string }>("/mobile/expenses", { method: "POST", body: JSON.stringify(body) }),
  updateExpense: (id: string, body: ExpenseInput) => request<DocumentIdResult>(`/mobile/expenses/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  /** The delivery note of an order still waiting for approval (numbered "To be issued"). */
  previewOrderDeliveryNote: (id: string) => request<MobileDeliveryNote>(`/mobile/order-requests/${id}/delivery-note-preview`),
  approveExpense: (id: string, paymentMessage?: string) =>
    request<DocumentIdResult>(`/mobile/expenses/${id}/approve`, { method: "POST", body: JSON.stringify(paymentMessage ? { paymentMessage } : {}) }),
  rejectExpense: (id: string, reason: string) =>
    request<DocumentIdResult>(`/mobile/expenses/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  archiveExpense: (id: string) => request<DocumentIdResult>(`/mobile/expenses/${id}/archive`, { method: "POST" }),
  getExpense: (id: string) => request<ExpenseListItem>(`/mobile/expenses/${encodeURIComponent(id)}`),
  listExpenses: (locationId?: string) =>
    request<ExpenseListItem[]>(`/mobile/expenses${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ""}`),
  listStockMovements: (locationId?: string, productId?: string) => {
    const params = new URLSearchParams();
    if (locationId) params.set("locationId", locationId);
    if (productId) params.set("productId", productId);
    const query = params.toString();
    return request<StockMovementRow[]>(`/mobile/stock-ledger${query ? `?${query}` : ""}`);
  },
  getSalesReportOverview: (period: SalesReportPeriodInput, locationId?: string) =>
    request<SalesReportOverview>(`/mobile/sales-report/overview?${periodQuery(period, locationId)}`),
  getSalesTrend: (period: SalesReportPeriodInput, locationId?: string) =>
    request<SalesTrendResult>(`/mobile/sales-report/trend?${periodQuery(period, locationId)}`),
  getSalesBreakdowns: (period: SalesReportPeriodInput, locationId?: string) =>
    request<SalesReportBreakdowns>(`/mobile/sales-report/breakdowns?${periodQuery(period, locationId)}`),
  getSalesTaxBreakdown: (period: SalesReportPeriodInput, locationId?: string) =>
    request<MobileTaxReport>(`/mobile/sales-report/tax?${periodQuery(period, locationId)}`),
  getShareRecipient: (entity: ShareDocumentEntity, entityId: string) =>
    request<ShareRecipient>(`/mobile/share-recipient?entity=${entity}&entityId=${encodeURIComponent(entityId)}`),
  createShareLink: (entity: ShareDocumentEntity, entityId: string, includePreview: boolean) =>
    request<ShareLinkResult>("/mobile/share-links", {
      method: "POST",
      body: JSON.stringify({ entity, entityId, includePreview }),
    }),
  getMyShift: () => request<MyShiftState>("/mobile/shifts/me"),
  startShift: () => request<MyShiftState>("/mobile/shifts/start", { method: "POST", body: "{}" }),
  endShift: (shiftId: string, finishedAt?: string) =>
    request<{ state: MyShiftState; shift: ShiftItem; summary: ShiftSummary }>("/mobile/shifts/end", {
      method: "POST",
      body: JSON.stringify({ shiftId, ...(finishedAt ? { finishedAt } : {}) }),
    }),
  listShifts: (q: { from?: string; to?: string; employeeId?: string } = {}) =>
    request<ShiftList>(`/mobile/shifts?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => Boolean(e[1]))).toString()}`),
  getShift: (id: string) => request<{ shift: ShiftItem; summary: ShiftSummary }>(`/mobile/shifts/${encodeURIComponent(id)}`),
  reopenShift: (id: string) => request<ShiftItem>(`/mobile/shifts/${encodeURIComponent(id)}/reopen`, { method: "POST", body: "{}" }),
  listWorkingHours: () => request<WorkingHoursListItem[]>("/mobile/working-hours"),
  getWorkingHours: (locationId: string) => request<WorkingHoursConfig | null>(`/mobile/working-hours/${locationId}`),
  saveWorkingHours: (locationId: string, body: WorkingHoursUpsertInput) =>
    request<WorkingHoursConfig>(`/mobile/working-hours/${locationId}`, { method: "PUT", body: JSON.stringify(body) }),
  toggleManualLock: (locationId: string, locked: boolean) =>
    request<WorkingHoursConfig>(`/mobile/working-hours/${locationId}/toggle-manual-lock`, { method: "POST", body: JSON.stringify({ locked }) }),
};

/** The actual PDF file — a plain cross-origin link (not a fetch), so this is a real file download
 * that never navigates the page away, which matters inside an installed PWA (see SalesTab's own
 * notes on why the Owner App doesn't redirect to the SHARE app for anything). */
export function getShareDownloadUrl(token: string): string {
  return `${API_URL}/share/${token}/download`;
}
