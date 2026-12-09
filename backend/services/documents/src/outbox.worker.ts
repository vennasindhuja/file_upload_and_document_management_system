import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { HEADERS } from '@docu/contracts';
import { env } from './config';
import { pool } from './db';
import { DocumentsService } from './documents.service';

/**
 * Broker-free eventual cleanup: soft-deleted documents are queued here and a
 * polling worker asks Storage to remove the bytes before hard-deleting the row.
 */
@Injectable()
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), env.outboxPollMs);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const { rows } = await pool.query(
        `SELECT id, storage_key, attempts FROM storage_cleanup_outbox
          WHERE done_at IS NULL AND next_try_at <= NOW()
          ORDER BY id LIMIT 10`,
      );
      for (const row of rows) {
        await this.process(row);
      }
    } catch (error) {
      console.error('[outbox] poll failed:', error);
    } finally {
      this.running = false;
    }
  }

  private async process(row: { id: string; storage_key: string; attempts: number }) {
    try {
      const response = await fetch(
        `${env.storageUrl}/files/${encodeURIComponent(row.storage_key)}`,
        { method: 'DELETE', headers: { [HEADERS.INTERNAL]: env.internalToken } },
      );
      if (!response.ok && response.status !== 404) throw new Error(`Storage returned ${response.status}`);

      await this.documents.hardDeleteByKey(row.storage_key);
      await pool.query('UPDATE storage_cleanup_outbox SET done_at = NOW() WHERE id = $1', [row.id]);
    } catch (error) {
      const attempts = Number(row.attempts) + 1;
      const delay = Math.min(2 ** attempts, 600);
      await pool.query(
        `UPDATE storage_cleanup_outbox
            SET attempts = $1, next_try_at = NOW() + ($2 * INTERVAL '1 second')
          WHERE id = $3`,
        [attempts, delay, row.id],
      );
      if (attempts >= 10) console.error(`[outbox] row ${row.id} parked after ${attempts} attempts:`, error);
    }
  }
}
