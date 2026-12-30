import type { PurchaseCreditNote } from "@/lib/purchase-credit";
import type { ProductUnitConfig } from "./product-units";
export type MobilePeriod = "today" | "week" | "month";

export type PaymentMethodBreakdownEntry = {
  paymentMethodName: string;
  revenueCents: number;
  transactionCount: number;
  percentOfTotal: number;
};

export type SalesTopProduct = {
  productId: string;
  productName: string;
  quantitySold: number;
  revenueCents: number;
};

/** One row of the Sales Report's "Products Sold" list (DESKTOP's SalesProductSold). */
export type SalesProductSold = SalesTopProduct & {
  unitOfMeasure: string | null;
  /** quantitySold when the product has several units ("12.5 kg"); null otherwise. */
  quantityLabel: string | null;
  costCents: number;
  marginCents: number;
  marginPercent: number;
  percentOfRevenue: number;
};

export type SalesSnapshot = {
  revenueCents: number;
  transactionCount: number;
  paymentMethodBreakdown: PaymentMethodBreakdownEntry[];
  topProducts: SalesTopProduct[];
};

export type ExpensesAndProfit = {
  expensesCents: number;
  purchasesPaidCents: number;
  salariesPaidCents: number;
  serviceChargeCostsCents: number;
  totalExpensesCents: number;
  netRevenueCents: number;
  netProfitCents: number;
};

export type StockAlertProduct = {
  productId: string;
  productName: string;
  quantity: number;
  reorderLevel: number;
};

export type StockAlerts = {
  lowStockCount: number;
  outOfStockCount: number;
  lowStockProducts: StockAlertProduct[];
  outOfStockProducts: { productId: string; productName: string }[];
};

export type CustomerOverLimit = {
  customerId: string;
  customerName: string;
  outstandingCents: number;
  creditLimitCents: number;
};

export type OutstandingCredit = {
  totalOutstandingCents: number;
  debtorCount: number;
  customersOverLimit: CustomerOverLimit[];
};

export type OwnerDashboard = {
  period: MobilePeriod;
  periodStart: string;
  periodEnd: string;
  currency: string;
  sales: SalesSnapshot;
  expensesAndProfit: ExpensesAndProfit;
  stock: StockAlerts;
  credit: OutstandingCredit;
  /** The signed-in employee's own sales, same SalesSnapshot shape as `sales` above but scoped to
   * them — powers the Cashier dashboard variant's personal stat cards. */
  mySales: SalesSnapshot | null;
  /** The individual transactions behind mySales — most recent first, capped at 20. Powers the
   * Cashier dashboard variant's "My sales today" activity list. */
  myRecentSales: MyRecentSale[] | null;
  /** Distinct sales, storefront-scoped, with a void or return request still pending today —
   * intentionally not a money figure, so it's fine to show on the Cashier dashboard too. */
  pendingApprovalsToday: number;
};

export type MyRecentSale = {
  id: string;
  documentNumber: string | null;
  occurredAt: string;
  amountCents: number;
};

export type MobileSessionInfo = {
  /** A role the business made itself (not Super Admin / Manager / Cashier / Storekeeper): it gets the
   * permission-built Team dashboard, never the business figures. */
  customRole?: boolean;
  afterSalesCrud: boolean;
  /** Lets the Employees tab tell "this is you" apart — own PIN change allowed, own status/role
   * change blocked (SERVER enforces the same in mobile-employees-service.ts). */
  employeeId: string;
  employeeName: string;
  roleName: string | null;
  currency: string;
  /** Module -> allowed actions, same shape as DESKTOP's own PermissionsMap — gates which tabs/
   * actions this employee sees. A module absent means no access, same convention as DESKTOP. */
  permissions: Record<string, string[]>;
  /** This employee's own assigned branch — null for a branch-less employee. Checkout resolves
   * "which storefront am I selling from" from this, no picker (mobile checkout is always scoped to
   * the signed-in employee's own branch in this phase). */
  branchId: string | null;
  branchName: string | null;
  /** Pre-fills the "Include storefront information" checkbox's initial value on a brand-new sale/
   * invoice/quotation — see SERVER's Location["defaultIncludeBusinessInfo"] doc comment. Null for a
   * branch-less employee; every create form falls back to true in that case. */
  defaultIncludeBusinessInfo: boolean | null;
  /** Tenant-wide tax defaults — Checkout needs these alongside each product's own pricesTaxInclusive
   * override (see ProductListItem) to compute the real tax-inclusive total, matching what SERVER
   * enforces authoritatively at submit time. */
  vatRatePercent: number;
  pricesTaxInclusive: boolean;
  /** Business Profile "Editing existing invoices: Disabled" — hides the Edit Invoice button; SERVER
   * rejects the edit call regardless. */
  invoiceEditsDisabled: boolean;
  /** Admin "Invoice stock from Main Store" toggle — shows the Stock From picker on invoices and on
   * Convert to Invoice; SERVER refuses a Main Store invoice regardless when it's off. */
  invoiceStockFromMainStore: boolean;
  /** Admin "Social posters" toggle — Poster buttons only show when true (SERVER refuses otherwise). */
  postersEnabled?: boolean;
  /** Admin-set custom profiles (lib/custom-profiles.ts): this business's own wording and behaviour. */
  customProfiles?: string[];
  /** The business has an online store — the Online Orders screen only shows then (absent on an
   * older SERVER = no). */
  onlineStore?: boolean;
  /** Mark Point (lib/mark-point.ts) — absent from an older SERVER, which reads as off. */
  markPointEnabled: boolean;
  markPoint: number | null;
  markPointStrict: boolean;
  /** Server-authoritative — see SERVER's Role.isSuperAdmin doc comment. Gates the Working Hours tab
   * (view AND edit are Super-Admin-exclusive, not a delegable module/action permission). */
  isSuperAdmin: boolean;
  /** Blue Ledger subscription status for the overdue / short-balance warnings (lib/billing-warnings.ts).
   * Absent from an older SERVER. */
  billing?: {
    licenseStatus: string;
    subscriptionType: string | null;
    nextDueDate: string | null;
    walletBalanceCents: number | null;
    pricePerPeriodCents: number | null;
  };
};

export type Employee = {
  afterSalesCrud: boolean;
  id: string;
  employeeCode: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  alternativePhone: string | null;
  email: string | null;
  department: string | null;
  jobTitle: string | null;
  hireDate: string | null;
  status: string;
  roleId: string | null;
  branchId: string | null;
  roleName: string | null;
  /** This employee's role is THE Super Admin role — only another Super Admin may change their access. */
  isSuperAdmin: boolean;
  branchName: string | null;
};

/** Mirrors DESKTOP's EMPLOYEE_STATUS_OPTIONS. */
export type EmployeeStatusValue = "active" | "suspended" | "terminated";

export type MobileRole = {
  id: string;
  roleName: string;
  isSuperAdmin: boolean;
};

/** Roles & Permissions — one role with what it can do (SERVER mobile-roles-service.ts). */
export type MobileRoleDetail = MobileRole & {
  description: string | null;
  permissions: Record<string, string[]>;
  isSystemRole: boolean;
  employeeCount: number;
  /** What "Restore defaults" sets it back to; null for a custom role or Super Admin. */
  defaultPermissions: Record<string, string[]> | null;
};

export type RoleInput = {
  roleName: string;
  description: string | null;
  permissions: Record<string, string[]>;
};

/** The optional profile fields (DESKTOP's Employee form minus photo/salary defaults). */
export type EmployeeProfileInput = {
  middleName: string | null;
  gender: "female" | "male" | "other" | null;
  dateOfBirth: string | null;
  alternativePhone: string | null;
  email: string | null;
  department: string | null;
  jobTitle: string | null;
  hireDate: string | null;
};

export type CreateEmployeeInput = Partial<EmployeeProfileInput> & {
  employeeCode: string;
  firstName: string;
  lastName: string;
  phone?: string;
  roleId: string;
  branchId: string | null;
  pin: string;
};

/** Body for PATCH /mobile/employees/:id/details — the whole profile at once. */
export type UpdateEmployeeDetailsInput = EmployeeProfileInput & {
  employeeCode: string;
  firstName: string;
  lastName: string;
  phone: string | null;
};

/** Every field optional — Suspend/Reactivate sends just `status`, Edit Access sends role + branch. */
export type UpdateEmployeeAccessInput = {
  afterSalesCrud?: boolean;
  roleId?: string;
  branchId?: string | null;
  status?: EmployeeStatusValue;
};

export type SalaryLineItem = { name: string; amountCents: number };

export type Salary = {
  id: string;
  payslipNumber: string;
  payPeriod: string;
  basicSalaryCents: number;
  allowances: SalaryLineItem[];
  deductions: SalaryLineItem[];
  allowancesCents: number;
  deductionsCents: number;
  netPayCents: number;
  paymentMethodName: string | null;
  paymentReference: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
};

/** `locationType` comes back from /mobile/locations only ("distribution_center" = the Main Store). */
export type MobileLocation = {
  id: string;
  locationName: string;
  locationType?: string;
};

/** Mirrors SERVER's SaleStatusFlags (mobile-sales-service.ts) exactly — a completed sale can
 * independently have a void request and a return request, each with its own approved/pending/
 * rejected lifecycle. Void/return only apply to receipts, same as DESKTOP. */
export type SaleStatusFlags = {
  approvedVoid: boolean;
  pendingVoid: boolean;
  rejectedVoid: boolean;
  approvedReturn: boolean;
  pendingReturn: boolean;
  rejectedReturn: boolean;
};

