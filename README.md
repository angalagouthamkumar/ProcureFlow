# Smart Procurement & Purchase Order Management System

An enterprise-grade MERN procurement management platform covering purchase requests, supplier quotations, purchase orders, goods receipts, inventory, invoices (three-way matching), payments, department budgets, notifications, and immutable audit logs.

**ProcureFlow · Phase 3 frontend and API 2.0.0**

The backend supports request approval, quotation comparison, order creation, receiving, invoice matching, payment recording and reversal. It also serves private documents, dashboard metrics, alerts, notifications, audit history and reports. Payments record external transactions. No bank transfers are initiated.

Start with the [endpoint and integration contract](docs/FRONTEND_INTEGRATION.md). See [frontend setup and routes](frontend/README.md), the [design system](frontend/DESIGN.md) and [Phase 3 checks](docs/PHASE3_PROGRESS.md).

## Technology Stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js (v24+, ES modules), Express.js v5 |
| Database | MongoDB with Mongoose v9 ODM |
| Authentication | JWT (HS256, `jsonwebtoken`) + `bcryptjs` |
| Validation & Security | `express-validator`, `helmet`, strict CORS, bounded rate limiting, NoSQL injection guards |
| Frontend *(Phase 3)* | React.js (Vite), Tailwind CSS, Redux Toolkit |

## Project Structure

```text
smart-procurement/
├── backend/
│   ├── config/          # Validated env config & MongoDB connection management
│   ├── controllers/     # Identity, master data, workflows and analytics
│   ├── middleware/      # Auth, RBAC, validation, rate limiting, request context, error handling
│   ├── models/          # 16 Mongoose models including stock movements and idempotency keys
│   ├── routes/          # Express v5 routers mounted under /api/v1/
│   ├── scripts/         # Idempotent development seed script
│   ├── services/        # Budget, stock, matching, recommendations, alerts, PDF and reports
│   ├── tests/           # Unit and isolated MongoDB integration tests
│   ├── uploads/         # Private upload subdirectories (git-ignored)
│   ├── utils/           # Constants, responses, integer paise math, tokens, ID generators, query helpers
│   ├── validators/      # express-validator request schemas
│   ├── app.js           # Express application factory
│   ├── server.js        # Server bootstrap & graceful shutdown
│   └── .env.example     # Safe environment template
├── docs/
│   ├── FRONTEND_INTEGRATION.md  # Contract for all 107 endpoints
│   ├── PHASE2_PROGRESS.md       # Implementation and regression record
│   ├── API.md           # REST API guide
│   ├── ARCHITECTURE.md  # Security, RBAC, middleware, and Phase 2 conventions
│   ├── DATABASE.md      # Complete 16-model schema, index, and financial representation guide
│   └── SETUP.md         # Local setup, environment variables, seeding, and testing
└── frontend/            # Vite, React, Redux Toolkit and Tailwind workspace
```

## Quick Start (Backend)

```bash
cd backend
npm ci
# Configure backend/.env (see docs/SETUP.md and backend/.env.example)
npm run dev
```

Use a MongoDB replica set or sharded cluster for transactional workflows. A standalone server can pass health checks and still reject transactions.

Verify health with both endpoints.

- `GET http://localhost:5000/` — API metadata
- `GET http://localhost:5000/api/health` — Live server and MongoDB connectivity status

Run tests (uses Node.js built-in test runner and an isolated temporary `mongod` instance):

```bash
cd backend
npm test
```

The final regression suite passed twice on 2026-12-31. Each run had **24 total, 24 passed, 0 failed, 0 skipped and 0 cancelled**. See the [verification record](docs/PHASE2_PROGRESS.md).

## Financial Representation

Monetary amounts in database records and JSON use **integer minor units (INR paise, where `₹1.00 = 100 paise`)** with explicit `*Paise` field names (e.g., `referenceUnitPricePaise`, `allocatedAmountPaise`). Intermediate calculations use `BigInt` round-half-up arithmetic to eliminate IEEE-754 floating-point drift. INR is the default. Preserve each document’s currency and avoid combining currencies without conversion.

## Start the frontend

With the backend running, open a second terminal at the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The default API base is http://localhost:5000/api/v1. Sign in with an organization-provisioned account. The [browser suite](frontend/README.md#verification) starts a separate database and generates its own test credentials.

## Documentation Index

- [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) — All 107 methods and paths, roles, schemas, errors and status transitions

- [docs/SETUP.md](docs/SETUP.md) — Prerequisites, environment configuration, seeding, and testing
- [docs/API.md](docs/API.md) — REST conventions and route map
- [docs/DATABASE.md](docs/DATABASE.md) — All 16 Mongoose models, relationships, indexes, and invariants
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Security controls, RBAC matrix, and Phase 2 handoff conventions
