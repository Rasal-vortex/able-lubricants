# Able Lubes CRM — Workflow Matrix and Diagram Specifications

This companion translates inspected current source into diagram-ready processes. It intentionally keeps (1) database relationship edges and (2) application data-flow arrows separate. Source refs identify owning entry points; use the detailed function bodies in those files for exact statements.

## 1. CRUD participation matrix

Notation: **R** read; **C** create/insert; **U** update; **D** delete. If a row is not listed for an operation, that table is not directly touched by that operation. “Read/guard” means the operation queries the table for validation or calculation. Indirect FK descendants are not automatically marked as writes.

| Business operation | Read / validation / calculations | Create | Update | Delete |
|---|---|---|---|---|
| Product creation/opening stock | Branch, Brand, Unit | Product, InventoryBatch, StockMovement | — | — |
| Product editing | Product, Brand, Unit, SaleItem, PurchaseItem, StockMovement, InventoryBatch, ProductUpdateOperation | ProductUpdateOperation | Product, InventoryBatch; possibly StockMovement for added stock; ProductUpdateOperation | — |
| Stock adjustment | Branch, Product, Unit, InventoryBatch | InventoryBatch for inbound adjustment, StockMovement | Product, existing InventoryBatch for outbound; default-batch flags/selection | — |
| Sale creation (cash/UPI) | Branch, idempotency Sale, invoice counter, Product, Unit, InventoryBatch, optional Customer, Store Credit transactions | Sale, SaleItem, CustomerPayment; optional Coupon / StoreCreditTransaction | SaleInvoiceCounter, InventoryBatch, Product, optional Sale payment status/default selection | — |
| Credit/split sale | All sale reads above plus customer-credit validation | Sale, SaleItem, CustomerCreditBill, CustomerPayment for paid tenders, Coupon/StoreCredit rows if used | counter, batch, product, Sale payment status | — |
| Customer credit payment | CustomerPayment idempotency, Branch, Sale, existing payments/returns/credit | CustomerPayment | Sale paymentStatus/settledAt | — |
| Manual Credit Bill creation/payment | Branch, Customer, bill; outstanding/payment validation | CustomerCreditBill; CustomerCreditBillPayment | — | — |
| Sales return | Sale, SaleItems, InventoryBatch, Product, prior SalesReturns/Items/Settlements, CustomerCreditBill, CustomerPayments/StoreCredit | SalesReturn, SalesReturnItem, StockMovement, optional SalesReturnSettlement/StoreCreditTransaction | InventoryBatch, Product, Sale.returnStatus, CustomerCreditBill/payment-linked amount through return projection/default selection | — |
| Sale cancellation | Sale, SaleItems/batches, CustomerPayments, CreditBill, prior returns, StoreCredit, cancellation idempotency | SaleCancellation, SalePaymentCorrection, SaleRefund, optional CustomerStoreCreditTransaction restoration | Sale status, InventoryBatch, Product, Sale payment/status fields | — |
| Purchase creation with initial payment | Branch, Supplier, Product/Unit, purchase idempotency, price/quantity | Purchase, PurchaseItem, InventoryBatch, StockMovement, optional SupplierPayment | Product stock, default selection | — |
| Later supplier payment | Supplier, selected/eligible posted Purchases, payments, reversals, reallocations, SupplierCredits/applications | SupplierPayment rows per invoice allocation | target Purchase locking/timestamps | — |
| Purchase cancellation | Purchase/status, purchase items/batches, SupplierPayments/groups, reallocation and credit applications, target posted purchases, refund history | PurchaseCancellation, transfer decisions, payment/reallocation/application reversals, SupplierPaymentReallocation, optional SupplierRefund/settlement/lines | Purchase status; lock/touch target Purchase rows | — |
| Supplier refund settlement | SupplierRefund, prior settlements/allocations, original payments | SupplierRefundSettlement, SupplierRefundSettlementLine | No source payment event rewrite | — |
| Coupon create/update/delete | Coupon and redemption/use records | Coupon | Coupon when allowed | Coupon only when unused/non-sale-based |
| Expense create/update | Branch and Expense | Expense | Expense | — |
| Report retrieval | Underlying Sale/Payment/Return/Purchase/Expense/Supplier/Customer/Credit/Inventory event rows | — | — | — |
| Dashboard retrieval | Same underlying records plus inventory/branches | — | — | — |

**Notes:** A database row being related to an operation does not mean it is updated. For example, purchase cancellation does not write InventoryBatch, Product or StockMovement in the current LEDGER_ONLY mode. A sales return does update the original batch and product and creates movement history.

