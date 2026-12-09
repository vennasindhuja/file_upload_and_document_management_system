import { config as loadEnv } from 'dotenv';
import { existsSync, mkdirSync } from 'fs';
import { isAbsolute, join, resolve } from 'path';

const rootDir = resolve(__dirname, '../../../..');
loadEnv({ path: join(rootDir, '.env') });

const configuredDir = process.env.STORAGE_DIR || 'storage-data';
const storageDir = isAbsolute(configuredDir) ? configuredDir : resolve(rootDir, configuredDir);
if (!existsSync(storageDir)) mkdirSync(storageDir, { recursive: true });

export const env = {
  port: Number(process.env.STORAGE_PORT || process.env.PORT || 3003),
  storageDir,
  internalToken: process.env.INTERNAL_API_TOKEN || 'dev-internal-token',
  signingSecret: process.env.STORAGE_SIGNING_SECRET || 'dev-storage-secret',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:3003',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000').split(','),
  maxFileBytes: Number(process.env.MAX_FILE_BYTES || 5 * 1024 * 1024),
};
