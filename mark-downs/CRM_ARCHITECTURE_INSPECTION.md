# Able Lubes CRM — Architecture and Data-Flow Inspection

**Inspection date:** 2026-12-06 (Asia/Calcutta)  
**Scope:** Source-level inspection of the frontend checkout `Able-lubes-stitch` and the Rasal backend checkout `able-lubes-rasal-backend`. No database connection, tests, builds, seed, or transaction execution was performed.  
**Companion references:** [Database inventory and FK map](CRM_DATABASE_REFERENCE.md), [Diagram-ready workflow specifications](CRM_DIAGRAM_SPECIFICATIONS.md).

## 1. Scope and evidence boundaries

This report describes the code currently in the two named checkouts. It does not assert that a deployed database has applied every migration or has data matching Prisma. The backend has a Prisma schema, 34 migration directories (latest `20261206120000_single_branch_foundation`), and a seed script; the live database and migration state were not inspected. The checked-out schema's first comment still calls it a “Phase 1 proposal” (`prisma/schema.prisma:1`), although the migration history contains later operational features. Treat source and deployed schema as separate evidence.

The front end and Rasal backend were clean at inspection time: frontend `main...origin/main` at `c9f1e91`; Rasal `main...origin/main` at `c802d65`. The Sanoob backend was not inspected.

## 2. Application architecture

### 2.1 Request path

```mermaid
flowchart LR
  E[Employee] --> V[React view]
  V --> C[AppContext state / handler]
  C --> A[src/services/api.ts]
  A --> R[Express route under /api/v1]
  R --> M[branch + authentication + authorization + Zod validation]
  M --> CT[Controller]
  CT --> S[Service / transaction]
  S --> P[Prisma Client]
  P --> DB[(PostgreSQL tables)]
  DB --> S --> CT --> A --> C --> V
```

- `src/App.tsx:24-49,61-83` chooses the view from `activeScreen`; this is a state-switched single-page application, not a URL router.
- `src/context/AppContext.tsx:402-627,1591-1655` owns the authenticated session, shared business collections, loading/error state and actions; screens consume its context.
- `src/services/api.ts:54-84,140-219` centralizes request/envelope parsing, token refresh, a default 10-second abort timeout, API error classification and paged reads. `getAllPages` requests pages of 100 and caps traversal at 100 pages (`:204-219`).
- `src/app.ts:14-26` installs middleware, health/docs paths, `/api/v1`, single-branch resolution and the shared not-found/error handlers. `src/routes/v1.ts:18-34` mounts feature routers.
- Feature routes usually apply `authenticate`, then Zod `validate` middleware, then a controller; restricted operations add `authorize`. Example: `src/modules/purchases/purchase.route.ts:6-43`.
- Controllers are thin response wrappers; services own calculations and database operations. Prisma transactions are used for inventory- or money-changing workflows. Read/report endpoints generally compose model queries and serializers without writing.

### 2.2 Branch and authorization boundary

`src/shared/branch.ts` resolves the configured/default branch and rejects ambiguous multi-branch state; `src/middlewares/single-branch.ts` applies the single-branch check to `/api/v1`. The current migration seeds branch `MJR`, named Manjeri. Latest migration `prisma/migrations/20261206120000_single_branch_foundation/migration.sql:1-65` creates `branches`, inserts the Manjeri row, assigns its ID to branch-owned records, adds non-null `branch_id`, FKs and indexes. Prisma declares `Branch` and branch relations at `schema.prisma:118-132` and the branch-owned models.

Authentication uses `User` with `ADMIN`/`STAFF`, bcrypt password hashes, JWT access tokens and hashed refresh-session rows. The refresh token is carried in an HTTP-only cookie by `auth.controller.ts`; refresh state is persisted in `RefreshSession`. `auth.route.ts` exposes login, refresh, logout and admin user creation; no user deactivation endpoint was found. Seed (`prisma/seed.ts:5-39`) requires `ADMIN_EMAIL` and `ADMIN_PASSWORD`, upserts an administrator, and on an existing email updates only its role, leaving its existing password hash intact.

## 3. Modules and entry points

