import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { verify, JwtPayload } from 'jsonwebtoken';
import { HEADERS, PUBLIC_PATHS } from '@docu/contracts';
import { env } from './config';
import { GatewayRequest } from './service-client';

let publicKey: string;
try {
  publicKey = readFileSync(env.publicKeyPath, 'utf8');
} catch {
  throw new Error('JWT public key missing. Run `npm run keys` from the repository root.');
}

/** Generates a correlation id and verifies RS256 access tokens on protected routes. */
export function securityMiddleware(req: GatewayRequest, res: any, next: () => void) {
  req.requestId = (req.headers[HEADERS.REQUEST_ID] as string) || randomUUID();
  res.setHeader(HEADERS.REQUEST_ID, req.requestId);

  if (req.method === 'OPTIONS') return next();
  const path = (req.url || '').split('?')[0];
  if (
    PUBLIC_PATHS.includes(path)
    || path === '/api-docs'
    || path.startsWith('/api-docs/')
    || path === '/api-docs-json'
    || path === '/api-docs-yaml'
  ) return next();

  let token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  // Browser navigations (img/iframe/a) cannot set an Authorization header, so
  // preview/download accept a short-lived token in the query string as well.
  if (!token && req.query?.token) token = String(req.query.token);
  if (!token) {
    return res.status(401).json({ statusCode: 401, message: 'Unauthorized' });
  }

  try {
    const payload = verify(token, publicKey, {
      algorithms: ['RS256'],
      issuer: 'docusoace',
      audience: 'docusoace-api',
    }) as JwtPayload;
    if (payload.type !== 'access' || !payload.sub) throw new Error('Wrong token type');
    req.userId = payload.sub as string;
    return next();
  } catch {
    return res.status(401).json({ statusCode: 401, message: 'Invalid or expired token' });
  }
}

const hits = new Map<string, { count: number; resetAt: number }>();

/** Minimal in-memory limiter for the two expensive/abusable endpoints. */
export function rateLimitMiddleware(req: GatewayRequest, res: any, next: () => void) {
  const path = (req.url || '').split('?')[0];
  const limit = ['/auth/login', '/auth/register/request-code', '/auth/register'].includes(path)
    ? 10
    : path === '/documents/upload'
    ? 20
    : 0;
  if (!limit) return next();

  const key = `${req.socket.remoteAddress}:${path}`;
  const now = Date.now();
  const current = hits.get(key);
  if (!current || current.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  if (current.count >= limit) {
    return res.status(429).json({ statusCode: 429, message: 'Too many requests. Try again later.' });
  }
  current.count += 1;
  return next();
}
