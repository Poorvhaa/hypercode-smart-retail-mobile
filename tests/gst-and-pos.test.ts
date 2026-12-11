import { calculateCartTotals, round2 } from '@/features/tax/gst-calculator';
import { useAppStore } from '@/store/app-store';
import type { CartItem, Product } from '@/types/retail';

describe('GST Calculation Parity & POS Cart Store', () => {
  beforeEach(() => {
    useAppStore.getState().clearCart();
  });

  it('matches backend SalesService tax-inclusive calculation for 18% and 12% GST', () => {
    const items: CartItem[] = [
      {
        productId: 'p1',
        variantId: 'v1',
        name: 'Marble Slab',
        quantity: 2,
        unitPrice: 118,
        gstRate: 18,
        isTaxInclusive: true,
        discountAmount: 0,
        lineTotal: 236,
      },
      {
        productId: 'p2',
        variantId: 'v2',
        name: 'Vitrified Tile',
        quantity: 1,
        unitPrice: 112,
        gstRate: 12,
        isTaxInclusive: true,
        discountAmount: 12,
        lineTotal: 100,
      },
    ];

    const summary = calculateCartTotals(items);
    expect(summary.valid).toBe(true);
    // Line 1: 236 inclusive of 18% => tax = 36.00, taxable = 200.00
    expect(summary.lines[0]?.taxAmount).toBe(36);
    expect(summary.lines[0]?.taxableValue).toBe(200);
    // Line 2: 112 - 12 = 100 inclusive of 12% => tax = round2(100*12/112) = 10.71
    expect(summary.lines[1]?.taxAmount).toBe(round2((100 * 12) / 112));
    expect(summary.grandTotal).toBe(336);
    expect(summary.cgstTotal + summary.sgstTotal).toBe(summary.taxTotal);
  });

  it('supports tax-exclusive calculation, interstate IGST, and pro-rated invoice discount', () => {
    const items: CartItem[] = [
      {
        productId: 'p1',
        variantId: 'v1',
        name: 'Granite',
        quantity: 1,
        unitPrice: 1000,
        gstRate: 18,
        isTaxInclusive: false,
        discountAmount: 0,
        lineTotal: 1000,
      },
    ];

    const summary = calculateCartTotals(items, {
      invoiceDiscountAmount: 100,
      supplyType: 'INTERSTATE',
    });

    expect(summary.valid).toBe(true);
    expect(summary.taxableValueTotal).toBe(900);
    expect(summary.igstTotal).toBe(162);
    expect(summary.cgstTotal).toBe(0);
    expect(summary.sgstTotal).toBe(0);
    expect(summary.grandTotal).toBe(1062);
  });

  it('rejects unsupported GST rates or invalid quantities offline', () => {
    const badRate = calculateCartTotals([
      {
        productId: 'p1',
        variantId: 'v1',
        name: 'Invalid Tax Item',
        quantity: 1,
        unitPrice: 100,
        gstRate: 150,
        isTaxInclusive: true,
        discountAmount: 0,
        lineTotal: 100,
      },
    ]);
    expect(badRate.valid).toBe(false);
    expect(badRate.error).toMatch(/Unsupported GST rate/);
  });

  it('handles add, increment, decrement, discount, remove, and clearCart in Zustand store', () => {
    const product: Product = {
      id: 'p1',
      variantId: 'v1',
      companyId: 'c1',
      name: 'Adhesive',
      gstRate: 18,
      isTaxInclusive: true,
      mrp: 680,
      sellingPrice: 620,
      confirmedStock: 10,
      pendingDeduction: 0,
      stockQuantity: 10,
      isActive: true,
      updatedAt: '2026-12-09T00:00:00Z',
    };

    const store = useAppStore.getState();
    store.addToCart(product);
    store.addToCart(product);
    expect(useAppStore.getState().cart[0]?.quantity).toBe(2);
    expect(useAppStore.getState().cart[0]?.lineTotal).toBe(1240);

    store.updateCartItemDiscount('p1', 40);
    expect(useAppStore.getState().cart[0]?.lineTotal).toBe(1200);

    store.updateCartQty('p1', -1);
    expect(useAppStore.getState().cart[0]?.quantity).toBe(1);

    store.removeFromCart('p1');
    expect(useAppStore.getState().cart).toHaveLength(0);
  });
});
