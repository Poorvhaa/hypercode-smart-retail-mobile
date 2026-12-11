import type { SqliteAdapter } from '@/database/client';
import {
  getRetryableOutboxItems,
  recoverInterruptedSyncItems,
  updateOutboxStatus,
} from '@/repositories/outbox.repository';
import {
  markLocalSaleLifecycleState,
  markLocalSaleSynced,
  setSyncMetadata,
} from '@/repositories/sales.repository';
import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import type { OutboxRecord } from '@/types/retail';
import { calculateBackoffWithJitterMs, classifySyncError } from '@/utils/retry';

export interface SyncCycleSummary {
  recoveredCount: number;
  attemptedCount: number;
  syncedCount: number;
  failedCount: number;
  conflictCount: number;
  authExpired: boolean;
}

export class OfflineSyncEngine {
  private syncing = false;
  private readonly maxBatchSize = 20;

  constructor(
    private readonly apiClient: RetailApiClient,
    private readonly dbAdapter?: SqliteAdapter,
  ) {}

  isSyncing(): boolean {
    return this.syncing;
  }

  async runSyncCycle(companyId: string, storeId: string): Promise<SyncCycleSummary> {
    if (this.syncing) {
      return {
        recoveredCount: 0,
        attemptedCount: 0,
        syncedCount: 0,
        failedCount: 0,
        conflictCount: 0,
        authExpired: false,
      };
    }

    this.syncing = true;
    let recoveredCount = 0;
    let attemptedCount = 0;
    let syncedCount = 0;
    let failedCount = 0;
    let conflictCount = 0;
    let authExpired = false;

    try {
      recoveredCount = await recoverInterruptedSyncItems(companyId, storeId, this.dbAdapter);
      const pending = (
        await getRetryableOutboxItems(companyId, storeId, Date.now(), this.dbAdapter)
      ).slice(0, this.maxBatchSize);

      for (const item of pending) {
        attemptedCount += 1;
        const result = await this.syncSingleItem(item);
        if (result === 'SYNCED') syncedCount += 1;
        else if (result === 'CONFLICT') conflictCount += 1;
        else if (result === 'AUTH_EXPIRED') {
          authExpired = true;
          failedCount += 1;
          break;
        } else {
          failedCount += 1;
        }
      }
    } finally {
      this.syncing = false;
    }

    return {
      recoveredCount,
      attemptedCount,
      syncedCount,
      failedCount,
      conflictCount,
      authExpired,
    };
  }

  private async syncSingleItem(
    item: OutboxRecord,
  ): Promise<'SYNCED' | 'FAILED' | 'CONFLICT' | 'AUTH_EXPIRED'> {
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(item.payloadJson) as Record<string, unknown>;
    } catch {
      await updateOutboxStatus(
        item.id,
        'FAILED',
        { attemptCount: item.attemptCount + 1, nextRetryAt: null, lastError: 'Corrupt payload JSON' },
        this.dbAdapter,
      );
      return 'FAILED';
    }

    // Payment safety invariant: Never sync an unverified Razorpay/online gateway payment as successful
    if (
      item.type === 'SALE' &&
      parsedPayload.paymentMethod === 'CARD' &&
      parsedPayload.paymentVerificationStatus !== 'PROVIDER_VERIFIED'
    ) {
      await updateOutboxStatus(
        item.id,
        'CONFLICT',
        {
          attemptCount: item.attemptCount + 1,
          nextRetryAt: null,
          lastError: 'Online gateway payment was not verified; manual reconciliation required.',
        },
        this.dbAdapter,
      );
      return 'CONFLICT';
    }

    await updateOutboxStatus(item.id, 'SYNCING', {}, this.dbAdapter);