export type SaleListItem = SaleStatusFlags & {
  id: string;
  /** Null (verification wasn't in play) shows nothing. */
  mpesaVerification?: "verified" | "unverified" | null;
  receiptNumber: string | null;
  customerName: string | null;
  employeeName: string;
  locationName: string;
  locationId: string;
  paymentMethodName: string | null;
  itemCount: number;
  grandTotalCents: number;
  saleStatus: string;
  completedAt: string | null;
  createdAt: string;
  hasDeliveryNote: boolean;
  deliveryIsDelivered: boolean | null;
  currency: string;
};

/** Mirrors SERVER's SharedDocumentResult (share-service.ts) exactly — same view-model the Share
 * feature's public page and DESKTOP's own downloaded PDF both render from, reused here verbatim so
 * the Owner App's document view can never show different numbers. */
export type SharedLineItem = {
  name: string;
  sku: string | null;
  quantity: number;
  unitPriceCents: number;
  discountAmountCents: number;
  taxAmountCents: number;
  lineTotalCents: number;
  /** Client request: groups this line under a named section (e.g. "Lighting") on the document —
   * null for every service-charge/delivery-fee line and for any product line that never opted
   * into a section. Mirrors SERVER's SharedLineItem["sectionLabel"]. */
  sectionLabel: string | null;
};

/** One titled free-text block below an invoice/quotation's items (e.g. "Installation
 * Instructions") — mirrors SERVER's SharedNotesSection. */
export type SharedNotesSection = {
  title: string;
  body: string;
};

export type SharedPayment = {
  receivedAt: string;
  paymentMethodName: string;
  reference: string | null;
  receivedByName: string;
  amountCents: number;
};

export type PricedDocumentKind = "receipt" | "invoice" | "quotation";

export type TaxType = "vat" | "exempted" | "zero_rated";

export type TaxPricingMode = "inclusive" | "exclusive";

export type TaxBreakdownEntry = {
  taxType: TaxType;
  /** Which pricing mode this row's lines used — "vat" splits into a separate row per mode present.
   * Always null for exempted/zero-rated. */
  pricingMode: TaxPricingMode | null;
  netCents: number;
  taxCents: number;
  grossCents: number;
};

export type SharedDocument = Partial<SaleStatusFlags> & {
  /** Only from /mobile/sales/:id and /mobile/quotations/:id, not the shared view-model itself. */
  mpesaVerifications?: MpesaVerifications | null;
  /** Only from /mobile/sales/:id: withholding VAT (lib/withholding-vat.ts) — what Record Payment
   * pre-fills for a withholding customer (null once taken), and the certificate of one taken. */
  withholding?: { suggestedCents: number | null; takenCents: number; certificate: string | null } | null;
  locationId?: string | null;
  documentKind: PricedDocumentKind;
  businessName: string;
  physicalAddress: string | null;
  primaryPhone: string | null;
  receiptHeader: string | null;
  receiptFooter: string | null;
  currency: string;
  documentNumber: string | null;
  dateLabel: string;
  employeeName: string;
  branchName: string;
  customerName: string | null;
  items: SharedLineItem[];
  extraLines: SharedLineItem[];
  subtotalCents: number;
  discountAmountCents: number;
  taxAmountCents: number;
  /** The subset of taxAmountCents actually ADDED to reach grandTotalCents (exclusive-priced lines
   * only) — what the "Total Tax" summary row shows, computed once server-side. */
  addedTaxCents: number;
  taxBreakdown: TaxBreakdownEntry[];
  /** Whether the Tax Breakdown section should actually render on this document — see SERVER's
   * Sale/Quotation Prisma model doc comment for the same field. taxBreakdown itself is always
   * present regardless. */
  includeTaxBreakdown: boolean;
  /** Whether this document shows ANY shop identity — see SERVER's Sale/Quotation Prisma model doc
   * comment for the same field. When false, businessName/etc. already come through as a generic
   * heading with everything else null/empty — this flag itself isn't needed by any render logic
   * here, just carried through for type parity with SERVER's SharedDocumentResult. */
  includeBusinessInfo: boolean;
  /** Whether this document has a delivery note attached — gates the "View Delivery Note" button on
   * DocumentDetailModal, same signal SERVER's SharedDocumentResult carries. */
  hasDeliveryNote: boolean;
  /** Null when hasDeliveryNote is false. */
  deliveryIsDelivered: boolean | null;
  vatRatePercent: number;
  grandTotalCents: number;
  paymentMethodName: string | null;
  paymentReference: string | null;
  amountReceivedCents: number | null;
  changeGivenCents: number | null;
  payments: SharedPayment[];
  transactionType: string | null;
  notes: string | null;
  /** Client request: any number of additional titled note blocks below notes — see
   * SharedNotesSection's own doc comment. Defaults to []. */
  notesSections: SharedNotesSection[];
  dueDate: string | null;
  balanceDueCents: number | null;
  /** Approved credit notes on an invoice. */
  creditedCents?: number | null;
  paymentStatus: string | null;
  validUntil: string | null;
  quotationStatus: string | null;
};

/** "credit_note": entityId is the return (SERVER builds the credit note from it). */
export type ShareDocumentEntity =
  | "sale"
  | "quotation"
  | "customer_statement"
  | "sale_delivery"
  | "quotation_delivery"
  | "credit_note";

/** The customer a document is shared to — pre-fills the Share sheet (mobile /share-recipient). */
export type ShareRecipient = {
  name: string | null;
  phone: string | null;
  email: string | null;
};

export type ShareLinkResult = { url: string; message: string };

/** Non-pricing view-model for an attached delivery note — mirrors SERVER's SharedDeliveryNoteResult
 * exactly (see share-service.ts's own doc comment for why it carries no fee/cost figures). */
/** One line of goods on a delivery note: name, "Brand / Category", quantity — never a price. */
export type DeliveryGoodsLine = {
  name: string;
  detail: string | null;
  quantity: string;
};

export type DeliveryRiderDetails = {
  name: string;
  phone: string | null;
  company: string | null;
  vehicleDescription: string | null;
};

export type MobileDeliveryNote = {
  documentKind: "delivery_note";
  /** Logistic Details entered when the goods were dispatched (absent from an older server). */
  logistics?: {
    mode?: string;
    vehicleNo?: string;
    driverName?: string;
    deliveryDate?: string;
    deliveryTime?: string;
    customerPhone?: string;
    customerPhone2?: string;
    contactPhone?: string;
    contactPhone2?: string;
  } | null;
  /** The document's customer, and a Customer Order Request's planned delivery date (absent from an older server). */
  customerName?: string | null;
  plannedDeliveryDate?: string | null;
  businessName: string;
  physicalAddress: string | null;
  primaryPhone: string | null;
  deliveryNoteNumber: string;
  sourceDocumentLabel: string;
  sourceDocumentNumber: string | null;
  dateLabel: string;
  recipientName: string;
  country: string | null;
  town: string | null;
  deliveryAddress: string;
  deliveryNotes: string | null;
  riderName: string | null;
  riderPhone: string | null;
  riderCompany: string | null;
  riderVehicleDescription: string | null;
  /** Riders going out with the main one, in full (absent from an older server). */
  otherRiderDetails?: DeliveryRiderDetails[];
  /** The goods it carries, no prices (absent from an older server). */
  goods?: DeliveryGoodsLine[];
  isDelivered: boolean;
  deliveredAt: string | null;
};

/** Backs the "Request Return" form's item/quantity picker on a receipt — see SERVER's
 * getSaleReturnableItems (mobile-sales-service.ts) for the full doc comment on why this is a
 * separate raw lookup, not the display-only SharedDocument shape. */
export type MobileReturnableItem = {
  unitOfMeasure: string | null;
  unitConfig: ProductUnitConfig | null;
  saleItemId: string;
  productId: string;
  productName: string;
  quantitySold: number;
  alreadyReturnedQuantity: number;
  remainingQuantity: number;
  unitPriceCents: number;
};

export type RequestSaleReturnInput = {
  reason: string;
  notes?: string;
  items: Array<{ saleItemId: string; quantity: number }>;
  /** Return now instead of requesting (approvals.approve only — SERVER checks). */
  approveNow?: boolean;
};

/** A void or return waiting in the Approvals tab (SERVER's mobile-sale-adjustments-service.ts). */
export type MobilePendingSaleAdjustment = {
  kind: "void" | "return";
  id: string;
  saleId: string;
  documentNumber: string | null;
  saleGrandTotalCents: number;
  amountCents: number;
  locationName: string;
  reason: string;
  notes: string | null;
  requestedByName: string;
  requestedAt: string;
  lines: string[];
  currency: string;
  /** Against an invoice: a return there is a credit note. */
  isInvoice: boolean;
};

export type InvoiceListItem = {
  id: string;
  invoiceNumber: string | null;
  customerName: string | null;
  employeeName: string;
  locationName: string;
  locationId: string;
  grandTotalCents: number;
  amountPaidCents: number;
  balanceDueCents: number;
  dueDate: string | null;
  paymentStatus: string;
  createdAt: string;
  currency: string;
};

/** companyName: optional company the customer belongs to (absent from an older SERVER). */
export type MobileCustomer = {
  id: string;
  name: string;
  phone: string;
  customerCode: string;
  companyName?: string | null;
  physicalAddress?: string | null;
  /** A custom profile's sales region (lib/custom-profiles.ts salesRegions). */
  salesRegion?: string | null;
  /** Default payment terms (custom profile "customerPaymentTerms"): 0 = cash before delivery, else days; null = per order. */
  paymentTermsDays?: number | null;
};

