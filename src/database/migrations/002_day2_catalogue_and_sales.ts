import type { MobileMigration } from './001_initial_mobile_schema';

export const MIGRATION_002_DAY2_CATALOGUE_AND_SALES: MobileMigration = {
  version: 2,
  name: '002_day2_catalogue_and_sales',
  upSql: [
    `ALTER TABLE products_cache ADD COLUMN variant_id TEXT;`,
    `ALTER TABLE products_cache ADD COLUMN variant_name TEXT;`,
    `ALTER TABLE products_cache ADD COLUMN image_url TEXT;`,
    `ALTER TABLE products_cache ADD COLUMN is_tax_inclusive INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE products_cache ADD COLUMN pricing_status TEXT DEFAULT 'PRICED';`,
    `ALTER TABLE products_cache ADD COLUMN status TEXT DEFAULT 'ACTIVE';`,
    `CREATE INDEX IF NOT EXISTS idx_products_cache_sku ON products_cache (company_id, sku);`,
    `CREATE INDEX IF NOT EXISTS idx_products_cache_category ON products_cache (company_id, category);`,
    `ALTER TABLE stock_cache ADD COLUMN confirmed_quantity REAL NOT NULL DEFAULT 0;`,
    `ALTER TABLE stock_cache ADD COLUMN pending_deduction REAL NOT NULL DEFAULT 0;`,
    `UPDATE stock_cache SET confirmed_quantity = quantity WHERE confirmed_quantity = 0 AND quantity > 0;`,
    `ALTER TABLE local_sales ADD COLUMN server_sale_id TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN server_sale_number TEXT;`,
    `ALTER TABLE local_sales ADD COLUMN is_provisional INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE local_sales ADD COLUMN cgst_total REAL NOT NULL DEFAULT 0;`,
    `ALTER TABLE local_sales ADD COLUMN sgst_total REAL NOT NULL DEFAULT 0;`,
    `ALTER TABLE local_sales ADD COLUMN igst_total REAL NOT NULL DEFAULT 0;`,
    `ALTER TABLE local_sale_items ADD COLUMN variant_id TEXT;`,
    `ALTER TABLE local_sale_items ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;`,
  ],
  downSql: [
    'DROP INDEX IF EXISTS idx_products_cache_category;',
    'DROP INDEX IF EXISTS idx_products_cache_sku;',
  ],
};