Frontend views are `src/views/{LoginView,DashboardView,SalesBillEntryView,CreditBillManagementView,DailySalesManagementView,ProductEntryView,CouponsView,PurchaseBillEntryView,PartyLedgerManagementView,ReportsProfitView,ExpenseManagementView}.tsx`. Shared UI and state live in `src/views/components`, `src/context/AppContext.tsx`, `src/services/api.ts`, `src/utils`, and `src/lib`.

Backend route families, mounted at `/api/v1` (`src/routes/v1.ts:18-34`):

| Business area | Frontend entry | Backend route/service | Primary data groups |
|---|---|---|---|
| Authentication/users | Login screen; session provider | `/auth`; `modules/auth` | User, RefreshSession |
| Brands and units | Product entry/edit | `/brands`, `/units`; `modules/catalog` | Brand, Unit, Product |
| Products | Products view | `/products`; `modules/products` | Product, ProductUpdateOperation, InventoryBatch |
| Inventory | Product/inventory actions | `/stock-adjustments`; `modules/stock` | StockMovement, InventoryBatch, Product |
| Billing/sales | SalesBillEntryView | `/sales`; `modules/sales`, `transactions` | Sale, SaleItem, InventoryBatch, CustomerPayment, optional Coupon/CreditBill |
| Sales returns | Daily Sales return modal | `/sales/:id/returns`, `/sales/returns/:id/settlements` | SalesReturn, SalesReturnItem, SalesReturnSettlement, store-credit/payment rows |
| Credit Bills | CreditBillManagementView | `/credit-bills`; `modules/credit-bills` | CustomerCreditBill, CustomerCreditBillPayment, sale-linked records |
| Daily Sales | DailySalesManagementView | `/reports/daily-sales` | Report composition from Sale, CustomerPayment, returns, refunds, cancellations |
| Purchases | PurchaseBillEntryView | `POST /purchases`; `modules/purchases`, `transactions` | Purchase, PurchaseItem, InventoryBatch, SupplierPayment |
| Party Ledger | PartyLedgerManagementView | `/reports/suppliers/:id/ledger`, payment and purchase routes | supplier/customer and transaction ledgers |
| Expenses | ExpenseManagementView | `/expenses` | Expense |
| Coupons | CouponsView and billing | `/coupons`; `modules/coupons` | Coupon; redemption payment notes/CustomerPayment |
| Reports | ReportsProfitView | `/reports/*` | calculated report projections over business tables |
| Overview | DashboardView | `/dashboard/summary` | aggregate query results from sales, collections, expenses, balances, returns and inventory |
| Database export | Admin export UI/API | `/export/database`; `modules/export` | selected model registry only; not a full schema backup |

## 4. Major workflow details

### 4.1 Product and catalog operations

**Create brand/unit:** Catalog POST routes validate then insert a unique name. Unit supports `measurementType`, symbol, decimal-quantity flag, and active state. `Brand` and `Unit` are referenced by Product with restrictive FKs; product creation requires active catalog rows. Files: `modules/catalog/{brand,unit}.route.ts`, `catalog.service.ts`, `catalog.schema.ts`; `schema.prisma:200-222`.

**Create product with opening stock:** Frontend `ProductEntryView.tsx` calls context `addProduct` / request client. Backend `product.service.ts:55-150` uses a transaction: resolve branch; read/validate brand, unit and quantities; insert Product; insert each opening InventoryBatch; insert corresponding opening StockMovement rows; synchronize listing-default price from available batches; re-read product with brand/unit/batches. Timeout is operation-specific (`PRODUCT_CREATION_TRANSACTION_TIMEOUT_MS`, currently 15 seconds). Initial product metadata and batch stock are committed atomically. Product `currentStock` and batch `remainingQuantity` both exist; the batch ledger is the detailed layer.

**Edit product:** `product.service.ts:151-365` uses a serializable transaction and ProductUpdateOperation for idempotent product edits. It reads existing product/catalog/history/batches, validates unit changes against history, updates product and relevant batches, creates adjustment batches/movements if the edit adds stock, synchronizes default listing price, and stores the idempotency key/request hash record (not a frozen response payload). Product update operations do not imply a general batch audit snapshot for every price edit; actual old values in inventory batches are mutable. Product-level purchase rate/selling price/MRP and batch-level purchase/selling/MRP are distinct fields.