export type MobileCustomerDetail = {
  id: string;
  customerCode: string;
  customerType: "retail" | "wholesale" | "corporate" | "walk_in" | "personal";
  name: string;
  phone: string;
  companyName?: string | null;
  salesRegion?: string | null;
  email: string | null;
  kraPin: string | null;
  physicalAddress: string | null;
  creditLimitCents: number | null;
  paymentTermsDays?: number | null;
  /** A KRA withholding VAT agent: keeps 2% of each invoice's pre-VAT value (lib/withholding-vat.ts). */
  withholdsVat?: boolean;
  notes: string | null;
  status: string;
  /** Who handles this customer: whoever created it first, then the others (absent from an older server). */
  salesPeople?: Array<{ id: string; name: string }>;
  /** Everyone who can be added, for someone allowed to change the list; null otherwise. */
  assignableSalesPeople?: Array<{ id: string; name: string }> | null;
};

export type MobileSupplierDetail = {
  supplierType: SupplierType;
  /** "USD": purchases, payments and balances show dollars next to shillings (lib/currency.ts). */
  currency: "KES" | "USD";
  id: string;
  supplierCode: string;
  businessName: string;
  contactPerson: string | null;
  phone1: string;
  phone2: string | null;
  email: string | null;
  kraPin: string | null;
  town: string | null;
  physicalAddress: string | null;
  paymentOption: "cash" | "mpesa" | "bank_transfer" | "other";
  mpesaName: string | null;
  mpesaNumber: string | null;
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  creditLimitCents: number | null;
  notes: string | null;
  status: string;
};

/** Customers tab list item — what they currently owe across unpaid invoices (SERVER computes it the
 * same way DESKTOP's own debtor balance does: total − paid − approved returns, voided excluded). */
export type MobileCustomerWithBalance = MobileCustomer & {
  balanceDueCents: number;
  unpaidInvoiceCount: number;
  /** First names of the salespeople handling them (custom profile feature "ownRecordsOnly"; absent from an older server). */
  salesPeople?: string[];
  /** null = no credit limit; available = the limit less unpaid invoices and pending pay-later orders (absent from an older server). */
  creditLimitCents?: number | null;
  creditAvailableCents?: number | null;
};

export type MobileOutstandingInvoice = {
  id: string;
  invoiceNumber: string;
  issuedAt: string;
  dueDate: string | null;
  grandTotalCents: number;
  amountPaidCents: number;
  outstandingCents: number;
  paymentStatus: string;
  /** Withholding VAT Collect Payment will take on it (0 unless the customer withholds; absent from an older server). */
  withholdingCents?: number;
};

export type MobileCustomerDebt = {
  customerId: string;
  customerName: string;
  totalDueCents: number;
  /** Of the total, what the customer keeps as withholding VAT; the rest is the cash due. */
  withholdingDueCents?: number;
  invoices: MobileOutstandingInvoice[];
};

export type CollectCustomerPaymentInput = {
  /** Minted client-side, resent unchanged on retry — SERVER never applies the same payment twice. */
  id: string;
  paymentMethodId: string;
  amountCents: number;
  reference: string | null;
  notes: string | null;
};

export type CollectCustomerPaymentResult = {
  allocations: Array<{
    saleId: string;
    invoiceNumber: string;
    amountCents: number;
  }>;
  remainingDueCents: number;
};

export type CreateCustomerInput = {
  name: string;
  phone: string;
  physicalAddress?: string | null;
  salesRegion?: string | null;
};

export type MobileRider = {
  id: string;
  name: string;
  phone: string;
  vehicleDescription: string | null;
};

export type CreateRiderInput = {
  name: string;
  phone: string;
  vehicleDescription?: string;
};

export type SharedStatementInvoiceLine = {
  id: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  grandTotalCents: number;
  amountPaidCents: number;
  balanceDueCents: number;
  paymentStatus: string;
};

export type QuotationListItem = {
  id: string;
  quotationNumber: string;
  customerName: string | null;
  employeeName: string;
  locationName: string;
  locationId: string;
  grandTotalCents: number;
  /** Null means the quotation never expires — see computeQuotationStatus. */
  validUntil: string | null;
  status: string;
  createdAt: string;
  currency: string;
};

export type TransactionDirection = "in" | "out";
export type TransactionSourceType =
  "sale" | "sale_return" | "purchase" | "expense" | "salary";
export type TransactionPartyLabel =
  "Customer" | "Supplier" | "Employee" | "For";

export type TransactionRow = {
  id: string;
  transactionCode: string;
  /** Only on an M-Pesa money-in row with verification in play; absent/null shows nothing. */
  mpesaVerification?: "verified" | "unverified" | null;
  occurredAt: string;
  locationName: string;
  paymentMethodName: string | null;
  processedByName: string;
  partyName: string | null;
  partyLabel: TransactionPartyLabel;
  sourceType: TransactionSourceType;
  direction: TransactionDirection;
  amountCents: number;
  status: "complete" | "failed";
  currency: string;
};

export type SalesReportMode =
  "daily" | "weekly" | "monthly" | "yearly" | "custom";

export type SalesReportPeriodInput =
  | { mode: "daily" | "weekly" | "monthly" | "yearly"; anchor: string }
  | { mode: "custom"; startDate: string; endDate: string };

export type SalesReportOverview = {
  mode: SalesReportMode;
  label: string;
  startDate: string;
  endDate: string;
  currency: string;
  totalRevenueCents: number;
  totalRevenueChangePercent: number | null;
  /** "approved" = invoices count the day they're made (custom profile feature salesOnApproval). Absent from an older server. */
  revenueBasis?: "cash" | "approved";
  /** Every shilling received, old balances included, less refunds. */
  moneyInCents?: number;
  moneyInChangePercent?: number | null;
  /** How many payments came in (cash sales + invoice payments, old balances included). */
  moneyInCount?: number;
  /** Every money movement, in and out — the Transactions tab's rows for the period. */
  moneyMovementCount?: number;
  netRevenueCents: number;
  netRevenueChangePercent: number | null;
  totalExpensesCents: number;
  totalExpensesChangePercent: number | null;
  netProfitCents: number;
  netProfitChangePercent: number | null;
  transactionCount: number;
  averageSaleCents: number;
  itemsSold: number;
  spansMultipleDays: boolean;
  averageDailyRevenueCents: number;
  topProducts: SalesTopProduct[];
  productsSold: SalesProductSold[];
  paymentSplit: PaymentMethodBreakdownEntry[];
  /** Purchases (goods + shipping) actually paid to suppliers this period — "Total Capital
   * Invested." Informational only, never folded into totalExpensesCents/netProfitCents. */
  purchasesPaidCents: number;
};

export type SalesTrendPoint = {
  periodLabel: string;
  periodStart: string;
  revenueCents: number;
  transactionCount: number;
  isSelected: boolean;
};
export type SalesTrendResult = {
  mode: SalesReportMode;
  points: SalesTrendPoint[];
};

export type SalesByStorefrontRow = {
  locationId: string;
  locationName: string;
  revenueCents: number;
  transactionCount: number;
  averageSaleCents: number;
  percentOfTotal: number;
};

export type SalesByEmployeeRow = {
  employeeId: string;
  employeeName: string;
  branchName: string | null;
  revenueCents: number;
  transactionCount: number;
  averageSaleCents: number;
  percentOfTotal: number;
};

export type SalesReportBreakdowns = {
  byStorefront: SalesByStorefrontRow[];
  byEmployee: SalesByEmployeeRow[];
};

export type MobileTaxTopProductRow = {
  productId: string;
  productName: string;
  sku: string;
  taxType: TaxType;
  quantitySold: number;
  netCents: number;
  taxCents: number;
  grossCents: number;
};

export type MobileTaxReport = {
  vatRatePercent: number;
  byCategory: TaxBreakdownEntry[];
  totalNetCents: number;
  totalTaxCents: number;
  totalGrossCents: number;
  topTaxedProducts: MobileTaxTopProductRow[];
};

export type ProductListItem = {
  /** Custom profile feature "rawMaterials": bought and stocked, never sold (absent from an older server). */
  isRawMaterial?: boolean;
  /** Base unit + selling in several units — see lib/product-units.ts. */
  unitOfMeasure: string | null;
  unitConfig: ProductUnitConfig | null;
  id: string;
  name: string;
  sku: string;
  /** Matched by a scan (camera or hardware scanner) at Checkout — null when the product has none. */
  barcode: string | null;
  categoryName: string | null;
  /** First website photo (thumbnail) — null/absent when the product has none. */
  imageUrl?: string | null;
  /** Preview only for the Checkout cart — SERVER always recomputes the real total from the actual
   * Product row at checkout time, never trusts what this list showed. */
  sellingPriceCents: number;
  taxType: string;
  /** This product's own inclusive/exclusive override, or null to fall back to the tenant default
   * (MobileSessionInfo.pricesTaxInclusive) — see resolveProductTaxConfig in lib/tax.ts. */
  pricesTaxInclusive: boolean | null;
  /** The floor a cashier's price override/discount can never push this line below — null means no
   * floor. See CheckoutTab's price-override field. */
  minimumPriceCents: number | null;
  /** Auto-pricing at a quantity threshold — null wholesalePriceCents or a zero/negative
   * wholesaleMinQuantity means this product has no wholesale tier at all. */
  wholesalePriceCents: number | null;
  wholesaleMinQuantity: number;
  reorderLevel: number;
  mainStoreQuantity: number | null;
  storefrontQuantity: number;
  /** Same total as storefrontQuantity, broken out per storefront — every active storefront-type
   * location appears here, even at 0. */
  storefrontBreakdown: {
    locationId: string;
    locationName: string;
    quantity: number;
  }[];
  totalQuantity: number;
  lowStock: boolean;
  outOfStock: boolean;
  /** Variants (see lib/variants.ts) — null/absent when the product has none. */
  variants?: MobileProductVariants | null;
  /** "active" | "inactive" (archived). Only the Products tab's includeAll list ever has inactive ones. */
  status: string;
  /** False for a non-stock item (e.g. a service) — again only in the includeAll list. */
  trackStock: boolean;
  /** Set when this product's stock follows a dropship supplier: the figure is the supplier's, and
   * manual stock changes are refused. asOf = when that supplier's devices last reached the server. */
  stockSource?: { supplierName: string; asOf: string | null } | null;
};

