# DocuSpace — File Upload & Document Management

A document management system built as **microservices**: one public API gateway and three
independent Node services, plus a React frontend. All data lives in PostgreSQL.

> Detailed design, request flow, and limitations: [`README_MICROSERVICES.md`](./README_MICROSERVICES.md)

## Architecture

| Process | Port | Directory | Owns |
| --- | --- | --- | --- |
| API Gateway | 3000 | `gateway/` | CORS, JWT verification, rate limits, upload orchestration, signed-URL redirects |
| Auth Service | 3001 | `services/auth/` | `auth_db`, users, bcrypt hashes, RS256 tokens |
| Document Metadata | 3002 | `services/documents/` | `documents_db`, documents, search, soft delete |
| File Storage | 3003 | `services/storage/` | File bytes in `storage-data/`, MIME/size checks, HMAC-signed URLs |
| Frontend | 5173 | `frontend/` | React + Vite UI (talks only to the gateway) |

Shared wire types live in `packages/contracts/` (types and header constants only).

## Features

- Sign up / sign in (email + password), JWT access + refresh tokens
- Upload PDF, JPG, PNG — single or multiple, 5 MB per file
- List, search, filter by category, sort, list/grid views
- Preview, download, delete (soft delete with background storage cleanup)
- Per-user data isolation: every document query is scoped to the signed-in user
- Duplicate filenames preserved via unique stored filenames
- Validation with readable error messages

## Requirements

- Node.js 20+ (developed on Node 26)
- PostgreSQL 14+ on `localhost:5432` with user `postgres` / password `postgres`
  (or override the defaults in each service's `.env`)

## Setup

From the project root:

```bash
npm install                 # installs all workspaces
npm run db:init             # creates auth_db and documents_db (idempotent)
npm run keys                # generates keys/private.pem + keys/public.pem (RS256)
npm run dev:all             # starts Auth, Metadata, Storage, Gateway, Frontend
```

Then, in a second terminal:

```bash
npm run seed                # creates admin@example.com / password123
npm run seed:docs           # optional: 5 sample documents for the demo account
npm run smoke               # optional: end-to-end checks against the running system
```

Open <http://localhost:5173> and sign in with **admin@example.com** / **password123**,
or use **Sign up** to create your own account.

`npm run seed` needs the services running first. To run one service alone:
`npm run dev --workspace services/auth`.

## Configuration

Every service ships a `.env.example`. Defaults work with no `.env` files; copy an example to
`.env` inside a service folder to override. Key values:

- `INTERNAL_API_TOKEN` — must match across gateway, auth, documents, and storage
- `JWT_PRIVATE_KEY_PATH` / `JWT_PUBLIC_KEY_PATH` — Auth signs, gateway verifies
- `STORAGE_DIR` / `STORAGE_SIGNING_SECRET` — storage bytes location and signed-URL secret
- `DB_NAME` — `auth_db` for Auth, `documents_db` for Document Metadata

All services bind to `127.0.0.1`. Keep it that way: without a container network, loopback
binding is the isolation boundary.

## API (via the gateway)

Open <http://localhost:3000/api-docs> for the gateway's Swagger UI, or <http://localhost:3000/api-docs-json> for its generated OpenAPI document. With the frontend running, <http://localhost:5173/api-docs> loads that same generated document. For local service development, Auth serves Swagger UI at <http://localhost:3001/api-docs> (legacy URL: <http://localhost:3001/api>), Document Metadata at <http://localhost:3002/api-docs>, and File Storage at <http://localhost:3003/api-docs>. Their OpenAPI JSON is at `/api-docs-json`. These internal service endpoints are only available on loopback and are not exposed through the gateway.

For a custom gateway address, set `GATEWAY_PUBLIC_URL` in the root `.env` and set `VITE_API_URL` in `frontend/.env` to the same URL, then restart both processes.

The Swagger UI and OpenAPI document are public. `/health`, registration, login, and token refresh are also public; other API operations require a Bearer token (preview/download also accept a valid signed query token).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Aggregated status of all services |
| `POST` | `/auth/register/request-link` | Request an email verification link |
| `POST` | `/auth/register` | Complete registration from the verification link |
| `POST` | `/auth/login` | Sign in, returns access + refresh tokens |
| `POST` | `/auth/refresh` | Rotate the refresh token |
| `POST` | `/auth/password/request-reset` | Request a password-reset link |
| `POST` | `/auth/password/reset` | Set a new password from the reset link |
| `GET` | `/auth/me` | Current user |
| `GET` | `/documents?search=&category=&page=&limit=` | List/search your documents |
| `POST` | `/documents/upload?category=` | Multipart upload, field `files` (repeatable) |
| `GET` | `/documents/:id` | Document metadata |
| `GET` | `/documents/:id/preview` | 302 to a signed storage URL |
| `GET` | `/documents/:id/download` | 302 to a signed download URL |
| `PATCH` | `/documents/:id` | Update category / metadata |
| `DELETE` | `/documents/:id` | Soft delete + background cleanup |

## Data migration tooling

MongoDB data was converted into PostgreSQL (`mongo_converted`) as a snapshot:

```bash
npm run mongo:inventory   # list MongoDB databases/collections (needs mongod on 27017)
npm run mongo:migrate     # copy everything into mongo_converted (idempotent)
npm run mongo:verify      # show migrated tables, counts, and samples
```

See [`PLAN_MONGODB_TO_POSTGRESQL.md`](./PLAN_MONGODB_TO_POSTGRESQL.md) for details.

## Notes

Educational project. Before production add: virus scanning, rate limiting backed by Redis,
object storage (S3/MinIO), database backups, and HttpOnly-cookie auth instead of tokens in
`localStorage`.
