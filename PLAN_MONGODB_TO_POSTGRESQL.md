# Plan: Convert MongoDB to PostgreSQL

## Goal

Move everything off MongoDB and onto PostgreSQL, so pgAdmin connects to it **natively** —
no mirror tables, no foreign data wrapper, no protocol mismatch. After this, MongoDB is
optional and can be stopped.

This machine (verified):

- MongoDB Server **9.0** — service `MongoDB` is **Stopped**; data at
  `C:\Program Files\MongoDB\Server\9.0\data`; port 27017; **no auth configured**.
- PostgreSQL **18.7** — port 5432, `postgres` / `postgres`.
- pgAdmin 4 — `C:\Program Files\PostgreSQL\18\pgAdmin 4\runtime\pgAdmin4.exe`.
- No `mongosh` / `mongoexport` installed → the migration uses the Node `mongodb` driver.
- pgAdmin has no MongoDB support at all, which is exactly why converting is the clean fix.

---

## What "convert" actually involves

Three separate jobs — do them in this order:

1. **Schema** — turn MongoDB collections into PostgreSQL tables.
2. **Data** — copy every document into those tables.
3. **Application** — point the app at PostgreSQL instead of MongoDB.

Skipping step 3 leaves the app still reading MongoDB; skipping step 2 leaves empty tables.

---

## Phase 0 — Inventory MongoDB

Run PowerShell **as Administrator**:

```powershell
Start-Service MongoDB
Get-NetTCPConnection -LocalPort 27017 -State Listen
```

List databases and collections with the Node driver (no `mongosh` needed):

```powershell
npm install mongodb --workspace-root
node -e "const {MongoClient}=require('mongodb');(async()=>{const c=new MongoClient('mongodb://127.0.0.1:27017');await c.connect();const admin=c.db().admin();for(const {name} of (await admin.listDatabases()).databases){const db=c.db(name);const cols=await db.listCollections().toArray();console.log(name, cols.map(x=>x.name));}await c.close()})()"
```

Record, for each collection you need to keep:

- name
- document count
- a sample document (`findOne`) — this drives the schema design
- which fields are required vs optional

---

## Phase 1 — Design the PostgreSQL schema

### Mapping rules

| MongoDB | PostgreSQL |
|---|---|
| `_id: ObjectId` | `id uuid PRIMARY KEY` (or `text` if you keep the raw value) |
| string | `text` |
| int / long | `bigint` |
| double | `double precision` |
| decimal / money | `numeric(18,2)` |
| bool | `boolean` |
| date / ISODate | `timestamptz` |
| nested object | `jsonb` |
| array of scalars | `text[]` or `jsonb` |
| array of objects | child table (preferred) **or** `jsonb` |
| null | nullable column |

### Two valid strategies

**A. Pragmatic (fast, safe):** one table per collection with real columns for the fields you
filter/sort on, and a `data jsonb` column holding the full original document. Best when the
Mongo documents are irregular.

**B. Normalized (long-term):** one table per collection, arrays-of-objects split into child
tables with foreign keys. Best when the data is regular and you will write SQL joins.

Start with **A** unless the data is clean and relational. You can normalize later.

### Example (strategy A)

```sql
CREATE DATABASE app_pg;

\c app_pg

CREATE TABLE users (
  id          uuid PRIMARY KEY,
  email       text NOT NULL UNIQUE,
  name        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  data        jsonb NOT NULL           -- full original Mongo document
);

CREATE TABLE orders (
  id          uuid PRIMARY KEY,
  user_id     uuid REFERENCES users(id),
  total       numeric(18,2),
  status      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  data        jsonb NOT NULL
);

CREATE INDEX orders_user_idx ON orders (user_id);
CREATE INDEX orders_data_gin ON orders USING gin (data);
```

> Name the database and tables to match the app. If the app is the document manager, you can
> reuse `documents_db` instead of `app_pg`.

---

## Phase 2 — Migration script

Create `scripts/migrate-mongo-to-pg.mjs`. It reads every collection, creates a matching table
if missing, and upserts documents. Adjust `TABLES` after Phase 0.

