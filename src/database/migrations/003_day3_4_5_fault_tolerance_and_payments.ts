import type { MobileMigration } from './001_initial_mobile_schema';

export const MIGRATION_003_DAY3_4_5_FAULT_TOLERANCE: MobileMigration = {
  version: 3,
  name: '003_day3_4_5_fault_tolerance_and_payments',
  upSql: [
    `ALTER TABLE local_sales ADD COLUMN user_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN device_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN lifecycle_state TEXT NOT NULL DEFAULT 'LOCALLY_SAVED';`,
    `ALTER TABLE local_sales ADD COLUMN payment_state TEXT NOT NULL DEFAULT 'MANUALLY_RECORDED';`,
    `ALTER TABLE local_sales ADD COLUMN provisional_reference TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN gateway_attempt_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN gateway_order_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN gateway_payment_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN pricing_snapshot_json TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN reconciliation_notes TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN updated_at TEXT;`,
    `ALTER TABLE local_sale_items ADD COLUMN unit TEXT;`,
    `ALTER TABLE local_sale_items ADD COLUMN hsn_code TEXT;`,
    `ALTER TABLE local_sale_items ADD COLUMN is_tax_inclusive INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE local_payments ADD COLUMN payment_state TEXT NOT NULL DEFAULT 'MANUALLY_RECORDED';`,
    `ALTER TABLE local_payments ADD COLUMN is_manual_declaration INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE local_payments ADD COLUMN reference_number TEXT;`,
    `ALTER TABLE local_payments ADD COLUMN gateway_order_id TEXT;`,
    `ALTER TABLE local_payments ADD COLUMN gateway_payment_id TEXT;`,
    `ALTER TABLE local_payments ADD COLUMN updated_at TEXT;`,
    `CREATE TABLE IF NOT EXISTS local_inventory_movements (
      id TEXT PRIMARY KEY NOT NULL,
      sale_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      quantity_delta REAL NOT NULL,
      movement_type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_local_inv_mov_sale ON local_inventory_movements (sale_id);`,
    `CREATE INDEX IF NOT EXISTS idx_local_sales_lifecycle ON local_sales (company_id, store_id, lifecycle_state);`,
    `CREATE TABLE IF NOT EXISTS sync_metadata (
      meta_key TEXT PRIMARY KEY NOT NULL,
      company_id TEXT NOT NULL,
      store_id TEXT NOT NULL,
      meta_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
  ],
  downSql: [
    'DROP TABLE IF EXISTS sync_metadata;',
    'DROP INDEX IF EXISTS idx_local_sales_lifecycle;',
    'DROP INDEX IF EXISTS idx_local_inv_mov_sale;',
    'DROP TABLE IF EXISTS local_inventory_movements;',
  ],
};
