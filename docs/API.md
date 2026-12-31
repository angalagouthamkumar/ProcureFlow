# API Reference (Phase 2)

**Base URL**: `/api/v1`  
**Authentication**: `Authorization: Bearer <jwt>` for all protected endpoints.

The [complete endpoint contract](FRONTEND_INTEGRATION.md) covers all 107 mounted method/path pairs, bodies, role checks, result fields, error codes and state changes. The two public system routes use absolute paths. All other paths below are relative to the base URL.

## Standard Response Envelopes

### Success

```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": {}
}
```

### Paginated Success

```json
{
  "success": true,
  "message": "Records retrieved successfully.",
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```

### Error

```json
{
  "success": false,
  "message": "Human-readable error message",
  "errors": [{ "field": "sku", "message": "Product SKU must be unique." }],
  "code": "DUPLICATE_KEY"
}
```

### HTTP Status Codes

`200` OK · `201` Created · `400` Bad Request / Validation / Unexpected Fields · `401` Unauthorized · `403` Forbidden / CORS / Inactive Account · `404` Not Found · `409` Conflict / Duplicate / Safety Guard · `413` Payload Too Large · `429` Rate Limited · `500` Internal Error · `503` Service / Database Unavailable

---

## System & Health

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Service metadata (version, phase, base path) |
| `GET` | `/api/health` | Public | Live server & MongoDB status (`200` connected, `503` disconnected) |

---

## Authentication (`/api/v1/auth`)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public (if enabled) | Disabled by default (`ALLOW_PUBLIC_REGISTRATION=false`). When enabled, forces `role: "employee"` and rejects privileged fields. |
| `POST` | `/auth/login` | Public | Authenticates normalized email + password, returns JWT + safe user profile. |
| `GET` | `/auth/me` | Bearer | Returns the authenticated user's profile (no password hash or token version). |
| `PUT` | `/auth/change-password` | Bearer | Verifies current password, hashes new password, increments `tokenVersion` (invalidates all previous JWTs), returns fresh JWT. |

Rate limiting: Registration, login and password changes enforce the stricter `AUTH_RATE_LIMIT_*` policy.

Password policy: 8–128 characters with at least one uppercase letter, lowercase letter, digit, and special character.

---

## Users (`/api/v1/users`) — Admin Only

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/users` | Paginated list (`search`, `role`, `status`, `department`, `sortBy`, `sortOrder`) |
| `POST` | `/users` | Create user with role, optional department/supplier relationship validation |
| `GET` | `/users/:id` | Fetch single user |
| `PATCH` | `/users/:id` | Update profile fields (`name`, `department`, `supplier`, `employeeId`, `phone`, `profileImage`) |
| `PATCH` | `/users/:id/status` | Change status (`active`, `inactive`, `suspended`); blocks self-deactivation & last active admin |
| `PATCH` | `/users/:id/role` | Change role & department/supplier link; invalidates prior JWTs; blocks self-demotion & last active admin |
| `DELETE` | `/users/:id` | Safe deactivation (`status: "inactive"`) preserving historical records |

Whitelisted sorts: `name`, `email`, `role`, `status`, `createdAt`, `updatedAt`, `lastLoginAt`.

---

## Departments (`/api/v1/departments`)

| Method | Endpoint | Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/departments` | Internal roles (no `supplier`) | Paginated list (`search`, `isActive`, `sortBy`, `sortOrder`) |
| `GET` | `/departments/:id` | Internal roles (no `supplier`) | Fetch department with manager summary |
| `POST` | `/departments` | `admin` | Create department (unique `code`, validated manager eligibility) |
| `PATCH` | `/departments/:id` | `admin` | Update department (blocks contradictory manager assignments) |
| `DELETE` | `/departments/:id` | `admin` | Safe deactivation (`isActive: false`) |

Whitelisted sorts: `name`, `code`, `isActive`, `createdAt`, `updatedAt`.

---

## Suppliers (`/api/v1/suppliers`)