export type MobileCategory = { id: string; name: string };

export type MobileBusinessProfile = {
  businessName: string;
  contactPhone: string | null;
  alternativePhone: string | null;
  email: string | null;
  website: string | null;
  kraPin: string | null;
  cityTown: string | null;
  physicalAddress: string | null;
  vatRatePercent: number;
  pricesTaxInclusive: boolean;
};

export type MobileStorefrontDetails = {
  id: string;
  locationName: string;
  phone: string | null;
  email: string | null;
  physicalAddress: string | null;
  receiptHeader: string | null;
  receiptFooter: string | null;
};

export type MobilePaymentMethodAdmin = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  requiresReference: boolean;
  isSystemMethod: boolean;
};

export type MobileSettings = {
  profile: MobileBusinessProfile;
  storefronts: MobileStorefrontDetails[];
  paymentMethods: MobilePaymentMethodAdmin[];
};

export type ProductTaxTypeValue = "vat" | "exempted" | "zero_rated";

/** Body for creating/updating a product — the day-to-day subset of DESKTOP's own Product form.
 * Blank sku on create = SERVER mints one ("PROD-M3-000012"). */
export type ProductInput = {
  name: string;
  sku?: string;
  barcode: string | null;
  categoryId: string | null;
  storefrontId: string | null;
  unitOfMeasure: string | null;
  /** Selling in several units — see lib/product-units.ts. */
  unitConfig: ProductUnitConfig | null;
  description: string | null;
  buyingPriceCents: number;
  sellingPriceCents: number;
  wholesalePriceCents: number | null;
  wholesaleMinQuantity: number;
  minimumPriceCents: number | null;
  taxType: ProductTaxTypeValue;
  pricesTaxInclusive: boolean | null;
  reorderLevel: number;
  trackStock: boolean;
  allowNegativeStock: boolean;
  /** Custom profile feature "rawMaterials". Left out, it stays as it is. */
  isRawMaterial?: boolean;
};

export type CreateProductInput = ProductInput & {
  openingStock: { locationId: string; quantity: number } | null;
  /** Filled from the shared product catalogue: SERVER copies its brand and photo. */
  catalogueId?: string | null;
};

/** One product from the shared catalogue (SERVER lib/product-catalogue.ts): what other businesses
 * sell, merged, with the typical (median) prices; never any stock or which shops sell it. */
export type CatalogueProduct = {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  categoryName: string | null;
  description: string | null;
  unitOfMeasure: string | null;
  unitConfig: ProductUnitConfig | null;
  taxType: string;
  pricesTaxInclusive: boolean | null;
  image: { url: string; thumbUrl: string | null } | null;
  sellingPriceCents: number;
  buyingPriceCents: number;
  shopCount: number;
  sameType: boolean;
  alreadyYours: boolean;
};

export type ProductEditData = Omit<ProductInput, "sku" | "taxType"> & {
  id: string;
  sku: string;
  status: string;
  taxType: string;
  hasVariants: boolean;
};

export type StockAdjustmentMode = "add" | "remove" | "count";

export type StockAdjustmentInput = {
  /** Minted client-side, resent unchanged on retry — SERVER treats a repeat as a no-op. */
  id: string;
  productId: string;
  locationId: string;
  mode: StockAdjustmentMode;
  addReason?: "purchase" | "return" | "opening_stock";
  /** add/remove: how many; count: the physical count itself. */
  quantity: number;
  notes: string | null;
};

export type StockAdjustmentResult = {
  id: string;
  previousQuantity: number;
  newQuantity: number;
};

export type MobileProductVariants = {
  mode: "shared" | "separate";
  /** separate stock: the group every sibling shares */
  groupId: string | null;
  title: string | null;
  options: { name: string; values: string[] }[];
  /** shared stock: the sellable variants (priceCents null = the product's own price) */
  shared: {
    key: string;
    values: Record<string, string>;
    label: string;
    priceCents: number | null;
    sku: string | null;
    barcode: string | null;
  }[];
  /** separate stock: this product's own option values + label */
  values: Record<string, string>;
  label: string | null;
};

/** `code` "MPESA" (DESKTOP's own seeded code) is what Checkout offers an STK prompt for. */
export type PaymentMethodOption = {
  id: string;
  name: string;
  code: string;
  requiresReference: boolean;
};

export type StockValueReport = {
  currency: string;
  /** Distinct products with at least one unit on hand. */
  productsInStock: number;
  /** Active, stock-tracked products with nothing on hand. */
  productsOutOfStock: number;
  totalUnits: number;
  costValueCents: number;
  retailValueCents: number;
  locations: Array<{
    locationId: string;
    locationName: string;
    isMainStore: boolean;
    productCount: number;
    totalUnits: number;
    costValueCents: number;
    retailValueCents: number;
    lowStockCount: number;
    outOfStockCount: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    units: number;
    unitsLabel: string;
    costValueCents: number;
    retailValueCents: number;
  }>;
  /** Highest value at selling price first (top 15). */
  topProductsAtSelling?: StockValueReport["topProducts"];
};

export type ProductPerformanceReport = {
  currency: string;
  startDate: string;
  endDate: string;
  bestSelling: Array<{
    productId: string;
    name: string;
    sku: string;
    quantitySold: number;
    revenueCents: number;
    costCents: number;
    profitCents: number;
  }>;
  /** daysSinceLastSale null = no sale within lookbackDays. */
  slowMoving: Array<{
    productId: string;
    name: string;
    sku: string;
    quantitySoldInPeriod: number;
    daysSinceLastSale: number | null;
  }>;
  lookbackDays: number;
};

export type MobileCashUp = {
  date: string;
  locationId: string | null;
  locationName: string | null;
  employeeId: string | null;
  currency: string;
  byMethod: Array<{
    paymentMethodId: string;
    name: string;
    isCash: boolean;
    amountCents: number;
    count: number;
  }>;
  totalCollectedCents: number;
  salesCount: number;
  voidedCount: number;
  refundsCents: number;
  cashExpensesCents: number;
  expectedCashCents: number;
  byCashier: Array<{
    employeeId: string;
    name: string;
    amountCents: number;
    salesCount: number;
  }> | null;
};

export type MpesaStatusResult = {
  status: string;
  message: string;
  mpesaReceiptNumber: string | null;
  amountCents: number;
  phone: string;
};

/** One line in the Checkout cart — a client-side PREVIEW only. quantity/discountAmountCents are the
 * only fields that actually reach SERVER (see CheckoutRequest below); unitPriceCents/lineTotalCents
 * here exist purely to show the cashier a running total before they submit. */
export type CheckoutCartLine = {
  /** Selling in several units (lib/product-units.ts): quantity and unitPriceCents below stay in the
   * base unit; these say how to show them. Optional so a parked sale saved before units still loads. */
  unitOfMeasure?: string | null;
  unitConfig?: ProductUnitConfig | null;
  /** The unit this line is being sold in; null = the base unit. */
  unitCode?: string | null;
  /** Line identity — the product id, or product id + variant key (lib/variants.ts cartLineId), so
   * the same product in two colours is two lines. Every per-line handler matches on this. */
  lineId: string;
  productId: string;
  /** shared-stock variant on this line — sent with the document; SERVER prices it */
  variantKey: string | null;
  /** a DESKTOP invoice/quotation section, carried through untouched when editing on the phone */
  sectionLabel: string | null;
  name: string;
  sku: string;
  unitPriceCents: number;
  quantity: number;
  discountAmountCents: number;
  /** Captured from the product at add-to-cart time — needed to compute this line's real
   * tax-inclusive total (see lib/tax.ts's computeLineTax), same fields SERVER uses authoritatively. */
  taxType: string;
  pricesTaxInclusive: boolean | null;
  /** The floor this line's effective price (natural or overridden) can never drop below — copied
   * from the product at add-to-cart time. */
  minimumPriceCents: number | null;
  /** Auto-pricing at a quantity threshold, copied from the product at add-to-cart time — see
   * naturalUnitPriceCents in lib/cart-totals.ts for how this combines with quantity. */
  wholesalePriceCents: number | null;
  wholesaleMinQuantity: number;
  /** Cashier-entered mark-up/override for this line only, raw text like discountAmountCents' own UI
   * field — empty means "use the product's own listed price," same convention as DESKTOP's own
   * priceOverride. Never written back to the product. */
  priceOverride: string;
  /** This line's product was bought from another shop on the spot rather than pulled from this
   * shop's own stock — skips the usual stock deduction (see mobile-checkout-service.ts). localCost
   * is raw text like priceOverride; localSupplierId is null until a supplier is picked/created. */
  isLocallySourced: boolean;
  localCost: string;
  localSupplierId: string | null;
  /** Invoices only: where THIS line's stock comes from (chosen per line when the admin's "Invoice
   * stock from Main Store" toggle is on). Undefined = storefront. */
  stockSource?: InvoiceStockSource;
};

