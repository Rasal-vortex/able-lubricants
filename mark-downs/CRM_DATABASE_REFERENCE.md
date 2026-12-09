# Able Lubes CRM — Database Inventory and Relationship Reference

Source of truth inspected: Rasal backend `prisma/schema.prisma` lines 13–940, plus migrations listed in `prisma/migrations/`. Table names below are `@@map` names. All entity IDs are UUID primary keys unless specified otherwise; monetary columns are generally `Decimal(12,2)`, quantities `Decimal(12,3)`, and timestamps are application/database timestamps. Do not assume the deployed database has applied these migrations.

## 1. Enums

| Enum | Values | Use |
|---|---|---|
| `UserRole` | ADMIN, STAFF | Authorization |
| `UnitMeasurementType` | QUANTITY, WEIGHT, LIQUID | Unit quantity validation/display |
| `SaleStatus` | DRAFT, POSTED, CANCELLED | Sale lifecycle |
| `SalesReturnStatus` | NONE, PARTIALLY_RETURNED, FULLY_RETURNED | Sale's return state |
| `PaymentStatus` | UNPAID, PARTIALLY_PAID, PAID | Sale collection state |
| `PaymentMethod` | CASH, UPI, COUPON, STORE_CREDIT | Customer payment/tender rows; credit is represented separately |
| `SalesReturnSettlementType` | BALANCE_OFFSET, REFUND, CUSTOMER_CREDIT, PENDING | Return settlement intent |
| `CustomerStoreCreditType` | CREDIT, DEBIT | Store-credit ledger direction |
| `RefundMethod` | CASH, UPI, BANK, OTHER | Refund/correction methods |
| `SalePaymentCorrectionType` | REVERSAL, ACTUAL_RECEIPT | Cancellation corrections |
| `PurchaseStatus` | DRAFT, POSTED, CANCELLED | Purchase lifecycle |
| `PurchaseCancellationMode` | LEDGER_ONLY | Current purchase cancellation mode |
| `SupplierCreditReconciliationStatus` | REFUND_PENDING, REFUND_RECEIVED | Supplier credit/refund reconciliation |
| `StockMovementType` | OPENING_STOCK, ADJUSTMENT, SALE_RETURN, PURCHASE_RECEIPT, PURCHASE_CANCEL | Movement classification; PURCHASE_CANCEL remains in enum but current ledger-only cancellation does not write it |
| `StockDirection` | IN, OUT | Movement direction |
| `InventoryBatchSource` | PURCHASE, OPENING, ADJUSTMENT | Batch provenance |
| `InventoryBatchStatus` | ACTIVE, DEPLETED, CANCELLED | Batch state |
| `SaleCostSource` | VERIFIED_BATCH, LEGACY_ESTIMATE | Cost provenance |

## 2. All Prisma models

`R ->` denotes a required FK; `O ->` denotes an optional FK. “Unique/index” lists notable `@unique`, `@@unique`, and `@@index` declarations; primary keys are listed separately. Referenced model/table names show true database FK relationships, not merely report joins.