### 1.1 Core tables by operation

The table above is the CRUD-by-operation matrix. This transpose makes the major workflow intersections easier to scan. `PC` product create; `PE` product edit; `SA` stock adjustment; `Sale` sale creation (cash/UPI/credit); `CP` credit payment; `SR` sales return; `SC` sale cancellation; `Pur` purchase creation; `SP` supplier payment; `PurC` purchase cancellation; `RF` refund settlement; `Rep` reports. Auth/session reads are excluded. Supporting audit/settlement models follow the same parent workflow and are itemized in the CRUD matrix and ERD reference above.

| Core table | PC | PE | SA | Sale | CP | SR | SC | Pur | SP | PurC | RF | Rep |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Branch | R | R | R | R | R | R | R | R | R | R | R | — |
| Brand | R | R | — | R | — | — | — | R | — | — | — | — |
| Unit | R | R | R | R | — | R | — | R | — | — | — | — |
| Product | C | R/U | R/U | R/U | — | R/U | R/U | R/U | — | — | — | R |
| ProductUpdateOperation | — | R/C | — | — | — | — | — | — | — | — | — | — |
| InventoryBatch | C | R/U/C | R/C/U | R/U | — | R/U | R/U | C | — | R | — | R |
| StockMovement | C | C* | C | — | — | C | C | C | — | — | — | — |
| Customer | — | — | — | R | R | R | R | — | — | — | — | R |
| Supplier | — | — | — | — | — | — | — | R | R | R | — | R |
| SaleInvoiceCounter | — | — | — | R/U/C | — | — | — | — | — | — | — | — |
| Sale | — | — | — | C/U | R/U | R/U | R/U | — | — | — | R | R |
| SaleItem | — | R | — | C | R | R | R | — | — | — | — | R |
| CustomerPayment | — | — | — | C | C | R | R | — | — | — | R | R |
| CustomerCreditBill | — | — | — | C | R/U | R/U | R | — | — | — | — | R |
| CustomerCreditBillPayment | — | — | — | — | C | — | — | — | — | — | — | R |
| SalesReturn / Item | — | — | — | — | — | C/R | R | — | — | — | R | R |
| SaleCancellation / Correction / Refund | — | — | — | — | — | — | C/R | — | — | — | R/U | R |
| CustomerStoreCreditTransaction | — | — | — | C/R | R | C/R | C | — | — | — | — | R |
| Purchase / PurchaseItem | — | — | — | — | — | — | — | C | R | R/U | — | R |
| SupplierPayment | — | — | — | — | — | — | — | C | C/R | R | R | R |
| SupplierCredit | — | — | — | — | — | — | — | — | — | — | — | R |
| SupplierCreditApplication | — | — | — | — | — | — | — | — | R | — | R | R |
| SupplierCreditApplicationReversal | — | — | — | — | — | — | — | — | — | — | C | — |
| SupplierCreditReversal | — | — | — | — | — | — | — | — | — | — | — | R |
| SupplierCreditReconciliation | — | — | — | — | — | — | — | — | — | — | — | R |
| PurchaseCancellation / payment reversal / decision | — | — | — | — | — | — | — | — | — | C/R | — | R |
| SupplierPaymentReallocation / Reversal | — | — | — | — | — | — | — | — | — | C | — | R |
| SupplierRefund / Allocation / Settlement / Line | — | — | — | — | — | — | — | — | — | C/R | C/R | R |
| Expense | — | — | — | — | — | — | — | — | — | — | — | R |
| Coupon | — | — | — | C/R | — | R | R | — | — | — | — | R |

`C*` on StockMovement applies only to edits that add inventory; normal sale creation does not write a SALE movement. Current purchase cancellation reads existing supplier-credit applications and creates their reversal rows, but no SupplierCredit records are created in the current module source. The general `applySupplierCredits` helper is defined without a caller.

The separate legacy supplier-credit reconciliation route (`POST /purchases/supplier-credits/:id/reconcile`) is not the same as refund settlement: it reads an existing SupplierCredit and writes SupplierCreditReconciliation plus its associated refund/settlement records (`transaction.service.ts:999-1065`).

## 2. Ordered data-flow and transaction sequences

### 2.1 Product creation