**Unit conversion:** Measurement-type configuration determines allowed display/base quantity relationships for liquid/weight/quantity units. Sale line snapshots preserve base quantity, display quantity, display unit, and original unit labels. This is separate from an inventory conversion engine: quantity validation and conversion happen through shared quantity helpers; inventory quantities and rates remain stored at the product's base unit. Relevant sources: `src/shared/quantity.ts`, `src/modules/catalog/catalog.schema.ts`, `transaction.service.ts:114-167`, `schema.prisma:343-370`.

**Stock adjustment:** `stock.service.ts:10-146` executes in a transaction. It reads branch/product/unit and selected batch for outbound adjustments; validates the requested direction/quantity; inbound adjustment creates an adjustment-source batch, outbound conditionally decrements the selected batch and may mark it DEPLETED; changes Product.currentStock; inserts StockMovement; synchronizes listing default. Admin authorization applies to adjustment writes (`stock.route.ts`). This creates auditable movement rows; the endpoint does not rewrite sales/purchase history.

### 4.2 Billing and sale creation

**Trigger / API:** Billing view gathers cart, selected batch/rate, customer, discounts/coupon and payment allocations. `SalesBillEntryView.tsx:183,872-900` keeps a sale idempotency key and passes it to `AppContext.tsx:894-1016`, which constructs the payload and calls `POST /api/v1/sales`; `src/services/api.ts:880` provides the request. Route validates with `createSaleSchema` and requires authentication (`modules/sales/sale.route.ts:12-17`). The view rotates the key after successful completion (`SalesBillEntryView.tsx:959`), so retrying the same pending form uses the same key.

**Backend transaction order (`transaction.service.ts:64-316`):**

1. Validate payment allocations are present; calculate request hash; start serializable Prisma transaction (`:64-76`).
2. Resolve Branch; read idempotency key; if found, compare request hash and return original saved response when identical; reject reuse with different payload (`:71-76`).
3. Upsert per-date `SaleInvoiceCounter`, derive invoice number; read active products, selected active/in-stock InventoryBatch rows, optional active Customer (`:77-108`).
4. Validate every line, display/base quantity, product-to-batch ownership, combined quantity per batch and price/discount; make line snapshots from the actual batch. `SaleItem.historicalCostSnapshot`, `historicalMrpSnapshot`, and batch selling-price snapshot are taken from the selected InventoryBatch (`:109-179`).
5. Calculate invoice total/discount; validate allocations sum exactly to bill amount, credit requirements, and payment method amounts (`:169-195`).
6. Conditionally decrement each InventoryBatch and each Product.currentStock so concurrency cannot oversell; mark a batch depleted if emptied; synchronize product listing default (`:196-226`).
7. Insert POSTED Sale and nested SaleItems, optional sale-based Coupon; if credit portion exists insert CustomerCreditBill (`:227-270`).
8. For non-CREDIT tender allocations, insert CustomerPayment; COUPON is a tender classification, Store Credit writes a debit transaction after balance check. Update payment status/settled timestamp, then return sale detail (`:271-316`).

**Relationship path:** Branch → Sale → SaleItem → Product and optional InventoryBatch; Sale optional Customer; Sale → CustomerPayment; Sale → optional Coupon; Sale → optional CustomerCreditBill; SaleItem → later SalesReturnItem. The frontend groups available batches by product and selling price only (`SalesBillEntryView.tsx:281-302`), sorts batches by receipt time then ID, and allocates requested quantity in that order (`:671-692`). The request contains one line per allocated batch (`:905-927`), so the backend persists separate SaleItems for the actual batch allocations. There is no database FK from the invoice number/coupon notes to report aggregates; these are generated/query associations.

