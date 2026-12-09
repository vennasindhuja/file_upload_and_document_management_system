# Microservices Migration Plan — DocuSpace

**Scope:** Written design + migration roadmap for the existing File Upload & Document Management System.
**Target:** 4 right-sized services running as plain Node processes on distinct localhost ports. No containers yet.
**Status:** Proposal — no application code has been changed.

---

## 1. Where we are today

| Concern | Current implementation | Problem for scaling |
| --- | --- | --- |
| Backend | One NestJS app (`backend/src/app.module.ts`) with `DocumentsController` + `DocumentsService` | All capabilities share one process, one deploy, one failure domain |
| HTTP surface | `GET /health`, `/documents*`, `/documents/upload`, `/documents/:id/{preview,download}` in one controller | No public facade; every client talks directly to the domain service |
| Data access | Raw `pg.Pool` in `backend/src/db.ts`, shared by the service | No repository boundary; impossible to split the database cleanly |
| Files | Local disk at `join(process.cwd(), 'uploads')`, path stored in `file_path` column | Bytes and metadata coupled; another service cannot safely use that path |
| Identity | **None.** No users, no auth, no `owner_id` | Cannot enforce per-user access once services are separate |
| IDs | `SERIAL` integer `id` | Collides when data is split across services/databases |
| Config | Hardcoded DB password `Sindhuj@1` and DB name `testdb` in `db.ts`, while `.env.example` says `postgres` / `document_manager` | Config drift; committed credential; blocks independent service config |
| Frontend | `API = 'http://localhost:3000'` hardcoded in `frontend/src/App.jsx` | Good news: a gateway on port 3000 keeps the frontend working unchanged |
| Validation | MIME/size checked in controller *and* frontend | Frontend checks are UX only; must be re-established as server-authoritative in the storage owner |
| Tests | None found | No safety net for a risky refactor |

**Bottom line:** the code is small and cleanly layered already (controller → service → pool), which makes extraction straightforward. The real work is *data ownership, auth, and consistency*, not the HTTP layer.

---

## 2. Target architecture

```mermaid
flowchart LR
  FE[React/Vite :5173] --> GW[API Gateway :3000]
  GW --> AUTH[Auth Service :3001]
  GW --> DOC[Document Metadata :3002]
  GW --> STOR[File Storage :3003]
  AUTH --> AD[(auth_db)]
  DOC --> DD[(documents_db)]
  STOR --> DISK[(storage-data/ dir)]
  STOR -. signed URLs .-> FE
```

### Service responsibilities

| Service | Port | Owns | Does **not** do | Example endpoints |
| --- | --- | --- | --- | --- |
| **API Gateway** (`gateway/`) | 3000 | Routing, CORS, request validation, JWT verification, rate limiting, correlation IDs, streaming/proxying | No business rules, no direct DB access | `/*` proxy, `GET /health` (aggregated) |
| **Auth Service** (`services/auth/`) | 3001 | `users`, password hashing, JWT access/refresh tokens, token revocation list | No document or file knowledge | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/verify` (internal), `GET /auth/me` |
| **Document Metadata** (`services/documents/`) | 3002 | `documents` rows: UUID, owner_id, storage_key, name, MIME, size, category, status, timestamps; search & listing | Never reads/writes file bytes; never stores a filesystem path | `GET /documents`, `GET /documents/:id`, `PATCH /documents/:id`, `DELETE /documents/:id` |
| **File Storage** (`services/storage/`) | 3003 | File bytes on `STORAGE_DIR` disk, MIME/size enforcement, signed URLs, byte deletion | No metadata rows, no user concept | `POST /files`, `GET /files/:key`, `DELETE /files/:key`, `POST /files/sign` |

### Supporting pieces (still plain processes)

- **PostgreSQL on :5432, one server, two databases:** `auth_db` and `documents_db`. Database-per-service is the boundary that prevents accidental JOINs and shared tables. Same server is fine for local dev; the *databases* must still be separate.
- **`packages/contracts/`** — TypeScript DTOs/interfaces shared by gateway and services (`DocumentDto`, `UploadResult`, `VerifyResponse`, event payloads). Types only. **Never** put DB clients, business logic, or config here — that would re-create a distributed monolith.
- **`scripts/dev-all.mjs`** — launches all four Node processes with `concurrently` so `npm run dev:all` starts the whole system. No Docker, no orchestrator.

### Why this split

- Boundaries follow **data ownership**, not URL paths. Each service is the only writer of its data.
- Port 3000 stays the gateway so the existing frontend keeps working through Phase 1 with zero changes.
- Search, categories, and notifications are deliberately **inside** the metadata service for now — separate services for each would be over-decomposition at this size. Revisit only when a service has an independent scaling or ownership reason.

---

## 3. Data model changes

### `auth_db.users` (new)

```sql
CREATE TABLE users (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        CITEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);
```
`CITEXT` needs `CREATE EXTENSION citext;` once per database.

### `documents_db.documents` (evolved from the current table)

```sql
CREATE TABLE documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID NOT NULL,             -- from Auth; no FK across databases
  storage_key   TEXT NOT NULL,             -- replaces file_path; opaque to everyone but Storage
  original_name VARCHAR(255) NOT NULL,
  file_type     VARCHAR(100) NOT NULL,
  file_size     BIGINT NOT NULL,
  category      VARCHAR(100) DEFAULT 'General',
  status        VARCHAR(20) DEFAULT 'active', -- active | pending_cleanup | deleted
  uploaded_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX documents_owner_uploaded_idx ON documents (owner_id, uploaded_at DESC);