/** Mirrors DESKTOP's own ExtraChargesSection DeliveryDraft — see SERVER's
 * mobileCheckoutDeliverySchema for the authoritative field list. feeCents/costCents are already
 * converted to cents by the time this is built (see CheckoutTab's DeliveryModal). */
export type CheckoutDeliveryInput = {
  riderId?: string;
  recipientName: string;
  country: string;
  town: string;
  physicalAddress: string;
  notes: string;
  feeCents: number;
  costCents: number;
  /** The delivery note's Logistic Details (custom profile feature "formDeliveryNote"). */
  logistics?: {
    mode?: string;
    vehicleNo?: string;
    driverName?: string;
    deliveryDate?: string;
    deliveryTime?: string;
    customerPhone?: string;
    customerPhone2?: string;
    contactPhone?: string;
    contactPhone2?: string;
  };
  /** Riders going out with the main one (custom profile feature "multipleRiders"). */
  otherRiderIds?: string[];
};

export type CheckoutItemInput = {
  productId: string;
  quantity: number;
  discountAmountCents: number;
  unitPriceCents?: number;
  isLocallySourced?: boolean;
  localCostCents?: number;
  localSupplierId?: string;
};

/** Named ad-hoc fee (e.g. "Labour", "Installation") — unlimited per document, folds into
 * grandTotalCents alongside delivery. costCents is internal-only, never shown to the customer. */
export type ServiceChargeInput = {
  name: string;
  feeCents: number;
  costCents: number;
};

/** Client-side draft for one service-charge row being edited — raw text like priceOverride, same
 * convention as CheckoutDeliveryModal's fee/cost fields. */
export type ServiceChargeDraft = { name: string; fee: string; cost: string };

/** Per storefront, only once till credentials are saved. off = nothing shown or recorded; loose (the
 * default) = verification offered, a sale can complete without it; strict = must verify to complete. */
export type MpesaVerificationMode = "off" | "loose" | "strict";

export type MpesaVerificationState = {
  /** The first check: false until this storefront has saved till credentials. */
  available: boolean;
  mode: MpesaVerificationMode;
  /** Safaricom has accepted our payment-notification URLs for this till. */
  connected: boolean;
  connectError: string | null;
};

/** A real payment on the till that hasn't been claimed by any sale. */
export type MpesaPaymentMatch = {
  code: string;
  amountCents: number;
  payerName: string | null;
  maskedPhone: string | null;
  receivedAt: string;
};

export type MpesaVerificationRecord = {
  status: "verified" | "unverified";
  verifiedAt: string | null;
  payerName: string | null;
  amountCents: number | null;
};

/** Per code, on the sale. A sale with none shows no indicator (verification wasn't in play). */
export type MpesaVerifications = Record<string, MpesaVerificationRecord>;

export type MpesaVerifyResult = {
  outcome:
    | "verified"
    | "not_found"
    | "already_used"
    | "amount_mismatch"
    | "wrong_storefront";
  code: string;
  message: string;
  record: MpesaVerificationRecord | null;
};

export type CheckoutRequest = {
  /** Reserved through /mobile/mpesa/verify, so SERVER can confirm the code was really verified. */
  mpesaClaimKey?: string;
  id: string;
  locationId: string;
  items: CheckoutItemInput[];
  paymentMethodId: string;
  paymentReference?: string;
  customerId?: string;
  amountReceivedCents: number;
  /** Split payment — only when paying with 2+ methods (SERVER's buildSplitPayments rules apply). */
  payments?: Array<{
    paymentMethodId: string;
    amountCents: number;
    reference?: string;
  }>;
  delivery?: CheckoutDeliveryInput;
  serviceCharges?: ServiceChargeInput[];
  notes?: string;
  includeTaxBreakdown?: boolean;
  includeBusinessInfo?: boolean;
  /** Completed while offline and only being sent now (see lib/sales-outbox.ts). */
  queuedOffline?: boolean;
  /** When the sale actually happened on the phone (ISO). */
  offlineCompletedAt?: string;
};

/** What a local-credit-purchases role may see, and the split in what we owe. */
export type SupplierType = "local" | "international";

export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> = {
  local: "Local",
  international: "International",
};

export type MobileSupplier = {
  id: string;
  businessName: string;
  phone1: string;
  supplierType: SupplierType;
  currency?: "KES" | "USD";
};

/** Suppliers tab list item. balanceCents is signed: positive = we owe them. */
export type MobileSupplierWithBalance = MobileSupplier & {
  supplierCode: string;
  balanceCents: number;
  /** A USD supplier's balance in dollars, each purchase at its own rate; null otherwise. */
  balanceUsd?: number | null;
};

export type MobileSupplierBalanceEntry = {
  id: string;
  entryType: string;
  /** Signed: positive grew what we owe, negative reduced it. */
  amountCents: number;
  notes: string | null;
  /** The purchase number when the entry came from a purchase. */
  reference: string | null;
  performedByName: string | null;
  createdAt: string;
  /** Shillings per 1 USD (USD suppliers). */
  exchangeRate?: number | null;
};

export type CreateSupplierInput = {
  businessName: string;
  contactPerson?: string;
  phone1: string;
  supplierType?: SupplierType;
};

/** stockShortfalls: products a sale queued offline took below zero (SERVER accepts it anyway — the
 * goods already left); always empty for a normal online sale. */
export type CheckoutResult = {
  id: string;
  receiptNumber: string;
  grandTotalCents: number;
  stockShortfalls?: string[];
};

// --- Invoices & Quotations (Phase 2) ---

export type DocumentIdResult = { id: string };

/** Where an invoice's stock is deducted from — "main_store" only when invoiceStockFromMainStore. */
export type InvoiceStockSource = "storefront" | "main_store";

export type CreateInvoiceRequest = {
  /** Reserved through /mobile/mpesa/verify, so SERVER can confirm the code was really verified. */
  mpesaClaimKey?: string;
  /** Optional client-minted id, resent unchanged on retry so the same invoice can't be created twice. */
  id?: string;
  customerId: string;
  transactionType: "invoice" | "wholesale_sale";
  dueDate: string;
  invoiceNotes?: string;
  includeTaxBreakdown?: boolean;
  includeBusinessInfo?: boolean;
  /** stockSource per line: omitted = storefront on create, the line's current source on edit. */
  items: Array<CheckoutItemInput & { stockSource?: InvoiceStockSource }>;
  initialPayment?: {
    paymentMethodId: string;
    amountCents: number;
    reference?: string;
  } | null;
  delivery?: CheckoutDeliveryInput;
  serviceCharges?: ServiceChargeInput[];
  locationId: string;
};

export type RecordPaymentRequest = {
  paymentMethodId: string;
  amountCents: number;
  reference?: string;
  notes?: string;
  mpesaClaimKey?: string;
  /** Withholding VAT the customer kept with this payment, and its KRA certificate number if known. */
  withheldVatCents?: number;
  withholdingCertificate?: string;
};

export type MarkPaidRequest = {
  paymentMethodId: string;
  reference?: string;
  notes?: string;
};

export type CreateQuotationRequest = {
  customerId?: string;
  /** Omit or null for a quotation that never expires (client set no expiry date). */
  validUntil?: string | null;
  notes?: string;
  includeTaxBreakdown?: boolean;
  includeBusinessInfo?: boolean;
  items: CheckoutItemInput[];
  delivery?: CheckoutDeliveryInput;
  serviceCharges?: ServiceChargeInput[];
  locationId: string;
};

export type QuotationStatusValue =
  "draft" | "sent" | "accepted" | "rejected" | "expired" | "converted";

export type QuotationStockCheckItem = {
  productId: string;
  productName: string;
  requestedQuantity: number;
  availableQuantity: number;
  sufficient: boolean;
  /** What the Main Store could supply this storefront (earmark + unallocated); null unless the
   * admin's "Invoice stock from Main Store" toggle is on. */
  mainStoreAvailableQuantity: number | null;
};

export type QuantityOverride = { productId: string; quantity: number };

export type ConvertToSaleRequest = {
  /** Reserved through /mobile/mpesa/verify, so SERVER can confirm the code was really verified. */
  mpesaClaimKey?: string;
  paymentMethodId: string;
  paymentReference?: string;
  amountReceivedCents?: number | null;
  quantityOverrides?: QuantityOverride[];
};

export type ConvertToInvoiceRequest = {
  dueDate: string;
  quantityOverrides?: QuantityOverride[];
  /** Per-line stock source, keyed by productId; a line not listed takes the storefront. */
  stockSources?: Array<{ productId: string; stockSource: InvoiceStockSource }>;
  /** Who to bill when the quotation was for a walk-in — ignored when it already has a customer. */
  customerId?: string;
};

/** Raw, re-editable line item shape — deliberately NOT SharedLineItem (that's a display-only shape
 * with no productId/taxType/isLocallySourced). Returned by GET /mobile/invoices/:id/edit and
 * GET /mobile/quotations/:id/edit, same shape items[] already sends on create/update. */
export type MobileEditableItem = {
  /** The unit the line was sold in — see lib/product-units.ts. */
  unitCode?: string | null;
  productId: string;
  variantKey?: string | null;
  variantLabel?: string | null;
  sectionLabel?: string | null;
  quantity: number;
  unitPriceCents: number;
  discountAmountCents: number;
  isLocallySourced: boolean;
  localCostCents: number | null;
  localSupplierId: string | null;
  /** Invoices only — this line's current stock source. */
  stockSource?: InvoiceStockSource;
};

export type MobileEditableDelivery = {
  riderId: string | null;
  recipientName: string;
  country: string;
  town: string;
  physicalAddress: string;
  notes: string;
  feeCents: number;
  costCents: number;
};