| Prisma model → PostgreSQL table | Business purpose / key data | Foreign keys and cardinality | Unique/index highlights; status and audit notes |
|---|---|---|---|
| `Branch` → `branches` (`schema.prisma:118-132`) | Store/branch scope; `name`, `code` | Parent of Product, Sale, Purchase, Expense, CreditBill, StockMovement, CustomerPayment, SupplierPayment, StoreCreditTransaction (1:N each) | `id` UUID PK; `code` unique. Current migration creates Manjeri/MJR. |
| `User` → `users` (`:135-155`) | Admin/staff identity; email, password hash, role, active | Parent of optional creator/canceller refs on movement, sale cancellation/refund/corrections, return/settlement, purchase cancellation, supplier refund settlement/reconciliation, plus RefreshSession (1:N) | `email` unique; role default STAFF. Deactivation is `active`; no FK deletion of historic rows. |
| `RefreshSession` → `refresh_sessions` (`:158-167`) | Hashed refresh-token session and expiry | R `userId -> User` (N:1) | `tokenHash` unique; index `(userId, expiresAt)`; only schema relation with `onDelete: Cascade`. |
| `Product` → `products` (`:170-197`) | Catalog product and aggregate stock; product-level purchase/selling/MRP and `currentStock` | R `branchId -> Branch`, `brandId -> Brand`, `unitId -> Unit`; parent of sale/purchase items, movements, batches and update operations | indexes name, branch, brand, unit; `active` soft-disable. Batch pricing is distinct from product-level rates. |
| `Brand` → `brands` (`:200-208`) | Product brand catalog | Parent of Product (1:N) | `name` unique; `active` soft-disable. |
| `Unit` → `units` (`:211-222`) | Unit name/symbol, measurement type, decimal quantity support | Parent of Product (1:N) | `name` unique; active, `measurementType`; no conversion-history table. |
| `StockMovement` → `stock_movements` (`:225-247`) | Inventory movement/audit record: type, direction, quantity, stock-after, reason, notes | R Branch, Product; O InventoryBatch, User | indexes `(productId,createdAt)`, batch, creator, branch; movement history retained. |
| `Customer` → `customers` (`:250-266`) | Customer contact and active state | Parent of Sale, CustomerPayment, CreditBill and StoreCreditTransaction (1:N) | indexes name/phone; soft deactivation. |
| `Supplier` → `suppliers` (`:269-284`) | Supplier contact and active state | Parent of Purchase, SupplierPayment, SupplierCredit | indexes name/phone; soft deactivation. |
| `Sale` → `sales` (`:287-319`) | Invoice header; bill date, subtotal, discount, total, payment/return status, settledAt | R Branch; O Customer; parent of SaleItem, CustomerPayment, returns, store-credit entries; optional 1:1 Coupon, CreditBill, SaleCancellation | invoice number unique; optional idempotency key unique; indexes customer+date, status+date, settledAt, branch. Historical original invoice remains on cancellation. |
| `SaleInvoiceCounter` → `sale_invoice_counters` (`:322-326`) | Per-date invoice sequence | No FK | `dateKey` string PK (not UUID); sequence counter. |
| `Coupon` → `coupons` (`:329-340`) | Coupon code/value; optional sale-based association | O unique `saleId -> Sale` (0:1 to Sale) | code unique; index `isSaleBased`. Coupon payment notes are not an FK to coupon. |
| `SaleItem` → `sale_items` (`:343-370`) | Invoice line, quantity, line discount/total and immutable-at-sale snapshots | R Sale, Product; O InventoryBatch; parent of SalesReturnItem | indexes sale/product/batch. Snapshots include base/display unit, batch selling price, historical purchase cost, historical MRP and cost source. |
| `CustomerPayment` → `customer_payments` (`:373-394`) | Original cash/UPI/coupon/store-credit tender event; amount/method/date/notes | R Branch; O Customer, Sale; parent of refunds/corrections; optional 1:1 StoreCreditTransaction | optional idempotency key unique; indexes customer+paymentDate, sale, branch. Payment rows are historical events, not mutable balances. |
| `SaleCancellation` → `sale_cancellations` (`:397-415`) | Sale cancellation audit: reason/date, collected/actual/pending and nullable credit reversal snapshot | R unique Sale; O User; parent refunds/corrections/store-credit restoration | unique saleId; indexes cancelledAt/user. Does not replace the Sale. |
| `SalePaymentCorrection` → `sale_payment_corrections` (`:418-435`) | Actual receipt or reversal recorded during cancellation | R SaleCancellation; O original CustomerPayment, User | indexes cancellation+createdAt, original payment, creator. |
| `SaleRefund` → `sale_refunds` (`:438-454`) | Refund created for sale cancellation; method, amount, original payment | R SaleCancellation; O CustomerPayment, User | optional idempotency key unique; index cancellation+createdAt and creator. A created/pending refund is distinct from settlement completion. |
| `SalesReturn` → `sales_returns` (`:457-475`) | Return header: reason, date, total, credit applied, settlement type | R Sale; O User; parent ReturnItems/Settlements; optional 1:1 StoreCreditTransaction | idempotency key unique; indexes sale+returnedAt, user. Historical return is retained. |
| `SalesReturnItem` → `sales_return_items` (`:478-490`) | Return allocation against one original sale item: quantity, amount, cost amount | R SalesReturn and SaleItem | indexes return and saleItem. Original line ID preserves batch/cost lineage. |
| `SalesReturnSettlement` → `sales_return_settlements` (`:493-508`) | Return refund/credit/offset/pending settlement event | R SalesReturn; O User | optional idempotency key unique; indexes return+createdAt, user. |
| `CustomerStoreCreditTransaction` → `customer_store_credit_transactions` (`:511-536`) | Customer store-credit ledger credit/debit with links to source event | R Branch, Customer; O SalesReturn, Sale, CustomerPayment, SaleCancellation, self-reversal | unique optional salesReturnId/paymentId/reversalOfTransactionId; indexes customer+createdAt, sale, cancellation, branch. Balance derived by signed transaction sum. |
| `CustomerCreditBill` → `customer_credit_bills` (`:539-559`) | Manual or sale-linked customer credit obligation; amount, prior balance, due date/term | R Branch, Customer; O unique Sale | `billNumber` and optional `saleId` unique; indexes customer+billDate, branch. Sale-linked and manual bill workflows differ. |
| `CustomerCreditBillPayment` → `customer_credit_bill_payments` (`:562-573`) | Payment against a manual credit bill | R CustomerCreditBill | index bill+paymentDate. Sale-linked payments use CustomerPayment instead. |
| `Purchase` → `purchases` (`:576-604`) | Supplier invoice header, date, total/discount/status/idempotency | R Branch, Supplier; parent PurchaseItems, SupplierPayments, credit applications and both directions of payment reallocation; optional 1:1 PurchaseCancellation | `purchaseNumber` and optional idempotency key unique; supplier+date, status+date, branch indexes; POSTED/CANCELLED status. |
| `PurchaseItem` → `purchase_items` (`:607-623`) | Original supplier product/quantity/rate/line total | R Purchase, Product; optional inverse one-to-one InventoryBatch via batch.purchaseItemId | indexes purchase/product. |
| `InventoryBatch` → `inventory_batches` (`:626-648`) | Per-receipt stock layer: received/remaining quantities, purchase/selling rates, nullable MRP, source/status/default, receipt time | R Product; O unique PurchaseItem | index product+status+receivedAt. Original purchase link is optional for opening/adjustment stock. |
| `ProductUpdateOperation` → `product_update_operations` (`:651-659`) | Idempotent product update result | PK `idempotencyKey`; R Product | index product+createdAt. |
| `SupplierPayment` → `supplier_payments` (`:662-690`) | Actual supplier payment event; amount, method, date, receipt, optional purchase and group | R Branch, Supplier; O Purchase | optional idempotency key unique; indexes supplier+date, purchase, paymentGroupId, branch. `paymentGroupId` is not a FK. |
| `SupplierCredit` → `supplier_credits` (`:693-709`) | Supplier amount held as credit against actual source payment/cancellation | R Supplier, PurchaseCancellation, SupplierPayment | unique cancellation+sourcePayment; index supplier+createdAt. |
| `SupplierCreditReconciliation` → `supplier_credit_reconciliations` (`:712-727`) | Reconciles supplier credit with supplier refund | R SupplierCredit, SupplierRefund; O User | required idempotency key unique; indexes credit+createdAt, refund. |
| `SupplierCreditApplication` → `supplier_credit_applications` (`:730-742`) | Applies supplier credit to one purchase | R SupplierCredit, Purchase | indexes credit+createdAt and purchase. |
| `SupplierCreditApplicationReversal` → `supplier_credit_application_reversals` (`:745-756`) | Reverses an application during purchase cancellation | R PurchaseCancellation, SupplierCreditApplication | unique cancellation+application; index application. |
| `SupplierCreditReversal` → `supplier_credit_reversals` (`:759-771`) | Reverses credit amount on cancellation | R PurchaseCancellation, SupplierCredit | unique cancellation+credit; index credit+createdAt. |
| `PurchaseCancellation` → `purchase_cancellations` (`:774-795`) | Purchase cancellation audit and mode/reason/date | R unique Purchase; O User; parent payment reversals/decisions/reallocations, supplier credit reversals/app reversals and optional unique refund | idempotency key unique where declared; indexes cancelledAt/user. Current mode is LEDGER_ONLY. |
| `SupplierPaymentReversal` → `supplier_payment_reversals` (`:798-810`) | Cancellation-related reversal of an original payment allocation | R PurchaseCancellation, SupplierPayment | unique cancellation+originalPayment; index payment. |
| `SupplierPaymentTransferDecision` → `supplier_payment_transfer_decisions` (`:813-825`) | Records employee's decision for payment/group during cancellation | R PurchaseCancellation, SupplierPayment | unique cancellation+payment; index paymentGroupId+createdAt; group string is not an FK. |
| `SupplierPaymentReallocation` → `supplier_payment_reallocations` (`:828-850`) | Reallocates original payment amount from one purchase to another; supports lineage | R PurchaseCancellation, SupplierPayment, source Purchase, target Purchase; O predecessor self-FK | indexes target/source/original payment with createdAt and predecessor. |
| `SupplierPaymentReallocationReversal` → `supplier_payment_reallocation_reversals` (`:853-865`) | Reverses one reallocation | R PurchaseCancellation, SupplierPaymentReallocation | unique cancellation+reallocation; index reallocation. |
| `SupplierRefund` → `supplier_refunds` (`:868-878`) | Refund obligation linked to cancellation; amount and pending status | R unique PurchaseCancellation | unique cancellation; parent allocations and settlements. |
| `SupplierRefundAllocation` → `supplier_refund_allocations` (`:881-892`) | Associates refund amount to original payment | R SupplierRefund, SupplierPayment | unique refund+payment; index payment. |
| `SupplierRefundSettlement` → `supplier_refund_settlements` (`:895-907`) | Completed supplier refund settlement event | R SupplierRefund; O User | index refund+settledAt, creator. |
| `SupplierRefundSettlementLine` → `supplier_refund_settlement_lines` (`:910-922`) | Settlement amount/method against original supplier payment | R SupplierRefundSettlement, SupplierPayment | indexes settlement/payment. |
| `Expense` → `expenses` (`:925-940`) | Business expense with category/amount/date/description | R Branch | indexes expenseDate+category, branch. |

