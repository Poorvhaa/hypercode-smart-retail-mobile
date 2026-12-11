import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { LocalSaleItemRecord, LocalSaleRecord } from '@/types/retail';

export interface ReceiptMerchantInfo {
  businessName: string;
  storeName: string;
  address?: string;
  phone?: string;
  gstin?: string;
  cashierName?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildReceiptHtml(
  sale: LocalSaleRecord,
  items: LocalSaleItemRecord[],
  merchant: ReceiptMerchantInfo,
): string {
  const statusLabel = sale.isProvisional
    ? 'PROVISIONAL LOCAL RECEIPT (NOT A FINAL GST TAX INVOICE)'
    : 'TAX INVOICE / CONFIRMED RECEIPT';

  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.productName)}<br/><small>GST ${item.gstRate}%${item.discountAmount > 0 ? ` • Disc ₹${item.discountAmount.toFixed(2)}` : ''}</small></td>
        <td style="text-align:right;">${item.quantity}</td>
        <td style="text-align:right;">₹${item.unitPrice.toFixed(2)}</td>
        <td style="text-align:right;">₹${item.lineTotal.toFixed(2)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', sans-serif; color: #111827; padding: 20px; font-size: 13px; }
    .header { text-align: center; border-bottom: 2px solid #0F4C81; padding-bottom: 10px; margin-bottom: 12px; }
    .title { font-size: 18px; font-weight: 800; color: #0F4C81; margin: 0; }
    .badge { display: inline-block; margin-top: 8px; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; background: ${sale.isProvisional ? '#FEF3C7' : '#D1FAE5'}; color: ${sale.isProvisional ? '#92400E' : '#065F46'}; }
    .meta { margin-bottom: 12px; font-size: 12px; line-height: 1.5; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { text-align: left; border-bottom: 1px solid #D1D5DB; padding: 6px 4px; font-size: 11px; color: #4B5563; }
    td { border-bottom: 1px solid #F3F4F6; padding: 6px 4px; vertical-align: top; word-break: break-word; }
    tr { page-break-inside: avoid; }
    .totals { margin-top: 12px; border-top: 2px solid #111827; padding-top: 8px; page-break-inside: avoid; }
    .row { display: flex; justify-content: space-between; margin: 4px 0; }
    .grand { font-size: 16px; font-weight: 800; color: #0F4C81; margin-top: 6px; }
    .footer { margin-top: 18px; text-align: center; font-size: 11px; color: #6B7280; border-top: 1px dashed #D1D5DB; padding-top: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <p class="title">${escapeHtml(merchant.businessName)}</p>
    <div>${escapeHtml(merchant.storeName)}</div>
    ${merchant.address ? `<div>${escapeHtml(merchant.address)}</div>` : ''}
    ${merchant.phone ? `<div>Tel: ${escapeHtml(merchant.phone)}</div>` : ''}
    ${merchant.gstin ? `<div><strong>GSTIN:</strong> ${escapeHtml(merchant.gstin)}</div>` : ''}
    <div class="badge">${statusLabel}</div>
  </div>
  <div class="meta">
    <div><strong>Receipt Ref:</strong> ${escapeHtml(sale.invoiceNumber)}</div>
    <div><strong>Date:</strong> ${escapeHtml(new Date(sale.createdAt).toLocaleString())}</div>
    ${merchant.cashierName ? `<div><strong>Cashier:</strong> ${escapeHtml(merchant.cashierName)}</div>` : ''}
    <div><strong>Payment:</strong> ${escapeHtml(sale.paymentMethod)} (${escapeHtml(sale.paymentVerificationStatus)})</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th style="text-align:right;">Qty</th>
        <th style="text-align:right;">Rate</th>
        <th style="text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Taxable Subtotal</span><span>₹${sale.subtotal.toFixed(2)}</span></div>
    <div class="row"><span>CGST</span><span>₹${(sale.cgstTotal ?? sale.taxTotal / 2).toFixed(2)}</span></div>
    <div class="row"><span>SGST</span><span>₹${(sale.sgstTotal ?? sale.taxTotal / 2).toFixed(2)}</span></div>
    ${(sale.igstTotal ?? 0) > 0 ? `<div class="row"><span>IGST</span><span>₹${(sale.igstTotal ?? 0).toFixed(2)}</span></div>` : ''}
    ${sale.discountTotal > 0 ? `<div class="row"><span>Discount</span><span>-₹${sale.discountTotal.toFixed(2)}</span></div>` : ''}
    <div class="row grand"><span>Grand Total</span><span>₹${sale.grandTotal.toFixed(2)}</span></div>
  </div>
  <div class="footer">
    <div>Thank you for shopping with ${escapeHtml(merchant.businessName)}</div>
    <div>Powered by HyperCode Smart Retail OS</div>
  </div>
</body>
</html>`;
}

export async function generateReceiptPdfFile(
  sale: LocalSaleRecord,
  items: LocalSaleItemRecord[],
  merchant: ReceiptMerchantInfo,
): Promise<{ uri: string }> {
  const html = buildReceiptHtml(sale, items, merchant);
  const result = await Print.printToFileAsync({ html, base64: false });
  return { uri: result.uri };
}

export async function shareReceiptPdf(
  sale: LocalSaleRecord,
  items: LocalSaleItemRecord[],
  merchant: ReceiptMerchantInfo,
): Promise<{ shared: boolean; uri: string }> {
  const { uri } = await generateReceiptPdfFile(sale, items, merchant);
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return { shared: false, uri };
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `Share Receipt ${sale.invoiceNumber}`,
    UTI: 'com.adobe.pdf',
  });
  return { shared: true, uri };
}

/**
 * Invokes the native system print dialog (AirPrint on iOS/iPadOS, Print Service on Android).
 * Never mutates sales or inventory.
 */
export async function printReceiptViaSystemPrint(
  sale: LocalSaleRecord,
  items: LocalSaleItemRecord[],
  merchant: ReceiptMerchantInfo,
): Promise<{ printed: boolean }> {
  const html = buildReceiptHtml(sale, items, merchant);
  await Print.printAsync({ html });
  return { printed: true };
}

export async function printTestPageViaSystemPrint(
  businessName = 'HyperCode Smart Retail OS',
): Promise<{ printed: boolean }> {
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px;">
  <h2 style="color:#0F4C81; margin:0 0 8px 0;">${escapeHtml(businessName)}</h2>
  <p style="margin:0 0 6px 0;">AirPrint / System Print Test Page</p>
  <p style="margin:0; color:#4B5563; font-size:12px;">Printed at ${escapeHtml(new Date().toLocaleString())}</p>
</body>
</html>`;
  await Print.printAsync({ html });
  return { printed: true };
}
