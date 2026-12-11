import type { LocalSaleItemRecord, LocalSaleRecord, PrinterPaperWidth } from '@/types/retail';
import type { ReceiptMerchantInfo } from '@/features/receipts/receipt.service';

export function getColumnsForPaperWidth(width: PrinterPaperWidth): number {
  return width === 58 ? 32 : 48;
}

/**
 * Normalizes text for standard ESC/POS 8-bit codepage printers.
 * Replaces '₹' with 'Rs.' and strips unsupported non-ASCII glyphs unless raster mode is used.
 */
export function sanitizeForEscPos(text: string): string {
  return text.replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E]/g, '?');
}

export function wrapText(text: string, maxWidth: number): string[] {
  const clean = sanitizeForEscPos(text.trim());
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxWidth) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxWidth) {
        lines.push(word.slice(i, i + maxWidth));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function formatLeftRight(left: string, right: string, width: number): string {
  const l = sanitizeForEscPos(left);
  const r = sanitizeForEscPos(right);
  const minSpace = 1;
  const maxLeft = Math.max(4, width - r.length - minSpace);
  const trimmedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
  const spaces = Math.max(1, width - trimmedLeft.length - r.length);
  return `${trimmedLeft}${' '.repeat(spaces)}${r}`;
}

export function centerText(text: string, width: number): string {
  const clean = sanitizeForEscPos(text.trim());
  if (clean.length >= width) return clean.slice(0, width);
  const pad = Math.floor((width - clean.length) / 2);
  return `${' '.repeat(pad)}${clean}`;
}

export function buildEscPosReceiptText(
  sale: LocalSaleRecord,
  items: LocalSaleItemRecord[],
  merchant: ReceiptMerchantInfo,
  paperWidth: PrinterPaperWidth,
): string {
  const cols = getColumnsForPaperWidth(paperWidth);
  const divider = '-'.repeat(cols);
  const lines: string[] = [];

  lines.push(centerText(merchant.businessName.toUpperCase(), cols));
  lines.push(centerText(merchant.storeName, cols));
  if (merchant.address) {
    lines.push(...wrapText(merchant.address, cols).map((l) => centerText(l, cols)));
  }
  if (merchant.gstin) {
    lines.push(centerText(`GSTIN: ${merchant.gstin}`, cols));
  }
  lines.push(divider);
  lines.push(
    centerText(
      sale.isProvisional ? 'PROVISIONAL LOCAL RECEIPT' : 'TAX INVOICE',
      cols,
    ),
  );
  lines.push(divider);
  lines.push(formatLeftRight('Ref:', sale.invoiceNumber, cols));
  lines.push(formatLeftRight('Date:', new Date(sale.createdAt).toLocaleString(), cols));
  lines.push(formatLeftRight('Pay:', `${sale.paymentMethod}`, cols));
  lines.push(divider);

  for (const item of items) {
    const wrappedName = wrapText(item.productName, cols);
    lines.push(...wrappedName);
    const qtyRate = `  ${item.quantity} x Rs.${item.unitPrice.toFixed(2)} (GST ${item.gstRate}%)`;
    const total = `Rs.${item.lineTotal.toFixed(2)}`;
    lines.push(formatLeftRight(qtyRate, total, cols));
  }

  lines.push(divider);
  lines.push(formatLeftRight('Subtotal', `Rs.${sale.subtotal.toFixed(2)}`, cols));
  lines.push(
    formatLeftRight('CGST', `Rs.${(sale.cgstTotal ?? sale.taxTotal / 2).toFixed(2)}`, cols),
  );
  lines.push(
    formatLeftRight('SGST', `Rs.${(sale.sgstTotal ?? sale.taxTotal / 2).toFixed(2)}`, cols),
  );
  if ((sale.igstTotal ?? 0) > 0) {
    lines.push(formatLeftRight('IGST', `Rs.${(sale.igstTotal ?? 0).toFixed(2)}`, cols));
  }
  if (sale.discountTotal > 0) {
    lines.push(formatLeftRight('Discount', `-Rs.${sale.discountTotal.toFixed(2)}`, cols));
  }
  lines.push(divider);
  lines.push(formatLeftRight('GRAND TOTAL', `Rs.${sale.grandTotal.toFixed(2)}`, cols));
  lines.push(divider);
  lines.push(centerText('Thank you! Visit Again', cols));
  lines.push(centerText('HyperCode Smart Retail OS', cols));
  lines.push('', '', '');

  return lines.join('\n');
}

export function buildEscPosTestPrintText(paperWidth: PrinterPaperWidth): string {
  const cols = getColumnsForPaperWidth(paperWidth);
  const divider = '='.repeat(cols);
  return [
    divider,
    centerText('HYPERCODE SMART RETAIL OS', cols),
    centerText(`PRINTER TEST (${paperWidth}mm)`, cols),
    divider,
    formatLeftRight('Columns:', `${cols}`, cols),
    formatLeftRight('Status:', 'READY', cols),
    formatLeftRight('Time:', new Date().toLocaleTimeString(), cols),
    divider,
    '',
    '',
  ].join('\n');
}

const ESC = 0x1b;
const GS = 0x1d;

/**
 * Encodes plain ESC/POS text into binary ESC/POS commands:
 * - ESC @ (Initialize printer)
 * - ASCII body lines
 * - LF x 3 + GS V 66 0 (Feed & partial cut for compatible 58mm/80mm cutters)
 */
export function buildEscPosBinaryPayload(text: string): Uint8Array {
  const clean = sanitizeForEscPos(text.replace(/\r\n/g, '\n'));
  const initBytes = [ESC, 0x40]; // ESC @
  const bodyBytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const code = clean.charCodeAt(i);
    if (code === 0x0a) {
      bodyBytes.push(0x0a);
    } else if (code >= 0x20 && code <= 0x7e) {
      bodyBytes.push(code);
    } else {
      bodyBytes.push(0x3f); // '?'
    }
  }
  const cutBytes = [0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00]; // Feed + GS V 66 0
  const total = new Uint8Array(initBytes.length + bodyBytes.length + cutBytes.length);
  total.set(initBytes, 0);
  total.set(bodyBytes, initBytes.length);
  total.set(cutBytes, initBytes.length + bodyBytes.length);
  return total;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];

    const c0 = b0 >> 2;
    const c1 = ((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4);
    const c2 = b1 !== undefined ? ((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6) : 64;
    const c3 = b2 !== undefined ? b2 & 0x3f : 64;

    out += BASE64_CHARS[c0] ?? '';
    out += BASE64_CHARS[c1] ?? '';
    out += c2 === 64 ? '=' : (BASE64_CHARS[c2] ?? '');
    out += c3 === 64 ? '=' : (BASE64_CHARS[c3] ?? '');
  }
  return out;
}
