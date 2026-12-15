# Spec 10 - Purchase Orders (Supplier & Subcontractor POs)

Status: DONE
Depends on: 01-foundation, 04-invoicing-and-payments, 08-multi-company-and-project-assignment

## 1. Requirements

### User stories

- As OWNER, OFFICE, or PROJECT_MANAGER, I can create, edit, and issue Purchase Orders (`PurchaseOrder`) to suppliers or subcontractors under a company and optional project, with itemized quantities, units, unit prices, and tax rate from settings.
- As OWNER, OFFICE, or PROJECT_MANAGER, I can download a formal Purchase Order PDF with the company's letterhead, vendor details, delivery instructions, and itemized totals.
- As OWNER or OFFICE, I can convert an issued Purchase Order into an Expense (`POST /api/v1/purchase-orders/:id/convert-to-expense`) when the supplier invoice/bill arrives, automatically linking them and marking the PO `FULFILLED`.
- As SITE_STAFF, I cannot view or access Purchase Orders or their financial details.

### Acceptance criteria

- AC1: Every Purchase Order is assigned a sequential Style A document number via `SequenceService.next('PO', tx, year, company.code)` inside a transaction (`{CO}-PO-26-0001`, or `PO-26-0001` when `company.code` is not set).
- AC2: Server recalculates all line amounts (`roundMoney(quantity * unitPrice)`), `subtotal`, `taxAmount` (from `TaxRate` in settings), and `total` using `decimal.js`. Client-submitted totals are ignored.
- AC3: Status lifecycle is `DRAFT` → `ISSUED` → `FULFILLED` (or `CANCELLED`). Only `DRAFT` POs can be edited or deleted; `ISSUED` POs (not yet converted to an Expense) can be reverted back to `DRAFT` (`POST /api/v1/purchase-orders/:id/revert-to-draft`, logged in `AuditLog`) to amend details before re-issuing, or cancelled, or converted to an Expense.
- AC4: `POST /api/v1/purchase-orders/:id/convert-to-expense` creates an `Expense` from an `ISSUED` PO, sets `billReference = po.number`, links `expenseId` on the PO, and transitions the PO to `FULFILLED`.
- AC5: `GET /api/v1/purchase-orders/:id/pdf` returns a downloadable PDF using the PO's company profile.
- AC6: `SITE_STAFF` is blocked (`403 Forbidden`) from all `/purchase-orders` routes.

## 2. Design

### Tables

`PurchaseOrder`:
- `id` (UUID v7)
- `number` (String, unique, e.g. `CB-PO-26-0001`)
- `companyId` (UUID -> `Company`)
- `projectId` (UUID, nullable -> `Project`)
- `category` (`ExpenseCategory`, default `MATERIALS`)
- `status` (`DRAFT` | `ISSUED` | `FULFILLED` | `CANCELLED`)
- `orderDate` (Date)
- `expectedDeliveryDate` (Date, nullable)
- `vendorName` (String)
- `vendorContact` (String, nullable)
- `vendorAddress` (String, nullable)
- `deliveryAddress` (String, nullable)
- `subtotal` (`Decimal(14, 2)`)
- `taxRateId` (UUID, nullable -> `TaxRate`)
- `taxPercent` (`Decimal(5, 2)`)
- `taxAmount` (`Decimal(14, 2)`)
- `total` (`Decimal(14, 2)`)
- `notes` (String, nullable)
- `expenseId` (UUID, nullable -> `Expense`)
- `createdById` (UUID -> `User`)
- `createdAt`, `updatedAt`

`PurchaseOrderItem`:
- `id` (UUID v7)
- `purchaseOrderId` (UUID -> `PurchaseOrder`, cascade delete)
- `sortOrder` (Int)
- `description` (String)
- `unit` (String, nullable)
- `quantity` (`Decimal(14, 3)`)
- `unitPrice` (`Decimal(14, 2)`)
- `amount` (`Decimal(14, 2)`)

### API

| Method | Route | Roles |
|---|---|---|
| GET | `/api/v1/purchase-orders` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/purchase-orders` | OWNER, OFFICE, PROJECT_MANAGER |
| GET | `/api/v1/purchase-orders/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/purchase-orders/:id` | OWNER, OFFICE, PROJECT_MANAGER (DRAFT only) |
| DELETE | `/api/v1/purchase-orders/:id` | OWNER, OFFICE, PROJECT_MANAGER (DRAFT only) |
| POST | `/api/v1/purchase-orders/:id/issue` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/purchase-orders/:id/revert-to-draft` | OWNER, OFFICE, PROJECT_MANAGER (ISSUED & unconverted only) |
| POST | `/api/v1/purchase-orders/:id/cancel` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/purchase-orders/:id/convert-to-expense` | OWNER, OFFICE |
| GET | `/api/v1/purchase-orders/:id/pdf` | OWNER, OFFICE, PROJECT_MANAGER |

### Screens

- **Purchase Orders Page (`/purchase-orders`)**: Listed in sidebar under **Billing & Costs** above **Expenses & Purchases** (hidden for `SITE_STAFF`), filtered by Active Company & Active Project, with create/edit form (dynamic line items, tax rate selector, server-computed totals), detail view, Issue / Cancel / Convert to Expense / Download PDF actions.
- **Project Detail Page (`/projects/:id`)**: Shows Purchase Orders for the project in a dedicated section/tab alongside Invoices & Expenses.

## 3. Tasks

- [x] T01 Add `PurchaseOrderStatus`, `formatPurchaseOrderNumber`, and Zod schemas to `@construction/shared`
- [x] T02 Add `PurchaseOrder` & `PurchaseOrderItem` to `schema.prisma`, `migration.sql`, and `InMemoryDatabase`
- [x] T03 Implement `PurchaseOrdersService`, `PurchaseOrdersController`, `PurchaseOrdersModule`, and PO PDF template in `PdfService`
- [x] T04 Build Web `PurchaseOrdersPage`, add sidebar link under **Billing & Costs** in `Layout.tsx`, route in `App.tsx`, and project view in `ProjectDetailPage.tsx`
- [x] T05 Validate Prisma, typecheck all packages/apps, and verify PO creation, issue, PDF, and convert-to-expense end-to-end
