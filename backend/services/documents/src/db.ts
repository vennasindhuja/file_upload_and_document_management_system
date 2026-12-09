import { Pool } from 'pg';
import { env } from './config';

export const pool = new Pool(env.db);

export async function initializeDatabase() {
  await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS documents (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id      UUID NOT NULL,
      storage_key   TEXT NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      file_type     VARCHAR(100) NOT NULL,
      file_size     BIGINT NOT NULL,
      category      VARCHAR(100) DEFAULT 'General',
      status        VARCHAR(20) DEFAULT 'active',
      uploaded_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS documents_owner_uploaded_idx ON documents (owner_id, uploaded_at DESC)
  `);
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await pool.query(`CREATE INDEX IF NOT EXISTS documents_search_idx ON documents USING GIN (original_name gin_trgm_ops)`);
  } catch {
    // Trigram search is an optimization; ILIKE still works without it.
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS storage_cleanup_outbox (
      id          BIGSERIAL PRIMARY KEY,
      storage_key TEXT NOT NULL,
      attempts    INT DEFAULT 0,
      next_try_at TIMESTAMPTZ DEFAULT NOW(),
      done_at     TIMESTAMPTZ
    )
  `);
}