CREATE INDEX documents_search_idx ON documents USING GIN (original_name gin_trgm_ops); -- needs pg_trgm
```

Key changes vs. today:
- `SERIAL id` → `UUID` (no collisions after a split; frontend treats `id` as an opaque string, so it needs no change).
- `file_path` → `storage_key`. No service outside Storage ever sees a filesystem path.
- `owner_id` added — every list/get/delete is scoped by the user injected by the gateway.
- `status` added so deletion can be eventual and recoverable.

### Cleanup outbox (inside `documents_db`, no broker needed)

```sql
CREATE TABLE storage_cleanup_outbox (
  id          BIGSERIAL PRIMARY KEY,
  storage_key TEXT NOT NULL,
  attempts    INT DEFAULT 0,
  next_try_at TIMESTAMPTZ DEFAULT NOW(),
  done_at     TIMESTAMPTZ
);
```

### Migration from existing data

1. Back up `documents_db`.
2. Create the new table; backfill rows with generated UUIDs, `owner_id` = a seeded "bootstrap user" in `auth_db`, and `storage_key` = the basename of the old `file_path`.
3. Move existing bytes from `backend/uploads/` into `storage-data/` using that `storage_key` (rename to the UUID-style key if desired).
4. Keep `legacy_id` temporarily if any external consumer needs the old numeric id; drop it after cutover.

---

## 4. Communication design

### Synchronous (user-facing reads/writes)

Gateway → service over HTTP/REST with short timeouts (default 3–5 s). The gateway is the **only** process reachable from the browser.

- JWT verification is **local** at the gateway using the Auth service's **public key** (RS256). Auth signs with the private key; the gateway never calls Auth on the hot path. (Phase 1 shortcut: HS256 shared secret — acceptable, but RS256 is preferred.)
- Gateway injects `X-User-Id` and `X-Request-Id` into downstream requests. Downstream services trust these headers **only** because they bind to `127.0.0.1` and are not externally reachable.
- Retries only on idempotent methods (`GET`); never auto-retry `POST /documents` or `DELETE /files/:key` without an idempotency key.

### Asynchronous (consistency between services)

Two options, both work without containers:

| Option | When to use | Trade-off |
| --- | --- | --- |
| **A. Outbox + polling worker** (recommended for Phase 4–5) | Zero new infrastructure | Simple to run locally; slightly higher latency; worker polls every few seconds |
| **B. Redis Streams or RabbitMQ** (Phase 6+) | You want real events and fan-out | One more process to run locally, but proper semantics and retries |

Events to design for: `document.created`, `document.deleted`, `user.created`. Consumers must be **idempotent** (deduplicate on event ID). With option A, the outbox table above is the event store.

### Correlation

`X-Request-Id` generated at the gateway (UUID), propagated by every hop, included in every structured JSON log. This is the cheapest way to make cross-process debugging survivable.

---

## 5. Key flows

### Upload (gateway-orchestrated, preserves today's response shape)

```mermaid
sequenceDiagram
  participant FE as Frontend
  participant GW as Gateway :3000
  participant ST as Storage :3003
  participant DM as Metadata :3002

  FE->>GW: POST /documents/upload (multipart + category + Bearer token)
  GW->>GW: verify JWT, coarse MIME/size check
  GW->>ST: POST /files (stream bytes)
  ST->>ST: authoritative MIME/size validation, write to STORAGE_DIR
  ST-->>GW: { key, mime, size, originalName }
  GW->>DM: POST /documents { ownerId, storageKey, metadata }
  DM-->>GW: DocumentDto
  GW-->>FE: { message: 'Upload completed', documents: [...] }
  Note over GW,ST: If DM fails → GW calls DELETE /files/:key (compensation)