export type MobileInvoiceEditData = {
  customerId: string;
  transactionType: "invoice" | "wholesale_sale";
  dueDate: string;
  invoiceNotes: string | null;
  includeTaxBreakdown: boolean;
  includeBusinessInfo: boolean;
  items: MobileEditableItem[];
  delivery: MobileEditableDelivery | null;
  serviceCharges: ServiceChargeInput[];
};

export type MobileQuotationEditData = {
  customerId: string | null;
  /** Null means the quotation never expires (client set no expiry date). */
  validUntil: string | null;
  notes: string | null;
  includeTaxBreakdown: boolean;
  includeBusinessInfo: boolean;
  items: MobileEditableItem[];
  delivery: MobileEditableDelivery | null;
  serviceCharges: ServiceChargeInput[];
};

export type PurchaseListItem = {
  id: string;
  supplierType: SupplierType;
  purchaseNumber: string;
  supplierName: string;
  locationName: string;
  locationId: string;
  status: string;
  paymentStatus: string;
  grandTotalCents: number;
  amountPaidCents: number;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  currency: string;
  supplierCurrency?: "KES" | "USD";
  /** Shillings per 1 USD this purchase was recorded at (USD suppliers). */
  exchangeRate?: number | null;
  /** The requisition this purchase was approved from ("from REQ-…"), null for a direct purchase. */
  requisitionNumber: string | null;
};

/** Where a purchase came from — shown as the Requested → Approved part of its history. */
export type PurchaseOrigin = {
  requisitionId: string;
  requisitionNumber: string;
  requestedByName: string;
  requestedAt: string;
  approvedByName: string | null;
  approvedAt: string | null;
};

export type PurchaseItemLine = {
  unitOfMeasure?: string | null;
  unitConfig?: ProductUnitConfig | null;
  /** purchase_items id — what Receive Goods sends back per line. */
  id: string;
  productId: string;
  productName: string;
  /** Needed to re-open a draft for editing. */
  taxType: string;
  sellingPriceCents: number | null;
  sku: string | null;
  orderedQuantity: number;
  receivedQuantity: number;
  unitCostCents: number;
  discountAmountCents: number;
  taxAmountCents: number;
  lineTotalCents: number;
};

export type PurchasePaymentLine = {
  paymentMethodName: string;
  amountCents: number;
  exchangeRate?: number | null;
  reference: string | null;
  paidByName: string;
  paidAt: string;
};

export type PurchaseDetail = {
  supplierType: SupplierType;
  origin: PurchaseOrigin | null;
  id: string;
  purchaseNumber: string;
  supplierId: string;
  locationId: string;
  /** "Shipping Fee" — owed to the supplier once anything is received. */
  shippingCostCents: number;
  /** "Shipping Cost" — the business's own expense, never owed. */
  shippingExpenseCents: number;
  /** Item value received so far — payments are made against this. */
  receivedValueCents: number;
  /** What can be paid right now (received value + shipping fee once anything arrived − paid). */
  balanceDueCents: number;
  supplierName: string;
  supplierPhone: string | null;
  locationName: string;
  supplierInvoiceNumber: string | null;
  status: string;
  taxType: string;
  paymentStatus: string;
  orderedAt: string | null;
  receivedAt: string | null;
  notes: string | null;
  items: PurchaseItemLine[];
  subtotalCents: number;
  discountAmountCents: number;
  taxAmountCents: number;
  taxBreakdown: TaxBreakdownEntry[];
  vatRatePercent: number;
  grandTotalCents: number;
  amountPaidCents: number;
  payments: PurchasePaymentLine[];
  currency: string;
  supplierCurrency?: "KES" | "USD";
  /** Shillings per 1 USD this purchase was recorded at (USD suppliers). */
  exchangeRate?: number | null;
  /** Products (or part of them) taken off this purchase after the fact (absent from an older server). */
  creditNotes?: PurchaseCreditNote[];
};

export type CreatePurchaseLine = {
  productId: string;
  orderedQuantity: number;
  unitCostCents: number;
  /** Optional new selling price — set on the product when the order is placed. */
  sellingPriceCents: number | null;
  taxType: string;
};

export type CreatePurchaseInput = {
  /** Minted client-side, resent unchanged on retry — SERVER treats a repeat as a no-op. */
  id: string;
  supplierId: string;
  supplierInvoiceNumber: string | null;
  locationId: string;
  shippingCostCents: number;
  shippingExpenseCents: number;
  notes: string | null;
  items: CreatePurchaseLine[];
  intent: "draft" | "ordered";
  /** Create & Receive: SERVER orders it and receives every line in the same step. */
  receiveNow?: boolean;
  /** A USD supplier's rate for this purchase (shillings per $1); omitted = today's. */
  exchangeRate?: number;
};

export type PurchasePaymentInput = {
  paymentMethodId: string;
  /** Omitted = pay off the full balance currently due. */
  amountCents?: number;
  reference: string | null;
  notes: string | null;
};

export type ExpenseListItem = {
  id: string;
  expenseNumber: string;
  expenseDate: string;
  categoryName: string;
  amountCents: number;
  paymentMethodName: string | null;
  locationName: string;
  reference: string | null;
  description: string | null;
  /** Who was paid (absent from an older server). */
  serviceProvider?: string | null;
  /** Custom profile feature "expenseAdvanceFields" (absent from an older server). */
  borrowedBeforeCents?: number | null;
  amountAfterCents?: number | null;
  paymentMessage?: string | null;
  status: string;
  currency: string;
  /** Raw ids — pre-fill the Edit Expense sheet. */
  categoryId: string;
  paymentMethodId: string;
  storefrontId: string | null;
  paidBy: string | null;
  /** Set for an expense another action created (a purchase's shipping cost, a delivery cost). */
  sourceType: string | null;
  /** Custom profile feature "expenseApprovals": "approved" (counts), "pending" or "rejected". */
  approvalStatus?: string;
  approvalNote?: string | null;
};

export type MobileExpenseCategory = { id: string; name: string };

/** Mirrors SERVER's mobileExpenseInputSchema — expenseDate is a plain YYYY-MM-DD string. */
export type ExpenseInput = {
  expenseDate: string;
  categoryId: string;
  amountCents: number;
  paymentMethodId: string;
  storefrontId: string;
  reference: string | null;
  description: string | null;
  /** Who was paid; required with custom profile feature "expenseServiceProvider". */
  serviceProvider?: string | null;
  /** Custom profile feature "expenseAdvanceFields": optional; paymentMessage is kept only from an approver. */
  borrowedBeforeCents?: number | null;
  amountAfterCents?: number | null;
  paymentMessage?: string | null;
};

export type StockMovementType =
  | "purchase"
  | "sale"
  | "transfer_in"
  | "transfer_out"
  | "return"
  | "damage"
  | "adjustment"
  | "opening_stock";

export type StockMovementRow = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  locationId: string;
  locationName: string;
  movementType: StockMovementType;
  quantityChange: number;
  /** quantityChange / balanceAfter in the units people think in ("-1.5 kg"). */
  quantityLabel: string;
  balanceLabel: string | null;
  /** That location's stock right after this movement — null on older rows. */
  balanceAfter: number | null;
  valueCents: number;
  notes: string | null;
  createdAt: string;
  currency: string;
};

/** Approvals tab "Recent Decisions" — one approved/rejected void, return or invoice cancellation. */
export type RecentApprovalDecision = {
  kind: "void" | "return" | "invoice_cancellation" | "expense" | "goods_received";
  id: string;
  /** The receipt or invoice it was about (voids, returns, cancellations); null for the others. */
  saleId: string | null;
  documentNumber: string | null;
  locationName: string | null;
  reason: string;
  status: "approved" | "rejected";
  decidedByName: string | null;
  decidedAt: string | null;
  creditNoteNumber: string | null;
  /** Who asked (expenses, goods received). */
  requestedByName?: string | null;
  amountCents?: number | null;
  currency?: string;
  /** The phone or desktop the decision was made on, when known. */
  device?: string | null;
};

/** Backs the Approvals tab — one invoice-cancellation request still awaiting a decision. */
export type InvoiceCancellationApprovalItem = {
  id: string;
  saleId: string;
  invoiceNumber: string | null;
  saleGrandTotalCents: number;
  locationName: string;
  reason: string;
  notes: string | null;
  requestedByName: string;
  requestedAt: string;
  currency: string;
};

/** Mirrors SERVER's SharedStatementResult exactly — same reuse convention as SharedDocument above. */
export type SharedStatement = {
  documentKind: "statement";
  businessName: string;
  physicalAddress: string | null;
  primaryPhone: string | null;
  currency: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  creditLimitCents: number | null;
  generatedAt: string;
  invoices: SharedStatementInvoiceLine[];
  totalInvoicedCents: number;
  totalPaidCents: number;
  totalOutstandingCents: number;
};

// --- Working Hours lockout (Super Admin only) ---

export type WorkingHoursLockMode = "auto" | "manual";

export type WorkingHoursScheduleDay = {
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
};

/** Keyed "0".."6" — 0=Sunday..6=Saturday, matches JS Date.getDay(). */
export type WorkingHoursSchedule = Record<string, WorkingHoursScheduleDay>;

export type WorkingHoursConfig = {
  locationId: string;
  locationName: string;
  lockEnabled: boolean;
  lockMode: WorkingHoursLockMode;
  manuallyLocked: boolean;
  timezoneOffsetMinutes: number;
  schedule: WorkingHoursSchedule;
};

/** One row per storefront for the Working Hours tab's picker — `config: null` means that
 * storefront has never been configured (always-open by default). */
