import { config as loadEnv } from 'dotenv';
import { join, resolve } from 'path';

const rootDir = resolve(__dirname, '../../../..');
loadEnv({ path: join(rootDir, '.env') });

export const env = {
  port: Number(process.env.DOCUMENTS_PORT || process.env.PORT || 3002),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DOCUMENTS_DB_NAME || process.env.DB_NAME || 'documents_db',
  },
  internalToken: process.env.INTERNAL_API_TOKEN || 'dev-internal-token',
  storageUrl: process.env.STORAGE_URL || 'http://127.0.0.1:3003',
  outboxPollMs: Number(process.env.OUTBOX_POLL_MS || 5000),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000').split(','),
};