```

The gateway orchestrates rather than choreographs in early phases: one place to reason about failure, and the frontend response is unchanged. Move to event choreography in Phase 6 if throughput demands it.

### Preview / download

1. `GET /documents/:id/preview` at the gateway → verify JWT → Metadata service returns `storage_key`, `file_type`, `original_name`.
2. Gateway asks Storage for a **short-lived signed URL** (`POST /files/sign`, ~60 s TTL) and returns **302** to the browser, or streams the bytes through itself with `Content-Type`/`Content-Disposition` preserved.
3. Prefer the 302 for large files: bytes never pass through the gateway. Storage must allow cross-origin access for signed URLs (it is on `localhost:3003`, so a narrow CORS rule is needed).

### Delete (eventual consistency, no orphan files)

1. Gateway → Metadata `DELETE /documents/:id` → **soft delete** (`status = pending_cleanup`) + row inserted into `storage_cleanup_outbox`. Response returns immediately.
2. Worker reads outbox → `DELETE /files/:key` on Storage → on success, hard-delete document row and mark outbox `done_at`.
3. On failure, exponential backoff via `next_try_at` and `attempts`; alert/park after N attempts. Never hard-delete the metadata row before storage confirms.

---

## 6. Security model (important because there are no containers)

- Bind **every service to `127.0.0.1`**, never `0.0.0.0`. Without a container network, this is your only network isolation. The gateway is the sole loopback port the browser uses.
- Gateway is the only CORS termination point: replace `app.enableCors({ origin: 'http://localhost:5173' })` in `backend/src/main.ts` with an env-driven allowlist in `gateway/`.
- Move file validation into Storage as the authoritative check. Keep frontend checks for UX; treat them as untrusted.
- Remove the hardcoded `Sindhuj@1` password from `backend/src/db.ts`. Every service reads its own `.env` (`DB_*`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `STORAGE_DIR`, `PORT`). Never commit real secrets; `.env.example` files only.
- Signed URLs: HMAC over `{key, expiresAt}` with a Storage-only secret; reject expired or tampered tokens. Scope preview/download by `owner_id` at the Metadata step, not just by document id.
- Add per-user rate limits on `/documents/upload` and `/auth/login` at the gateway.

---

## 7. Phased roadmap

Each phase has an exit criterion so you can stop and verify before continuing.

### Phase 0 — Prepare the monolith (no new services yet)
- [ ] Split `AppModule` into `AuthModule`, `DocumentsModule`, `StorageModule` folders **inside the current app**.
- [ ] Introduce interfaces: `DocumentRepository`, `StorageProvider`, `TokenVerifier`. Replace direct `pg.Pool` calls in `documents.service.ts` with a repository implementation.
- [ ] Add a `StorageProvider` abstraction with a `LocalDiskStorage` implementation behind `STORAGE_DRIVER=local`, so S3/MinIO can be swapped later without touching other services.
- [ ] Fix config drift: remove hardcoded credentials, align `db.ts` defaults with `.env.example`.
- [ ] Add UUID/owner_id/storage_key migration (Section 3) and backfill script.
- [ ] Add correlation-id middleware and structured JSON logging.
- [ ] Add `supertest` contract tests for the existing endpoints; record response shapes the frontend depends on (`id`, `original_name`, `file_type`, `file_size`, `category`, `uploaded_at`, `documents[]`).
- **Exit:** all existing features still pass through the refactored monolith; tests green.

### Phase 1 — API Gateway
- [ ] Create `gateway/` Nest app on :3000; move CORS, `ValidationPipe`, and global pipes there.
- [ ] Proxy `/documents/*` to Metadata (:3002, initially the old monolith moved to that port) and `/health` to aggregated service checks. Stream `/preview` and `/download` without body parsing.
- [ ] Add `X-Request-Id`, timeouts, and basic rate limiting.
- [ ] Frontend stays unchanged (`API = 'http://localhost:3000'`).
- **Exit:** every current endpoint works through the gateway; frontend has no code changes.

### Phase 2 — Auth Service
- [ ] Create `services/auth/` on :3001 with `auth_db`, `users` table, bcrypt/argon2 hashing.
- [ ] Implement register/login/refresh/me and an internal `GET /auth/verify`.
- [ ] Issue RS256 access (15 min) + refresh (7 days) tokens; share the public key with the gateway via config.
- [ ] Gateway verifies tokens on protected routes and injects `X-User-Id`; Metadata scopes all queries by `owner_id`.
- [ ] Seed the bootstrap user and backfill `owner_id` on existing documents.
- [ ] Frontend: add a login form, persist the access token, attach `Authorization: Bearer …`; keep the API base at :3000.
- **Exit:** unauthenticated requests are rejected at the gateway; two users cannot see each other's documents.

### Phase 3 — File Storage Service
- [ ] Create `services/storage/` on :3003 with `STORAGE_DIR` (no more `process.cwd()/uploads`) and the `StorageProvider` interface.
- [ ] Implement `POST /files` (multipart, authoritative 5 MB + PDF/JPEG/PNG validation), `GET /files/:key` (stream with correct headers), `DELETE /files/:key`, `POST /files/sign`.
- [ ] Wire the upload flow in Section 5, including the compensating delete when Metadata fails.
- [ ] Move existing bytes into `storage-data/`.
- **Exit:** upload → preview → download works end-to-end; no other service references a filesystem path.

### Phase 4 — Document Metadata Service
- [ ] Create `services/documents/` on :3002 with `documents_db`; remove document code from the original monolith.
- [ ] Implement list (search, category filter, pagination), get, patch, and soft delete.
- [ ] Replace `file_path` with `storage_key`; add `owner_id` scoping on every query.
- [ ] Add the cleanup outbox table and worker for storage deletion.
- [ ] Preserve the gateway response envelope the frontend expects.
- **Exit:** delete never leaves an orphan byte file; stopping Storage leaves metadata intact and the worker retries.

### Phase 5 — Resilience & async events
- [ ] Add the outbox publisher + idempotent consumers, or introduce Redis Streams/RabbitMQ if fan-out is needed.
- [ ] Add circuit breaker and tuned timeouts in the gateway; retry only safe GETs.
- [ ] Add E2E tests: upload → list → preview → download → delete → auth, plus fault injection (kill Storage mid-upload and verify no orphan record).
- **Exit:** the system recovers automatically from a single service restart with no manual data repair.

### Phase 6 — Operational polish
- [ ] `scripts/dev-all.mjs` + npm workspaces so `npm run dev:all` starts all processes.
- [ ] Per-service `/health` and gateway-aggregated readiness.
- [ ] Centralized log view, metrics, and alerting on stuck outbox rows.
- [ ] Backup plan: separate `pg_dump` for each database + `storage-data/` snapshot.
- [ ] Only now consider containers/Kubernetes, dedicated search, or notifications.

---

## 8. Local development without containers

```
project/
  gateway/                 # :3000  (public entry point)
  services/
    auth/                  # :3001
    documents/             # :3002
    storage/               # :3003
  packages/contracts/      # shared DTO types only
  scripts/dev-all.mjs
  frontend/                # :5173, API base stays http://localhost:3000
  MICROSERVICES_PLAN.md
```

- One local PostgreSQL install; create `auth_db` and `documents_db` with `CREATE DATABASE`.
- Each service has its own `package.json`, `.env`, `.env.example`, and `npm run dev` (e.g. `tsx watch src/main.ts`).
- `npm run dev:all` uses `concurrently` to start all four processes plus the frontend.
- Port map: Gateway 3000 · Frontend 5173 · Auth 3001 · Metadata 3002 · Storage 3003 · Postgres 5432.

---

## 9. Risks and trade-offs

| Risk | Mitigation |
| --- | --- |
| Distributed complexity on a small app — slower development, harder debugging | Correlation IDs, contract tests, `dev:all`, and keeping capability-based services (not one-per-endpoint) |
| Cross-service data inconsistency | Gateway orchestration for uploads; soft delete + outbox for deletes; idempotent consumers |
| Local disk storage is single-node | `StorageProvider` interface now; swap to S3/MinIO before running more than one storage process |
| JWT trust headers can be spoofed if a service is exposed publicly | Bind to `127.0.0.1`; gateway is the only externally reachable port; keep service ports firewalled |
| Shared `contracts` package can become a hidden monolith | Types only, no logic, no DB clients; review every addition |
| Latency from added hops | Local loopback is cheap; keep timeouts short and avoid chatty cross-service calls in loops |
| Migration downtime for UUID/owner backfill | Additive migration + backfill first, cut over readers second, drop legacy columns last |

**Honest caveat:** for an educational, single-user app, a well-structured modular monolith is usually the better engineering choice. Microservices pay off when you need independent scaling, independent deploys, team ownership, or mixed runtimes. Do this split to learn the patterns or to prepare for those needs — not merely because "microservices" is the current trend.

---

## 10. Open decisions to confirm before Phase 1

1. RS256 keypair vs. HS256 shared secret for JWT (recommend RS256).
2. Outbox polling vs. a real broker in Phase 5 (recommend outbox first; both work without containers).
3. Redirect-to-signed-URL vs. streaming bytes through the gateway for preview/download (recommend redirect).
4. Whether existing documents should be assigned to one seeded bootstrap user or split by an imported user list.
5. Whether search should stay `ILIKE`/trigram in Metadata or get its own service later (recommend stay, for now).
