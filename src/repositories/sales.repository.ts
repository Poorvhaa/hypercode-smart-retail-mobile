import { getDatabase, type SqliteAdapter } from '@/database/client';
import { calculateCartTotals } from '@/features/tax/gst-calculator';
import type {
  CartItem,
  LocalSaleItemRecord,
  LocalSaleRecord,
  OutboxStatus,
  PaymentLifecycleState,
  PaymentMethod,
  PaymentVerificationStatus,
  TransactionLifecycleState,
} from '@/types/retail';
import { generateOfflineInvoiceNumber, generateUuid } from '@/utils/id';

export async function saveDraftCart(
  companyId: string,
  storeId: string,
  items: CartItem[],
  adapter?: SqliteAdapter,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  const draftId = `draft-${companyId}-${storeId}`;
  await db.runAsync(
    `INSERT INTO draft_carts (id, company_id, store_id, items_json, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       items_json = excluded.items_json,
       updated_at = excluded.updated_at;`,
    [draftId, companyId, storeId, JSON.stringify(items), new Date().toISOString()],
  );
}

export async function loadDraftCart(
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<CartItem[]> {
  const db = adapter ?? (await getDatabase());
  const draftId = `draft-${companyId}-${storeId}`;
  const row = await db.getFirstAsync<{ items_json: string }>(
    'SELECT items_json FROM draft_carts WHERE id = ? AND company_id = ? AND store_id = ?;',
    [draftId, companyId, storeId],
  );
  if (!row?.items_json) return [];
  try {
    return JSON.parse(row.items_json) as CartItem[];
  } catch {
    return [];
  }
}

export interface CreateLocalSaleInput {
  companyId: string;
  storeId: string;
  userId?: string;
  deviceId: string;
  items: CartItem[];
  invoiceDiscountAmount?: number;
  paymentMethod: PaymentMethod;
  paymentVerificationStatus: PaymentVerificationStatus;
  paymentState?: PaymentLifecycleState;
  isManualDeclaration?: boolean;
  paymentReferenceNumber?: string;
  gatewayAttemptId?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  clientTransactionId?: string;
  idempotencyKey?: string;
  initialOutboxStatus?: OutboxStatus;
  initialLifecycleState?: TransactionLifecycleState;
  lastError?: string | null;
}

export async function createAtomicLocalSaleAndOutbox(
  input: CreateLocalSaleInput,
  adapter?: SqliteAdapter,
): Promise<{ sale: LocalSaleRecord; outboxId: string; idempotencyKey: string }> {
  const db = adapter ?? (await getDatabase());
  const calc = calculateCartTotals(input.items, {
    invoiceDiscountAmount: input.invoiceDiscountAmount ?? 0,
  });
  if (!calc.valid) {
    throw new Error(calc.error || 'Invalid cart calculation');
  }

  const clientTxId = input.clientTransactionId ?? generateUuid();
  const idempotencyKey = input.idempotencyKey ?? generateUuid();
  const outboxId = generateUuid();
  const invoiceNumber = generateOfflineInvoiceNumber(input.deviceId);
  const nowIso = new Date().toISOString();
  const initialStatus: OutboxStatus = input.initialOutboxStatus ?? 'PENDING';
  const lifecycleState: TransactionLifecycleState =
    input.initialLifecycleState ?? 'PENDING_SYNC';
  const paymentState: PaymentLifecycleState =
    input.paymentState ??
    (input.paymentVerificationStatus === 'PROVIDER_VERIFIED'
      ? 'PROVIDER_VERIFIED'
      : 'MANUALLY_RECORDED');

  const sale: LocalSaleRecord = {
    id: clientTxId,
    companyId: input.companyId,
    storeId: input.storeId,
    userId: input.userId ?? null,
    deviceId: input.deviceId,
    invoiceNumber,
    provisionalReference: invoiceNumber,
    serverSaleId: null,
    serverSaleNumber: null,
    isProvisional: true,
    paymentMethod: input.paymentMethod,
    paymentVerificationStatus: input.paymentVerificationStatus,
    paymentState,
    lifecycleState,
    gatewayAttemptId: input.gatewayAttemptId ?? null,
    gatewayOrderId: input.gatewayOrderId ?? null,
    gatewayPaymentId: input.gatewayPaymentId ?? null,
    reconciliationNotes: input.lastError ?? null,
    subtotal: calc.subtotal,
    taxTotal: calc.taxTotal,
    cgstTotal: calc.cgstTotal,
    sgstTotal: calc.sgstTotal,
    igstTotal: calc.igstTotal,
    discountTotal: calc.discountTotal,
    grandTotal: calc.grandTotal,
    syncStatus: initialStatus,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_sales (
        id, company_id, store_id, user_id, device_id, invoice_number, provisional_reference,
        payment_method, payment_verification_status, payment_state, lifecycle_state,
        gateway_attempt_id, gateway_order_id, gateway_payment_id, pricing_snapshot_json,
        reconciliation_notes, subtotal, tax_total, discount_total, grand_total,
        sync_status, created_at, updated_at,
        server_sale_id, server_sale_number, is_provisional, cgst_total, sgst_total, igst_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?, ?, ?);`,
      [
        sale.id,
        sale.companyId,
        sale.storeId,
        sale.userId ?? null,
        sale.deviceId ?? null,
        sale.invoiceNumber,
        sale.provisionalReference ?? sale.invoiceNumber,
        sale.paymentMethod,
        sale.paymentVerificationStatus,
        paymentState,
        lifecycleState,
        sale.gatewayAttemptId ?? null,
        sale.gatewayOrderId ?? null,
        sale.gatewayPaymentId ?? null,
        JSON.stringify(
          input.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            unitPrice: i.unitPrice,
            gstRate: i.gstRate,
            isTaxInclusive: i.isTaxInclusive,
          })),
        ),
        input.lastError ?? null,
        sale.subtotal,
        sale.taxTotal,
        sale.discountTotal,
        sale.grandTotal,
        sale.syncStatus,
        sale.createdAt,
        nowIso,
        calc.cgstTotal,
        calc.sgstTotal,
        calc.igstTotal,
      ],
    );

    for (const line of calc.lines) {
      const sourceItem = input.items.find(
        (i) => i.variantId === line.variantId || i.productId === line.productId,
      );
      await db.runAsync(
        `INSERT INTO local_sale_items (
          id, sale_id, product_id, variant_id, product_name, quantity, unit_price, gst_rate,
          discount_amount, tax_amount, line_total, unit, hsn_code, is_tax_inclusive
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          generateUuid(),
          sale.id,
          line.productId,
          line.variantId,
          line.productName,
          line.quantity,
          line.unitPrice,
          line.gstRate,
          line.lineDiscount + line.invoiceDiscountShare,
          line.taxAmount,
          line.lineTotal,
          sourceItem?.unit ?? 'PCS',
          sourceItem?.hsnCode ?? null,
          sourceItem?.isTaxInclusive === false ? 0 : 1,
        ],
      );

      await db.runAsync(
        `UPDATE stock_cache
         SET pending_deduction = pending_deduction + ?,
             quantity = MAX(0, quantity - ?),
             updated_at = ?
         WHERE company_id = ? AND store_id = ? AND product_id = ?;`,
        [line.quantity, line.quantity, nowIso, input.companyId, input.storeId, line.productId],
      );

      await db.runAsync(
        `INSERT INTO local_inventory_movements (
          id, sale_id, company_id, store_id, product_id, variant_id, quantity_delta, movement_type, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SALE_PENDING', ?);`,
        [
          generateUuid(),
          sale.id,
          input.companyId,
          input.storeId,
          line.productId,
          line.variantId,
          -line.quantity,
          nowIso,
        ],
      );
    }

    await db.runAsync(
      `INSERT INTO local_payments (
        id, sale_id, company_id, store_id, method, amount, verification_status,
        payment_state, is_manual_declaration, reference_number,
        gateway_attempt_id, gateway_order_id, gateway_payment_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        generateUuid(),
        sale.id,
        input.companyId,
        input.storeId,
        input.paymentMethod,
        calc.grandTotal,
        input.paymentVerificationStatus,
        paymentState,
        input.isManualDeclaration ? 1 : 0,
        input.paymentReferenceNumber ?? null,
        input.gatewayAttemptId ?? null,
        input.gatewayOrderId ?? null,
        input.gatewayPaymentId ?? null,
        nowIso,
        nowIso,
      ],
    );

    const payload = {
      clientTransactionId: clientTxId,
      storeId: input.storeId,
      invoiceNumber,
      paymentMethod: input.paymentMethod,
      paymentVerificationStatus: input.paymentVerificationStatus,
      gatewayAttemptId: input.gatewayAttemptId ?? null,
      items: calc.lines.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        name: l.productName,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discountAmount: l.lineDiscount + l.invoiceDiscountShare,
        taxAmount: l.taxAmount,
        gstRate: l.gstRate,
        lineTotal: l.lineTotal,
      })),
      subtotal: calc.subtotal,
      taxTotal: calc.taxTotal,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      discountTotal: calc.discountTotal,
      grandTotal: calc.grandTotal,
      clientTimestamp: nowIso,
    };

    await db.runAsync(
      `INSERT INTO transaction_outbox (
        id, client_transaction_id, idempotency_key, type, company_id, store_id,
        reference_number, amount, payload_json, status, attempt_count,
        next_retry_at, last_error, server_entity_id, created_at, updated_at
      ) VALUES (?, ?, ?, 'SALE', ?, ?, ?, ?, ?, ?, 0, NULL, ?, NULL, ?, ?);`,
      [
        outboxId,
        clientTxId,
        idempotencyKey,
        input.companyId,
        input.storeId,
        invoiceNumber,
        calc.grandTotal,
        JSON.stringify(payload),
        initialStatus,
        input.lastError ?? null,
        nowIso,
        nowIso,
      ],
    );

    await db.runAsync('DELETE FROM draft_carts WHERE id = ?;', [
      `draft-${input.companyId}-${input.storeId}`,
    ]);
  });

  return { sale, outboxId, idempotencyKey };
}

export async function recordOnlineConfirmedSale(
  input: {
    companyId: string;
    storeId: string;
    clientTransactionId: string;
    serverSaleId: string;
    serverSaleNumber: string;
    items: CartItem[];
    invoiceDiscountAmount?: number;
    paymentMethod: PaymentMethod;
    paymentVerificationStatus: PaymentVerificationStatus;
    createdAt?: string;
  },
  adapter?: SqliteAdapter,
): Promise<LocalSaleRecord> {
  const db = adapter ?? (await getDatabase());
  const calc = calculateCartTotals(input.items, {
    invoiceDiscountAmount: input.invoiceDiscountAmount ?? 0,
  });
  const nowIso = input.createdAt ?? new Date().toISOString();

  const sale: LocalSaleRecord = {
    id: input.clientTransactionId,
    companyId: input.companyId,
    storeId: input.storeId,
    invoiceNumber: input.serverSaleNumber,
    serverSaleId: input.serverSaleId,
    serverSaleNumber: input.serverSaleNumber,
    isProvisional: false,
    paymentMethod: input.paymentMethod,
    paymentVerificationStatus: input.paymentVerificationStatus,
    subtotal: calc.subtotal,
    taxTotal: calc.taxTotal,
    cgstTotal: calc.cgstTotal,
    sgstTotal: calc.sgstTotal,
    igstTotal: calc.igstTotal,
    discountTotal: calc.discountTotal,
    grandTotal: calc.grandTotal,
    syncStatus: 'SYNCED',
    createdAt: nowIso,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_sales (
        id, company_id, store_id, invoice_number, payment_method,
        payment_verification_status, subtotal, tax_total, discount_total,
        grand_total, sync_status, created_at,
        server_sale_id, server_sale_number, is_provisional, cgst_total, sgst_total, igst_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?, ?, ?, 0, ?, ?, ?);`,
      [
        sale.id,
        sale.companyId,
        sale.storeId,
        sale.invoiceNumber,
        sale.paymentMethod,
        sale.paymentVerificationStatus,
        sale.subtotal,
        sale.taxTotal,
        sale.discountTotal,
        sale.grandTotal,
        sale.createdAt,
        input.serverSaleId,
        input.serverSaleNumber,
        calc.cgstTotal,
        calc.sgstTotal,
        calc.igstTotal,
      ],
    );

    for (const line of calc.lines) {
      await db.runAsync(
        `INSERT INTO local_sale_items (
          id, sale_id, product_id, variant_id, product_name, quantity, unit_price, gst_rate, discount_amount, tax_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          generateUuid(),
          sale.id,
          line.productId,
          line.variantId,
          line.productName,
          line.quantity,
          line.unitPrice,
          line.gstRate,
          line.lineDiscount + line.invoiceDiscountShare,
          line.taxAmount,
          line.lineTotal,
        ],
      );

      await db.runAsync(
        `UPDATE stock_cache
         SET confirmed_quantity = MAX(0, confirmed_quantity - ?),
             quantity = MAX(0, quantity - ?),
             updated_at = ?
         WHERE company_id = ? AND store_id = ? AND product_id = ?;`,
        [line.quantity, line.quantity, nowIso, input.companyId, input.storeId, line.productId],
      );
    }

    await db.runAsync(
      `INSERT INTO local_payments (
        id, sale_id, company_id, store_id, method, amount, verification_status, gateway_attempt_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?);`,
      [
        generateUuid(),
        sale.id,
        input.companyId,
        input.storeId,
        input.paymentMethod,
        calc.grandTotal,
        input.paymentVerificationStatus,
        nowIso,
      ],
    );

    await db.runAsync('DELETE FROM draft_carts WHERE id = ?;', [
      `draft-${input.companyId}-${input.storeId}`,
    ]);
  });

  return sale;
}

export async function markLocalSaleSynced(
  clientTransactionId: string,
  serverEntityId: string | null,
  adapter?: SqliteAdapter,
  serverSaleNumber?: string | null,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  const nowIso = new Date().toISOString();
  await db.runAsync(
    `UPDATE local_sales
     SET sync_status = 'SYNCED',
         lifecycle_state = 'SERVER_CONFIRMED',
         server_sale_id = COALESCE(?, server_sale_id),
         server_sale_number = COALESCE(?, server_sale_number),
         invoice_number = COALESCE(?, invoice_number),
         is_provisional = CASE WHEN ? IS NOT NULL THEN 0 ELSE is_provisional END,
         updated_at = ?
     WHERE id = ?;`,
    [
      serverEntityId,
      serverSaleNumber ?? null,
      serverSaleNumber ?? null,
      serverEntityId,
      nowIso,
      clientTransactionId,
    ],
  );
}

export async function markLocalSaleLifecycleState(
  clientTransactionId: string,
  lifecycleState: TransactionLifecycleState,
  syncStatus?: OutboxStatus,
  notes?: string | null,
  adapter?: SqliteAdapter,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  const nowIso = new Date().toISOString();
  await db.runAsync(
    `UPDATE local_sales
     SET lifecycle_state = ?,
         sync_status = COALESCE(?, sync_status),
         reconciliation_notes = COALESCE(?, reconciliation_notes),
         updated_at = ?
     WHERE id = ?;`,
    [lifecycleState, syncStatus ?? null, notes ?? null, nowIso, clientTransactionId],
  );
}

export async function setSyncMetadata(
  metaKey: string,
  companyId: string,
  storeId: string,
  metaValue: string,
  adapter?: SqliteAdapter,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  const nowIso = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO sync_metadata (meta_key, company_id, store_id, meta_value, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(meta_key) DO UPDATE SET
       meta_value = excluded.meta_value,
       updated_at = excluded.updated_at;`,
    [metaKey, companyId, storeId, metaValue, nowIso],
  );
}

export async function getSyncMetadata(
  metaKey: string,
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<string | null> {
  const db = adapter ?? (await getDatabase());
  const row = await db.getFirstAsync<{ meta_value: string }>(
    `SELECT meta_value FROM sync_metadata WHERE meta_key = ? AND company_id = ? AND store_id = ?;`,
    [metaKey, companyId, storeId],
  );
  return row?.meta_value ?? null;
}

interface LocalSaleRow {
  id: string;
  company_id: string;
  store_id: string;
  user_id?: string | null;
  device_id?: string | null;
  invoice_number: string;
  provisional_reference?: string | null;
  server_sale_id: string | null;
  server_sale_number: string | null;
  is_provisional: number | null;
  payment_method: PaymentMethod;
  payment_verification_status: PaymentVerificationStatus;
  payment_state?: PaymentLifecycleState | null;
  lifecycle_state?: TransactionLifecycleState | null;
  gateway_attempt_id?: string | null;
  gateway_order_id?: string | null;
  gateway_payment_id?: string | null;
  reconciliation_notes?: string | null;
  subtotal: number;
  tax_total: number;
  cgst_total: number | null;
  sgst_total: number | null;
  igst_total: number | null;
  discount_total: number;
  grand_total: number;
  sync_status: OutboxStatus;
  created_at: string;
  updated_at?: string | null;
}

function mapSaleRow(r: LocalSaleRow): LocalSaleRecord {
  return {
    id: r.id,
    companyId: r.company_id,
    storeId: r.store_id,
    userId: r.user_id ?? null,
    deviceId: r.device_id ?? null,
    invoiceNumber: r.invoice_number,
    provisionalReference: r.provisional_reference ?? null,
    serverSaleId: r.server_sale_id,
    serverSaleNumber: r.server_sale_number,
    isProvisional: r.is_provisional !== 0,
    paymentMethod: r.payment_method,
    paymentVerificationStatus: r.payment_verification_status,
    paymentState: r.payment_state ?? undefined,
    lifecycleState: r.lifecycle_state ?? undefined,
    gatewayAttemptId: r.gateway_attempt_id ?? null,
    gatewayOrderId: r.gateway_order_id ?? null,
    gatewayPaymentId: r.gateway_payment_id ?? null,
    reconciliationNotes: r.reconciliation_notes ?? null,
    subtotal: Number(r.subtotal),
    taxTotal: Number(r.tax_total),
    cgstTotal: Number(r.cgst_total ?? 0),
    sgstTotal: Number(r.sgst_total ?? 0),
    igstTotal: Number(r.igst_total ?? 0),
    discountTotal: Number(r.discount_total),
    grandTotal: Number(r.grand_total),
    syncStatus: r.sync_status,
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? undefined,
  };
}

export async function listLocalSales(
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<LocalSaleRecord[]> {
  const db = adapter ?? (await getDatabase());
  const rows = await db.getAllAsync<LocalSaleRow>(
    `SELECT * FROM local_sales
     WHERE company_id = ? AND store_id = ?
     ORDER BY created_at DESC LIMIT 200;`,
    [companyId, storeId],
  );
  return rows.map(mapSaleRow);
}

export async function getLocalSaleWithItems(
  saleId: string,
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<{ sale: LocalSaleRecord | null; items: LocalSaleItemRecord[] }> {
  const db = adapter ?? (await getDatabase());
  const row = await db.getFirstAsync<LocalSaleRow>(
    'SELECT * FROM local_sales WHERE id = ? AND company_id = ? AND store_id = ?;',
    [saleId, companyId, storeId],
  );
  if (!row) return { sale: null, items: [] };

  const itemRows = await db.getAllAsync<{
    id: string;
    sale_id: string;
    product_id: string;
    variant_id: string | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    gst_rate: number;
    discount_amount: number | null;
    tax_amount: number;
    line_total: number;
  }>('SELECT * FROM local_sale_items WHERE sale_id = ?;', [saleId]);

  return {
    sale: mapSaleRow(row),
    items: itemRows.map((r) => ({
      id: r.id,
      saleId: r.sale_id,
      productId: r.product_id,
      variantId: r.variant_id || r.product_id,
      productName: r.product_name,
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price),
      gstRate: Number(r.gst_rate),
      discountAmount: Number(r.discount_amount ?? 0),
      taxAmount: Number(r.tax_amount),
      lineTotal: Number(r.line_total),
    })),
  };
}