| Method | Endpoint | Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/suppliers` | `admin`, `procurement_officer`, `finance_officer`, `supplier` (own only) | Paginated list (`search`, `status`, `category`, `country`, `sortBy`, `sortOrder`) |
| `GET` | `/suppliers/:id` | `admin`, `procurement_officer`, `finance_officer`, `supplier` (own only) | Fetch supplier profile |
| `POST` | `/suppliers` | `admin`, `procurement_officer` | Register supplier (auto-generates unique `supplierCode` if omitted; validates Indian GSTIN/PAN consistency) |
| `PATCH` | `/suppliers/:id` | `admin`, `procurement_officer` (full editable) / `supplier` (own limited fields only) | Suppliers can update only `contactPerson`, `phone`, `website`, `address`. Performance counters are always read-only. |
| `PATCH` | `/suppliers/:id/status` | `admin`, `procurement_officer` | Set `active`, `inactive`, or `suspended` |
| `DELETE` | `/suppliers/:id` | `admin`, `procurement_officer` | Safe deactivation (`status: "inactive"`) |

Whitelisted sorts: `companyName`, `supplierCode`, `rating`, `estimatedLeadTimeDays`, `status`, `createdAt`, `updatedAt`.

---

## Products (`/api/v1/products`)

| Method | Endpoint | Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/products` | Internal roles (no `supplier`) | Paginated list (`search`, `category`, `isActive`, `supplier`, `sortBy`, `sortOrder`) |
| `GET` | `/products/:id` | Internal roles (no `supplier`) | Fetch product with preferred supplier summaries |
| `POST` | `/products` | `admin`, `procurement_officer` | Create product (unique `sku`, integer `referenceUnitPricePaise`, GST & HSN/SAC validation) |
| `PATCH` | `/products/:id` | `admin`, `procurement_officer` | Update product master fields |
| `PATCH` | `/products/:id/status` | `admin`, `procurement_officer` | Set `isActive` boolean |
| `DELETE` | `/products/:id` | `admin`, `procurement_officer` | Safe deactivation (`isActive: false`) |

Whitelisted sorts: `name`, `sku`, `category`, `referenceUnitPricePaise`, `gstRate`, `reorderLevel`, `isActive`, `createdAt`, `updatedAt`.

---

## Budgets (`/api/v1/budgets`)

| Method | Endpoint | Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/budgets` | `admin`, `finance_officer`, `procurement_officer` (all) / `manager` (own dept only) | Paginated list (`search`, `department`, `status`, `fiscalPeriod`, `sortBy`, `sortOrder`) |
| `GET` | `/budgets/:id` | Same (manager scoped to own department) | Fetch budget including derived `remainingAmountPaise` and `utilizedAmountPaise` |
| `POST` | `/budgets` | `admin`, `finance_officer` | Create department budget (`committedAmountPaise` & `spentAmountPaise` start at `0`, cannot be supplied directly) |
| `PATCH` | `/budgets/:id` | `admin`, `finance_officer` | Update budget (prevents reducing `allocatedAmountPaise` below `committed + spent`; rejects direct edits to committed/spent) |
| `DELETE` | `/budgets/:id` | `admin`, `finance_officer` | Safe deactivation (`status: "closed"`) |

Whitelisted sorts: `name`, `fiscalPeriod`, `allocatedAmountPaise`, `committedAmountPaise`, `spentAmountPaise`, `startDate`, `endDate`, `status`, `createdAt`, `updatedAt`.

## Procurement and operations

| Resource | Methods and actions | Key rules |
| --- | --- | --- |
| `/purchase-requests` | GET list, detail and pending-approvals, POST create, submit, approve, reject and cancel, PATCH draft | Approval reserves budget. Reject and cancel have different permissions. |
| `/quotations` | GET list, detail, document and compare/:purchaseRequestId, POST create, submit, select and reject, PATCH edit | Supplier drafts require submission. A selected offer must remain valid for ordering. |
| `/purchase-orders` | GET list, detail and PDF, POST create, submit, approve, send, confirm, ship, cancel and complete, PATCH draft | Receipt events determine delivery status. |
| `/goods-receipts` | GET list and detail, POST create | Accepted stock and order progress update together. |
| `/inventory` | GET list, low-stock and detail, POST adjust | Detail includes recent stock movements. |
| `/invoices` | GET list, detail and document, POST create, submit, match, approve and reject, PATCH edit | Inspect match results even on HTTP 200. |
| `/payments` | GET list and detail, POST record and reverse | Partial settlement supported. No external transfer occurs. |
| `/notifications` | GET list and unread-count, PATCH individual read and read-all | Authenticated recipient only |
| `/dashboard` | GET summary, spending, order-status, recent-activity, supplier-performance, department-spending and alerts | Alert persistence requires explicit `persist=true`. |
| `/reports` | GET purchase-requests, purchase-orders, suppliers, spending, inventory, budgets, invoices, payments and export | JSON is paginated. CSV includes up to 5,000 rows and PDF up to 500. |
| `/audit-logs` | GET list and detail | Admin only |

## Request and response conventions

Use JSON for ordinary requests. Quotation and invoice writes can carry one multipart PDF under `document`. Document downloads, order PDFs and exports return raw files. Parse errors as JSON. The exposed `X-Request-Id` header correlates requests. Keep bearer tokens out of URLs.

Use `page=1&limit=20` for the first page. For lists with a sort allowlist, use `sortBy=createdAt&sortOrder=desc` or `sort=-createdAt`. Only use fields supported by the resource. The [integration guide](FRONTEND_INTEGRATION.md) includes filters and exact sort keys.

## Financial units

Amounts in JSON are safe integer minor units. For INR, ₹65,000.00 is `6500000` paise. Send positive payment amounts. GST rates are percentages. Totals, outstanding balances and budget commitments are server-calculated. Do not assume cross-currency conversion. Report display columns can use formatted major units.