1. Employee completes `ProductEntryView`; React state/context calls `addProduct` in `AppContext.tsx`.
2. API client sends authenticated `POST /api/v1/products`; route applies schema validation and controller calls product service.
3. In one Prisma transaction: resolve branch → read active brand/unit → validate → insert Product → insert opening InventoryBatch rows → insert opening StockMovement rows → synchronize selected listing-default price → read response graph.
4. Commit returns product+catalog+batch view; AppContext maps and stores it.

**For DFD:** external actor employee; process “Validate and create product”; stores Branch, Brand, Unit; writes Product, InventoryBatch, StockMovement. Separate catalog CRUD diagram from product stock-creation diagram if detail is needed.

### 2.2 Billing sale (one transaction)

1. Employee builds cart in `SalesBillEntryView`; context maps each cart allocation to `{productId, inventoryBatchId, quantity, rate, discount, display-unit snapshots}` and payment allocations.
2. `POST /api/v1/sales`; route authenticates and validates.
3. Service begins serializable transaction; resolve branch; idempotency key/request hash check; invoice counter upsert.
4. Read active products, selected active batches and optional customer; validate unit/base quantities, batch ownership, sum-by-batch availability, discount, tender totals and credit requirements.
5. Conditionally decrement selected batches and product totals; sync default product prices.
6. Create POSTED Sale with SaleItems carrying actual batch/cost/MRP/unit snapshots; optional sale Coupon and CustomerCreditBill; create CustomerPayment per non-credit tender; write Store Credit debit if used; update payment status/settledAt.
7. Commit response; AppContext updates local stock optimistically and refreshes products. If API response is uncertain, preserve the idempotency key and verify the invoice before a new submission.

**Relationship edges:** `SaleItem.inventoryBatchId -> InventoryBatch.id` is the precise original stock provenance; `SaleItem.historicalCostSnapshot` and `.historicalMrpSnapshot` preserve sale-time values independently of later batch edits.

### 2.3 Subsequent customer credit settlement

1. Employee records payment from Credit Bills/Party Ledger.
2. `POST /api/v1/customer-payments` or sale-linked credit bill payment path; authenticated + validated.
3. Payment service reads sale, customer, branch, existing payments/returns/corrections; rejects amount above outstanding.
4. Create a new CustomerPayment with method/date/idempotency key; update sale payment status and `settledAt` when fully settled.
5. Commit; UI refreshes bill/customer/ledger data. Payment history remains event-by-event.

Manual credit bill payment is different: writes CustomerCreditBillPayment against CustomerCreditBill; it is not a Sale/CustomerPayment row.

### 2.4 Sales return (two possible transaction stages)

**Create return:**

1. From Daily Sales, open invoice details; user inputs quantities against original SaleItems.
2. `POST /api/v1/sales/:saleId/returns` with idempotency key, reason, `{saleItemId, quantity}` rows and settlement intent.
3. Return service reads Sale, SaleItems, original batches/products, prior SalesReturnItems and prior settlements; checks posted/noncancelled sale and per-original-line remaining quantity.
4. Calculate line amount/discount allocation, historical cost amount and total; insert SalesReturn + SalesReturnItems.
5. Restore quantities to each original InventoryBatch; increment Product.currentStock; create SALE_RETURN StockMovement; update Sale return status/default selling batch; apply credit reduction and create immediate settlement/store-credit records as requested.
6. Commit and refresh Daily Sales/Credit Bill/Product state.

**Settle pending refund:** separate `POST /api/v1/sales/returns/:returnId/settlements`, idempotent; reads pending return settlements, validates amount, inserts completed settlement. The first return request and subsequent settlement are separate financial events.

### 2.5 Sale cancellation / Credit Bill cancellation

1. Admin initiates cancellation from Credit Bills or sale details. Routes require authenticated ADMIN for `POST /sales/:id/cancel`; credit-bill cancellation is delegated to the same transaction service.
2. Within transaction, read sale+items+original batches+payments+credit bill+returns+store-credit state; reject cancelled/nonposted or any sale with return history; enforce sale-linked credit cancellation window where applicable; calculate credit reversal and reconciliation inputs.
3. Lock/revalidate sale; create SaleCancellation; create payment corrections and refunds; record pending refund amounts; restore Store Credit by a linked transaction; restore unsold stock to the original batches and Product; create movement rows; mark Sale CANCELLED and update batch statuses/default.
4. Refund settlement, if pending, is a later API operation and a separate event.

**DFD split recommended:** (a) cancellation reversal transaction, (b) pending refund settlement, (c) return workflow. They write related tables but have different triggers and financial meaning.

### 2.6 Purchase creation with initial payment