```js
import { MongoClient } from 'mongodb';
import pg from 'pg';

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017';
const MONGO_DB  = process.env.MONGO_DB  || 'your_database';

// Map collection -> { table, columns } — only the fields you promote to real columns.
const TABLES = {
  users:  { table: 'users',  columns: ['email', 'name'] },
  orders: { table: 'orders', columns: ['userId', 'total', 'status'] },
};

const mongo = new MongoClient(MONGO_URL);
await mongo.connect();
const db = mongo.db(MONGO_DB);

const client = new pg.Client({
  host: 'localhost', port: 5432, user: 'postgres', password: 'postgres', database: 'app_pg',
});
await client.connect();

for (const [collection, cfg] of Object.entries(TABLES)) {
  const docs = await db.collection(collection).find({}).toArray();
  if (!docs.length) { console.log(`${collection}: empty, skipped`); continue; }

  const promoted = cfg.columns.map((c) => `"${c.toLowerCase()}" text`).join(', ');
  await client.query(`CREATE TABLE IF NOT EXISTS "${cfg.table}" (
    id uuid PRIMARY KEY,
    ${promoted ? promoted + ',' : ''}
    data jsonb NOT NULL,
    migrated_at timestamptz NOT NULL DEFAULT now()
  )`);

  for (const d of docs) {
    const id = d._id?.toString?.() ?? d._id;
    const values = cfg.columns.map((c) => d[c] == null ? null : String(d[c]));
    const placeholders = cfg.columns.map((_, i) => `$${i + 2}`).join(', ');
    await client.query(
      `INSERT INTO "${cfg.table}" (id${cfg.columns.length ? ', ' + cfg.columns.map(c => `"${c.toLowerCase()}"`).join(', ') : ''}, data)
       VALUES ($1${placeholders ? ', ' + placeholders : ''}, $${cfg.columns.length + 2}::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, migrated_at = now()`,
      [id, ...values, JSON.stringify(d)],
    );
  }
  console.log(`${collection}: ${docs.length} documents -> ${cfg.table}`);
}

await client.end();
await mongo.close();
```

Run:

```powershell
$env:MONGO_DB = "your_database"
node scripts/migrate-mongo-to-pg.mjs
```

> `id` must be a UUID or a string cast to uuid. If your `_id` values are ObjectIds, either keep
> the column as `text` or generate a deterministic UUID. Easiest: change `id uuid` to `id text`.

---

## Phase 3 — Validate

Counts must match, and spot-check values:

```sql
-- per table
SELECT count(*) FROM users;
SELECT count(*) FROM orders;

-- compare against Mongo count from Phase 0
-- spot-check
SELECT id, email, data->>'name' AS name FROM users LIMIT 5;
```

Then open pgAdmin:

1. `C:\Program Files\PostgreSQL\18\pgAdmin 4\runtime\pgAdmin4.exe`
2. **Add New Server** → Host `localhost`, Port `5432`, DB `app_pg`, User `postgres`, Password `postgres`.
3. Browse **Databases → app_pg → Schemas → public → Tables**.

No MongoDB, no workarounds — pgAdmin talks to Postgres natively.

---

## Phase 4 — Cut the application over

1. Find the app's Mongo connection string (search the codebase for `mongodb://` or `MongoClient`).
2. Replace the Mongo data layer with SQL queries (or an ORM) against PostgreSQL.
3. Update `.env`: remove `MONGO_URL` / `MONGO_DB`, add `DATABASE_URL=postgres://postgres:postgres@localhost:5432/app_pg`.
4. Run the app and exercise every feature that used Mongo.
5. Keep MongoDB running **read-only** for a few days as a rollback source.

---

## Phase 5 — Decommission MongoDB (optional)

Only after the app has run clean on PostgreSQL:

```powershell
Stop-Service MongoDB
Set-Service MongoDB -StartupType Disabled
```

Do **not** delete `C:\Program Files\MongoDB\Server\9.0\data` until you are sure. Archive it first.

---

## Rollback

- Data is still in MongoDB until Phase 5, so reverting is: point the app back at `mongodb://127.0.0.1:27017` and restart.
- The Postgres tables are additive; dropping `app_pg` removes only the migrated copy.

---

## Effort estimate

| Work | Time |
|---|---|
| Inventory + schema design | 1–3 h |
| Migration script + first run | 2–4 h |
| Validation | 1–2 h |
| App data-layer rewrite | depends on app size (the real cost) |
| Cutover + monitoring | 1–2 h |

The data move is mechanical; the app rewrite is where most of the time goes.

## Execution log (2026-11-20)

Phases 0–3 are **done** against a read-only snapshot of the stopped MongoDB service.

- Because the `MongoDB` service runs as `NetworkService` and its data dir is not writable by the
  current user, the data directory was copied to
  `C:\Users\venna\AppData\Local\Temp\opencode\mongo-data` and a temporary `mongod` was started
  from that copy. The real data was never modified, and the temporary instance has been stopped.
- Inventory found two databases:
  - `complaint_management`: `complaints` (2), `employees` (3)
  - `file-management`: `documents` (22), `categories` (17), `pageindexes` (22)
- Migrated into PostgreSQL database **`mongo_converted`**, one schema per Mongo database and one
  `(_id text, data jsonb, migrated_at)` table per collection.
- Verification: **66 / 66 documents**, all per-table counts match.

### New commands

```powershell
npm run mongo:inventory   # list MongoDB databases/collections (needs mongod on 27017)
npm run mongo:migrate     # copy everything into mongo_converted (idempotent)
npm run mongo:verify      # show migrated tables, row counts, and a sample row
```

### Remaining (Phase 4): application cutover

The data now lives in PostgreSQL, but the apps still read MongoDB:

- `complaint_management` belongs to `C:\Users\venna\Downloads\complaint-resolution-system (2)\CRS`.
- `file-management` belongs to the older file-management app.

Those apps must be pointed at PostgreSQL (Mongoose → SQL queries/ORM) before MongoDB can be
decommissioned. The migration is a snapshot: re-run `npm run mongo:migrate` after starting the
real MongoDB service to capture any writes made since.

## Open questions before app cutover

1. Which app should be converted first — `complaint-resolution-system` or the file-management app?
2. Should the target keep the `jsonb` shape, or should each collection be normalized into typed columns?
3. Is the current data final, or will MongoDB keep receiving writes during the transition?
