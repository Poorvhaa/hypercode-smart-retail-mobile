import type { CartItem } from '@/types/retail';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type GstSupplyType = 'INTRASTATE' | 'INTERSTATE';

export interface CalculatedCartLine {
  productId: string;
  variantId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  gstRate: number;
  isTaxInclusive: boolean;
  lineDiscount: number;
  invoiceDiscountShare: number;
  grossAmount: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface CartTaxSummary {
  valid: boolean;
  error?: string;
  supplyType: GstSupplyType;
  subtotal: number;
  lineDiscountTotal: number;
  invoiceDiscountTotal: number;
  discountTotal: number;
  taxableValueTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
  lines: CalculatedCartLine[];
}

/**
 * Computes line and cart totals matching backend SalesService & GstEngineService:
 * - Default Indian retail MRP pricing is tax-inclusive (`isTaxInclusive !== false`):
 *   `tax = round2((netInclusive * gstRate) / (100 + gstRate))`, `taxableValue = round2(netInclusive - tax)`.
 * - Tax-exclusive items (`isTaxInclusive === false`):
 *   `taxableValue = netAfterDiscount`, `tax = round2((taxableValue * gstRate) / 100)`, `lineTotal = round2(taxableValue + tax)`.
 */
export function calculateCartTotals(
  items: CartItem[],
  options: {
    invoiceDiscountAmount?: number;
    supplyType?: GstSupplyType;
  } = {},
): CartTaxSummary {
  const supplyType: GstSupplyType = options.supplyType ?? 'INTRASTATE';

  for (const item of items) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return {
        valid: false,
        error: `Invalid quantity for "${item.name}".`,
        supplyType,
        subtotal: 0,
        lineDiscountTotal: 0,
        invoiceDiscountTotal: 0,
        discountTotal: 0,
        taxableValueTotal: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        lines: [],
      };
    }
    if (!Number.isFinite(item.gstRate) || item.gstRate < 0 || item.gstRate > 100) {
      return {
        valid: false,
        error: `Unsupported GST rate (${item.gstRate}%) for "${item.name}" offline.`,
        supplyType,
        subtotal: 0,
        lineDiscountTotal: 0,
        invoiceDiscountTotal: 0,
        discountTotal: 0,
        taxableValueTotal: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        lines: [],
      };
    }
  }

  const prelim = items.map((item) => {
    const gross = round2(item.quantity * item.unitPrice);
    const lineDisc = Math.min(gross, Math.max(0, round2(item.discountAmount || 0)));
    const netBeforeInvDisc = round2(gross - lineDisc);
    return { item, gross, lineDisc, netBeforeInvDisc };
  });

  const totalNetBeforeInvDisc = round2(
    prelim.reduce((sum, p) => sum + p.netBeforeInvDisc, 0),
  );
  const invoiceDiscountTotal = Math.min(
    totalNetBeforeInvDisc,
    Math.max(0, round2(options.invoiceDiscountAmount || 0)),
  );

  let subtotal = 0;
  let lineDiscountTotal = 0;
  let taxableValueTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let taxTotal = 0;
  let grandTotal = 0;

  const lines: CalculatedCartLine[] = [];

  for (const p of prelim) {
    const invDiscShare =
      totalNetBeforeInvDisc > 0
        ? round2((p.netBeforeInvDisc / totalNetBeforeInvDisc) * invoiceDiscountTotal)
        : 0;
    const netAfterAllDiscounts = round2(Math.max(0, p.netBeforeInvDisc - invDiscShare));
    const gstRate = Number(p.item.gstRate || 0);
    const isInclusive = p.item.isTaxInclusive !== false;

    let taxableValue: number;
    let totalLineTax: number;
    let lineTotal: number;

    if (isInclusive) {
      totalLineTax =
        gstRate > 0 ? round2((netAfterAllDiscounts * gstRate) / (100 + gstRate)) : 0;
      taxableValue = round2(netAfterAllDiscounts - totalLineTax);
      lineTotal = netAfterAllDiscounts;
    } else {
      taxableValue = netAfterAllDiscounts;
      totalLineTax = gstRate > 0 ? round2((taxableValue * gstRate) / 100) : 0;
      lineTotal = round2(taxableValue + totalLineTax);
    }

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    if (totalLineTax > 0) {
      if (supplyType === 'INTERSTATE') {
        igstAmount = totalLineTax;
      } else {
        cgstAmount = round2(totalLineTax / 2);
        sgstAmount = round2(totalLineTax - cgstAmount);
      }
    }

    subtotal = round2(subtotal + p.gross);
    lineDiscountTotal = round2(lineDiscountTotal + p.lineDisc);
    taxableValueTotal = round2(taxableValueTotal + taxableValue);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);
    taxTotal = round2(taxTotal + totalLineTax);
    grandTotal = round2(grandTotal + lineTotal);

    lines.push({
      productId: p.item.productId,
      variantId: p.item.variantId,
      productName: p.item.name,
      quantity: p.item.quantity,
      unitPrice: p.item.unitPrice,
      gstRate,
      isTaxInclusive: isInclusive,
      lineDiscount: p.lineDisc,
      invoiceDiscountShare: invDiscShare,
      grossAmount: p.gross,
      taxableValue,
      cgstAmount,
      sgstAmount,
      igstAmount,
      taxAmount: totalLineTax,
      lineTotal,
    });
  }

  return {
    valid: true,
    supplyType,
    subtotal,
    lineDiscountTotal,
    invoiceDiscountTotal,
    discountTotal: round2(lineDiscountTotal + invoiceDiscountTotal),
    taxableValueTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    grandTotal,
    lines,
  };
}
