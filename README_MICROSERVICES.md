# DocuSpace — Microservices Edition

Implementation of `MICROSERVICES_PLAN.md`: one public gateway and three independent services, all plain Node processes on localhost. No Docker/Kubernetes required.

## What was built

| Process | Port | Directory | Owns |
| --- | --- | --- | --- |
| API Gateway | 3000 | `gateway/` | CORS, JWT verification, rate limits, request IDs, upload orchestration, signed-URL redirects |
| Auth Service | 3001 | `services/auth/` | `auth_db`, users, bcrypt hashes, RS256 access/refresh tokens |
| Document Metadata | 3002 | `services/documents/` | `documents_db`, `documents`, `storage_cleanup_outbox`, search, soft delete |
| File Storage | 3003 | `services/storage/` | Bytes in `storage-data/`, MIME/size validation, HMAC-signed URLs |
| Frontend | 5173 | `frontend/` | Login UI, JWT in `localStorage`, API base unchanged (`http://localhost:3000`) |

Shared wire types live in `packages/contracts/` (types and header constants only — no business logic or DB code). The legacy monolithic `backend/` has been removed; this microservices stack is the only implementation.

## Prerequisites

- Node.js 20+ (developed on Node 26)
- PostgreSQL 14+ running on `localhost:5432`, with credentials matching the service defaults (`postgres` / `postgres`) **or** override them in each service's `.env`.
- Two databases:

```sql
CREATE DATABASE auth_db;
CREATE DATABASE documents_db;
```

Tables and extensions are created automatically on service startup.

## Setup

From the project root:

```bash
npm install                 # installs all workspaces
npm run db:init             # creates auth_db and documents_db (idempotent)
npm run keys                # generates keys/private.pem + keys/public.pem (RS256)
npm run dev:all             # starts Auth, Metadata, Storage, Gateway, Frontend
npm run seed                # in a second terminal: creates admin@example.com / password123
npm run seed:docs           # optional: adds 5 sample PDF/PNG documents to the demo account
npm run smoke               # optional: 17 end-to-end checks against the running system
```

Order matters for `npm run seed`: start the services first (`npm run dev:all`), then run `npm run seed` in a second terminal. The frontend also has a **Sign up** option, so seeding is optional.

Then open <http://localhost:5173> and sign in with `admin@example.com` / `password123` (or register your own account).

To run a single service: `npm run dev --workspace services/auth` (or `cd services/auth && npm run dev`).

## Configuration

Every service has a `.env.example`. Defaults are chosen so the system runs with zero `.env` files; copy an example to `.env` in that service's folder to override. Important values:

- `INTERNAL_API_TOKEN` — must match in gateway, auth, documents, storage. Gateway-to-service calls carry this header.
- `JWT_PRIVATE_KEY_PATH` / `JWT_PUBLIC_KEY_PATH` — Auth signs with the private key; the gateway verifies with the public key.
- `STORAGE_DIR` / `STORAGE_SIGNING_SECRET` — bytes location and signed-URL HMAC secret in Storage; `STORAGE_URL` in the gateway.
- `DB_NAME` — `auth_db` for Auth, `documents_db` for Metadata.

All services bind to `127.0.0.1`. Keep it that way: without a container network, loopback binding is the isolation boundary.

## Request flow

- **Login/register:** browser → gateway `/auth/*` → Auth service. Access token (15 min, RS256) is stored in `localStorage`; refresh token (7 days, single-use/rotated) is stored too.
- **List/search:** gateway verifies JWT → injects `X-User-Id` → Metadata service scopes every query by that user.
- **Upload:** gateway streams the multipart body directly to Storage → Storage returns opaque `storage_key`s → gateway calls Metadata `/documents/bulk`. If metadata registration fails, the gateway deletes the stored bytes (compensation).
- **Preview/download:** gateway checks ownership in Metadata, obtains a 60–120 s signed URL from Storage, and returns a `302`. Bytes never pass through the gateway.
- **Delete:** Metadata soft-deletes (`status = pending_cleanup`) and writes an outbox row in the same transaction. A polling worker calls Storage `DELETE /files/:key`, then hard-deletes the row. Failed cleanup retries with exponential backoff.

Response shapes preserve the original frontend contract (`{ message, documents }` on upload; `id`, `original_name`→`originalName`, etc. on documents).

## Deliberate deviations from the plan

1. **No coarse MIME/size check at the gateway.** The gateway only rejects non-multipart bodies and oversized `Content-Length`; the authoritative 5 MB + PDF/JPG/PNG validation lives in Storage. Frontend validation is UX only.
2. **Broker-free outbox.** Phase 5's event broker is replaced by the `storage_cleanup_outbox` table plus a poll worker. No Redis/RabbitMQ process needed.
3. **JWT in query string for media.** `<img>`, `<iframe>`, and `<a>` cannot send an `Authorization` header, so gateway preview/download also accept `?token=…`. This is convenient locally but leaks tokens into browser history/logs — replace with an HttpOnly cookie before production.
4. **Storage index file.** Storage keeps a small internal `storage-data/index.json` (key → MIME/size/originalName) because it owns no relational database. It is not document metadata.

## Health check

`GET http://localhost:3000/health` returns aggregated status of all three services (`200` when all are `ok`, `503` otherwise). Each service also exposes its own `/health`.

## Known limitations / next steps

- Local disk storage is single-node. Swap `StorageProvider` for S3/MinIO before running multiple Storage instances.
- No refresh endpoint is wired in the frontend yet; a 401 simply signs the user out.
- The in-memory rate limiter resets on gateway restart and is per-process — use Redis or a proper gateway in production.
- Search uses `ILIKE` with an optional trigram index; no dedicated Search service (by design).
- Existing data from the old monolith is **not** auto-migrated. The SQL/backfill steps are in `MICROSERVICES_PLAN.md` §3 if you need to bring old rows across.
- Add the integration tests from Phase 5 (upload → list → preview → download → delete, plus killing Storage mid-upload) before treating this as production-ready.
