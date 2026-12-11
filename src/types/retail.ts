export type AppEnvironment = 'DEMO' | 'STAGING' | 'PRODUCTION';

export type UserRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'INVENTORY_CLERK' | 'ACCOUNTANT' | string;

export type NormalizedRole = 'OWNER' | 'MANAGER' | 'CASHIER';

export interface StoreMembership {
  id: string;
  userId: string;
  companyId: string;
  companyName?: string;
  storeId: string | null;
  storeName?: string;
  storeCode?: string;
  role: UserRole;
  isActive: boolean;
}

export interface AuthorizedStore {
  id: string;
  companyId: string;
  name: string;
  code?: string;
  address?: string;
  phone?: string;
  isActive?: boolean;
}

export interface Company {
  id: string;
  name: string;
  slug?: string;
  gstin?: string;
  currency?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  phone?: string;
  isActive: boolean;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  user: User;
  memberships: StoreMembership[];
  deviceId: string;
  lastOnlineVerifiedAt: number; // epoch ms
  environment: AppEnvironment;
  isDemo: boolean;
}

export type PaymentMethod =
  | 'UPI'
  | 'CASH'
  | 'CARD'
  | 'SPLIT'
  | 'NET_BANKING'
  | 'BANK_TRANSFER'
  | 'CREDIT_KHATA'
  | 'STORE_CREDIT';

export type PaymentVerificationStatus = 'RECORDED' | 'PROVIDER_VERIFIED' | 'FAILED';

export type TransactionLifecycleState =
  | 'DRAFT'
  | 'LOCALLY_SAVED'
  | 'PENDING_SYNC'
  | 'SYNCING'
  | 'ACKNOWLEDGEMENT_UNCERTAIN'
  | 'SERVER_CONFIRMED'
  | 'CONFLICT'
  | 'FAILED_RETRYABLE'
  | 'FAILED_PERMANENT';

export type PaymentLifecycleState =
  | 'UNPAID'
  | 'PENDING_GATEWAY'
  | 'VERIFICATION_PENDING'
  | 'PROVIDER_VERIFIED'
  | 'MANUALLY_RECORDED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export type PrinterPaperWidth = 58 | 80;
export type PrinterConnectionType = 'BLUETOOTH_CLASSIC' | 'BLE' | 'AIRPRINT' | 'SIMULATED';

export interface SavedPrinterConfig {
  id: string;
  name: string;
  address: string;
  connectionType: PrinterConnectionType;
  paperWidth: PrinterPaperWidth;
  autoPrintReceipt: boolean;
  updatedAt: string;
}

export interface Product {
  id: string;
  variantId: string;
  companyId: string;
  name: string;
  variantName?: string;
  sku?: string;
  barcode?: string;
  category?: string;
  imageUrl?: string;
  unit?: string;
  hsnCode?: string;
  gstRate: number;
  isTaxInclusive?: boolean;
  mrp: number;
  sellingPrice: number;
  costPrice?: number;
  confirmedStock: number;
  pendingDeduction: number;
  stockQuantity: number; // estimated locally available = max(0, confirmedStock - pendingDeduction)
  lowStockThreshold?: number;
  pricingStatus?: 'PRICED' | 'NEEDS_PRICING';
  status?: 'ACTIVE' | 'NEEDS_PRICING' | 'INACTIVE' | 'ARCHIVED';
  isActive: boolean;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  name: string;
  variantName?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  hsnCode?: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  isTaxInclusive: boolean;
  discountAmount: number;
  lineTotal: number;
}

export interface LocalSaleRecord {
  id: string; // clientTransactionId (UUID)
  companyId: string;
  storeId: string;
  userId?: string | null;
  deviceId?: string | null;
  invoiceNumber: string; // Provisional local reference (MOB-...) or server saleNumber
  provisionalReference?: string | null;
  serverSaleId?: string | null;
  serverSaleNumber?: string | null;
  isProvisional: boolean;
  paymentMethod: PaymentMethod;
  paymentVerificationStatus: PaymentVerificationStatus;
  paymentState?: PaymentLifecycleState;
  lifecycleState?: TransactionLifecycleState;
  gatewayAttemptId?: string | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  reconciliationNotes?: string | null;
  subtotal: number;
  taxTotal: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  discountTotal: number;
  grandTotal: number;
  syncStatus: OutboxStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface LocalSaleItemRecord {
  id: string;
  saleId: string;
  productId: string;
  variantId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export type OutboxStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'CONFLICT';

export type OfflineItemType = 'SALE' | 'RECEIVING' | 'EXPENSE' | 'RETURN';

export interface OutboxRecord {
  id: string;
  clientTransactionId: string;
  idempotencyKey: string;
  type: OfflineItemType;
  companyId: string;
  storeId: string;
  referenceNumber: string;
  amount: number;
  payloadJson: string;
  status: OutboxStatus;
  attemptCount: number;
  nextRetryAt: number | null;
  lastError: string | null;
  serverEntityId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  meta?: Record<string, unknown>;
}