1. Purchase form selects supplier/products, quantity, purchase/selling/MRP and optional initial payment.
2. Context makes one `POST /api/v1/purchases` payload with purchase items and optional initial payment, not a second client payment call.
3. One DB transaction resolves branch/supplier/products, validates and creates POSTED Purchase + PurchaseItems, creates a PURCHASE-source InventoryBatch per line with MRP and original receipt quantity, increments Product stock, creates PURCHASE_RECEIPT StockMovement, then calls `createPurchaseInitialPayment` inside the same transaction for initial tender.
4. Response includes purchase lines/batches and settlement projection; frontend inserts purchase and refreshes products/supplier ledger.

### 2.7 Later supplier payment and allocation

1. Employee records supplier payment for a supplier/purchase.
2. `POST /api/v1/supplier-payments`; serializable transaction checks idempotency and selected purchase ownership/status.
3. Read all POSTED supplier purchases in deterministic `(purchaseDate, createdAt, id)` order; compute due after direct payments, payment reallocation lineage and supplier-credit applications/reversals.
4. Create original SupplierPayment, then insert allocation/reallocation rows to eligible invoices; preserve original payment amount/method/date and maintain separate allocations.
5. Commit; Party Ledger totals are recalculated from source events and allocation rows.

### 2.8 Purchase cancellation (current ledger-only mode)

1. Admin requests preview, service computes server-side plan and preview token from status, item/batch identity, payments, transfer/refund choices, credits/reallocations and sibling bills.
2. User confirms; `POST /api/v1/purchases/:id/cancel` sends same token and idempotency key.
3. In one transaction: lookup cancellation replay → recompute plan/token → lock affected posted purchases → mark source Purchase CANCELLED → create PurchaseCancellation(mode LEDGER_ONLY) → create transfer decisions → create payment reversals/reallocation reversals/credit application reversals → create planned explicit payment reallocations to other POSTED bills → write refund + settlement rows only for selected completed refund portions → serialize history.
4. **No stock removal:** no InventoryBatch/Product/StockMovement writes occur. Current eligibility checks POSTED status and valid original purchase-batch linkage only. Payment excess may be recorded as pending refund per plan. The service does not call the shared `applySupplierCredits` helper.

**Diagram caution:** do not draw `PurchaseCancellation -> InventoryBatch update` or “automatic SupplierCredit application” for this version. The PurchaseCancellation table has relationships to credit records, but the current call path may not create each possible child type.

### 2.9 Reporting and dashboard reads

Reports and Overview are read-only at request time. Use separate data stores for sale/payment events, returns/refunds, purchase/cancellation events, expenses, supplier/customer balances and inventory. Report tables/cards are projections, not persisted model rows. Dates are event-specific: invoice `billDate`, payment `paymentDate`, return `returnedAt`, cancellation `cancelledAt`, refund/settlement timestamps, purchase `purchaseDate`, expense `expenseDate`, P&L `settledAt`/recognition rules.

## 3. Module-by-module diagram specifications

Each spec identifies a drawing boundary and the actual tables/processes. Arrows in the “relationship edges” list are FK edges; process-flow arrows are listed separately.

### Authentication and users

- **Title/scope:** Sign in, session refresh/logout and Admin user creation.
- **Actors:** Employee, Admin; auth provider/browser cookie.
- **Frontend:** `LoginView.tsx`, `AppContext.tsx` session/bootstrap.
- **Backend:** `/auth/login`, `/refresh`, `/logout`, `/users`; auth controller/service, bcrypt, JWT and middleware.
- **Tables:** User, RefreshSession.
- **FK edges:** RefreshSession.userId → User.id (1:N, cascade on user delete).
- **Flow:** login credentials → validation → User read/password verify → RefreshSession insert/hash → access token+cookie response. Refresh validates cookie/session, rotates/reissues as service specifies; logout deletes/invalidates session.
- **Writes/effects:** User creation only for admin route; token/session state, no business ledger. No user deactivation endpoint found.
- **Split:** login/session lifecycle vs admin user creation.

### Brands, units, products and inventory

