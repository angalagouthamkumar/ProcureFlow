# Setup Guide (Phase 2 backend)

## Prerequisites

- **Node.js**: v24.x (verified on `v24.18.0`; ES modules enabled via `"type": "module"`)
- **npm**: v11.x (verified on `11.16.0`)
- **MongoDB**: MongoDB 7+ configured as a replica set or sharded cluster. A local standalone instance cannot run the transactional workflow.

## Installation

```bash
cd smart-procurement/backend
npm ci
```

## Environment Variables

Copy `backend/.env.example` to `backend/.env` if it does not already exist. **Never commit `.env` files to Git.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | HTTP server port (`1–65535`) |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `MONGO_URI` | Yes | — | Valid `mongodb://` or `mongodb+srv://` URI (placeholders rejected) |
| `JWT_SECRET` | Yes | — | Strong random secret (min 24 chars dev / 32 chars prod; placeholders rejected) |
| `JWT_EXPIRES_IN` | No | `7d` | JWT expiration duration |
| `BCRYPT_SALT_ROUNDS` | No | `12` | bcrypt cost factor (`10–15` in dev/prod) |
| `ALLOW_PUBLIC_REGISTRATION` | No | `false` | Enables `POST /api/v1/auth/register` (always forced to `employee` role) |
| `CLIENT_URL` | No | `http://localhost:5173` | Comma-separated allowed CORS origins |
| `TRUST_PROXY` | No | `false` | Set `true` behind a trusted reverse proxy |
| `REQUEST_BODY_LIMIT` | No | `1mb` | Max JSON / URL-encoded body size |
| `UPLOAD_MAX_FILE_SIZE_MB` | No | `5` | Per-file limit for private quotation and invoice PDFs |
| `RATE_LIMIT_WINDOW_MS` | No | `900000` | General API rate limit window (15 min) |
| `RATE_LIMIT_MAX_REQUESTS` | No | `300` | Max general API requests per window |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | `900000` | Auth endpoint rate limit window (15 min) |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | No | `20` | Max auth attempts per window |
| `DEFAULT_PAGE_LIMIT` | No | `20` | Default pagination limit |
| `MAX_PAGE_LIMIT` | No | `100` | Hard upper bound on `limit` query param |
| `ALLOW_DEV_SEED` | Seed only | `false` | Must be `true` to execute `npm run seed` |
| `SEED_ADMIN_EMAIL` | Seed only | `admin@smartprocure.local` | Demo admin email |
| `SEED_ADMIN_PASSWORD` | Seed only | — | Strong password for seeded demo admin |
| `SEED_DEFAULT_USER_PASSWORD` | Seed only | — | Strong password for other seeded demo role accounts |
| `MATCH_PRICE_TOLERANCE_PAISE` | No | `0` | Allowed excess unit price in minor units |
| `MATCH_QTY_TOLERANCE` | No | `0` | Allowed excess quantity per matched item |
| `ORGANIZATION_NAME` | No | Smart Procurement Enterprise | PO PDF display name |
| `ORGANIZATION_CONTACT` | No | procurement@smartprocure.local | PO PDF contact |

Generate a secure `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

## Database and private storage

Use the configured replica set URI, including its database name. For an existing local replica set named rs0 an example is `mongodb://127.0.0.1:27017/smart_procurement?replicaSet=rs0`. Keep credentials in the environment. Use an application account with database read/write access. Provision model indexes separately in production. Ensure `backend/uploads/quotations` and `backend/uploads/invoices` are writable and persistent. Keep them outside public static serving.

On 2026-12-31 the configured development database returned ping 1 and reported a writable replica-set primary with logical sessions. A read inside a transaction succeeded and the transaction was aborted. No application data was changed. This check verifies connectivity and read transactions at handoff time. The write workflow ran against the isolated test replica set only.

## Running the Backend

```bash
cd backend
npm run dev     # Development with nodemon
npm start       # Standard Node.js startup
```

## Idempotent Development Seeding

The seed script creates clearly labeled **demonstration data** across all 6 roles, 3 departments, 2 suppliers, 4 products, and 3 department budgets.

Safety guarantees:
- Refuses to run when `NODE_ENV=production`.
- Refuses to run unless `ALLOW_DEV_SEED=true` is explicitly set.
- Requires strong passwords via `SEED_ADMIN_PASSWORD` and `SEED_DEFAULT_USER_PASSWORD`.
- Never drops collections, deletes records, or overwrites existing credentials/roles.
- Safe to execute repeatedly without creating duplicates.

```bash
cd backend
ALLOW_DEV_SEED=true \
SEED_ADMIN_EMAIL="admin@smartprocure.local" \
SEED_ADMIN_PASSWORD="<strong-password>" \
SEED_DEFAULT_USER_PASSWORD="<strong-password>" \
npm run seed
```

## Running Automated Tests

```bash
cd backend
npm test
```

- `tests/unit.test.js` covers environment validation, integer paise math, identifier generation, query sanitization, and audit redaction.
- `tests/integration.test.js` spawns an isolated temporary `mongod` instance inside `os.tmpdir()` (requiring `/opt/homebrew/bin/mongod`), runs foundation, auth, RBAC, master data, budget service, database schema, and seed idempotency tests, and cleans up automatically. It **never** touches your development or production `MONGO_URI`.

- `tests/phase2.test.js` starts a separate temporary one-member rs0 replica set. Both integration suites expect `/opt/homebrew/bin/mongod` and permission to bind ephemeral localhost ports. An EPERM on listen prevents test setup. No external database is needed.
- The final two verified runs on 2026-12-31 each returned 24 total, 24 passed, 0 failed, 0 skipped and 0 cancelled. The split was 5 unit, 12 foundation integration and 7 Phase 2 tests. The end-to-end workflow is one test with multiple assertions.

After startup check `GET /` for phase 2 and `GET /api/health` for database connectivity. Health reflects Mongoose connection state only. A 503 with `TRANSACTIONS_UNAVAILABLE` on a workflow action means the deployment cannot run transactions. Verify the URI and topology before retrying.