    try {
      if (item.type === 'SALE') {
        await markLocalSaleLifecycleState(item.clientTransactionId, 'SYNCING', 'SYNCING', null, this.dbAdapter);
      }

      const response = await this.apiClient.request<{
        synced: boolean;
        outcome: string;
        syncedEntityId?: string;
        serverSaleNumber?: string;
        conflictDetails?: string;
      }>('/offline/sync', {
        method: 'POST',
        idempotencyKey: item.idempotencyKey,
        body: {
          id: item.clientTransactionId,
          type: item.type,
          referenceNumber: item.referenceNumber,
          amount: item.amount,
          payload: parsedPayload,
          status: 'QUEUED',
          retryCount: item.attemptCount,
          createdAt: item.createdAt,
          clientTimestamp: parsedPayload.clientTimestamp ?? item.createdAt,
        },
      });

      const data = response.data;
      if (data?.outcome === 'CONFLICT') {
        await updateOutboxStatus(
          item.id,
          'CONFLICT',
          {
            attemptCount: item.attemptCount + 1,
            nextRetryAt: null,
            lastError: data.conflictDetails || 'Server reported conflict',
          },
          this.dbAdapter,
        );
        if (item.type === 'SALE') {
          await markLocalSaleLifecycleState(
            item.clientTransactionId,
            'CONFLICT',
            'CONFLICT',
            data.conflictDetails || 'Server reported conflict',
            this.dbAdapter,
          );
        }
        return 'CONFLICT';
      }

      if (data?.synced === true && data?.outcome !== 'REJECTED') {
        const serverEntityId = data.syncedEntityId ?? null;
        await updateOutboxStatus(
          item.id,
          'SYNCED',
          {
            attemptCount: item.attemptCount + 1,
            nextRetryAt: null,
            lastError: null,
            serverEntityId,
          },
          this.dbAdapter,
        );
        if (item.type === 'SALE') {
          await markLocalSaleSynced(
            item.clientTransactionId,
            serverEntityId,
            this.dbAdapter,
            data.serverSaleNumber ?? null,
          );
        }
        await setSyncMetadata(
          'last_successful_sync_at',
          item.companyId,
          item.storeId,
          new Date().toISOString(),
          this.dbAdapter,
        );
        return 'SYNCED';
      }

      throw new ApiClientError({
        message: data?.conflictDetails || 'Server did not acknowledge sync',
        statusCode: 422,
      });
    } catch (err) {
      const statusCode = err instanceof ApiClientError ? err.statusCode : undefined;
      const code = err instanceof ApiClientError ? err.code : undefined;
      const classification = classifySyncError(statusCode, code);
      const nextAttempt = item.attemptCount + 1;
      const message = err instanceof Error ? err.message : 'Sync failed';

      if (classification === 'AUTH_EXPIRED') {
        await updateOutboxStatus(
          item.id,
          'PENDING',
          { attemptCount: item.attemptCount, nextRetryAt: null, lastError: 'Auth expired' },
          this.dbAdapter,
        );
        return 'AUTH_EXPIRED';
      }

      if (classification === 'CONFLICT') {
        await updateOutboxStatus(
          item.id,
          'CONFLICT',
          { attemptCount: nextAttempt, nextRetryAt: null, lastError: message },
          this.dbAdapter,
        );
        if (item.type === 'SALE') {
          await markLocalSaleLifecycleState(
            item.clientTransactionId,
            'CONFLICT',
            'CONFLICT',
            message,
            this.dbAdapter,
          );
        }
        return 'CONFLICT';
      }

      if (classification === 'PERMANENT_FAILURE') {
        await updateOutboxStatus(
          item.id,
          'FAILED',
          { attemptCount: nextAttempt, nextRetryAt: null, lastError: message },
          this.dbAdapter,
        );
        if (item.type === 'SALE') {
          await markLocalSaleLifecycleState(
            item.clientTransactionId,
            'FAILED_PERMANENT',
            'FAILED',
            message,
            this.dbAdapter,
          );
        }
        return 'FAILED';
      }

      const isUncertainAck =
        err instanceof ApiClientError && (err.isTimeout || err.isNetworkError);
      const backoffMs = calculateBackoffWithJitterMs(nextAttempt);
      await updateOutboxStatus(
        item.id,
        'FAILED',
        {
          attemptCount: nextAttempt,
          nextRetryAt: Date.now() + backoffMs,
          lastError: message,
        },
        this.dbAdapter,
      );
      if (item.type === 'SALE') {
        await markLocalSaleLifecycleState(
          item.clientTransactionId,
          isUncertainAck ? 'ACKNOWLEDGEMENT_UNCERTAIN' : 'FAILED_RETRYABLE',
          'FAILED',
          message,
          this.dbAdapter,
        );
      }
      return 'FAILED';
    }
  }
}
