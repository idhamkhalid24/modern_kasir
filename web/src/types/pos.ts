export type AppScreen =
  | "pos"
  | "transactions"
  | "inventory"
  | "shifts"
  | "reports"
  | "employees"
  | "crm"
  | "settings";

export type UserRole = "owner" | "manager" | "cashier" | "warehouse";

export interface BrandConfig {
  appName: string;
  tagline: string;
  accentColor: string;
  logoUrl: string;
  receiptHeader: string;
  receiptFooter: string;
  supportTelegram: string;
  githubRepo: string;
}

export interface VersionManifest {
  webVersion: string;
  buildTime: string;
  latestAndroidVersionCode: number;
  minAndroidVersionCode: number;
  latestAndroidVersionName: string;
  forceUpdate: boolean;
  apkDownloadUrl: string;
  changelog: string;
}

export type PricingMode = "negotiable" | "fixed";

export interface Outlet {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  city: string;
  taxRateBps: number;
  receiptHeader: string;
  receiptFooter: string;
  telegramChatId: string;
  pricingMode: PricingMode;
  actionPin: string;
  officeLat: number;
  officeLng: number;
  attendanceRadiusM: number;
}

export interface Employee {
  id: string;
  outletId: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  pinCode: string;
  commissionBps: number;
  isActive: boolean;
}

export interface Category {
  id: string;
  outletId: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface ProductUnit {
  id: string;
  productId: string;
  unitName: string;
  conversionQty: number;
  barcode: string;
  sellPriceIdr: number;
  isDefault: boolean;
}

export interface WholesaleTier {
  id: string;
  productId: string;
  minQty: number;
  unitPriceIdr: number;
  label: string;
}

export interface Product {
  id: string;
  outletId: string;
  categoryId: string;
  sku: string;
  barcode: string;
  name: string;
  baseUnit: string;
  costPriceIdr: number;
  sellPriceIdr: number;
  stockQty: number;
  minStock: number;
  imageUrl?: string;
  isActive: boolean;
  units: ProductUnit[];
  wholesaleTiers: WholesaleTier[];
}

export interface CartItem {
  lineId: string;
  productId: string;
  sku: string;
  productName: string;
  unitId: string | "base";
  unitName: string;
  conversionQty: number;
  qty: number;
  baseSellPriceIdr: number;
  unitPriceIdr: number;
  costPriceIdr: number;
  discountIdr: number;
  subtotalIdr: number;
  appliedTierLabel?: string;
  savingsPerUnitIdr: number;
  isCustomPrice: boolean;
}

export interface HoldOrder {
  id: string;
  label: string;
  customerId?: string;
  customerName: string;
  items: CartItem[];
  createdAt: string;
}

export type PaymentMethod = "cash" | "midtrans_qris" | "midtrans_snap" | "transfer" | "split";

export interface PaymentEntry {
  provider: "cash" | "midtrans_qris" | "midtrans_snap" | "transfer";
  amountIdr: number;
  paidIdr: number;
  changeIdr: number;
  midtransOrderId?: string;
  midtransSnapToken?: string;
  midtransRedirectUrl?: string;
  midtransQrisUrl?: string;
  status: "pending" | "settled" | "failed" | "expired" | "refunded";
}

export interface TransactionItem {
  productId: string;
  productName: string;
  sku: string;
  unitName: string;
  conversionQty: number;
  qty: number;
  baseQtyDeducted: number;
  unitPriceIdr: number;
  costPriceIdr: number;
  discountIdr: number;
  subtotalIdr: number;
  isCustomPrice: boolean;
}

export interface Transaction {
  id: string;
  clientTxId: string;
  outletId: string;
  shiftId?: string;
  cashierId?: string;
  cashierName: string;
  customerId?: string;
  customerName: string;
  invoiceNo: string;
  status: "paid" | "pending_payment" | "void_requested" | "voided" | "refunded";
  subtotalIdr: number;
  discountIdr: number;
  taxIdr: number;
  totalIdr: number;
  paymentMethod: PaymentMethod;
  items: TransactionItem[];
  payments: PaymentEntry[];
  notes: string;
  createdAt: string;
  synced: boolean;
}

export interface Shift {
  id: string;
  outletId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingCashIdr: number;
  expectedCashIdr: number;
  actualCashIdr?: number;
  cashSalesIdr: number;
  nonCashSalesIdr: number;
  pettyCashInIdr: number;
  pettyCashOutIdr: number;
  discrepancyIdr: number;
  status: "open" | "closed";
  notes: string;
}

export interface CashMovement {
  id: string;
  shiftId: string;
  createdBy: string;
  movementType: "in" | "out";
  amountIdr: number;
  category: string;
  note: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  outletId: string;
  name: string;
  phone: string;
  email: string;
  memberTier: "regular" | "silver" | "gold";
  points: number;
  totalSpentIdr: number;
  notes: string;
}

export interface Promo {
  id: string;
  outletId: string;
  code: string;
  name: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  minPurchaseIdr: number;
  active: boolean;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  refType: "sale" | "void" | "purchase" | "opname" | "manual";
  qtyDelta: number;
  stockBefore: number;
  stockAfter: number;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId?: string;
  employeeName: string;
  clockType: "in" | "out";
  photoDataUrl?: string;
  latitude?: number;
  longitude?: number;
  locationLabel: string;
  note: string;
  createdAt: string;
}

export interface AttendanceUnlockRequest {
  id: string;
  outletId: string;
  employeeId?: string;
  employeeName: string;
  missedDate: string;
  targetDate: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface DailyClosing {
  id: string;
  outletId: string;
  dateKey: string;
  scope: "global" | "user";
  targetEmployeeId?: string;
  targetEmployeeName: string;
  isClosed: boolean;
  canceledEmployeeIds: string[];
  closedByName: string;
  note: string;
  closedAt: string;
}

export interface VoidRequest {
  id: string;
  transactionId: string;
  invoiceNo: string;
  requestedByName: string;
  reason: string;
  requestType: "void" | "refund";
  amountIdr: number;
  status: "pending" | "approved" | "rejected";
  decidedBy?: string;
  createdAt: string;
}

export interface RuntimeIntegrations {
  supabaseUrl: string;
  supabaseAnonKey: string;
  midtransClientKey: string;
  midtransIsProduction: boolean;
  githubRepo: string;
  printerMac: string;
  printerName: string;
  printerWidthMm: 58 | 80;
}