**Financial effects:** Sale.totalAmount stores final billed amount after line/invoice discount. Payments are distinct CustomerPayment rows per non-credit allocation; credit is the residual/customer credit obligation represented by CustomerCreditBill and sale amount, not a `CREDIT` CustomerPayment. Store Credit consumes prior CustomerStoreCreditTransaction balance. Cost/MRP are historical snapshots per SaleItem; later batch edits do not alter these snapshots. Report profit uses purchase-cost snapshot (legacy fallback where snapshot absent), not current sale price alone. **Current-source audit gap:** sale creation decrements InventoryBatch/Product but does not create a SALE `StockMovement`; the current enum does not contain a SALE member (`transaction.service.ts:64-316`, `schema.prisma:88-99`). Therefore StockMovement alone is not a complete audit of all stock consumption.

**Failure/replay:** Unique `idempotencyKey` plus request hash; serializable transaction and conditional stock updates. Transaction service retries Prisma serialization conflict P2034 a bounded number of times. Billing view retains the same key for the open sale and rotates it only on successful completion (`SalesBillEntryView.tsx:183,872-959`); backend returns the existing sale for a matching key and hash. Reusing the same key with a changed payload is rejected. Starting a new sale with a new key after an uncertain outcome is not protected from duplicating the invoice.

### 4.3 Customer payments and Credit Bills

**Sale-linked credit:** `CustomerCreditBill.saleId` is unique and points to a Sale. It stores bill/prior-balance/sale association. Its displayed bill amount/remaining balance is derived from the original sale, sales returns' `creditAppliedAmount`, and linked CustomerPayments; status is serialized dynamically (`credit-bill.service.ts:11-100`). Partial/full settlements for a sale-linked bill are recorded through CustomerPayment against the Sale. The transaction applies the amount against current outstanding and updates Sale payment status/settledAt. Manual credit bills instead have `saleId = null` and have their own `CustomerCreditBillPayment` children (`credit-bill.service.ts:122-186`). Manual bill deletion is allowed only while unpaid and not sale-linked; cancellation of a sale-linked bill delegates to the sale-cancellation flow. No separate manual credit-bill cancellation/refund workflow was found.

**Payment flow:** `payment.service.ts:11-123` records a customer payment in a serializable transaction: idempotency check, sale/customer/branch and outstanding validation, insert CustomerPayment, update payment status/settlement time, return serializer. Split payments at sale creation create multiple method-specific rows. A later repayment has its own payment date and remains an independent row.

**Cancellation/refund:** `cancelCreditBillSale` / `cancelSaleWithinTransaction` in `transaction.service.ts:509-785` revalidates the sale and return state, calculates actual received and outstanding credit, snapshots `creditReversedAmount`, records correction/refund rows and/or pending amounts, restores Store Credit where applicable, restores remaining stock to original batches and updates sale status. Refund settlement endpoint records completion against pending refund rather than changing original receipt history. Detailed table definitions are in the database reference.

### 4.4 Sales returns

**Trigger/API:** Daily Sales invoice details open return dialog; POST `/sales/:id/returns`; pending settlements POST `/sales/returns/:id/settlements`. Frontend keeps original saleItem IDs for individual quantities. Route uses `createSalesReturnSchema`, authenticated (`sale.route.ts:12-18`).

**Backend (`sales-return.service.ts:120-389`):** loads POSTED, noncancelled sale, items, batch/product, prior return items and settlements. Validates each submitted `saleItemId` against that original SaleItem’s remaining returnable quantity; this preserves exact original batch allocation. It calculates returned item value from original sale line and invoice total/discount allocation, records SalesReturn and nested SalesReturnItems with amount and historical cost reversal; increases original InventoryBatch.remainingQuantity and Product.currentStock; creates SALE_RETURN StockMovement; updates sale return status and reduces credit obligation through `creditAppliedAmount` (`:169-319`). Settlement choice is recorded separately; completed refund uses SalesReturnSettlement and store credit uses CustomerStoreCreditTransaction. Return creation and settlement use idempotency (`:322-389`).

**Historical MRP:** return detail exposes only `SaleItem.historicalMrpSnapshot`; if null, UI can show unavailable. It does not use mutable current batch/product MRP as an authoritative historical substitute (`sales-return.service.ts:31-56`).

