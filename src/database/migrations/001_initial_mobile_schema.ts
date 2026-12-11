export interface MobileMigration {
  version: number;
  name: string;
  upSql: string[];
  downSql: string[];
}

export const MIGRATION_001_INITIAL_MOBILE_SCHEMA: MobileMigration = {
  version: 1,
  name: '001_initial_mobile_schema',
  upSql: [
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS device_metadata (
      device_id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      app_version TEXT NOT NULL,
      last_user_id TEXT,
      last_company_id TEXT,
      last_store_id TEXT,
      updated_at TEXT NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS products_cache (
      id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sku TEXT,
      barcode TEXT,
      category TEXT,
      unit TEXT,
      hsn_code TEXT,
      gst_rate REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      cost_price REAL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (company_id, id)
    );`,
    `CREATE INDEX IF NOT EXISTS idx_products_cache_company_name ON products_cache (company_id, name);`,
    `CREATE INDEX IF NOT EXISTS idx_products_cache_barcode ON products_cache (company_id, barcode);`,
    `CREATE TABLE IF NOT EXISTS barcodes_cache (
      company_id TEXT NOT NULL,
      barcode TEXT NOT NULL,
      product_id TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (company_id, barcode)
    );`,
    `CREATE TABLE IF NOT EXISTS stock_cache (
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      low_stock_threshold REAL NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (company_id, store_id, product_id)
    );`,
    `CREATE TABLE IF NOT EXISTS draft_carts (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      items_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_draft_carts_tenant ON draft_carts (company_id, store_id);`,
    `CREATE TABLE IF NOT EXISTS local_sales (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      payment_verification_status TEXT NOT NULL,
      subtotal REAL NOT NULL,
      tax_total REAL NOT NULL,
      discount_total REAL NOT NULL,
      grand_total REAL NOT NULL,
      sync_status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (company_id, invoice_number)
    );`,
    `CREATE INDEX IF NOT EXISTS idx_local_sales_tenant ON local_sales (company_id, store_id, created_at DESC);`,
    `CREATE TABLE IF NOT EXISTS local_sale_items (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      gst_rate REAL NOT NULL,
      tax_amount REAL NOT NULL,
      line_total REAL NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES local_sales(id) ON DELETE CASCADE
    );`,
    `CREATE TABLE IF NOT EXISTS local_payments (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      method TEXT NOT NULL,
      amount REAL NOT NULL,
      verification_status TEXT NOT NULL,
      gateway_attempt_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES local_sales(id) ON DELETE CASCADE
    );`,
    `CREATE TABLE IF NOT EXISTS transaction_outbox (
      id TEXT PRIMARY KEY,
      client_transaction_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      type TEXT NOT NULL,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      amount REAL NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      next_retry_at INTEGER,
      last_error TEXT,
      server_entity_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (client_transaction_id),
      UNIQUE (idempotency_key)
    );`,
    `CREATE INDEX IF NOT EXISTS idx_outbox_status_retry ON transaction_outbox (company_id, store_id, status, next_retry_at);`,
    `CREATE TABLE IF NOT EXISTS sync_checkpoints (
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      last_synced_at TEXT NOT NULL,
      PRIMARY KEY (company_id, store_id, entity_type)
    );`,
    `CREATE TABLE IF NOT EXISTS sync_conflicts (
      id TEXT PRIMARY KEY,
      outbox_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      server_payload_json TEXT,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (outbox_id) REFERENCES transaction_outbox(id) ON DELETE CASCADE
    );`,
  ],
  downSql: [
    'DROP TABLE IF EXISTS sync_conflicts;',
    'DROP TABLE IF EXISTS sync_checkpoints;',
    'DROP TABLE IF EXISTS transaction_outbox;',
    'DROP TABLE IF EXISTS local_payments;',
    'DROP TABLE IF EXISTS local_sale_items;',
    'DROP TABLE IF EXISTS local_sales;',
    'DROP TABLE IF EXISTS draft_carts;',
    'DROP TABLE IF EXISTS stock_cache;',
    'DROP TABLE IF EXISTS barcodes_cache;',
    'DROP TABLE IF EXISTS products_cache;',
    'DROP TABLE IF EXISTS device_metadata;',
    'DROP TABLE IF EXISTS schema_migrations;',
  ],
};

export const MOBILE_MIGRATIONS: MobileMigration[] = [MIGRATION_001_INITIAL_MOBILE_SCHEMA];