## 3. Foreign-key relationship inventory

All FK directions below are **child FK → parent PK**. Unless noted, Prisma specifies `onDelete: Restrict`; PostgreSQL update behavior follows the schema/migration. The sole declared cascade is RefreshSession → User. Relationships are nullable only where marked `?`.

### Catalog and identity

- `RefreshSession.userId -> User.id` (required; User 1:N sessions; `onDelete: Cascade`).
- `Product.branchId -> Branch.id`, `brandId -> Brand.id`, `unitId -> Unit.id` (required; each parent 1:N Product).
- `StockMovement.branchId -> Branch.id`, `productId -> Product.id` (required); `inventoryBatchId -> InventoryBatch.id`, `createdById -> User.id` (optional).
- `Customer`, `Supplier`, `Brand`, `Unit`, `Branch`, `SaleInvoiceCounter` have no outgoing FKs except as described through children.

### Sales, customer payments and returns

- `Sale.branchId -> Branch.id` required; `customerId -> Customer.id` optional.
- `Coupon.saleId -> Sale.id` optional and unique (max one sale-based Coupon per Sale).
- `SaleItem.saleId -> Sale.id`, `productId -> Product.id` required; `inventoryBatchId -> InventoryBatch.id` optional.
- `CustomerPayment.branchId -> Branch.id` required; `customerId -> Customer.id`, `saleId -> Sale.id` optional.
- `SaleCancellation.saleId -> Sale.id` required unique; `cancelledById -> User.id` optional.
- `SalePaymentCorrection.cancellationId -> SaleCancellation.id` required; `originalPaymentId -> CustomerPayment.id`, `createdById -> User.id` optional.
- `SaleRefund.cancellationId -> SaleCancellation.id` required; `originalPaymentId -> CustomerPayment.id`, `createdById -> User.id` optional.
- `SalesReturn.saleId -> Sale.id` required; `returnedById -> User.id` optional.
- `SalesReturnItem.salesReturnId -> SalesReturn.id`, `saleItemId -> SaleItem.id` required.
- `SalesReturnSettlement.salesReturnId -> SalesReturn.id` required; `createdById -> User.id` optional.
- `CustomerStoreCreditTransaction.branchId -> Branch.id`, `customerId -> Customer.id` required; `salesReturnId -> SalesReturn.id`, `saleId -> Sale.id`, `paymentId -> CustomerPayment.id`, `cancellationId -> SaleCancellation.id`, `reversalOfTransactionId -> CustomerStoreCreditTransaction.id` optional. The self-FK records reversal lineage.
- `CustomerCreditBill.branchId -> Branch.id`, `customerId -> Customer.id` required; `saleId -> Sale.id` optional/unique.
- `CustomerCreditBillPayment.creditBillId -> CustomerCreditBill.id` required.

