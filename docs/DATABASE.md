# Database Architecture

The 16 Mongoose models live in `backend/models/`. The [resource field dictionary](FRONTEND_INTEGRATION.md#resource-field-dictionary) documents the 15 API-facing record types. IdempotencyKey is internal.

## Financial Precision Standard

Every monetary field uses **integer minor units (INR paise, `₹1.00 = 100 paise`)** and carries an explicit `*Paise` suffix. Each field enforces `Number.isSafeInteger(v) && v >= 0` (or `> 0` for `Payment.amountPaise`). Arithmetic helpers in `backend/utils/calculateTotals.js` use `BigInt` round-half-up math.

INR is the default. Currency enums also include USD, EUR and GBP. The field suffix stays the same. The backend does not convert exchange rates.

## Entity Relationship Overview

```mermaid
flowchart LR
  User --> Department
  User --> Supplier
  Department --> Budget
  Department --> PurchaseRequest
  Product --> Supplier
  Product --> Inventory
  PurchaseRequest --> Quotation
  Quotation --> Supplier
  PurchaseOrder --> PurchaseRequest
  PurchaseOrder --> Quotation
  PurchaseOrder --> Supplier
  PurchaseOrder --> Department
  GoodsReceipt --> PurchaseOrder
  Invoice --> PurchaseOrder
  Invoice --> GoodsReceipt
  Payment --> Invoice
  Payment --> PurchaseOrder
  Notification --> User
  Inventory --> StockMovement
  StockMovement --> Product
  IdempotencyKey --> User
  PurchaseRequest --> Budget
  PurchaseOrder --> Budget
  AuditLog --> User
```

## Model Inventory

| # | Model File | Key Unique / Compound Indexes | Integrity Highlights |
| --- | --- | --- | --- |
| 1 | `User.js` | `email` (unique), `employeeId` (sparse unique), `{role, status}`, `{department, status}` | `passwordHash` excluded by default (`select: false` + `toJSON` strip), `tokenVersion` + `passwordChangedAt`, supplier/department mutual exclusivity |
| 2 | `Department.js` | `code` (unique), `{name, isActive}` | Uppercase normalized code, manager eligibility enforced in controller |
| 3 | `Supplier.js` | `supplierCode` (unique), `email` (unique), `gstin`/`pan` (sparse unique), `{categories, status}`, `{rating, status}`, text index | Conditional Indian GSTIN/PAN consistency check, non-negative performance counters (`completedOrders <= totalOrders`, `delayedOrders <= totalOrders`) |
| 4 | `Product.js` | `sku` (unique), `{category, isActive}`, `referenceUnitPricePaise`, `preferredSuppliers`, text index | Integer paise price, GST precision check, HSN/SAC regex, deduplicated preferred supplier refs |
| 5 | `PurchaseRequest.js` | `requestNumber` (unique), `{department, status, createdAt}`, `{requestedBy, status, createdAt}`, `{status, priority, requiredDeliveryDate}` | Approval history log, required `rejectionReason` when rejected |
| 6 | `Quotation.js` | `quotationNumber` (unique), `{purchaseRequest, supplier, currency}`, `{purchaseRequest, totalAmountPaise}`, `{supplier, status, createdAt}` | Explicit currency & comparable totals, `totalAmountPaise >= subtotalPaise` |
| 7 | `PurchaseOrder.js` | `orderNumber` (unique), `{supplier, status, createdAt}`, `{department, status, createdAt}`, `{status, expectedDeliveryDate}` | Historical item/price/supplier/billing/delivery snapshots; enforces `grandTotalPaise === subtotalPaise + taxTotalPaise + shippingChargesPaise` |
| 8 | `GoodsReceipt.js` | `receiptNumber` (unique), `{purchaseOrder, receiptDate}`, `{supplier, receiptDate}` | Multi-GRN partial delivery support; enforces `acceptedQuantity + rejectedQuantity === receivedQuantity` |
| 9 | `Inventory.js` | `{product, warehouseLocation}` (unique), `{stockStatus, reorderLevel}` | Optimistic concurrency (`optimisticConcurrency: true`), non-negative counts, auto-derived `stockStatus` |
| 10 | `Invoice.js` | `internalInvoiceNumber` (unique), `{supplier, supplierInvoiceNumber}` (unique), `{status, dueDate}`, `{purchaseOrder, status}` | Prevents duplicate supplier invoices, auto-computes `outstandingAmountPaise`, rejects overpayment |
| 11 | `Payment.js` | `paymentReference` (unique), `{supplier, paymentDate}`, `{invoice, status}`, `{status, paymentDate}` | Strictly positive `amountPaise`, manual reconciliation design (no live payment execution) |
| 12 | `Budget.js` | `{department, fiscalPeriod, name}` (unique), `{department, status, startDate, endDate}`, `{fiscalPeriod, status}` | Virtual `remainingAmountPaise` & `utilizedAmountPaise`, date range validation, prevents `allocated < committed + spent` |
| 13 | `Notification.js` | `{recipient, isRead, createdAt}`, `{recipient, createdAt}` | Optimized unread inbox queries, auto-syncs `readAt` |
| 14 | `AuditLog.js` | `{entityType, entityId, actionAt}`, `{actor, actionAt}`, `{action, actionAt}` | Application-level immutable/append-only (`pre` hooks reject update/delete operations) |
| 15 | `StockMovement.js` | `{inventory, createdAt}`, `{product, warehouseLocation, createdAt}`, `{referenceType, referenceId}` | Records stock changes with actor, previous and new balances and source reference |
| 16 | `IdempotencyKey.js` | Unique `{key, scope, actor}`, TTL on `createdAt` | Stores request hash, response status and body. Eligible for expiration after seven days |

## Transaction boundaries

The application uses MongoDB sessions with snapshot reads and majority writes. Keep the unique indexes in place for concurrent requests. The TTL monitor removes expired records asynchronously. The same key can be used independently by distinct actors and operation scopes.

Approval reserves the request estimate. PO creation moves ownership of that reservation to the order and sets the request reservation to zero. Approval reconciles the difference against the actual PO total. Cancellation releases unused commitments. Receipts update delivered quantities, product stock and movement history together. Available stock excludes rejected and damaged units.

Invoice matching compares supplier, currency, accepted receipt quantities, other active invoice lines, unit prices, GST, freight and recomputed totals. A match or approval alone does not spend budget. Recording payment updates the invoice and budget atomically. Reversal retains the payment, reduces spend and restores commitments only for open orders. Completion releases any residual reservation.

Document metadata points to private files under `backend/uploads`. Back up those files separately. Filesystem writes are outside MongoDB transactions. Treat the audit log’s immutability as application-level enforcement.

## Committed vs. Spent Budget Definitions

- `allocatedAmountPaise`: Total approved budget ceiling for the department and fiscal period.
- `committedAmountPaise`: Funds reserved by approved purchase requests / open purchase orders not yet finalized as spent.
- `spentAmountPaise`: Funds finalized as expended by completed payments, net of reversals.
- `remainingAmountPaise` *(virtual)*: `max(0, allocatedAmountPaise - committedAmountPaise - spentAmountPaise)`.

## Index Management Note

In `development` and `test`, Mongoose builds indexes automatically (`autoIndex: true`). In `production`, `autoIndex` is disabled to prevent startup latency or locks on large collections; run index synchronization via controlled deployment steps.