**P&L:** a return is tied to individual original SaleItem. `SalesReturnItem.costAmount` captures returned historical cost basis; `report.service.ts:394-504` subtracts amount/cost as return events on returnedAt. Reversals do not merge underlying sale items.

### 4.5 Purchase creation and supplier payments

**Purchase creation (`transaction.service.ts:378-508`):** validates idempotency key; inside one transaction resolves supplier/branch and product rows, computes purchase total/discount, inserts POSTED Purchase with nested PurchaseItems, creates one Purchase-source InventoryBatch per purchase item storing supplier/purchase rate, selling rate, MRP, received quantity and receipt time; increments Product.currentStock, creates PURCHASE_RECEIPT StockMovement; if initial payment supplied, invokes `createPurchaseInitialPayment` in the same transaction; returns purchase + items, batch, payments and calculated settlement. Frontend submits this combined payload once (`AppContext.tsx:1353-1481`), so purchase + initial payment is atomic in current source.

**Additional supplier payment (`payment.service.ts:171-350`):** serializable transaction with idempotency key; reads selected purchase and all eligible POSTED bills for supplier ordered by purchaseDate, createdAt, id; calculates outstanding per bill including direct payments, reallocation lineage and supplier-credit applications/reversals; creates one or more `SupplierPayment` rows, each linked to its allocated purchase, with the same paymentGroupId; conditionally touches the affected posted Purchase rows. It does not write SupplierPaymentReallocation or SupplierCreditApplication rows for a normal payment. An amount above total outstanding is rejected; excess does not silently become cash or supplier credit.

**Supplier balances:** not stored as one authoritative mutable balance field. `supplierLedger`, `supplierOutstanding` and helper `supplierPurchaseSettlement` calculate billed, direct paid, credit applied, outstanding, supplier credit and refund receivable from purchases, payments, credits, applications/reversals, reallocations and refund settlements. Party Ledger is a report projection, not a separate ledger table. SupplierCredit model/report/reconciliation code exists, but current module source has no SupplierCredit insert; the `applySupplierCredits` helper has no caller, so do not infer new supplier-credit records are automatically created or allocated.

### 4.6 Purchase cancellation (current implementation: ledger-only)

This is a material source fact: latest purchase status uses `PurchaseCancellationMode.LEDGER_ONLY`; current service does **not** decrement Product.currentStock, alter InventoryBatch, create stock movement or reverse historical sale/cost rows (`transaction.service.ts:921-998`; enum at `schema.prisma:79-81`). A cancellation record and payment/credit reallocation records preserve history.

**Preview and confirmation sequence:** `calculatePurchaseCancellationPlan` in `modules/purchases/purchase-cancellation-allocation.ts:31-199` loads the purchase, item-batch links, payment/reallocation/application history and sibling posted purchases. It excludes the purchase being cancelled from eligible targets (`:144-145`) and orders targets by purchaseDate, createdAt, id. It creates a deterministic preview token from decisions/amounts (`:187-199`). `purchaseCancellationBlockers` (`purchase-eligibility.ts:1-16`) currently checks status POSTED and that each original purchase item has its expected purchase-source InventoryBatch linked to the same product/purchaseItem. It does not check remaining quantity, sale history or stock movement history. That eligibility check is not an inventory-removal test because cancellation mode is ledger-only.

On confirm (`transaction.service.ts:921-998`): idempotency replay read; recompute plan in transaction; compare preview token; lock affected posted purchase rows; update source purchase to CANCELLED; insert PurchaseCancellation; insert transfer decisions; create payment reversals/reallocation reversals/credit-application reversals; insert planned supplier-payment reallocations to other eligible posted purchases; create SupplierRefund and immediate settlement rows where refund-now was explicitly selected; return assembled historical cancellation response. There is no call to `applySupplierCredits()` in this function. Do not conflate explicit payment reallocation with SupplierCredit creation or assert that cancellation automatically runs the general available-credit applier.

