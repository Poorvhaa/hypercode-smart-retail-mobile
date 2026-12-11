import { getDatabase, type SqliteAdapter } from '@/database/client';
import { MOBILE_MIGRATIONS as INITIAL_MIGRATIONS } from './001_initial_mobile_schema';
import { MIGRATION_002_DAY2_CATALOGUE_AND_SALES } from './002_day2_catalogue_and_sales';
import { MIGRATION_003_DAY3_4_5_FAULT_TOLERANCE } from './003_day3_4_5_fault_tolerance_and_payments';

export const MOBILE_MIGRATIONS = [
  ...INITIAL_MIGRATIONS,
  MIGRATION_002_DAY2_CATALOGUE_AND_SALES,
  MIGRATION_003_DAY3_4_5_FAULT_TOLERANCE,
];

export async function runMobileMigrations(adapter?: SqliteAdapter): Promise<number[]> {
  const db = adapter ?? (await getDatabase());

  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );`,
  );

  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC;',
  );
  const applied = new Set(appliedRows.map((r) => r.version));
  const newlyApplied: number[] = [];

  for (const migration of MOBILE_MIGRATIONS) {
    if (applied.has(migration.version)) {
      continue;
    }
    await db.withTransactionAsync(async () => {
      for (const stmt of migration.upSql) {
        await db.execAsync(stmt);
      }
      await db.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
        [migration.version, migration.name, new Date().toISOString()],
      );
    });
    newlyApplied.push(migration.version);
  }

  return newlyApplied;
}

export async function rollbackLastMobileMigration(adapter?: SqliteAdapter): Promise<number | null> {
  const db = adapter ?? (await getDatabase());
  const latest = await db.getFirstAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1;',
  );
  if (!latest) return null;

  const migration = MOBILE_MIGRATIONS.find((m) => m.version === latest.version);
  if (!migration) return null;

  await db.withTransactionAsync(async () => {
    for (const stmt of migration.downSql) {
      await db.execAsync(stmt);
    }
    if (migration.version > 1) {
      await db.runAsync('DELETE FROM schema_migrations WHERE version = ?;', [migration.version]);
    }
  });

  return migration.version;
}
