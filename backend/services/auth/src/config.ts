import { config as loadEnv } from 'dotenv';
import { isAbsolute, join, resolve } from 'path';

const rootDir = resolve(__dirname, '../../../..');
loadEnv({ path: join(rootDir, '.env') });

const resolveFromRoot = (value: string, fallback: string) => {
  const target = value || fallback;
  return isAbsolute(target) ? target : resolve(rootDir, target);
};

export const env = {
  port: Number(process.env.AUTH_PORT || process.env.PORT || 3001),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.AUTH_DB_NAME || process.env.DB_NAME || 'auth_db',
  },
  internalToken: process.env.INTERNAL_API_TOKEN || 'dev-internal-token',
  privateKeyPath: resolveFromRoot(process.env.JWT_PRIVATE_KEY_PATH || '', 'keys/private.pem'),
  accessTtl: process.env.JWT_ACCESS_TTL || '15m',
  refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000').split(','),
};
