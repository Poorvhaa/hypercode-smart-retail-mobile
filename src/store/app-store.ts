import { create } from 'zustand';
import { APP_CONFIG, validateEnvironmentConfig } from '@/constants/config';
import { setDatabaseEnvironment } from '@/database/client';
import { getActiveRoleForCompany } from '@/features/auth/auth.service';
import type { SupportedLocale } from '@/i18n';
import type { SystemHealthStatus } from '@/sync/network-monitor';
import { deriveSystemHealthStatus } from '@/sync/network-monitor';
import type {
  AppEnvironment,
  AuthSession,
  CartItem,
  NormalizedRole,
  Product,
} from '@/types/retail';

interface AppState {
  environment: AppEnvironment;
  apiUrl: string;
  locale: SupportedLocale;
  session: AuthSession | null;
  companyId: string | null;
  companyName: string | null;
  storeId: string | null;
  storeName: string | null;
  role: NormalizedRole;
  hasInternet: boolean;
  backendReachable: boolean;
  authExpired: boolean;
  syncInProgress: boolean;
  pendingCount: number;
  failedOrConflictCount: number;
  lastSyncedAt: string | null;
  lastCatalogueSyncedAt: string | null;
  cart: CartItem[];
  invoiceDiscount: number;
  products: Product[];

  setEnvironment: (environment: AppEnvironment, customApiUrl?: string | null) => void;
  setApiUrl: (apiUrl: string) => void;
  setLocale: (locale: SupportedLocale) => void;
  setSession: (session: AuthSession | null) => void;
  setTenant: (
    companyId: string | null,
    storeId: string | null,
    companyName?: string | null,
    storeName?: string | null,
  ) => void;
  setConnectivity: (hasInternet: boolean, backendReachable: boolean) => void;
  setAuthExpired: (expired: boolean) => void;
  setSyncStats: (stats: {
    syncInProgress?: boolean;
    pendingCount?: number;
    failedOrConflictCount?: number;
    lastSyncedAt?: string | null;
    lastCatalogueSyncedAt?: string | null;
  }) => void;
  setCart: (cart: CartItem[]) => void;
  addToCart: (product: Product, qty?: number) => void;
  updateCartQty: (productId: string, delta: number) => void;
  removeFromCart: (productId: string) => void;
  updateCartItemDiscount: (productId: string, discountAmount: number) => void;
  setInvoiceDiscount: (amount: number) => void;
  clearCart: () => void;
  setProducts: (products: Product[]) => void;
  getSystemStatus: () => SystemHealthStatus;
}

function computeLineTotal(unitPrice: number, quantity: number, discountAmount: number): number {
  return Math.max(0, Math.round((unitPrice * quantity - discountAmount) * 100) / 100);
}

