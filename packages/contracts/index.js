// Shared wire contracts only. No business logic, no database clients.
const HEADERS = Object.freeze({
  USER: 'x-user-id',
  INTERNAL: 'x-internal-token',
  REQUEST_ID: 'x-request-id',
});

const PUBLIC_PATHS = Object.freeze([
  '/health',
  '/auth/register',
  '/auth/register/request-link',
  '/auth/register/request-code',
  '/auth/login',
  '/auth/refresh',
]);

module.exports = { HEADERS, PUBLIC_PATHS };