### Purchases, inventory and supplier financial records

- `Purchase.branchId -> Branch.id`, `supplierId -> Supplier.id` required.
- `PurchaseItem.purchaseId -> Purchase.id`, `productId -> Product.id` required.
- `InventoryBatch.productId -> Product.id` required; `purchaseItemId -> PurchaseItem.id` optional/unique.
- `ProductUpdateOperation.productId -> Product.id` required.
- `SupplierPayment.branchId -> Branch.id`, `supplierId -> Supplier.id` required; `purchaseId -> Purchase.id` optional.
- `SupplierCredit.supplierId -> Supplier.id`, `cancellationId -> PurchaseCancellation.id`, `sourcePaymentId -> SupplierPayment.id` required.
- `SupplierCreditReconciliation.creditId -> SupplierCredit.id`, `refundId -> SupplierRefund.id` required; `createdById -> User.id` optional.
- `SupplierCreditApplication.creditId -> SupplierCredit.id`, `purchaseId -> Purchase.id` required.
- `SupplierCreditApplicationReversal.cancellationId -> PurchaseCancellation.id`, `applicationId -> SupplierCreditApplication.id` required.
- `SupplierCreditReversal.cancellationId -> PurchaseCancellation.id`, `creditId -> SupplierCredit.id` required.
- `PurchaseCancellation.purchaseId -> Purchase.id` required/unique; `cancelledById -> User.id` optional.
- `SupplierPaymentReversal.cancellationId -> PurchaseCancellation.id`, `originalPaymentId -> SupplierPayment.id` required.
- `SupplierPaymentTransferDecision.cancellationId -> PurchaseCancellation.id`, `originalPaymentId -> SupplierPayment.id` required.
- `SupplierPaymentReallocation.cancellationId -> PurchaseCancellation.id`, `originalPaymentId -> SupplierPayment.id`, `sourcePurchaseId -> Purchase.id`, `targetPurchaseId -> Purchase.id` required; `predecessorReallocationId -> SupplierPaymentReallocation.id` optional self-FK.
- `SupplierPaymentReallocationReversal.cancellationId -> PurchaseCancellation.id`, `reallocationId -> SupplierPaymentReallocation.id` required.
- `SupplierRefund.cancellationId -> PurchaseCancellation.id` required/unique.
- `SupplierRefundAllocation.refundId -> SupplierRefund.id`, `originalPaymentId -> SupplierPayment.id` required.
- `SupplierRefundSettlement.refundId -> SupplierRefund.id` required; `createdById -> User.id` optional.
- `SupplierRefundSettlementLine.settlementId -> SupplierRefundSettlement.id`, `originalPaymentId -> SupplierPayment.id` required.
- `Expense.branchId -> Branch.id` required.