**Refund handling:** immediate refund is recorded as refund+settlement lines. Pending refund balance is tracked as a SupplierRefund with no settled line for that amount. These are accounting records; no expense/duplicate payment is inserted. Original SupplierPayment remains; transfer/reversal/allocation events describe use. Excess available payment can be represented as cancellation refund pending, per allocation plan (`purchase-cancellation-allocation.ts:157-199`), rather than silently made a universal reusable credit.

### 4.7 Daily Sales and reporting

Daily Sales is a read-only aggregation and tabular UI; it does not create the original sale. Backend `dailySales(date)` composes daily payments, invoices, completed refunds, returns, return-refund settlements, sale cancellation payment corrections and credit cancellations. It preserves business-date bucketing (`report.service.ts:99-135,135-393`; `report.model.ts:84-175`). Payment rows are date-attributed by `CustomerPayment.paymentDate`; return and refund events use their own event date; original invoice date remains separate. Daily Sales tabs distinguish Sales, Expenses, Product Returns and Credit Returns in the frontend. Product Returns and Credit Returns are separate collections in the existing report payload.

The financial reports are calculated projections, not persisted totals:

- `salesReport` reads sales/returns/cancellations over date windows; detail values are assembled in `report.service.ts:24-97`.
- `profitReport` recognizes a sale at `settledAt`, or invoice date for non-credit sales; unresolved credit bills have no sale recognition date until settled. It allocates final invoice amount across item line totals and uses historical batch cost snapshots. Return events after recognition reverse amount and cost on the return date (`report.service.ts:394-507`).
- `purchaseReport` includes purchase rows by original purchaseDate and purchase cancellation events by cancellation date; output carries gross/original amount and event reversal/net totals (`:624-672`).
- `monthlySummary` makes event buckets for sales, returns, purchase invoices, purchase cancellation reversals and expenses (`:754-790`).
- Supplier/customer outstanding totals are recalculated from transaction details (`:689-752`).
- Daily/monthly date boundaries use `BUSINESS_TIME_ZONE` helper (`report.service.ts:99-134`); database timestamps are `Timestamptz` where declared.

### 4.8 Overview dashboard

`GET /dashboard/summary?month=YYYY-MM` is an authenticated read (`dashboard.route.ts:8-9`). `dashboard.service.ts:49-140` applies business-local date/month boundaries and queries dashboard model inputs. It returns today's sales/expenses/collection/refund receipts, customer/supplier balance figures, current month sales count, a paid/credit chart and latest sales. It does not return net profit in this response. The dashboard's customer and supplier balance formulas are simpler than the detailed Party Ledger/report formulas: `dashboard.service.ts:102-110` uses sale total minus direct payments and purchase total minus direct purchase payments only, while customer outstanding report subtracts return credit (`report.service.ts:689-712`) and supplier settlement incorporates payment reallocation/credit applications (`report.service.ts:509-620`). This is a confirmed source-level calculation inconsistency; do not treat dashboard balances as identical to the ledger's full allocation calculation. The endpoint response is a query-time snapshot, not a persisted dashboard table.

### 4.9 Remaining modules

- **Coupons:** `coupon.service.ts:42-130` uses Coupon records for standalone coupons and sale-attached coupon records; coupon tender entries are `CustomerPayment.method=COUPON` with notes/reference. Sale-based coupon cannot be treated as cash collection. Delete restrictions preserve redeemed/sale-based history.
- **Expenses:** `expense.service.ts:7-65` lists by date/search and creates/updates Expense rows. Reports and dashboard read Expense by `expenseDate`.
- **Party Ledger:** supplier ledger response composes purchases, payments, credit applications, reallocations, reversals, refunds and cancellation status; customer-facing amounts derive from sales, CustomerPayments, CustomerCreditBills and returns. No ledger table is the source of truth. Party activation is soft (`active=false`) and historic FKs use RESTRICT.
- **Export:** admin-only `/export/database` generates a spreadsheet export from an explicit `MODEL_REGISTRY` (`export.service.ts:25-233,234-310`). The registry currently contains 15 of the 43 Prisma models and selects only specified scalar fields (for example, Product export omits `purchaseRate` and `branchId`; Unit export omits `measurementType`). It is not a full Postgres dump or a complete schema backup and should not be relied on alone for restoration.
- **Settings/management:** no standalone settings screen or unit conversion setup table beyond Brand/Unit CRUD, user creation and branch configuration was found. Initial branch configuration is migration/env-based.

