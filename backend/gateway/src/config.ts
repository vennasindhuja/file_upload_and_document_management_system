import { config as loadEnv } from 'dotenv';
import { isAbsolute, join, resolve } from 'path';

const rootDir = resolve(__dirname, '../../..');
loadEnv({ path: join(rootDir, '.env') });
const gatewayPort = Number(process.env.GATEWAY_PORT || process.env.PORT || 3000);

const resolveFromRoot = (value: string, fallback: string) => {
  const target = value || fallback;
  return isAbsolute(target) ? target : resolve(rootDir, target);
};

export const env = {
  port: gatewayPort,
  publicUrl: (process.env.GATEWAY_PUBLIC_URL || `http://localhost:${gatewayPort}`).replace(/\/+$/, ''),
  authUrl: process.env.AUTH_URL || 'http://127.0.0.1:3001',
  documentsUrl: process.env.DOCUMENTS_URL || 'http://127.0.0.1:3002',
  storageUrl: process.env.STORAGE_URL || 'http://127.0.0.1:3003',
  internalToken: process.env.INTERNAL_API_TOKEN || 'dev-internal-token',
  publicKeyPath: resolveFromRoot(process.env.JWT_PUBLIC_KEY_PATH || '', 'keys/public.pem'),
  corsOrigins: (
    process.env.CORS_ORIGINS
    || 'http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174'
  ).split(','),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 100 * 1024 * 1024),
};