## 4. FK relationships versus application associations

These values are not FKs in the schema and must be diagrammed as dotted/application-level associations, not ERD foreign-key edges:

- `SupplierPayment.paymentGroupId` and matching cancellation decision group IDs are grouping strings; the database does not enforce a group entity/parent.
- `Sale.invoiceNumber`, `Purchase.purchaseNumber`, `supplierInvoiceNumber`, and report invoice references are business identifiers, not cross-table FKs.
- Coupon codes carried in payment notes are not a Coupon FK. Sale-based coupon association, when present, is the actual `Coupon.saleId` FK.
- Product purchase/selling/MRP fields are not linked to a chosen default batch ID. The default flag lives on InventoryBatch; product listing prices are synchronized from that batch in service logic.
- `PurchaseItem.inventoryBatch` is represented by optional unique `InventoryBatch.purchaseItemId` (batch points to originating item), not a separate batch FK on PurchaseItem.
- Report totals, Daily Sales groupings, Party Ledger rows and Dashboard metrics are query-time aggregations and do not have database rows/FKs.
- `idempotencyKey`, `requestHash`, receipt numbers and references to frontend request groups are deduplication/audit values, not relationships unless a specific FK is listed above.

## 5. Historical preservation and delete semantics

The restrictive FKs intentionally prevent deleting referenced business entities and transaction rows. Business deactivation uses `active=false`; sale/purchase cancellation updates status and adds cancellation records; payment corrections, refund settlement, credit application reversals and stock movements are separate historical records. A return points back to original SaleItem; a refund points to cancellation/payment; purchase reallocations point to original payment/source and target purchases.

The export feature is not a substitute for a native database backup: inspect `src/modules/export/export.service.ts` registry before relying on it, because it selects particular models/fields rather than serializing every schema table.

## 6. Migration trail inspected

There are 34 migration directories. Sequence includes initial schema; idempotency changes; catalog/stock, coupon, unit and purchase-rate additions; refresh sessions/payment groups; customer credit; batch inventory and purchase batches; sale cancellation/refunds/corrections; sales returns; supplier credits/reallocations; unit measurement; and single-branch foundation. Latest is `20261206120000_single_branch_foundation`, whose SQL is transactional and adds Branch FKs/indexes to nine records tables. Relevant historical MRPs use `20261127140000_historical_sale_item_mrp_snapshot`; ledger-only purchase cancellation is introduced by `20261128120000_ledger_only_purchase_cancellation`.

Migration presence is source evidence only. Applied status, actual database constraints, row-level null values and drift were not queried.

