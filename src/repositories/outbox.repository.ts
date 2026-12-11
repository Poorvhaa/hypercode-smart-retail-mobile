import { getDatabase, type SqliteAdapter } from '@/database/client';
import type { OutboxRecord, OutboxStatus } from '@/types/retail';

interface OutboxRow {
  id: string;
  client_transaction_id: string;
  idempotency_key: string;
  type: OutboxRecord['type'];
  company_id: string;
  store_id: string;
  reference_number: string;
  amount: number;
  payload_json: string;
  status: OutboxStatus;
  attempt_count: number;
  next_retry_at: number | null;
  last_error: string | null;
  server_entity_id: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(r: OutboxRow): OutboxRecord {
  return {
    id: r.id,
    clientTransactionId: r.client_transaction_id,
    idempotencyKey: r.idempotency_key,
    type: r.type,
    companyId: r.company_id,
    storeId: r.store_id,
    referenceNumber: r.reference_number,
    amount: Number(r.amount),
    payloadJson: r.payload_json,
    status: r.status,
    attemptCount: Number(r.attempt_count),
    nextRetryAt: r.next_retry_at,
    lastError: r.last_error,
    serverEntityId: r.server_entity_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listOutboxItems(
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<OutboxRecord[]> {
  const db = adapter ?? (await getDatabase());
  const rows = await db.getAllAsync<OutboxRow>(
    `SELECT * FROM transaction_outbox
     WHERE company_id = ? AND store_id = ?
     ORDER BY created_at DESC;`,
    [companyId, storeId],
  );
  return rows.map(mapRow);
}

export async function countPendingOutboxItems(
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<number> {
  const db = adapter ?? (await getDatabase());
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM transaction_outbox
     WHERE company_id = ? AND store_id = ?
       AND status IN ('PENDING', 'SYNCING', 'FAILED', 'CONFLICT');`,
    [companyId, storeId],
  );
  return Number(row?.count ?? 0);
}

export async function getRetryableOutboxItems(
  companyId: string,
  storeId: string,
  nowMs: number = Date.now(),
  adapter?: SqliteAdapter,
): Promise<OutboxRecord[]> {
  const db = adapter ?? (await getDatabase());
  const rows = await db.getAllAsync<OutboxRow>(
    `SELECT * FROM transaction_outbox
     WHERE company_id = ? AND store_id = ?
       AND status IN ('PENDING', 'FAILED')
       AND (next_retry_at IS NULL OR next_retry_at <= ?)
     ORDER BY created_at ASC;`,
    [companyId, storeId, nowMs],
  );
  return rows.map(mapRow);
}

export async function recoverInterruptedSyncItems(
  companyId: string,
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<number> {
  const db = adapter ?? (await getDatabase());
  const res = await db.runAsync(
    `UPDATE transaction_outbox
     SET status = 'PENDING', updated_at = ?
     WHERE company_id = ? AND store_id = ? AND status = 'SYNCING';`,
    [new Date().toISOString(), companyId, storeId],
  );
  return res.changes;
}

export async function updateOutboxStatus(
  id: string,
  status: OutboxStatus,
  options: {
    attemptCount?: number;
    nextRetryAt?: number | null;
    lastError?: string | null;
    serverEntityId?: string | null;
  } = {},
  adapter?: SqliteAdapter,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  const nowIso = new Date().toISOString();
  await db.runAsync(
    `UPDATE transaction_outbox
     SET status = ?,
         attempt_count = COALESCE(?, attempt_count),
         next_retry_at = ?,
         last_error = ?,
         server_entity_id = COALESCE(?, server_entity_id),
         updated_at = ?
     WHERE id = ?;`,
    [
      status,
      options.attemptCount ?? null,
      options.nextRetryAt ?? null,
      options.lastError ?? null,
      options.serverEntityId ?? null,
      nowIso,
      id,
    ],
  );
}
