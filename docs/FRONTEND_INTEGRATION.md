# Backend integration contract · Phase 2

API 2.0.0 exposes 107 explicit method/path pairs. [Endpoints](#endpoints) · [Inputs](#request-bodies) · [State changes](#status-transitions) · [Queries](#queries) · [Results](#response-schemas) · [Errors](#errors)

## Wire conventions

- Use the configured API origin (development default `http://localhost:5000`). System paths are absolute. Prefix every other path with `/api/v1`. Replace path parameters with 24-hex MongoDB IDs. Express also handles HEAD for GET and CORS preflight OPTIONS.
- Send `Authorization: Bearer <token>` on every protected request, including file downloads. Use `Content-Type: application/json` for bodies except multipart uploads. No refresh or logout route exists. Clear the client token on logout and replace it after a successful password change.
- Each letter grants access independently. **A** admin, **E** employee, **M** manager, **P** `procurement_officer`, **F** `finance_officer`, **S** supplier. **all** means any authenticated role. **public** needs no token. Apply the ownership and state checks below in addition to the role column.
- A dash means omit the body. A trailing `?` makes a field or entire body optional. `Partial<T>` allows a subset of the named input. Braces list exact JSON keys. `Type[]` denotes an array. Avoid unknown fields and omit read-only properties.
- JSON success is `{success:true,message:string,data:T}`. Each result column names T. `Page<T>` puts an array of T directly in `data` and adds top-level `pagination`. Files are raw bytes on success. Decode error JSON even when requesting files.
- All routes inherit the [error rules](#errors). Data-changing operations may return 409 for conflicts even with valid inputs. Optional `X-Request-Id` supports correlation. Browsers can read the response request ID and `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- Optional `Idempotency-Key` applies to POST creation of purchase requests, purchase orders, goods receipts and payments, plus POST request approval. Use 8–128 characters matching `[A-Za-z0-9._:-]`. Retry with the same actor, operation, key and JSON values. Exact replay returns the original status and body. Changed payloads conflict. Records expire via a seven-day TTL. Do not assume retry protection on other routes.
- Amounts with `Paise` suffixes are safe integer minor units. ₹1 = 100 paise. Send ₹1,234.56 as `123456`. Default currency is INR. USD, EUR and GBP are also recognized. Preserve currency, avoid cross-currency sums and do not expect FX conversion. Rates such as `gstRate:18` are percentages. Use up to three decimal places for priced quantities. The server rounds half up, applies line discounts and tax and adds shipping. Never submit computed totals.

## Endpoints

### System

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/` | public | — | 200 | `Metadata` |
| GET | `/api/health` | public | — | 200 | `Health` |

### Authentication

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/register` | public | `Register` | 201 | `Session` |
| POST | `/auth/login` | public | `{email,password}` | 200 | `Session` |
| GET | `/auth/me` | all | — | 200 | `{user:Profile}` |
| PUT | `/auth/change-password` | all | `{currentPassword,newPassword,confirmPassword?}` | 200 | `Token` |

### Users

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/users` | A | — | 200 | `Page<User>` |
| POST | `/users` | A | `NewUser` | 201 | `User` |
| GET | `/users/:id` | A | — | 200 | `User` |
| PATCH | `/users/:id` | A | `EditUser` | 200 | `User` |
| PATCH | `/users/:id/status` | A | `{status}` | 200 | `User` |
| PATCH | `/users/:id/role` | A | `{role,department?,supplier?}` | 200 | `User` |
| DELETE | `/users/:id` | A | — | 200 | `User` |

### Departments

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/departments` | AEMPF | — | 200 | `Page<Department>` |
| GET | `/departments/:id` | AEMPF | — | 200 | `Department` |
| POST | `/departments` | A | `NewDepartment` | 201 | `Department` |
| PATCH | `/departments/:id` | A | `Partial<NewDepartment>` | 200 | `Department` |
| DELETE | `/departments/:id` | A | — | 200 | `{department:Department,references:{activeUsers,activeBudgets}}` |

### Suppliers

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/suppliers` | APFS | — | 200 | `Page<Supplier>` |
| GET | `/suppliers/:id` | APFS | — | 200 | `Supplier` |
| POST | `/suppliers` | AP | `NewSupplier` | 201 | `Supplier` |
| PATCH | `/suppliers/:id` | APS | `EditSupplier` | 200 | `Supplier` |
| PATCH | `/suppliers/:id/status` | AP | `{status}` | 200 | `Supplier` |
| DELETE | `/suppliers/:id` | AP | — | 200 | `Supplier` |

### Products

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/products` | AEMPF | — | 200 | `Page<Product>` |
| GET | `/products/:id` | AEMPF | — | 200 | `Product` |
| POST | `/products` | AP | `NewProduct` | 201 | `Product` |
| PATCH | `/products/:id` | AP | `Partial<NewProduct>` | 200 | `Product` |
| PATCH | `/products/:id/status` | AP | `{isActive}` | 200 | `Product` |
| DELETE | `/products/:id` | AP | — | 200 | `Product` |

### Budgets

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/budgets` | AMPF | — | 200 | `Page<Budget>` |
| GET | `/budgets/:id` | AMPF | — | 200 | `Budget` |
| POST | `/budgets` | AF | `NewBudget` | 201 | `Budget` |
| PATCH | `/budgets/:id` | AF | `EditBudget` | 200 | `Budget` |
| DELETE | `/budgets/:id` | AF | — | 200 | `Budget` |

### Purchase requests

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/purchase-requests` | AEMPF | — | 200 | `Page<PurchaseRequest>` |
| GET | `/purchase-requests/pending-approvals` | AM | — | 200 | `Page<PurchaseRequest>` |
| POST | `/purchase-requests` | AEMP | `NewRequest` | 201 | `RequestResult` |
| GET | `/purchase-requests/:id` | AEMPF | — | 200 | `PurchaseRequest` |
| PATCH | `/purchase-requests/:id` | AEMP | `EditRequest` | 200 | `RequestResult` |
| POST | `/purchase-requests/:id/submit` | AEMP | — | 200 | `PurchaseRequest` |
| POST | `/purchase-requests/:id/approve` | AM | `{budgetId?,comments?}?` | 200 | `{purchaseRequest:PurchaseRequest,budget:BudgetSummary?}` |
| POST | `/purchase-requests/:id/reject` | AM | `{reason}` | 200 | `PurchaseRequest` |
| POST | `/purchase-requests/:id/cancel` | AEMP | `{reason?}?` | 200 | `{purchaseRequest:PurchaseRequest,releasedAmountPaise}` |

### Quotations

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/quotations` | AMPFS | — | 200 | `Page<Quotation>` |
| GET | `/quotations/compare/:purchaseRequestId` | AMPF | — | 200 | `Comparison` |
| POST | `/quotations` | APS | `NewQuote` | 201 | `Quotation` |
| GET | `/quotations/:id` | AMPFS | — | 200 | `Quotation` |
| GET | `/quotations/:id/document` | AMPFS | — | 200 | `PDF` |
| PATCH | `/quotations/:id` | APS | `EditQuote` | 200 | `Quotation` |
| POST | `/quotations/:id/submit` | APS | — | 200 | `Quotation` |
| POST | `/quotations/:id/select` | AP | — | 200 | `Quotation` |
| POST | `/quotations/:id/reject` | AP | `{reason?}?` | 200 | `Quotation` |

### Purchase orders

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/purchase-orders` | AMPFS | — | 200 | `Page<PurchaseOrder>` |
| POST | `/purchase-orders` | AP | `NewOrder` | 201 | `PurchaseOrder` |
| GET | `/purchase-orders/:id` | AMPFS | — | 200 | `PurchaseOrder` |
| GET | `/purchase-orders/:id/pdf` | AMPFS | — | 200 | `PDF` |
| PATCH | `/purchase-orders/:id` | AP | `EditOrder` | 200 | `PurchaseOrder` |
| POST | `/purchase-orders/:id/submit` | AP | `Action?` | 200 | `PurchaseOrder` |
| POST | `/purchase-orders/:id/approve` | APF | `Action?` | 200 | `{purchaseOrder:PurchaseOrder,budget:BudgetSummary?}` |
| POST | `/purchase-orders/:id/send` | AP | `Action?` | 200 | `PurchaseOrder` |
| POST | `/purchase-orders/:id/confirm` | AS | `Action?` | 200 | `PurchaseOrder` |
| POST | `/purchase-orders/:id/ship` | AS | `Shipment` | 200 | `PurchaseOrder` |
| POST | `/purchase-orders/:id/cancel` | AP | `Action?` | 200 | `{purchaseOrder:PurchaseOrder,releasedAmountPaise}` |
| POST | `/purchase-orders/:id/complete` | AP | `Action?` | 200 | `PurchaseOrder` |

### Goods receipts

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/goods-receipts` | AMPF | — | 200 | `Page<GoodsReceipt>` |
| POST | `/goods-receipts` | AP | `NewReceipt` | 201 | `{goodsReceipt:GoodsReceipt,purchaseOrderStatus}` |
| GET | `/goods-receipts/:id` | AMPF | — | 200 | `GoodsReceipt` |

### Inventory

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/inventory` | AEMPF | — | 200 | `Page<Inventory>` |
| GET | `/inventory/low-stock` | AEMPF | — | 200 | `Page<Inventory>` |
| GET | `/inventory/:id` | AEMPF | — | 200 | `{inventory:Inventory,recentMovements:StockMovement[]}` |
| POST | `/inventory/:id/adjust` | AP | `{quantityDelta?,reorderLevel?,reason}` | 200 | `{inventory:Inventory,movement:StockMovement}` |

### Invoices

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/invoices` | APFS | — | 200 | `Page<Invoice>` |
| POST | `/invoices` | AFS | `NewInvoice` | 201 | `Invoice` |
| GET | `/invoices/:id` | APFS | — | 200 | `Invoice` |
| GET | `/invoices/:id/document` | APFS | — | 200 | `PDF` |
| PATCH | `/invoices/:id` | AFS | `EditInvoice` | 200 | `Invoice` |
| POST | `/invoices/:id/submit` | AFS | — | 200 | `Invoice` |
| POST | `/invoices/:id/match` | AF | `{override?,overrideReason?}?` | 200 | `{invoice:Invoice,matchResult:Match}` |
| POST | `/invoices/:id/approve` | AF | — | 200 | `Invoice` |
| POST | `/invoices/:id/reject` | AF | `{reason}` | 200 | `Invoice` |

### Payments

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/payments` | APF | — | 200 | `Page<Payment>` |
| POST | `/payments` | AF | `NewPayment` | 201 | `{payment:Payment,invoice:Invoice,budget:BudgetSummary?}` |
| GET | `/payments/:id` | APF | — | 200 | `Payment` |
| POST | `/payments/:id/reverse` | AF | `{reason}` | 200 | `{payment:Payment,invoice:Invoice}` |

### Notifications

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/notifications` | all | — | 200 | `Page<Notification>` |
| GET | `/notifications/unread-count` | all | — | 200 | `{unreadCount}` |
| PATCH | `/notifications/read-all` | all | — | 200 | `{modifiedCount}` |
| PATCH | `/notifications/:id/read` | all | — | 200 | `Notification` |

### Dashboard

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/dashboard/summary` | all | — | 200 | `Summary` |
| GET | `/dashboard/spending` | all | — | 200 | `{unit,series:Month[]}` |
| GET | `/dashboard/order-status` | all | — | 200 | `{unit,statuses:[{status,count,totalValuePaise}]}` |
| GET | `/dashboard/recent-activity` | all | — | 200 | `Activity[]` |
| GET | `/dashboard/supplier-performance` | APFS | — | 200 | `Performance[]` |
| GET | `/dashboard/department-spending` | AMPF | — | 200 | `{unit,departments:DepartmentSpend[]}` |
| GET | `/dashboard/alerts` | APF | — | 200 | `Alerts` |

### Reports

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/reports/purchase-requests` | AMPF | — | 200 | `Page<PurchaseRequest>` |
| GET | `/reports/purchase-orders` | AMPF | — | 200 | `Page<PurchaseOrder>` |
| GET | `/reports/suppliers` | APF | — | 200 | `Page<Supplier>` |
| GET | `/reports/spending` | AMPF | — | 200 | `Page<Budget>` |
| GET | `/reports/inventory` | AMPF | — | 200 | `Page<Inventory>` |
| GET | `/reports/budgets` | AMPF | — | 200 | `Page<Budget>` |
| GET | `/reports/invoices` | APF | — | 200 | `Page<Invoice>` |
| GET | `/reports/payments` | APF | — | 200 | `Page<Payment>` |
| GET | `/reports/export` | AMPF | — | 200 | `CSV/PDF` |

### Audit logs

| Method | Path | Roles | Body | HTTP | Data or file |
| --- | --- | --- | --- | --- | --- |
| GET | `/audit-logs` | A | — | 200 | `Page<AuditLog>` |
| GET | `/audit-logs/:id` | A | — | 200 | `AuditLog` |

## Request bodies

Bare text fields are strings. References such as department, supplier, product, manager, invoice, purchaseOrder, purchaseRequest, selectedQuotation and budgetId are IDs. Dates and timestamps use ISO 8601. Use JSON numbers for amounts, quantities, days, ratings and rates. Flags are booleans. Send full replacement arrays when editing items.

### Identity and catalog

```text
Register      {name,email,password,phone?,employeeId?}
NewUser       {name,email,password,role?,department?,supplier?,employeeId?,phone?,status?}
EditUser      {name?,department?,supplier?,employeeId?,phone?,profileImage?}
NewDepartment {name,code,description?,manager?,isActive?}
NewSupplier   {companyName,contactPerson,email,phone,supplierCode?,website?,address?,
               country?,gstin?,pan?,categories?:string[],paymentTerms?,
               estimatedLeadTimeDays?,rating?}
Address       {line1?,line2?,city?,state?,postalCode?}
NewProduct    {name,sku,category,unitOfMeasurement,referenceUnitPricePaise,
               description?,currency?,gstRate?,hsnSacCode?,preferredSuppliers?:ID[],
               reorderLevel?,isActive?}
NewBudget     {department,name,fiscalPeriod,allocatedAmountPaise,startDate,endDate,
               currency?,status?,notes?}
```

- Registration requires `ALLOW_PUBLIC_REGISTRATION=true` and creates an employee. Passwords require 8–128 characters with upper and lower case, digit and special character. Use a different new password. If supplied, confirmPassword must match newPassword. NewUser defaults to employee. Supplier users require a supplier link and cannot have an internal department. Other roles cannot have a supplier link.
- EditSupplier allows any NewSupplier fields except supplierCode. S can only read their linked supplier and edit contactPerson, phone, website and address. Use Address for address. EditBudget allows any NewBudget fields except department. M reads own department budgets only. Use a fiscalPeriod such as FY2026-27, 2026-Q1, 2026-04 or 2026. The end date must follow the start date.
- Unit values are `unit piece box pack set pair kg gram litre ml meter sqm roll pallet hour day license service`. Payment terms are `advance cod net_7 net_15 net_30 net_45 net_60 net_90`.

### Purchasing

```text
NewRequest  {title,businessJustification,items:RequestLine[],requiredDeliveryDate,
             department?,priority?,currency?,acknowledgeDuplicate?}
RequestLine {quantity,product?,description?,unitOfMeasurement?,estimatedUnitPricePaise?,notes?}
NewQuote    {purchaseRequest,items:QuoteLine[],estimatedDeliveryDays,validUntil,
             supplier?,shippingChargesPaise?,currency?,deliveryTerms?,paymentTerms?,notes?}
QuoteLine   {description,quantity,unitPricePaise,product?,unitOfMeasurement?,discountPaise?,gstRate?}
NewOrder    {purchaseRequest,deliveryAddressSnapshot:Destination,billingAddressSnapshot:Destination,
             expectedDeliveryDate,selectedQuotation?,supplier?,items?:OrderLine[],
             department?,currency?,shippingChargesPaise?,paymentTerms?,notes?,isInterState?}
OrderLine   {quantity,unitPricePaise,product?,description?,nameSnapshot?,unitOfMeasurement?,
             discountPaise?,gstRate?}
Destination {line1,city,state,postalCode,recipientName?,line2?,country?,gstin?}
Action      {comments?,reason?,exceptionReason?}
Shipment    {carrier,trackingNumber,estimatedArrivalDate?,notes?}
```

- Use 1–100 lines with positive quantities. Request priority is low, medium, high or urgent. Supply an active product in the request currency or both description and estimatedUnitPricePaise. Use the account department where assigned. A can specify a department. Accounts without an assigned department fall back to the submitted department. EditRequest allows a subset excluding department. Approval uses an eligible active budget covering today, optionally by budgetId. Rejection requires a reason of 3–1,000 characters.
- A and P must provide an active supplier when creating a quotation. S uses the linked supplier. Use a future validUntil and 0–365 estimatedDeliveryDays. EditQuote allows a subset excluding purchaseRequest, supplier and currency.
- For an order supply either a selected, unexpired quotation for this request and currency or an active supplier with items. The selected quotation takes precedence over manual supplier, lines and freight. Department and currency come from the request. EditOrder allows only the two address snapshots, expectedDeliveryDate, paymentTerms, notes, shippingChargesPaise and items. Partial completion requires exceptionReason.

### Receiving and settlement

```text
NewReceipt  {purchaseOrder,items:ReceiptLine[],receiptDate?,deliveryNoteNumber?,
             warehouseLocation?,inspectionSummary?}
ReceiptLine {description,receivedQuantity,acceptedQuantity,product?,rejectedQuantity?,
             damagedQuantity?,inspectionNotes?}
NewInvoice  {supplierInvoiceNumber,purchaseOrder,items:InvoiceLine[],invoiceDate,dueDate,
             goodsReceipts?:ID[],shippingChargesPaise?,currency?}
InvoiceLine {description,quantity,unitPricePaise,product?,discountPaise?,gstRate?}
NewPayment  {invoice,amountPaise,paymentMethod,transactionReference,paymentDate?,remarks?}
```

- Use 1–100 lines. Match receipts by product or order item name. Quantities must be nonnegative. Accepted plus rejected must equal received. Damaged cannot exceed rejected. Accepted cannot exceed outstanding. Warehouse defaults to MAIN. Adjustments require a reason of 3–500 characters and either a nonzero signed quantityDelta or a nonnegative reorderLevel. Stock cannot go negative.
- Invoice dueDate must be on or after invoiceDate. At most 50 receipt IDs can be supplied. Matching loads all receipts for the order. EditInvoice allows a subset excluding purchaseOrder and currency. A mismatch override requires `override:true` and a documented overrideReason. Rejection requires a reason of 3–1,000 characters.
- NewPayment requires a positive integer within the outstanding balance and an external transactionReference of at most 120 characters. paymentMethod is one of `bank_transfer neft rtgs imps upi cheque corporate_card other`. Reversal requires a reason of 5–1,000 characters.
- NewQuote, EditQuote, NewInvoice and EditInvoice accept JSON or multipart/form-data with one optional `document` PDF. Use a .pdf filename, application/pdf MIME and valid PDF signature. Default limit is 5 MB. Let the client set the multipart boundary. JSON-encode items, send shippingChargesPaise and estimatedDeliveryDays as digits and use array form fields for goodsReceipts. Fetch documents through authorized routes.

## Status transitions

| Entity | Allowed changes and scope |
| --- | --- |
| User | active, inactive or suspended via status. DELETE deactivates. Self-deactivation, self-demotion and loss of the last active admin are guarded. Role and password changes invalidate old tokens. |
| Department and product | isActive toggles by edit or product status. DELETE sets false. |
| Supplier | active, inactive or suspended via status. DELETE sets inactive. |
| Budget | draft, active, frozen, closed or expired via create/edit. Default active. DELETE closes. Allocation must cover spent plus committed. |
| Purchase request | Created draft. Owner or A edits and submits → pending. A or own-department M approves → approved or rejects → rejected. No self-approval or self-rejection. Order creation changes approved → ordered. Owner, department manager or A can cancel draft, pending or approved → cancelled. E reads own, M reads department. Approved cancellation releases reservations. |
| Quotation | Requires approved request. S creates draft and submits → submitted. A/P create submitted. S edits only own drafts. A/P edits exclude selected, rejected and withdrawn. Selection from submitted, under_review or shortlisted → selected and rejects competing offers in those states. Explicit rejection excludes selected, rejected and withdrawn. Expiry is checked by date. S sees own quotes only. |
| Purchase order | draft → pending via submit → approved → sent → confirmed → shipped. Draft only for edits. Cancel from draft, pending, approved, sent or confirmed → cancelled. Cancellation releases the remainder and does not reset ordered requests. M reads department orders. S can view own orders except draft and pending and can confirm or ship assigned orders. |
| Receipt and order | Receive against confirmed, shipped or partially_delivered. Some accepted → partially_delivered, all accepted cumulatively → delivered. All rejected leaves delivery progress unchanged. Receipt status is rejected, partially_received or received. Delivered → completed. partially_delivered → completed requires exceptionReason. All linked invoices must be paid, rejected or cancelled. Manager receipt detail checks department. The receipt list lacks a department filter. |
| Inventory | Accepted product units increase available stock. Damage is tracked separately. Stock derives in_stock, low_stock or out_of_stock. Low-stock list includes out_of_stock. Detail returns up to 25 recent movements. |
| Invoice | Creation excludes draft, pending and cancelled orders. S creates submitted for own order. A/F create draft. Draft or discrepancy → submitted. S edits only own draft or discrepancy. A/F edits exclude approved, partially_paid, paid and cancelled. Match draft, submitted, under_review, discrepancy or matched → matched or discrepancy. A documented override yields matched. Only matched → approved. Reject any except partially_paid, paid, rejected or cancelled → rejected. Re-match after edits before relying on a previous decision. |
| Payment | Record against approved or partially_paid → invoice partially_paid or paid. Payment starts completed. Reverse completed → reversed and return invoice to approved or partially_paid. Completed orders stay completed. Reversing a closed order payment reduces spend without restoring a commitment. |
| Notification | Only the recipient can read or mark entries. Single or bulk read changes isRead to true and records readAt. |

Notification type filters accept info, warning, action_required, approval, rejection, order_update, delivery_update, invoice_update, payment_update, budget_alert, low_stock and system. Inventory can also retain discontinued status.

Some model values exist for historical or internal use without dedicated mutation endpoints. Use only the actions listed above.

## Queries

Page responses include `pagination:{page,limit,total,totalPages,hasNextPage,hasPrevPage}` with integer counts and boolean flags. Empty results have zero pages. Page starts at 1 and caps at 100000. Limit defaults to 20 and caps at 100 unless configured otherwise. Invalid or nonpositive numbers fall back to defaults. Choose `sortBy=field&sortOrder=desc` or `sort=-field,otherField`. sortBy takes precedence. Use asc or desc. Unsupported sort fields on sortable lists return 400.

| Collection | Optional filters | Allowed sort fields |
| --- | --- | --- |
| /audit-logs | action, actor, entityId, entityType, fromDate, toDate | actionAt, action, entityType |
| /budgets | department, fiscalPeriod, search, status | name, fiscalPeriod, allocatedAmountPaise, committedAmountPaise, spentAmountPaise, startDate, endDate, status, createdAt, updatedAt |
| /departments | isActive, search | name, code, isActive, createdAt, updatedAt |
| /goods-receipts | purchaseOrder, search, supplier | receiptNumber, receiptDate, status, createdAt |
| /inventory | product, search, stockStatus, warehouseLocation | warehouseLocation, availableQuantity, reservedQuantity, reorderLevel, stockStatus, lastStockUpdateAt, createdAt |
| /invoices | purchaseOrder, search, status, supplier | internalInvoiceNumber, supplierInvoiceNumber, invoiceDate, dueDate, grandTotalPaise, outstandingAmountPaise, status, threeWayMatchStatus, createdAt |
| /payments | invoice, purchaseOrder, search, status, supplier | paymentReference, amountPaise, paymentDate, paymentMethod, status, createdAt |
| /products | category, isActive, search, supplier | name, sku, category, referenceUnitPricePaise, gstRate, reorderLevel, isActive, createdAt, updatedAt |
| /purchase-orders | department, search, status, supplier | orderNumber, grandTotalPaise, expectedDeliveryDate, status, createdAt, updatedAt |
| /purchase-requests | department, priority, search, status | requestNumber, title, estimatedTotalPaise, priority, status, requiredDeliveryDate, createdAt, updatedAt |
| /quotations | purchaseRequest, search, status, supplier | quotationNumber, totalAmountPaise, estimatedDeliveryDays, validUntil, status, createdAt |
| /suppliers | category, country, search, status | companyName, supplierCode, rating, estimatedLeadTimeDays, status, createdAt, updatedAt |
| /users | department, role, search, status | name, email, role, status, createdAt, updatedAt, lastLoginAt |

- Pending approvals accepts department for A and the request sort keys. Low-stock accepts warehouseLocation and sorts by availableQuantity ascending. Notifications accept isRead=true or false and type, newest first. Inventory search targets warehouseLocation.
- Dashboard summary, spending and order-status accept fromDate and toDate inclusive. Use full timestamps for end-of-day bounds. Summary and trends use paymentDate for payments and createdAt for orders. Recent activity uses limit (15 default, 1–50). Supplier performance returns up to 20 suppliers, own only for S. Department spending restricts M to their department. Alerts accept persist=true to create deduplicated notifications. Omit it for read-only evaluation.
- Reports use fixed sorting and page controls. Requests and orders accept department, status, fromDate and toDate on createdAt. Orders also accept supplier. Budgets and spending return budget rows filtered by department and status. Inventory accepts stockStatus. Suppliers accept status. Invoices and payments accept supplier, status, fromDate and toDate on invoiceDate and paymentDate respectively.
- For report export, supply `type` equal to one of the eight report path endings and `format=csv` (default) or `format=pdf`. For example `GET /api/v1/reports/export?type=purchase-orders&format=csv`. Same role checks and filters as the corresponding JSON report. Export ignores page and limit. CSV includes up to 5,000 rows. PDF renders the first 500. CSV money columns may be formatted in major units. Use JSON for calculations.
- **Access caveats**. Manager report scoping uses the assigned department for requests, orders and budgets when present. If unassigned, the report service skips that filter. Inventory reports are global. Managers also have quotation reads and comparisons without department filtering. Receipt lists and details differ as described above. Review these backend boundaries before relying on department isolation. Client filters cannot enforce authorization.

## Response schemas

The endpoint tables give the outer results. The field lists below use the exact JSON names. Counts, scores, percentages and monetary fields are numbers. Timestamps are ISO strings. IDs serialize to strings. Missing references or optional values can be null or absent.

```text
Metadata      {service,version,phase,apiBasePath,healthCheck}
Health        {status,uptimeSeconds,timestamp,environment,database:{status,connected}}
Token         {token,tokenType:"Bearer",expiresIn}
Session       {user:Profile,token,tokenType:"Bearer",expiresIn}
Profile       {id,name,email,role,department,supplier,employeeId,phone,profileImage,
               status,lastLoginAt,passwordChangedAt,createdAt,updatedAt}
BudgetSummary {budgetId,currency,allocatedAmountPaise,committedAmountPaise,spentAmountPaise,
               utilizedAmountPaise,remainingAmountPaise,status,deltaPaise?}
RequestResult {purchaseRequest:PurchaseRequest,duplicateWarnings:Warning[]}
Warning       {purchaseRequest,requestNumber,title,status,similarityType,score,sameDeliveryWindow,createdAt}
Match         {matchStatus,discrepancies:[{field,expected,actual,notes}],
               tolerances:{priceTolerancePaise,qtyTolerance},receiptIds:ID[]}
Comparison    {purchaseRequest:{id,requestNumber,title,currency,estimatedTotalPaise},
               algorithm,weights,ranked:Offer[],excluded:Excluded[]}
Offer         {rank,quotationId,quotationNumber,supplier:{id,companyName,supplierCode,rating,
               totalOrders,completedOrders,delayedOrders,isNewSupplier},currency,subtotalPaise,
               discountTotalPaise,taxTotalPaise,shippingChargesPaise,totalAmountPaise,
               estimatedDeliveryDays,paymentTerms,validUntil,status,completeness,confidence,
               scoreBreakdown,totalScore,explanation}
Excluded      {quotationId,quotationNumber,supplierId,supplierName,exclusionReasons:string[],completeness}
completeness  {isComplete,coverageRatio,missingKeys:string[],qtyMismatches:[{key,requiredQuantity,quotedQuantity}]}
```

Warnings contain up to ten exact or similar candidates. BudgetSummary can be null when no reservation or budget change is needed. PO reconciliation includes deltaPaise. Comparison weights and scoreBreakdown use price, rating, onTimeDelivery, leadTime and completionRate. Each breakdown value contains score and weight. Confidence is low, medium or high. The highest-ranked offer still requires explicit selection.

A successful match request can report discrepancy. Check the returned invoice.status and threeWayMatchStatus. Match results include matched, mismatch_quantity, mismatch_price, mismatch_both and missing_receipt. Initial invoices use pending. After an override, matchResult describes the original discrepancies while the invoice stores override_approved.

### Dashboard data

```text
Summary         {unit,timestampSemantics,purchaseRequests:{total,pendingApprovals},
                 purchaseOrders:{total,active,completed,delayed},
                 catalog:{activeSuppliers,activeProducts,lowStockProducts},
                 budgets:{allocatedAmountPaise,committedAmountPaise,spentAmountPaise,remainingAmountPaise},
                 finance:{pendingInvoices,totalInvoicedPaise,outstandingInvoiceAmountPaise,
                          recordedPaymentsCount,actualPaidExpenditurePaise}}
Month           {period,orderCount,orderedValuePaise,paymentCount,paidExpenditurePaise}
Activity        {_id,action,entityType,entityId,actionAt,actor?,actorRole?}
Performance     {id,companyName,supplierCode,status,rating,estimatedLeadTimeDays,totalOrders,
                 completedOrders,delayedOrders,onTimeRatePercent,completionRatePercent}
DepartmentSpend {departmentId,departmentName,departmentCode,allocatedAmountPaise,
                 committedAmountPaise,spentAmountPaise,remainingAmountPaise}
Alerts          {evaluatedAt,mode,counts:{lowStock,overdueDeliveries,expiringQuotations,
                 expiredQuotations,overdueInvoices,highUtilizationBudgets,pendingApprovals},
                 details:{lowStockItems:Inventory[],overdueOrders:PurchaseOrder[],
                 expiringQuotations:Quotation[],expiredQuotations:Quotation[],
                 overdueInvoices:Invoice[],highUtilizationBudgets:Budget[]}}
```

Unit is paise. Date filters affect summary request and order totals, invoice aggregates and payments. Current status counts, active budget totals and catalog counts can span the full period. Alert mode is on_demand_deterministic. Alert detail lists use projections and some are capped at 100, so use report queries for exhaustive results. Recent activity shows all actors to A and only personal actions to other roles. Missing supplier history may yield null percentages. A manager without a department receives an empty array for department spending.

### Resource field dictionary

These are the backing record shapes for detail, list, action and report results. A projected record can omit fields. An ObjectId reference can instead be populated as an object with _id plus selected display fields such as name, email, code, companyName, sku or orderNumber. Use the ID on writes. Mixed means arbitrary JSON. Mongoose may add an id alias. Lean reports can include `__v` and omit virtuals. Budget documents also expose remainingAmountPaise and utilizedAmountPaise. Use the authenticated document routes for documentPath values.

### AuditLog

```text
actor:ObjectId
actorRole:String
action:String
entityType:String
entityId:String
previousState:Mixed
updatedState:Mixed
requestId:String
ipAddress:String
userAgent:String
metadata:Mixed
actionAt:Date
_id:ObjectId
```

### Budget

```text
department:ObjectId
name:String
fiscalPeriod:String
allocatedAmountPaise:Number
committedAmountPaise:Number
spentAmountPaise:Number
currency:String
startDate:Date
endDate:Date
status:String
notes:String
createdBy:ObjectId
updatedBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Department

```text
name:String
code:String
description:String
manager:ObjectId
isActive:Boolean
createdBy:ObjectId
updatedBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### GoodsReceipt

```text
receiptNumber:String
purchaseOrder:ObjectId
supplier:ObjectId
items:{product:ObjectId, description:String, orderedQuantity:Number, receivedQuantity:Number, acceptedQuantity:Number, rejectedQuantity:Number, damagedQuantity:Number, inspectionNotes:String}[]
receiptDate:Date
deliveryNoteNumber:String
warehouseLocation:String
receivedBy:ObjectId
inspectionSummary:String
status:String
inventoryUpdated:Boolean
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Inventory

```text
product:ObjectId
warehouseLocation:String
availableQuantity:Number
reservedQuantity:Number
damagedQuantity:Number
reorderLevel:Number
lastStockUpdateAt:Date
stockStatus:String
version:Number
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Invoice

```text
supplierInvoiceNumber:String
internalInvoiceNumber:String
supplier:ObjectId
purchaseOrder:ObjectId
goodsReceipts:ObjectId[]
items:{product:ObjectId, description:String, quantity:Number, unitPricePaise:Number, discountPaise:Number, gstRate:Number, taxAmountPaise:Number, lineTotalPaise:Number}[]
invoiceDate:Date
dueDate:Date
subtotalPaise:Number
taxTotalPaise:Number
shippingChargesPaise:Number
grandTotalPaise:Number
amountPaidPaise:Number
outstandingAmountPaise:Number
currency:String
documentPath:String
status:String
threeWayMatchStatus:String
discrepancies:{field:String, expected:Mixed, actual:Mixed, notes:String}[]
matchOverrideReason:String
matchOverrideBy:ObjectId
rejectionReason:String
submittedAt:Date
matchedAt:Date
approvedAt:Date
rejectedAt:Date
statusHistory:{actor:ObjectId, role:String, fromStatus:String, toStatus:String, comments:String, changedAt:Date, _id:ObjectId}[]
createdBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Notification

```text
recipient:ObjectId
title:String
message:String
type:String
relatedEntityType:String
relatedEntityId:ObjectId
isRead:Boolean
readAt:Date
_id:ObjectId
createdAt:Date
```

### Payment

```text
paymentReference:String
supplier:ObjectId
invoice:ObjectId
purchaseOrder:ObjectId
amountPaise:Number
currency:String
paymentMethod:String
transactionReference:String
paymentDate:Date
status:String
recordedBy:ObjectId
remarks:String
isExternalRecord:Boolean
reversedAt:Date
reversedBy:ObjectId
reversalReason:String
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Product

```text
name:String
nameNormalized:String
sku:String
description:String
category:String
unitOfMeasurement:String
referenceUnitPricePaise:Number
currency:String
gstRate:Number
hsnSacCode:String
preferredSuppliers:ObjectId[]
reorderLevel:Number
isActive:Boolean
createdBy:ObjectId
updatedBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### PurchaseOrder

```text
orderNumber:String
purchaseRequest:ObjectId
selectedQuotation:ObjectId
supplier:ObjectId
supplierSnapshot.companyName:String
supplierSnapshot.supplierCode:String
supplierSnapshot.gstin:String
supplierSnapshot.email:String
department:ObjectId
items:{product:ObjectId, skuSnapshot:String, nameSnapshot:String, descriptionSnapshot:String, hsnSacCodeSnapshot:String, unitOfMeasurement:String, quantity:Number, deliveredQuantity:Number, unitPricePaise:Number, discountPaise:Number, gstRate:Number, cgstPaise:Number, sgstPaise:Number, igstPaise:Number, taxAmountPaise:Number, taxableAmountPaise:Number, lineTotalPaise:Number}[]
subtotalPaise:Number
discountTotalPaise:Number
taxTotalPaise:Number
shippingChargesPaise:Number
grandTotalPaise:Number
currency:String
deliveryAddressSnapshot:{recipientName:String, line1:String, line2:String, city:String, state:String, postalCode:String, country:String, gstin:String}
billingAddressSnapshot:{recipientName:String, line1:String, line2:String, city:String, state:String, postalCode:String, country:String, gstin:String}
expectedDeliveryDate:Date
paymentTerms:String
notes:String
status:String
approvalHistory:{actor:ObjectId, role:String, fromStatus:String, toStatus:String, comments:String, changedAt:Date}[]
statusHistory:{actor:ObjectId, role:String, fromStatus:String, toStatus:String, comments:String, changedAt:Date}[]
createdBy:ObjectId
approvedBy:ObjectId
approvedAt:Date
sentAt:Date
completedAt:Date
cancelledAt:Date
confirmedAt:Date
deliveredAt:Date
budget:ObjectId
budgetReservedAmountPaise:Number
shipmentDetails.carrier:String
shipmentDetails.trackingNumber:String
shipmentDetails.shippedAt:Date
shipmentDetails.estimatedArrivalDate:Date
shipmentDetails.notes:String
exceptionApprovedReason:String
pdfDocumentPath:String
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### PurchaseRequest

```text
requestNumber:String
requestedBy:ObjectId
department:ObjectId
title:String
businessJustification:String
items:{product:ObjectId, description:String, unitOfMeasurement:String, quantity:Number, estimatedUnitPricePaise:Number, estimatedLineTotalPaise:Number, notes:String}[]
currency:String
estimatedTotalPaise:Number
priority:String
requiredDeliveryDate:Date
status:String
assignedApprover:ObjectId
approvalHistory:{actor:ObjectId, role:String, action:String, comments:String, actedAt:Date}[]
rejectionReason:String
submittedAt:Date
approvedAt:Date
rejectedAt:Date
cancelledAt:Date
orderedAt:Date
budget:ObjectId
reservedAmountPaise:Number
duplicateWarningAcknowledged:Boolean
duplicateMatches:{purchaseRequest:ObjectId, requestNumber:String, similarityType:String, score:Number, _id:ObjectId}[]
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### Quotation

```text
quotationNumber:String
supplier:ObjectId
purchaseRequest:ObjectId
items:{product:ObjectId, description:String, unitOfMeasurement:String, quantity:Number, unitPricePaise:Number, discountPaise:Number, gstRate:Number, taxAmountPaise:Number, lineTotalPaise:Number}[]
subtotalPaise:Number
discountTotalPaise:Number
taxTotalPaise:Number
shippingChargesPaise:Number
totalAmountPaise:Number
currency:String
deliveryTerms:String
estimatedDeliveryDays:Number
paymentTerms:String
validUntil:Date
documentPath:String
notes:String
status:String
rejectionReason:String
submittedAt:Date
selectedAt:Date
rejectedAt:Date
createdBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### StockMovement

```text
product:ObjectId
inventory:ObjectId
warehouseLocation:String
type:String
quantityDelta:Number
previousAvailable:Number
newAvailable:Number
referenceType:String
referenceId:ObjectId
reason:String
performedBy:ObjectId
requestId:String
createdAt:Date
_id:ObjectId
```

### Supplier

```text
supplierCode:String
companyName:String
companyNameNormalized:String
contactPerson:String
email:String
phone:String
website:String
address:{line1:String, line2:String, city:String, state:String, postalCode:String}
country:String
gstin:String
pan:String
categories:String[]
paymentTerms:String
estimatedLeadTimeDays:Number
rating:Number
status:String
totalOrders:Number
completedOrders:Number
delayedOrders:Number
createdBy:ObjectId
updatedBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```

### User

```text
name:String
email:String
role:String
department:ObjectId
supplier:ObjectId
employeeId:String
phone:String
profileImage:String
status:String
lastLoginAt:Date
passwordChangedAt:Date
createdBy:ObjectId
_id:ObjectId
createdAt:Date
updatedAt:Date
```


## Errors

JSON errors follow `{success:false,message:string,errors:[{field?,message?}],code?:string}`. The array may be empty. Check HTTP status first and use the code where available. For a missing token or expired session reauthenticate. Do not automatically retry permissions or conflicts.

| HTTP | Codes | Applies to |
| --- | --- | --- |
| 400 | BAD_REQUEST, VALIDATION_ERROR, INVALID_ID, INVALID_BODY, INVALID_JSON, INVALID_INPUT_KEYS, UNEXPECTED_FIELDS | Malformed parameters, disallowed keys, validation and domain input errors |
| 400 | INVALID_IDEMPOTENCY_KEY | Keyed writes |
| 400 | UNSUPPORTED_FILE_TYPE, FILE_TOO_LARGE, INVALID_FILE_SIGNATURE, UPLOAD_ERROR | Quotation and invoice uploads |
| 401 | MISSING_TOKEN, INVALID_TOKEN, TOKEN_EXPIRED, TOKEN_INVALIDATED, ACCOUNT_NOT_FOUND, UNAUTHORIZED | Protected routes |
| 401 | INVALID_CREDENTIALS, INVALID_CURRENT_PASSWORD | Login or password change |
| 403 | FORBIDDEN, ROLE_FORBIDDEN, CORS_FORBIDDEN, ACCOUNT_INACTIVE | Ownership, role, origin or account restrictions |
| 403 | REGISTRATION_DISABLED, SELF_APPROVAL_FORBIDDEN | Registration and request approval |
| 404 | NOT_FOUND, ROUTE_NOT_FOUND | Missing record, attachment or path |
| 409 | CONFLICT, DUPLICATE_KEY | Duplicate, invalid business action, inadequate funds or stock, unresolved invoices and safety guards |
| 409 | INVALID_STATUS_TRANSITION, NO_ELIGIBLE_BUDGET | Request or order transitions and request approval |
| 409 | IDEMPOTENCY_KEY_REUSED, OVER_RECEIPT, OVERPAYMENT | Payload mismatch, excess acceptance or excess payment |
| 413 | PAYLOAD_TOO_LARGE | Body parser size limit |
| 429 | RATE_LIMITED | General API and stricter authentication limits. Server sends Retry-After. |
| 500 | INTERNAL_ERROR | Unexpected failure. Record X-Request-Id. |
| 503 | DATABASE_DISCONNECTED, DATABASE_UNAVAILABLE, TRANSACTIONS_UNAVAILABLE, SERVICE_UNAVAILABLE | Health, database or transaction failure |

PDF downloads use application/pdf. CSV exports use text/csv with UTF-8. Missing files and authorization failures can return JSON. A healthy database connection alone does not prove transaction support. See [setup and verification](SETUP.md).
