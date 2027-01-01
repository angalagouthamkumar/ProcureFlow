# ProcureFlow

React and Vite frontend for the Smart Procurement & Purchase Order Management System. The [backend contract](../docs/FRONTEND_INTEGRATION.md), [design guide](DESIGN.md) and [Phase 3 verification record](../docs/PHASE3_PROGRESS.md) describe the interface.

## Run locally

Use Node 24+ and npm. Configure the backend as described in [setup](../docs/SETUP.md). Approval, stock, matching and payment writes require replica-set or sharded MongoDB. From the repository root use two terminals.

```sh
cd backend
npm ci
npm run dev
```

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. By default the client uses http://localhost:5001/api/v1. Set VITE_API_BASE_URL in frontend/.env.local for a different trusted API. Configure CLIENT_URL on the server for the exact client origin. The frontend uses a strict port to avoid silent CORS mismatches. Vite client variables are public. Set VITE_PUBLIC_REGISTRATION=true only when the server enables public employee signup. The server enforces this independently. No discovery or password-reset endpoint exists.

Use an administrator-provisioned account. For demonstrations, follow the isolated seeding instructions in backend setup. The default employee and manager belong to different departments. Create a user in the manager’s department for the approval scenario. Do not seed an organizational database for tests.

## Routes

| Browser path | Screens |
| --- | --- |
| /, /login, /register, /forgot-password | Public overview and access |
| /app | Role-specific tasks, metrics, activity and analytics |
| /app/users, /app/departments, /app/suppliers, /app/products | People and catalog |
| /app/purchase-requests, /app/approvals | Requests and pending decisions |
| /app/quotations, /app/quotations/compare/:id | Offers and comparison by request ID |
| /app/purchase-orders, /app/goods-receipts | Ordering, shipment and receiving |
| /app/inventory, /app/low-stock | Stock levels, movement history and adjustments |
| /app/budgets, /app/invoices, /app/payments | Funds, verification and external settlement |
| /app/notifications, /app/reports, /app/audit-logs, /app/settings | Inbox, exports, history, profile and password |
| /app/unauthorized and unknown paths | Access restriction and missing-page handling |

Resource routes add /:id for details, /new where creation is supported and /:id/edit for editable records. Approvals and low stock reuse the request and inventory details. Invoice matching, approvals, stock adjustments, role changes, shipment and reversal use detail actions. The history router requires an index.html fallback for client paths when hosted.

## Implementation

- src/routes and src/layouts provide public, protected and role-checked routes and a shared shell. The server always decides authorization. Session tokens stay in sessionStorage for the current tab. Reopening a saved tab calls auth/me. Logout deletes the token and resets the RTK Query cache. A bearer token remains accessible to same-origin scripts, so protect the origin and avoid untrusted scripts.
- src/services/api.js owns Axios transport and private downloads. Resource service descriptors provide endpoint, allowed roles, columns, sort and filter keys. src/redux/store.js uses RTK Query to share, cancel and refresh queries by path and parameters. src/hooks/useSave.js locks writes and reuses idempotency keys on supported retries.
- Shared List, Detail and Form pages consume per-module schemas. src/utils/actions.js maps roles and statuses to confirmation dialogs. src/utils/formatCurrency.js parses decimal input and calculates previews with BigInt. The backend determines final totals.
- Notifications poll unread counts every minute. Reports expose only server-supported filters. A supplier needs a request ID and line details from procurement to prepare a quotation. Product images are unavailable. An external payment reference records a payment without moving funds.
- The starter tree contains unused zero-byte files. The router and service registry identify the active pages. New modules should extend these reusable patterns before adding a dedicated page.

## Verification

```sh
npm test
npm run lint
npm run build
npm run e2e
```

The browser suite requires Google Chrome, a local mongod executable on PATH, the backend dependencies and permission to bind loopback ports. It starts Express, Vite and a fresh temporary replica set, seeds demo fixtures with random credentials and prints a temporary screenshot directory. It uses the backend’s token helper for an expired-session fixture. QUICK=1 skips the width sweep. Run the backend regression suite separately with npm test from backend. Never point the workflow runner at live data.

Production builds replace a local development API URL with /api/v1. Supply a trusted HTTPS API base for separate hosting. See [browser verification](../docs/TESTING.md).
