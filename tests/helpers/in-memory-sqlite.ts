import type { SqliteAdapter, SqliteRunResult } from '@/database/client';

/**
 * Deterministic in-memory SqliteAdapter for unit & integration testing
 * without a native Android/iOS SQLite runtime.
 * Supports atomic transaction rollback on thrown errors.
 */
export function createInMemorySqliteAdapter(options: { failOnInsertTable?: string } = {}): SqliteAdapter {
  let migrations: { version: number; name: string; applied_at: string }[] = [];
  let products = new Map<string, any>();
  let barcodes = new Map<string, any>();
  let stock = new Map<string, any>();
  let drafts = new Map<string, any>();
  let sales = new Map<string, any>();
  let saleItems: any[] = [];
  let payments: any[] = [];
  let inventoryMovements: any[] = [];
  let syncMetadata = new Map<string, any>();
  let outbox = new Map<string, any>();
  let checkpoints = new Map<string, any>();

  return {
    async execAsync() {
      // DDL statements handled by in-memory collections
    },
    async runAsync(sql: string, params: unknown[] = []): Promise<SqliteRunResult> {
      const s = sql.trim().toUpperCase();
      if (options.failOnInsertTable && s.includes(`INTO ${options.failOnInsertTable.toUpperCase()}`)) {
        throw new Error(`Simulated SQLite write failure on ${options.failOnInsertTable}`);
      }

      if (s.startsWith('INSERT INTO SCHEMA_MIGRATIONS')) {
        migrations.push({
          version: Number(params[0]),
          name: String(params[1]),
          applied_at: String(params[2]),
        });
        return { changes: 1 };
      }
      if (s.startsWith('DELETE FROM BARCODES_CACHE')) {
        const companyId = String(params[0]);
        for (const [k, v] of barcodes.entries()) {
          if (v.company_id === companyId) barcodes.delete(k);
        }
        return { changes: 1 };
      }
      if (s.startsWith('DELETE FROM PRODUCTS_CACHE')) {
        const companyId = String(params[0]);
        for (const [k, v] of products.entries()) {
          if (v.company_id === companyId) products.delete(k);
        }
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO PRODUCTS_CACHE')) {
        const key = `${params[1]}:${params[0]}`;
        products.set(key, {
          id: params[0],
          company_id: params[1],
          name: params[2],
          sku: params[3],
          barcode: params[4],
          category: params[5],
          unit: params[6],
          hsn_code: params[7],
          gst_rate: params[8],
          mrp: params[9],
          selling_price: params[10],
          cost_price: params[11],
          is_active: params[12],
          updated_at: params[13],
          variant_id: params[14],
          variant_name: params[15],
          image_url: params[16],
          is_tax_inclusive: params[17],
          pricing_status: params[18],
          status: params[19],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO BARCODES_CACHE')) {
        barcodes.set(`${params[0]}:${params[1]}`, {
          company_id: params[0],
          barcode: params[1],
          product_id: params[2],
          updated_at: params[3],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO STOCK_CACHE')) {
        const key = `${params[0]}:${params[1]}:${params[2]}`;
        const existing = stock.get(key);
        const pending = existing ? Number(existing.pending_deduction ?? 0) : Number(params[5] ?? 0);
        const confirmed = Number(params[4] ?? params[3]);
        stock.set(key, {
          company_id: params[0],
          store_id: params[1],
          product_id: params[2],
          quantity: Math.max(0, confirmed - pending),
          confirmed_quantity: confirmed,
          pending_deduction: pending,
          low_stock_threshold: params[6] ?? 5,
          updated_at: params[7],
        });
        return { changes: 1 };
      }
      if (s.startsWith('UPDATE STOCK_CACHE') && s.includes('PENDING_DEDUCTION = PENDING_DEDUCTION')) {
        const key = `${params[3]}:${params[4]}:${params[5]}`;
        const row = stock.get(key);
        if (row) {
          row.pending_deduction = Number(row.pending_deduction ?? 0) + Number(params[0]);
          row.quantity = Math.max(0, Number(row.quantity) - Number(params[1]));
          row.updated_at = params[2];
        }
        return { changes: row ? 1 : 0 };
      }
      if (s.startsWith('UPDATE STOCK_CACHE') && s.includes('CONFIRMED_QUANTITY = MAX')) {
        const key = `${params[3]}:${params[4]}:${params[5]}`;
        const row = stock.get(key);
        if (row) {
          row.confirmed_quantity = Math.max(0, Number(row.confirmed_quantity ?? 0) - Number(params[0]));
          row.quantity = Math.max(0, Number(row.quantity) - Number(params[1]));
          row.updated_at = params[2];
        }
        return { changes: row ? 1 : 0 };
      }
      if (s.startsWith('UPDATE STOCK_CACHE') && s.includes('CONFIRMED_QUANTITY = ?')) {
        const key = `${params[3]}:${params[4]}:${params[5]}`;
        const row = stock.get(key);
        if (row && String(row.updated_at) <= String(params[6])) {
          row.confirmed_quantity = Number(params[0]);
          row.quantity = Math.max(0, Number(params[1]) - Number(row.pending_deduction ?? 0));
          row.updated_at = params[2];
          return { changes: 1 };
        }
        return { changes: 0 };
      }
      if (s.startsWith('INSERT INTO SYNC_CHECKPOINTS')) {
        checkpoints.set(`${params[0]}:${params[1]}:${params[2]}`, {
          company_id: params[0],
          store_id: params[1],
          entity_type: params[2],
          last_synced_at: params[3],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO DRAFT_CARTS')) {
        drafts.set(String(params[0]), {
          id: params[0],
          company_id: params[1],
          store_id: params[2],
          items_json: params[3],
          updated_at: params[4],
        });
        return { changes: 1 };
      }
      if (s.startsWith('DELETE FROM DRAFT_CARTS')) {
        const deleted = drafts.delete(String(params[0]));
        return { changes: deleted ? 1 : 0 };
      }
      if (s.startsWith('INSERT INTO LOCAL_SALES')) {
        const isOnline = s.includes("'SYNCED'");
        if (isOnline) {
          sales.set(String(params[0]), {
            id: params[0],
            company_id: params[1],
            store_id: params[2],
            invoice_number: params[3],
            payment_method: params[4],
            payment_verification_status: params[5],
            subtotal: params[6],
            tax_total: params[7],
            discount_total: params[8],
            grand_total: params[9],
            sync_status: 'SYNCED',
            lifecycle_state: 'SERVER_CONFIRMED',
            created_at: params[10],
            server_sale_id: params[11],
            server_sale_number: params[12],
            is_provisional: 0,
            cgst_total: params[13],
            sgst_total: params[14],
            igst_total: params[15],
          });
        } else {
          sales.set(String(params[0]), {
            id: params[0],
            company_id: params[1],
            store_id: params[2],
            user_id: params[3],
            device_id: params[4],
            invoice_number: params[5],
            provisional_reference: params[6],
            payment_method: params[7],
            payment_verification_status: params[8],
            payment_state: params[9],
            lifecycle_state: params[10],
            gateway_attempt_id: params[11],
            gateway_order_id: params[12],
            gateway_payment_id: params[13],
            pricing_snapshot_json: params[14],
            reconciliation_notes: params[15],
            subtotal: params[16],
            tax_total: params[17],
            discount_total: params[18],
            grand_total: params[19],
            sync_status: params[20],
            created_at: params[21],
            updated_at: params[22],
            server_sale_id: null,
            server_sale_number: null,
            is_provisional: 1,
            cgst_total: params[23],
            sgst_total: params[24],
            igst_total: params[25],
          });
        }
        return { changes: 1 };
      }
      if (s.startsWith('UPDATE LOCAL_SALES') && s.includes('SET LIFECYCLE_STATE = ?')) {
        const row = sales.get(String(params[4]));
        if (row) {
          row.lifecycle_state = params[0];
          if (params[1]) row.sync_status = params[1];
          if (params[2]) row.reconciliation_notes = params[2];
          row.updated_at = params[3];
        }
        return { changes: row ? 1 : 0 };
      }
      if (s.startsWith('UPDATE LOCAL_SALES')) {
        const row = sales.get(String(params[5] ?? params[2]));
        if (row) {
          row.sync_status = 'SYNCED';
          row.lifecycle_state = 'SERVER_CONFIRMED';
          if (params[0]) row.server_sale_id = params[0];
          if (params[1]) row.server_sale_number = params[1];
          if (params[2] && params.length >= 6) row.invoice_number = params[2];
          if (params[3] ?? params[1]) row.is_provisional = 0;
        }
        return { changes: row ? 1 : 0 };
      }
      if (s.startsWith('INSERT INTO LOCAL_SALE_ITEMS')) {
        saleItems.push({
          id: params[0],
          sale_id: params[1],
          product_id: params[2],
          variant_id: params[3],
          product_name: params[4],
          quantity: params[5],
          unit_price: params[6],
          gst_rate: params[7],
          discount_amount: params[8],
          tax_amount: params[9],
          line_total: params[10],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO LOCAL_PAYMENTS')) {
        payments.push({ id: params[0], sale_id: params[1] });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO LOCAL_INVENTORY_MOVEMENTS')) {
        inventoryMovements.push({
          id: params[0],
          sale_id: params[1],
          company_id: params[2],
          store_id: params[3],
          product_id: params[4],
          variant_id: params[5],
          quantity_delta: params[6],
          movement_type: params[7],
          created_at: params[8],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO SYNC_METADATA')) {
        syncMetadata.set(`${params[0]}:${params[1]}:${params[2]}`, {
          meta_key: params[0],
          company_id: params[1],
          store_id: params[2],
          meta_value: params[3],
          updated_at: params[4],
        });
        return { changes: 1 };
      }
      if (s.startsWith('INSERT INTO TRANSACTION_OUTBOX')) {
        const clientTxId = String(params[1]);
        for (const existing of outbox.values()) {
          if (existing.client_transaction_id === clientTxId) {
            throw new Error('UNIQUE constraint failed: transaction_outbox.client_transaction_id');
          }
        }
        outbox.set(String(params[0]), {
          id: params[0],
          client_transaction_id: clientTxId,
          idempotency_key: params[2],
          type: 'SALE',
          company_id: params[3],
          store_id: params[4],
          reference_number: params[5],
          amount: params[6],
          payload_json: params[7],
          status: params[8],
          attempt_count: 0,
          next_retry_at: null,
          last_error: params[9],
          server_entity_id: null,
          created_at: params[10],
          updated_at: params[11],
        });
        return { changes: 1 };
      }
      if (s.startsWith('UPDATE TRANSACTION_OUTBOX') && s.includes("SET STATUS = 'PENDING'")) {
        let count = 0;
        for (const row of outbox.values()) {
          if (row.company_id === params[1] && row.store_id === params[2] && row.status === 'SYNCING') {
            row.status = 'PENDING';
            count += 1;
          }
        }
        return { changes: count };
      }
      if (s.startsWith('UPDATE TRANSACTION_OUTBOX')) {
        const row = outbox.get(String(params[6]));
        if (row) {
          row.status = params[0];
          if (params[1] !== null) row.attempt_count = params[1];
          row.next_retry_at = params[2];
          row.last_error = params[3];
          if (params[4] !== null) row.server_entity_id = params[4];
          row.updated_at = params[5];
        }
        return { changes: row ? 1 : 0 };
      }
      return { changes: 0 };
    },
    async getAllAsync<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const s = sql.trim().toUpperCase();
      if (s.includes('FROM SCHEMA_MIGRATIONS')) {
        return migrations as T[];
      }
      if (s.includes('FROM PRODUCTS_CACHE')) {
        const storeId = String(params[0]);
        const companyId = String(params[1]);
        const q = String(params[2]).replace(/%/g, '').toLowerCase();
        const cat = params[6] as string | null;
        return Array.from(products.values())
          .filter(
            (p) =>
              p.company_id === companyId &&
              (!cat || p.category === cat) &&
              (!q ||
                p.name.toLowerCase().includes(q) ||
                String(p.sku || '').toLowerCase().includes(q) ||
                String(p.barcode || '').toLowerCase().includes(q)),
          )
          .map((p) => {
            const st = stock.get(`${companyId}:${storeId}:${p.id}`);
            return {
              ...p,
              stock_quantity: st?.quantity ?? 0,
              confirmed_quantity: st?.confirmed_quantity ?? st?.quantity ?? 0,
              pending_deduction: st?.pending_deduction ?? 0,
              low_stock_threshold: st?.low_stock_threshold ?? 5,
            };
          }) as T[];
      }
      if (s.includes('FROM TRANSACTION_OUTBOX')) {
        const companyId = String(params[0]);
        const storeId = String(params[1]);
        const isRetryQuery = s.includes("STATUS IN ('PENDING', 'FAILED')");
        const nowMs = isRetryQuery ? Number(params[2]) : 0;
        return Array.from(outbox.values()).filter((o) => {
          if (o.company_id !== companyId || o.store_id !== storeId) return false;
          if (!isRetryQuery) return true;
          return (
            (o.status === 'PENDING' || o.status === 'FAILED') &&
            (o.next_retry_at === null || o.next_retry_at <= nowMs)
          );
        }) as T[];
      }
      if (s.includes('FROM LOCAL_SALES')) {
        const companyId = String(params[0]);
        const storeId = String(params[1]);
        return Array.from(sales.values()).filter(
          (x) => x.company_id === companyId && x.store_id === storeId,
        ) as T[];
      }
      if (s.includes('FROM LOCAL_SALE_ITEMS')) {
        return saleItems.filter((i) => i.sale_id === params[0]) as T[];
      }
      if (s.includes('FROM LOCAL_INVENTORY_MOVEMENTS')) {
        return inventoryMovements.filter((m) => m.sale_id === params[0]) as T[];
      }
      return [];
    },
    async getFirstAsync<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const s = sql.trim().toUpperCase();
      if (s.includes('FROM BARCODES_CACHE')) {
        return (barcodes.get(`${params[0]}:${params[1]}`) ?? null) as T | null;
      }
      if (s.includes('FROM DRAFT_CARTS')) {
        return (drafts.get(String(params[0])) ?? null) as T | null;
      }
      if (s.includes('FROM PRODUCTS_CACHE')) {
        const companyId = String(params[0]);
        const variantId = String(params[1]);
        const prodId = String(params[2]);
        for (const p of products.values()) {
          if (p.company_id === companyId && (p.variant_id === variantId || p.id === prodId)) {
            return { id: p.id } as T;
          }
        }
        return null;
      }
      if (s.includes('FROM SYNC_CHECKPOINTS')) {
        return (checkpoints.get(`${params[0]}:${params[1]}:${params[2]}`) ?? null) as T | null;
      }
      if (s.includes('COUNT(*)') && s.includes('FROM TRANSACTION_OUTBOX')) {
        const companyId = String(params[0]);
        const storeId = String(params[1]);
        let count = 0;
        for (const o of outbox.values()) {
          if (
            o.company_id === companyId &&
            o.store_id === storeId &&
            ['PENDING', 'SYNCING', 'FAILED', 'CONFLICT'].includes(o.status)
          ) {
            count += 1;
          }
        }
        return { count } as T;
      }
      if (s.includes('FROM LOCAL_SALES')) {
        const row = sales.get(String(params[0]));
        if (row && row.company_id === params[1] && row.store_id === params[2]) {
          return row as T;
        }
        return null;
      }
      return null;
    },
    async withTransactionAsync(fn: () => Promise<void>) {
      const snapMigrations = [...migrations];
      const snapProducts = new Map(products);
      const snapBarcodes = new Map(barcodes);
      const snapStock = new Map(Array.from(stock.entries()).map(([k, v]) => [k, { ...v }]));
      const snapDrafts = new Map(drafts);
      const snapSales = new Map(sales);
      const snapSaleItems = [...saleItems];
      const snapPayments = [...payments];
      const snapMovements = [...inventoryMovements];
      const snapSyncMeta = new Map(syncMetadata);
      const snapOutbox = new Map(Array.from(outbox.entries()).map(([k, v]) => [k, { ...v }]));
      const snapCheckpoints = new Map(checkpoints);

      try {
        await fn();
      } catch (err) {
        migrations = snapMigrations;
        products = snapProducts;
        barcodes = snapBarcodes;
        stock = snapStock;
        drafts = snapDrafts;
        sales = snapSales;
        saleItems = snapSaleItems;
        payments = snapPayments;
        inventoryMovements = snapMovements;
        syncMetadata = snapSyncMeta;
        outbox = snapOutbox;
        checkpoints = snapCheckpoints;
        throw err;
      }
    },
  };
}