## 5. Stored versus derived data

| Information | Stored record(s) | Derived/report calculation |
|---|---|---|
| Current product stock | Product.currentStock plus InventoryBatch.remainingQuantity | Product list and stock totals read these; no single transaction ledger rollup replaces them |
| Sale invoice amount | Sale.subtotal, discountAmount, totalAmount | discounted line/total formulas at create; report may apportion amount across lines |
| Batch cost/MRP at sale | SaleItem historicalCostSnapshot, historicalMrpSnapshot | P&L uses cost snapshot; return identification uses MRP snapshot only |
| Tender receipts | CustomerPayment rows | Daily collections sum eligible methods/payment dates and apply separate correction/refund events |
| Credit balance | CustomerCreditBill and its payments; linked sale return/cancellation events | Credit bill outstanding/status serialized dynamically |
| Return amount/cost | SalesReturn, SalesReturnItem.amount/costAmount | Daily/P&L events reverse sale revenue and gross profit on return date |
| Purchase liability | Purchase.totalAmount/status and PurchaseItem | Supplier ledger computes net of direct payments, reallocation and credit applications |
| Supplier payment event | SupplierPayment original amount/method/date | Active allocation derived through reversals and reallocations |
| Supplier credit/refund | SupplierCredit/Application/Reversal, SupplierRefund/Settlement lines | Outstanding/available-credit/refund-receivable calculated from event history |
| Dashboard/report totals | Not persisted as summary tables | Query-time aggregates over underlying records |

## 6. Transaction boundaries and recovery controls

| Operation | Transaction/atomicity | Duplicate/concurrency controls confirmed in source |
|---|---|---|
| Sale | Serializable; all stock, sale items, payment/credit and coupon writes together | Unique idempotency key + request hash; P2034 bounded retry; conditional batch/product decrement |
| Purchase + initial payment | One transaction in createPurchase | Idempotency key/request hash; same transaction includes initial SupplierPayment |
| Later supplier payment | Serializable | Idempotency key; deterministic FIFO target order; row update locks/conditional checks; append-only allocation/reversal history |
| Product create | Interactive transaction, 15s operation timeout | Duplicate product validation; atomic batches/movements/product; P2028 mapped as service unavailable; no automatic retry |
| Product edit | Serializable | ProductUpdateOperation idempotency record; unit-change history guard; guarded batch quantities |
| Stock adjustment | Transaction | Conditional batch decrement for outbound; movement row and totals in same transaction |
| Sales return | Serializable transaction | Required idempotency key; per-SaleItem remaining-quantity validation; guarded batch/product updates; settlement idempotency |
| Sale/credit cancellation | Transaction | Admin route; cancellation uniqueness/idempotency, outstanding recomputation and updates within transaction; refund/credit restoration event records |
| Purchase cancellation | Transaction | Preview token revalidation, idempotency key replay, lock/conditional POSTED checks, payment reallocation/reversal event rows; ledger-only, no stock updates |
| Expense/Catalog CRUD | Simple insert/update path; route validation; no multi-row financial transaction generally needed | Unique constraints and DB FK safeguards; no general idempotency for all CRUD paths |

If a commit succeeds but the client loses the response, the API client has no automatic retry (`api.ts:140-198`). Operations with idempotency keys can be safely reconciled only when the same key and payload are reused or the saved record is checked. Do not infer that every screen automatically performs that reconciliation. Product updates explicitly refresh after uncertain result (`AppContext.tsx:712-800`); sale/purchase submit errors can leave outcome uncertain until staff verifies records. Transaction-level rollback protects partial DB writes, but cannot prove that a client received the commit response.

## 7. Current-source differences and limitations

