# Architecture & Security (Phase 2)

## Layered Request Pipeline

```text
Incoming Request
  -> requestContextMiddleware (X-Request-Id correlation ID)
  -> helmet() HTTP security headers
  -> Strict CORS origin allowlist
  -> Body parsing (express.json / urlencoded with size limit)
  -> nosqlInjectionGuard (blocks "$", ".", prototype-pollution keys)
  -> morgan logging (non-test only; never logs headers/bodies/tokens)
  -> Root / Health endpoints
  -> General API rate limiter (/api/v1/*)
  -> Additional auth limiter for register, login and change-password
  -> authenticate middleware (JWT HS256 + issuer/audience + live status + passwordChangedAt + tokenVersion)
  -> authorize(...) RBAC middleware (deny-by-default)
  -> Private multipart parser on quotation and invoice writes
  -> Validation middleware (unexpected field rejection + express-validator + ObjectId check)
  -> Controller (thin HTTP layer) -> Services / Models
  -> AuditLog append-only event recording
  -> notFoundHandler / centralized production-safe errorHandler
```

## Authentication & Session Security

- **Password hashing**: `bcryptjs` (configurable cost factor, default `12`). Passwords are never returned or logged.
- **Timing protection**: Failed logins for unknown emails compare against a precomputed dummy hash to equalize response time and return an identical `"Invalid email or password."` error message.
- **JWT validation**: Strictly enforces `HS256`, `issuer`, `audience`, and expiration. Tokens carry only `sub`, `role`, `tv` (`tokenVersion`), and `jti`.
- **Immediate revocation**: Changing a password, changing a user's role, or deactivating/suspending an account increments `tokenVersion` (and updates `passwordChangedAt` on password changes), immediately invalidating previously issued tokens on their next request.
- **Logout note**: Server-side logout endpoint is not implemented; clients remove the stored token, while security-critical actions (password change, deactivation, role change) actively revoke existing tokens via `tokenVersion`.

## Authorization Matrix (RBAC)

The [integration contract](FRONTEND_INTEGRATION.md) lists the effective roles for each method. Routers apply role checks before controllers enforce ownership and status rules.

| Role | Scope and decisions |
| --- | --- |
| admin | User and department administration, all workflow areas and full audit access. Self-approval of requests is blocked. |
| employee | Internal catalog and inventory reads, own purchase requests and personal inbox |
| manager | Department requests, decisions, budgets and orders. Quotation and inventory reads are broader. |
| procurement_officer | Suppliers, products, requests, quotations, orders, receipts, adjustments and financial reads |
| supplier | Own profile, quotations, assigned orders, confirmation, shipment and invoices |
| finance_officer | Budget administration, PO approval, matching, invoice decisions, payment recording and reversal |

All roles can read personal notifications and basic dashboard endpoints. The full audit log requires admin. Dashboard recent activity exposes a limited projection of the caller’s own actions to non-admins.

## Procurement lifecycle

1. Request pricing resolves active catalog items or explicit estimates. Duplicate detection returns warnings. Approval checks the department, currency and eligible budget before reserving funds.
2. Suppliers submit drafts. Procurement can enter submitted quotations. Comparison ranks eligible offers using price, rating, on-time delivery, lead time and completion rate. Completeness takes precedence and exclusions include reasons. Selection rejects competing submitted, under-review and shortlisted offers.
3. The order captures supplier, address and item snapshots. An approved request may also be ordered directly with a supplier and lines. The server recalculates tax and reconciles the reservation at approval. PDFKit renders the order on demand.
4. Receipts update accepted order quantities, inventory and movement records. Three-way matching compares order terms, cumulative accepted receipts and invoice amounts. Discrepancies require correction or a recorded override before approval.
5. Payments record external settlement references. Reversal preserves the payment record. Order completion checks unresolved invoices and releases unused commitments. See [database boundaries](DATABASE.md#transaction-boundaries).
6. Dashboard analytics query current records. Alert evaluation runs on demand and can persist notifications. Reports share dataset definitions across JSON, CSV and PDF.

## Consistency and storage

`utils/transaction.js` wraps multi-document operations in MongoDB transactions. Unsupported deployments return 503. Selected writes store actor-scoped idempotency results with the business changes. Single-document edits and filesystem uploads have separate lifecycles. Audit failures inside a session abort the transaction. Outside a session audit logging is best effort.

Multer validates extension, MIME and file signatures. Controllers authorize private downloads. Signature checks do not scan an entire PDF for unsafe content. Preserve upload storage when replacing an application instance.

## Verified Security Protections & Known Limitations

Implemented and verified protections:
- Helmet security headers (`x-powered-by` disabled, `Cross-Origin-Resource-Policy: same-site`).
- Explicit CORS allowlist rejecting untrusted origins with `403`.
- Bounded request body size and pagination limits (`MAX_PAGE_LIMIT`).
- Whitelisted sort parameters and escaped regex search.
- Strict payload allowlisting (rejects unexpected/mass-assignment fields like `role`, `totalOrders`, `committedAmountPaise`).
- Recursive rejection of `$`, `.`, `__proto__`, `constructor`, and `prototype` keys.
- Production-safe error responses (no stack traces or raw DB errors exposed).
- Immutable application-level `AuditLog` with deep redaction of passwords, tokens, secrets, and cookies.

Operational limitations include the following.

- Manager access is not uniformly department-scoped. Receipt detail checks the department but the list does not. Reports that use a manager’s department skip the filter when the account has no department. See [query caveats](FRONTEND_INTEGRATION.md#queries).
- Rate limiting uses a bounded in-memory `Map` suitable for single-instance deployment; multi-instance horizontal scaling should swap in a Redis-backed store.
- Token revocation uses `tokenVersion` on the `User` document rather than a per-`jti` Redis denylist.
- Formal third-party security/OWASP penetration testing has not been performed.

## Phase 2 Integration Conventions

- **Budget service (`backend/services/budgetService.js`)**:
  - `checkAvailableBudget({ budgetId, requiredAmountPaise, session })`
  - `reserveBudget({ budgetId, amountPaise, session })` — atomic `$expr` guard preventing over-commitment
  - `releaseBudgetReservation({ budgetId, amountPaise, session })` — atomic release preventing negative commitments
  - `recordBudgetExpenditure({ budgetId, amountPaise, releaseCommittedPaise, session })` — atomic conversion of commitment to spend
- **Identifier generation (`backend/utils/generateOrderNumber.js`)**: Use `generateUniqueIdentifier({ prefix, Model, field })` alongside MongoDB unique indexes.
- **Financial totals (`backend/utils/calculateTotals.js`)**: Always compute server-side totals in integer paise via `calculateLineItemTotals` / `calculateDocumentTotals` — never trust client-submitted totals.
- **Audit logging (`backend/services/auditService.js`)**: Workflow controllers use `recordAuditEvent({ req, action, entityType, entityId, previousState, updatedState, metadata })` for audited actions.