export type WorkingHoursListItem = {
  locationId: string;
  locationName: string;
  config: WorkingHoursConfig | null;
};

export type WorkingHoursUpsertInput = {
  lockEnabled: boolean;
  lockMode: WorkingHoursLockMode;
  manuallyLocked: boolean;
  timezoneOffsetMinutes: number;
  schedule: WorkingHoursSchedule;
};

/** Purchase requisitions — SERVER's mobile-requisitions-service.ts. pending → approved (became
 * purchaseId) | rejected | cancelled. A line is a catalog product or a free-text item (productId null)
 * an approver links before converting. */
export type RequisitionStatus =
  "pending" | "approved" | "rejected" | "cancelled";

export type RequisitionListItem = {
  id: string;
  requisitionNumber: string;
  storefrontId: string;
  storefrontName: string;
  status: RequisitionStatus;
  itemCount: number;
  totalQuantityRequested: number;
  unlinkedItemCount: number;
  notes: string | null;
  rejectionReason: string | null;
  requestedBy: string;
  requestedByName: string;
  requestedAt: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  purchaseId: string | null;
  purchaseNumber: string | null;
  purchaseStatus: string | null;
};

export type RequisitionItem = {
  id: string;
  productId: string | null;
  itemName: string;
  productName: string | null;
  sku: string | null;
  taxType: string | null;
  sellingPriceCents: number | null;
  trackStock: boolean | null;
  quantityRequested: number;
  notes: string | null;
};

export type RequisitionDetail = RequisitionListItem & {
  items: RequisitionItem[];
};

/** Editing a pending requisition (requester or Super Admin): the full line list; `id` keeps a line. */
export type UpdateRequisitionInput = {
  notes: string | null;
  items: Array<{
    id: string | null;
    productId: string | null;
    itemName: string;
    quantity: number;
    notes: string | null;
  }>;
};

export type CreateRequisitionInput = {
  /** Minted client-side once per form, resent unchanged on retry. */
  id: string;
  storefrontId: string | null;
  notes: string | null;
  items: Array<{
    productId: string | null;
    itemName: string;
    quantity: number;
    notes: string | null;
  }>;
};

// --- Subscriptions (DStv, GOtv...): SERVER's mobile-subscriptions-service.ts shapes.
export type MobileSubscriptionNotice = {
  id: string;
  stage: "week" | "three_days" | "due" | "expired";
  channel: string;
  recipient: string | null;
  sentAt: string;
  sentByName: string | null;
};

export type MobileSubscription = {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  locationId: string | null;
  locationName: string | null;
  serviceName: string;
  accountNumber: string | null;
  startDate: string;
  periodDays: number;
  endDate: string;
  amountCents: number | null;
  status: string;
  renewedFromId: string | null;
  notes: string | null;
  daysLeft: number;
  stage: "active" | "week" | "three_days" | "due" | "expired";
  pendingNotice: "week" | "three_days" | "due" | "expired" | null;
  notices: MobileSubscriptionNotice[];
};

export type MobileSubscriptionServiceSuggestion = {
  serviceName: string;
  periodDays: number;
  amountCents: number | null;
};

export type CreateSubscriptionInput = {
  id: string;
  customerId: string;
  serviceName: string;
  accountNumber: string | null;
  startDate: string;
  periodDays: number;
  amountCents: number | null;
  notes: string | null;
};

/** SERVER's mobile-credit-notes-service.ts: a return on a receipt or invoice that isn't rejected. */
export type MobileCreditNoteListItem = {
  id: string;
  status: string;
  creditNoteNumber: string | null;
  amountCents: number;
  refundCents: number | null;
  lines: string[];
  requestedAt: string;
};

/** A dropshipping store's supplier price changes — SERVER's services/dropship-report-service.ts. */
export type DropshipPriceReportRow = {
  id: string;
  at: string;
  supplierName: string;
  productId: string;
  productName: string;
  sku: string | null;
  /** supplier_change — the supplier changed a price; rule_applied — the price rule re-priced it. */
  kind: "supplier_change" | "rule_applied";
  /** [before, after]; null unless this store follows the supplier's prices. */
  supplierBuyingCents: [number, number] | null;
  supplierSellingCents: [number, number];
  buyingCents: [number, number];
  sellingCents: [number, number];
  outcome: "updated" | "kept";
};

export type DropshipPriceReport = {
  currency: string;
  startDate: string;
  endDate: string;
  /** Empty for a store that doesn't dropship. */
  suppliers: Array<{
    name: string;
    followPrices: boolean;
    sellingMarkupBp: number;
    priceRoundingCents: number;
  }>;
  summary: {
    supplierChanges: number;
    raised: number;
    lowered: number;
    updated: number;
    kept: number;
    ruleApplied: number;
  };
  rows: DropshipPriceReportRow[];
  total: number;
};

/** GET /mobile/posters/products — the website's products for the Posters tab (the online store
 * draws each poster at <storeUrl>/poster?slug=…). */
export type PosterProduct = {
  productId: string;
  name: string;
  slug: string;
  priceCents: number;
  photoUrl: string | null;
};
export type PosterProducts = {
  /** null = no online store, so no posters. */
  storeUrl: string | null;
  /** website price, not the POS price */
  products: PosterProduct[];
};

/** A website order (SERVER shop-order-service.ts OnlineOrderView) — read-only in the Owner App. */
export type OnlineOrderStatus =
  | "NEW"
  | "CONFIRMED"
  | "READY"
  | "PICKED_UP"
  | "SHIPPED"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED";

export type OnlineOrderPayment = {
  id: string;
  paymentMethodName: string;
  amountCents: number;
  reference: string | null;
  /** "online" when the customer paid on the website */
  receivedBy: string;
  receivedByName: string;
  receivedAt: string;
  notes: string | null;
};

export type OnlineOrder = {
  id: string;
  orderNumber: string;
  status: OnlineOrderStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  deliveryAddress: string | null;
  notes: string | null;
  deliveryMethodName: string | null;
  deliveryFeeCents: number;
  /** "mpesa_online" (paid / paying on the website) or "to_be_arranged" (pay later) */
  paymentMethod: string;
  deliveryType: "pickup" | "delivery";
  items: {
    productId: string;
    name: string;
    unitPriceCents: number;
    qty: number;
    lineTotalCents: number;
  }[];
  subtotalCents: number;
  totalCents: number;
  currency: string;
  seen: boolean;
  createdAt: string;
  linkedReceiptNumber: string | null;
  payments: OnlineOrderPayment[];
  paidCents: number;
  balanceCents: number;
  riderName: string | null;
};