1. **Prisma schema header is stale/ambiguous:** proposal wording at `schema.prisma:1` conflicts with the extensive migration series. Deployment migration state remains unverified.
2. **Single-branch model is enforced at request time:** current APIs reject ambiguous branch configuration; latest migration backfills Manjeri. A second branch is not a transparent extension of current app behavior.
3. **Cancellation interpretation:** current purchase cancellation is ledger-only. Legacy stock-movement enum still contains `PURCHASE_CANCEL`, but current cancellation code does not create that movement. This is a historical enum value, not evidence that present cancellation removes inventory.
4. **Eligibility mismatch:** current purchase-cancellation blockers only verify POSTED status and identity of original purchase batch references; they do not block sold stock or generic movements. That matches ledger-only cancellation scope, but differs from stock-removal safeguards implied by older wording.
5. **Supplier credit semantics:** SupplierCredit, reconciliation, and application models plus helper/legacy handlers exist, but no `supplierCredit.create` path was found in current module source. The general `applySupplierCredits` helper is defined but has no caller in `src/modules`. Current `cancelPurchase` performs explicit SupplierPaymentReallocation writes and optional SupplierRefund records; it does not call the helper or create SupplierCredit. Legacy credit list/reconcile handlers operate on pre-existing SupplierCredit rows. Do not diagram purchase cancellation as automatic supplier-credit creation/application.
6. **No global purchase list route:** frontend hydrates history by reading each supplier ledger and unions rows in AppContext (`AppContext.tsx:547-566`). This introduces client-side fan-out and refresh consistency concerns; the individual API returns each supplier's ledger, not a global purchase history.
7. **Export is partial:** database export registry is a selected model/field export, not all schema tables. A file named “database export” should not be assumed to contain all transactional/audit rows.
8. **Historical nulls remain unknown:** nullable historical MRP/cost fields mean older rows may not support exact identification/cost provenance; current product or mutable batch values must not be represented as original snapshot values.
9. **System has no broad transaction log table:** history is preserved through domain-specific cancellation, reversal, movement, return, payment and reallocation rows; several business associations (payment groups, report joins, notes coupon codes) are not enforced by FK.
10. **No live DB verification:** actual nullability, applied constraints, row counts, migrations, seed presence and production settings have not been checked.

## 8. Cross-module dependency summary

```mermaid
flowchart TD
  Supplier --> Purchase --> PurchaseItem --> InventoryBatch
  Product --> PurchaseItem
  Product --> InventoryBatch
  InventoryBatch --> SaleItem
  Sale --> SaleItem
  Customer --> Sale
  Sale --> CustomerPayment
  Sale --> CustomerCreditBill --> CustomerCreditBillPayment
  Sale --> SalesReturn --> SalesReturnItem --> SaleItem
  SalesReturn --> SalesReturnSettlement
  Sale --> SaleCancellation --> SaleRefund
  SaleCancellation --> SalePaymentCorrection
  Product --> StockMovement
  InventoryBatch --> StockMovement
  Purchase --> SupplierPayment
  PurchaseCancellation --> SupplierPaymentReallocation
  PurchaseCancellation --> SupplierRefund --> SupplierRefundSettlement
  SupplierCredit --> SupplierCreditApplication --> Purchase
  SaleItem --> ProfitReport
  Expense --> ProfitReport
  Sale --> DailySalesReport
  CustomerPayment --> DailySalesReport
  Purchase --> PurchaseReport
```

The diagram's arrows are actual FK relations except `ProfitReport`, `DailySalesReport`, and `PurchaseReport`, which are query-time calculated dependencies, not database tables. Detailed field-level edges are in [CRM_DATABASE_REFERENCE.md](CRM_DATABASE_REFERENCE.md).

## 9. Reading the companion documents

- [Database inventory and FK map](CRM_DATABASE_REFERENCE.md): all 43 Prisma models, actual PostgreSQL names, primary keys, business purpose, foreign keys, cardinalities, nullability, unique/index highlights, delete behavior, and non-FK associations.
- [Diagram-ready workflow specifications](CRM_DIAGRAM_SPECIFICATIONS.md): per-module actor/process/data-store specs, create/read/update/delete operation matrix, ordered DB sequences, and flow-vs-relationship edges.