- **Title/scope:** Catalog CRUD, product/batch creation/edit, stock adjustment.
- **Actors:** Employee; Admin for stock adjustment.
- **Frontend:** ProductEntryView, shared context.
- **Backend:** `/brands`, `/units`, `/products`, `/stock-adjustments`; catalog/product/stock services.
- **Tables:** Branch, Brand, Unit, Product, ProductUpdateOperation, InventoryBatch, StockMovement, SaleItem/PurchaseItem for history validation.
- **FK edges:** Product→Branch/Brand/Unit; InventoryBatch→Product/PurchaseItem; StockMovement→Branch/Product/InventoryBatch/User; ProductUpdateOperation→Product.
- **Flow:** catalog lookup → product transaction; inbound opening/adjustment creates batch and movement; outbound adjustment validates/decrements chosen batch and Product; all update/sync the default listing batch.
- **Effects:** `currentStock` and `remainingQuantity` update; price/MRP can be batch-specific; no financial payment row.
- **Split:** catalog CRUD, product create/edit idempotency, stock adjustment and default-price synchronization.

### Sales Billing

- **Title/scope:** Validate cart/tenders and create one posted invoice.
- **Actors:** Employee, optional Customer.
- **Frontend:** SalesBillEntryView → AppContext → api.ts.
- **Backend:** POST `/sales`, auth+sale schema, transaction service.
- **Tables:** Branch, SaleInvoiceCounter, Product, Unit, InventoryBatch, Sale, SaleItem, Customer, CustomerPayment, CustomerCreditBill, Coupon, CustomerStoreCreditTransaction.
- **FK edges:** see database ref, sales chain. One visible cart row can reference multiple batch IDs / persist several SaleItems.
- **Writes:** counter upsert; batch/product updates; Sale/SaleItem insert; optional customer credit bill/coupon/payment/store credit debit.
- **Effects:** decrement available stock; store historical cost/MRP; payment/credit classification; sale total after discount.
- **Split:** stock allocation and price snapshots vs tender/credit allocation if diagram becomes crowded.

### Daily Sales

- **Title/scope:** Read and display date-scoped invoices, receipts, returns, cancellation and settlement events.
- **Actors:** Employee.
- **Frontend:** DailySalesManagementView and invoice/return/detail dialogs.
- **Backend:** GET `/reports/daily-sales`; report service/model.
- **Tables read:** Sale, SaleItem, Customer, CustomerPayment, Coupon-related data where included, SalesReturn/Items/Settlements, SaleCancellation, SalePaymentCorrection, SaleRefund, CustomerCreditBill/payment and store credit history as relevant to response.
- **FK edges:** report dependencies traverse Sale→Customer/Items/Payments/returns/cancellation and return→line/settlements.
- **Writes:** none from view retrieval; “Return” action invokes sales return workflow, “Cancel” where present invokes sale cancellation workflow.
- **Split:** Daily Sales read report and filters; return initiation; sale cancellation; print/export presentation.

### Sales Returns

- **Title/scope:** Return per original invoice line and separately settle refund/credit.
- **Actors:** Employee, Customer.
- **Frontend:** Daily Sales return modal.
- **Backend:** POST sale return; POST return settlement.
- **Tables:** Sale, SaleItem, InventoryBatch, Product, SalesReturn, SalesReturnItem, StockMovement, CustomerCreditBill, SalesReturnSettlement, CustomerStoreCreditTransaction.
- **FK edges:** ReturnItem.saleItemId → original SaleItem; SaleItem.inventoryBatchId → original batch; Return settlement and store credit tied to return/customer.
- **Flow:** query invoice → validate remaining line quantities → insert return header/allocations → stock restore/movement → credit/status/default sync → optional later settlement.
- **Effects:** original batch restoration, product stock increase, historical cost reversal; MRP for identification only.
- **Split:** return allocation/stock restoration vs pending refund settlement; never aggregate away original saleItem IDs in the DB flow.

### Credit Bills and sale cancellation

- **Title/scope:** Manual and sale-linked credit bill collection/cancellation.
- **Actors:** Employee/Admin, Customer.
- **Frontend:** CreditBillManagementView and Daily Sales cancellation modal.
- **Backend:** `/credit-bills`, `/customer-payments`, admin sale cancel route.
- **Tables:** Customer, Sale, CustomerCreditBill, CustomerCreditBillPayment, CustomerPayment, SaleCancellation, SalePaymentCorrection, SaleRefund, CustomerStoreCreditTransaction, InventoryBatch, Product, StockMovement.
- **FK edges:** CreditBill.saleId→Sale optional unique; manual bill payments→CreditBill; sale-linked payments→Sale; cancellation/refund/correction/store-credit relationships.
- **Flow:** credit bill list derives due; manual payment writes separate bill-payment row; sale payment writes CustomerPayment; sale-linked cancellation shares sale cancel transaction; refund completion is separate if pending.
- **Effects:** outstanding/settlement is derived, actual receipts preserved, customer credit reversal snapshotted on cancellation, stock restored to original batches for sale cancellation.
- **Split:** manual credit lifecycle vs sale-linked credit settlement vs cancellation/refund settlement.