export type OnlineOrderList = {
  orders: OnlineOrder[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<OnlineOrderStatus, number>;
  unseen: number;
};

/** "New sale" notifications for this phone — SERVER services/sale-notification-service.ts. */
/** "orders": only Customer Order Request notifications, no new-sale ones. */
export type SalePushScope = "all" | "phone" | "orders";
export type SalePushStatus = {
  available: boolean;
  publicKey: string | null;
  subscribed: boolean;
  scope: SalePushScope;
};

/** Goods Received (SERVER mobile-goods-received-service.ts, DESKTOP's stock receipts). */
export type GoodsReceivedDestination =
  | "main_store"
  | "storefront"
  | "main_store_transfer"
  | "location_transfer"
  | "main_store_return";

export type GoodsReceivedTarget = {
  destination: GoodsReceivedDestination;
  /** receiving storefront (storefront / main_store_transfer / location_transfer) */
  locationId?: string | null;
  /** sending storefront (location_transfer / main_store_return) */
  fromLocationId?: string | null;
  /** main_store only — the storefront it's earmarked for; null = unallocated */
  allocationStorefrontId?: string | null;
};

export type GoodsReceivedInput = GoodsReceivedTarget & {
  id: string;
  notes: string | null;
  /** quantity in the product's base unit */
  items: Array<{ productId: string; quantity: number }>;
};

/** current = what the receiving side holds now; available = what the sending side can give (null = no sending side). */
export type GoodsReceivedPreview = {
  items: Array<{
    productId: string;
    current: number;
    available: number | null;
  }>;
};

export type GoodsReceivedListItem = {
  id: string;
  receiptNumber: string;
  locationName: string;
  allocationStorefrontName: string | null;
  sourceType: "purchase" | "transfer" | "location_transfer";
  transferFromLocationName: string | null;
  receivedByName: string;
  itemCount: number;
  totalQuantityReceived: number;
  notes: string | null;
  createdAt: string;
};

export type GoodsReceivedList = {
  receipts: GoodsReceivedListItem[];
  total: number;
};

export type GoodsReceivedNote = GoodsReceivedListItem & {
  items: Array<{
    productId: string;
    productName: string;
    sku: string;
    quantityReceived: number;
    previousQuantity: number;
    newQuantity: number;
    /** the sending side's before/after (null for new stock) */
    mainStorePreviousQuantity: number | null;
    mainStoreNewQuantity: number | null;
  }>;
};

// --- Customer Order Requests (SERVER services/order-request-service.ts; custom profile "orderApprovals") ---

export type OrderRequestStatus =
  | "pending"
  | "rejected"
  | "approved"
  | "released"
  | "delivered"
  | "completed"
  | "cancelled";

/** What the signed-in employee may do with this order right now — decided by SERVER from live
 * permissions; the app shows exactly these buttons. */
export type OrderRequestActions = {
  edit: boolean;
  approve: boolean;
  reject: boolean;
  release: boolean;
  deliver: boolean;
  complete: boolean;
  /** Cancel after approval, at any stage (absent from an older server). */
  cancel?: boolean;
  /** Record the refund on a rejected order paid before delivery. */
  markRefunded?: boolean;
  /** Attach (or remove) photos of the signed delivery note (absent from an older server). */
  attachProof?: boolean;
};

/** A photo of the signed delivery note (custom profile feature "deliveryProof"). */
export type OrderDeliveryProof = {
  id: string;
  at: string;
  by: string;
  byName: string;
  sizeBytes: number;
};

export type OrderRequestListItem = {
  /** Saved deadline and live invoice state for payment countdowns. */
  dueDate?: string | null;
  invoicePaymentStatus?: string | null;
  id: string;
  requestNumber: string;
  status: OrderRequestStatus;
  customerId: string;
  customerName: string;
  locationId: string;
  locationName: string;
  stockSource: InvoiceStockSource;
  stockLocationId: string | null;
  stockLocationName: string;
  totalCents: number;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  edited: boolean;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  saleId: string | null;
  invoiceNumber: string | null;
  deliveryNoteNumber: string | null;
  releasedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  invoiceCancelled: boolean;
  /** How the customer pays: in full before delivery, or within N days. */
  payment:
    | {
        kind: "cash_before_delivery";
        methodName: string;
        reference: string | null;
        amountCents: number;
      }
    | { kind: "pay_later"; days: number }
    | null;
  /** A rejected order the customer had already paid for: hand this back to them (0 once refunded). */
  refundDueCents: number;
  refundedAt?: string | null;
  refundReference?: string | null;
  /** Cancelled after approval: by whom, when, why. */
  cancelledByName?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  /** "B/C before / after delivery": what the customer owes on other invoices, and with this order. */
  balanceBeforeCents: number | null;
  balanceAfterCents: number | null;
  deliveryDate: string | null;
  customerSalesRegion: string | null;
  customerLocation: string | null;
  /** To prefill the delivery note's customer contact. */
  customerPhone?: string | null;
  actions: OrderRequestActions;
};

/** How a request is paid, as sent: in full now (Cash before delivery), or within N days. */
export type OrderPaymentTermsInput =
  | {
      kind: "cash_before_delivery";
      paymentMethodId: string;
      reference?: string;
      mpesaClaimKey?: string;
    }
  | { kind: "pay_later"; days: number };

/** As SERVER stores it with the request. */
export type StoredOrderPaymentTerms =
  | {
      kind: "cash_before_delivery";
      paymentMethodId: string;
      paymentMethodName: string;
      reference: string | null;
      amountCents: number;
    }
  | { kind: "pay_later"; days: number };

/** A request's content: an invoice whose payment is `paymentTerms` (SERVER works out the due date),
 * with one stock source. */
export type OrderRequestContent = Omit<
  CreateInvoiceRequest,
  "id" | "mpesaClaimKey" | "initialPayment" | "dueDate"
> & {
  stockSource: InvoiceStockSource;
  paymentTerms: OrderPaymentTermsInput;
  /** When the goods are planned to reach the customer (YYYY-MM-DD). */
  deliveryDate?: string;
};

/** SERVER lib/credit-limit.ts: custom profile "creditLimitEnforced". used = unpaid invoices + pending pay-later orders. */
export type CustomerCreditStanding = { enforced: boolean; limitCents: number | null; usedCents: number; availableCents: number | null };

export type OrderRequestDetail = OrderRequestListItem & {
  dueDate: string;
  /** Photos of the signed delivery note, and whether delivered/completed need one (absent from an older server). */
  deliveryProofs?: OrderDeliveryProof[];
  proofRequired?: boolean;
  /** Once dispatched: every rider taking it, main one first. */
  dispatchRiders?: string[];
  invoiceNotes: string | null;
  lines: Array<{
    productId: string;
    productName: string;
    brand?: string | null;
    categoryName?: string | null;
    quantity: number;
    unitCode: string | null;
    unitFactor: number | null;
    unitPriceCents: number;
    discountAmountCents: number;
    lineTotalCents: number;
  }>;
  serviceCharges: Array<{ name: string; feeCents: number }>;
  delivery: CheckoutDeliveryInput | null;
  payload: Omit<OrderRequestContent, "paymentTerms" | "items"> & {
    dueDate: string;
    paymentTerms: StoredOrderPaymentTerms;
    items: Array<
      CheckoutItemInput & {
        stockSource?: InvoiceStockSource;
        unitPriceCents?: number;
        unitCode?: string | null;
        variantKey?: string | null;
        sectionLabel?: string | null;
      }
    >;
  };
  /** Pending only: why approving would fail right now (usually short stock), else null. */
  stockProblem: string | null;
  events: Array<{
    at: string;
    by: string;
    byName: string;
    action: string;
    note: string | null;
  }>;
};

export type OrderRequestAttention = {
  toApprove: number;
  toRelease: number;
  toDeliver: number;
  toComplete: number;
  latestPendingAt: string | null;
};

/** The delivery note the stock location attaches on release (fee and cost were fixed at approval). */
export type OrderReleaseRequest = {
  riderId?: string;
  /** What the shop pays the rider/courier (custom profile feature "deliveryCostAtDispatch"); it waits for approval as an expense. */
  deliveryCostCents?: number;
  /** Riders going out with the main one (custom profile feature "multipleRiders"). */
  otherRiderIds?: string[];
  /** The delivery note's Logistic Details (custom profile feature "formDeliveryNote"). */
  logistics?: {
    mode?: string;
    vehicleNo?: string;
    driverName?: string;
    deliveryDate?: string;
    deliveryTime?: string;
    customerPhone?: string;
    customerPhone2?: string;
    contactPhone?: string;
    contactPhone2?: string;
  };
  recipientName: string;
  country: string;
  town: string;
  physicalAddress: string;
  notes: string;
};

/** SERVER customer-balance-history-service.ts: + carry-over balances, orders, invoices and refunds;
 * − payments and credit notes; oldest first, each with the balance after it. */
export type BalanceHistoryEntry = {
  kind: "carry_over" | "order" | "invoice" | "payment" | "credit_note" | "refund";
  at: string;
  title: string;
  detail: string | null;
  amountCents: number;
  balanceAfterCents: number;
  saleId: string | null;
  orderRequestId: string | null;
  byName: string | null;
};

export type CustomerBalanceHistory = {
  customerId: string;
  customerName: string;
  currency: string;
  openingBalanceCents: number;
  olderCount: number;
  entries: BalanceHistoryEntry[];
  balanceCents: number;
};

/** The dashboard for a custom role (SERVER team-dashboard-service.ts): only cards the role's own
 * permissions open, never business money figures. A card the role can't see is null. */
export type TeamDashboard = {
  roleName: string;
  afterSales: { received: number; repairing: number; repaired: number; returned: number } | null;
  orders: { toApprove: number; toRelease: number; toDeliver: number; toComplete: number; latestPendingAt: string | null } | null;
  stock: {
    lowStockCount: number;
    outOfStockCount: number;
    lowStockProducts: { productId: string; productName: string; quantity: number; reorderLevel: number }[];
    outOfStockProducts: { productId: string; productName: string }[];
  } | null;
  stockRequestsPending: number | null;
  requisitions: { pending: number; approved: number; rejected: number } | null;
  expenses: { pending: number; rejected: number } | null;
};

/** Goods Received approvals (custom profile "receiptApprovals"; SERVER goods-receipt-request-service.ts):
 * a note sent for approval changes no stock until a Super Admin approves it. */
export type GoodsReceiptRequestStatus = "pending" | "approved" | "rejected";
export type GoodsReceiptRequest = {
  id: string;
  requestNumber: string;
  status: GoodsReceiptRequestStatus;
  destination: string;
  locationId: string;
  locationName: string;
  fromLocationId: string | null;
  fromLocationName: string | null;
  items: Array<{ productId: string; productName: string; sku: string; quantity: number }>;
  totalQuantity: number;
  notes: string | null;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  receiptId: string | null;
  actions: { approve: boolean; reject: boolean };
};

/** An Excel file SERVER built (customer-export-service.ts). */
export type ExcelFile = { fileName: string; base64: string };

/** A comment on a Customer Order Request (SERVER order-request-comment-service.ts). */
export type OrderComment = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  mentioned: Array<{ id: string; name: string }>;
  createdAt: string;
};
export type Colleague = { id: string; name: string; roleName: string | null };

/** Shifts (custom profile "shiftTracking", SERVER services/shift-service.ts). */
export type ShiftItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  /** The business day, YYYY-MM-DD. */
  shiftDate: string;
  startedAt: string;
  endedAt: string | null;
  startDevice: string | null;
  endDevice: string | null;
  /** An earlier day’s shift ended late: when that happened (endedAt is when they say they left). */
  closedLateAt: string | null;
  reopenedAt: string | null;
  reopenedByName: string | null;
  minutes: number;
};

export type ShiftSummary = {
  from: string;
  to: string;
  minutes: number;
  currency: string;
  salesCount: number;
  voidedCount: number;
  totalCollectedCents: number;
  byMethod: MobileCashUp["byMethod"];
  refundsCents: number;
  invoicesCount: number;
  invoicesValueCents: number;
  expensesCount: number;
  expensesCents: number;
};

export type MyShiftState = {
  enabled: boolean;
  /** This employee must be on shift to use the app (not a Super Admin). */
  required: boolean;
  today: string;
  serverNow: string;
  current: ShiftItem | null;
  /** An earlier day’s shift never ended: it must be ended first. */
  unclosed: ShiftItem | null;
};

export type ShiftList = {
  today: string;
  items: ShiftItem[];
  /** Super Admins only. */
  notStartedToday: Array<{ employeeId: string; employeeName: string }> | null;
};