export const useAppStore = create<AppState>((set, get) => ({
  environment: APP_CONFIG.defaultEnvironment,
  apiUrl: validateEnvironmentConfig(APP_CONFIG.defaultEnvironment).apiUrl || APP_CONFIG.apiUrl,
  locale: 'en',
  session: null,
  companyId: null,
  companyName: null,
  storeId: null,
  storeName: null,
  role: 'CASHIER',
  hasInternet: true,
  backendReachable: false,
  authExpired: false,
  syncInProgress: false,
  pendingCount: 0,
  failedOrConflictCount: 0,
  lastSyncedAt: null,
  lastCatalogueSyncedAt: null,
  cart: [],
  invoiceDiscount: 0,
  products: [],

  setEnvironment: (environment, customApiUrl) => {
    setDatabaseEnvironment(environment);
    const validated = validateEnvironmentConfig(environment, customApiUrl ?? undefined);
    set({
      environment,
      apiUrl: validated.apiUrl,
    });
  },

  setApiUrl: (apiUrl) => set({ apiUrl }),
  setLocale: (locale) => set({ locale }),

  setSession: (session) =>
    set((state) => {
      const role = session
        ? getActiveRoleForCompany(session.memberships, state.companyId, state.storeId)
        : 'CASHIER';
      return { session, role, authExpired: false };
    }),

  setTenant: (companyId, storeId, companyName, storeName) =>
    set((state) => {
      const role = state.session
        ? getActiveRoleForCompany(state.session.memberships, companyId, storeId)
        : 'CASHIER';
      const membership = state.session?.memberships.find(
        (m) =>
          m.isActive &&
          (!companyId || m.companyId === companyId) &&
          (!storeId || m.storeId === storeId),
      );
      return {
        companyId,
        storeId,
        companyName: companyName !== undefined ? companyName : membership?.companyName ?? state.companyName,
        storeName: storeName !== undefined ? storeName : membership?.storeName ?? state.storeName,
        role,
      };
    }),

  setConnectivity: (hasInternet, backendReachable) => set({ hasInternet, backendReachable }),
  setAuthExpired: (authExpired) => set({ authExpired }),

  setSyncStats: (stats) =>
    set((state) => ({
      syncInProgress: stats.syncInProgress ?? state.syncInProgress,
      pendingCount: stats.pendingCount ?? state.pendingCount,
      failedOrConflictCount: stats.failedOrConflictCount ?? state.failedOrConflictCount,
      lastSyncedAt: stats.lastSyncedAt !== undefined ? stats.lastSyncedAt : state.lastSyncedAt,
      lastCatalogueSyncedAt:
        stats.lastCatalogueSyncedAt !== undefined
          ? stats.lastCatalogueSyncedAt
          : state.lastCatalogueSyncedAt,
    })),

  setCart: (cart) => set({ cart }),

  addToCart: (product, qty = 1) =>
    set((state) => {
      const existing = state.cart.find(
        (c) => c.productId === product.id && c.variantId === product.variantId,
      );
      if (existing) {
        const nextQty = existing.quantity + qty;
        return {
          cart: state.cart.map((c) =>
            c.productId === product.id && c.variantId === product.variantId
              ? {
                  ...c,
                  quantity: nextQty,
                  lineTotal: computeLineTotal(c.unitPrice, nextQty, c.discountAmount),
                }
              : c,
          ),
        };
      }
      return {
        cart: [
          ...state.cart,
          {
            productId: product.id,
            variantId: product.variantId,
            name: product.name,
            variantName: product.variantName,
            sku: product.sku,
            barcode: product.barcode,
            unit: product.unit ?? 'PCS',
            hsnCode: product.hsnCode,
            quantity: qty,
            unitPrice: product.sellingPrice,
            gstRate: product.gstRate,
            isTaxInclusive: product.isTaxInclusive !== false,
            discountAmount: 0,
            lineTotal: computeLineTotal(product.sellingPrice, qty, 0),
          },
        ],
      };
    }),

  updateCartQty: (productId, delta) =>
    set((state) => ({
      cart: state.cart
        .map((c) => {
          if (c.productId !== productId) return c;
          const nextQty = Math.round((c.quantity + delta) * 1000) / 1000;
          const clampedDiscount = Math.min(c.discountAmount, Math.max(0, nextQty * c.unitPrice));
          return {
            ...c,
            quantity: nextQty,
            discountAmount: clampedDiscount,
            lineTotal: computeLineTotal(c.unitPrice, nextQty, clampedDiscount),
          };
        })
        .filter((c) => c.quantity > 0),
    })),

  removeFromCart: (productId) =>
    set((state) => ({
      cart: state.cart.filter((c) => c.productId !== productId),
    })),

  updateCartItemDiscount: (productId, discountAmount) =>
    set((state) => ({
      cart: state.cart.map((c) => {
        if (c.productId !== productId) return c;
        const maxDiscount = Math.max(0, c.unitPrice * c.quantity);
        const safeDiscount = Math.min(maxDiscount, Math.max(0, discountAmount));
        return {
          ...c,
          discountAmount: safeDiscount,
          lineTotal: computeLineTotal(c.unitPrice, c.quantity, safeDiscount),
        };
      }),
    })),

  setInvoiceDiscount: (invoiceDiscount) => set({ invoiceDiscount: Math.max(0, invoiceDiscount) }),

  clearCart: () => set({ cart: [], invoiceDiscount: 0 }),
  setProducts: (products) => set({ products }),

  getSystemStatus: () => {
    const s = get();
    return deriveSystemHealthStatus({
      hasInternet: s.hasInternet,
      backendReachable: s.backendReachable,
      authExpired: s.authExpired,
      syncInProgress: s.syncInProgress,
      pendingCount: s.pendingCount,
      failedOrConflictCount: s.failedOrConflictCount,
    });
  },
}));