### Purchases and Party Ledger

- **Title/scope:** Create purchase, supplier payment, view balance, cancel/reallocate, refund settlement.
- **Actors:** Employee, Supplier, Admin (cancellation/reconciliation operations).
- **Frontend:** PurchaseBillEntryView, PartyLedgerManagementView, AppContext.
- **Backend:** POST purchases, POST supplier payments, supplier ledger report, cancellation preview/confirm, refund settlements.
- **Tables:** Supplier, Purchase, PurchaseItem, Product, InventoryBatch, StockMovement, SupplierPayment, SupplierCredit and application/reversal records, PurchaseCancellation, payment reversals/decisions/reallocations, SupplierRefund/allocations/settlements.
- **FK edges:** purchase→supplier/branch; item→purchase/product; batch→item/product; payment→supplier/optional purchase; cancellation→purchase; reallocation→original payment/source purchase/target purchase/cancellation; refund→cancellation and payment settlement lines.
- **Flow:** create purchase+initial payment atomically; later payments allocate to eligible posted bills in deterministic order; cancellation preview computes plan/token; confirm revalidates in transaction and records ledger-only cancellation/reallocations/refund.
- **Effects:** purchase creates stock; current cancellation changes supplier obligation/payment allocations but leaves inventory/sales/cost/P&L intact.
- **Split:** purchase intake, supplier payment allocation, supplier ledger projection, cancellation planning/confirmation, refund settlement.

### Reports, dashboard and exports

- **Title/scope:** Read-only aggregation for summaries, filters and downloads.
- **Actors:** Employee; Admin for database export.
- **Frontend:** ReportsProfitView, DashboardView, DailySalesManagementView, admin export UI.
- **Backend:** `/reports/*`, `/dashboard/summary`, `/export/database`.
- **Tables:** Reports read underlying Sale/SaleItem/CustomerPayment/returns/cancellations, Purchase/payment/credit/refunds, Expense, Customer/Supplier, Product/InventoryBatch/movements. Exact selected relations vary by endpoint.
- **FK edges:** draw actual child-to-parent links only; report aggregate arrows are query dependencies, not ERD FKs.
- **Writes:** no report/dashboard data writes; export creates temporary workbook/file, not a business transaction.
- **Effects:** event-date vs source-date distinctions; net values calculated at request time. The export model registry is not all-schema-complete.
- **Split:** daily/settled sales, P&L, purchase event accounting, supplier ledger, customer/supplier balances, dashboard and admin data export.

### Coupons and expenses

- **Coupons title/scope:** Maintain standalone coupon values and sale-based coupon/tender history.
- **Tables:** Coupon; sale-based FK to Sale; COUPON tender is CustomerPayment method and may carry code in notes. Coupon code in notes is not FK.
- **Effects:** coupon is noncash allocation; never classify it as received cash.
- **Expenses title/scope:** Create/update and report business expenses.
- **Tables:** Expense→Branch.
- **Flow:** validated POST/PATCH to expense service; reports/dashboard read by expense date. No inventory or payment ledger changes beyond optional payment method field.

## 4. Suggested ERD grouping

To keep the ERD readable, split into these bounded diagrams and show a small “external referenced entity” node when an FK crosses a diagram boundary:

1. Catalog/inventory: Branch, Brand, Unit, Product, InventoryBatch, StockMovement, ProductUpdateOperation.
2. Sales/tenders: Sale, SaleItem, Customer, CustomerPayment, Coupon, CustomerCreditBill, CustomerCreditBillPayment, StoreCreditTransaction.
3. Returns/cancellation: SalesReturn, SalesReturnItem, SalesReturnSettlement, SaleCancellation, SalePaymentCorrection, SaleRefund; connect to original SaleItem, Sale and CustomerPayment.
4. Supplier/purchases: Supplier, Purchase, PurchaseItem, InventoryBatch, SupplierPayment, SupplierCredit/Application/Reversal/Reconciliation.
5. Purchase cancellation/accounting: PurchaseCancellation, payment reversal/transfer/reallocation rows, SupplierRefund/Settlement rows; include Purchase/SupplierPayment/SupplierCredit as boundary nodes.
6. Identity/operations: Branch, User, RefreshSession, Expense, invoice counter.

Avoid including reports as ERD entities. Use separate DFD process/data-store symbols for report consumers.

