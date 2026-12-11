import { getDatabaseNameForEnvironment } from '@/constants/config';
import type { AppEnvironment } from '@/types/retail';

export interface SqliteRunResult {
  changes: number;
  lastInsertRowId?: number;
}

export interface SqliteAdapter {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<SqliteRunResult>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

let activeAdapter: SqliteAdapter | null = null;
let activeDbEnvironment: AppEnvironment = 'DEMO';
let overrideAdapterForTests: SqliteAdapter | null = null;

export function setDatabaseAdapter(adapter: SqliteAdapter | null): void {
  overrideAdapterForTests = adapter;
  activeAdapter = adapter;
}

export function getActiveDatabaseEnvironment(): AppEnvironment {
  return activeDbEnvironment;
}

export function setDatabaseEnvironment(env: AppEnvironment): void {
  if (overrideAdapterForTests) return;
  if (activeDbEnvironment !== env) {
    activeDbEnvironment = env;
    activeAdapter = null;
  }
}

export async function getDatabase(env?: AppEnvironment): Promise<SqliteAdapter> {
  if (overrideAdapterForTests) {
    return overrideAdapterForTests;
  }
  if (env && env !== activeDbEnvironment) {
    activeDbEnvironment = env;
    activeAdapter = null;
  }
  if (activeAdapter) {
    return activeAdapter;
  }
  const SQLite = await import('expo-sqlite');
  const dbName = getDatabaseNameForEnvironment(activeDbEnvironment);
  const db = await SQLite.openDatabaseAsync(dbName);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  activeAdapter = {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, params = []) => db.runAsync(sql, params as never[]),
    getAllAsync: <T>(sql: string, params = []) => db.getAllAsync<T>(sql, params as never[]),
    getFirstAsync: <T>(sql: string, params = []) => db.getFirstAsync<T>(sql, params as never[]),
    withTransactionAsync: (fn) => db.withTransactionAsync(fn),
  };
  return activeAdapter;
}
