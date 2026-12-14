# Spec 11 - Vendors, Subcontractors, Project Cost Control & PO Approval

Status: DONE
Depends on: 01-foundation, 04-invoicing, 07-expenses, 08-multi-company-and-project-assignment, 10-purchase-orders

## 1. Requirements

### User stories

- As OWNER or OFFICE, I can maintain a master directory of **Vendors & Subcontractors** (with type, registration/TIN, contact, payment terms, bank details, and active status) so POs and Expenses link to consistent records instead of free-text names.
- As OWNER, OFFICE, or PROJECT_MANAGER, I can set a **Project Budget** broken down by cost category (`ExpenseCategory`) and view a live **Cost Control Summary** comparing `Contract Sum (incl. Approved VOs)` vs `Budget` vs `Committed (Issued POs)` vs `Actual (Expenses)` vs `Projected Margin`.
- As PROJECT_MANAGER, I can submit a Purchase Order for approval when it exceeds a configurable company approval threshold (`Company.poApprovalThreshold`), and as OWNER or OFFICE I can approve or reject it before it is issued.
- As SITE_STAFF, I can never view Vendors' pricing, Project Budgets, Cost Control figures, or PO approvals (`403 Forbidden`).

### Acceptance criteria

- AC1: `Vendor` CRUD endpoints (`/api/v1/vendors`) allow `OWNER` and `OFFICE` to create, edit, deactivate, and search vendors (`SUPPLIER` | `SUBCONTRACTOR`), and `PROJECT_MANAGER` to read active vendors for PO/Expense selection. `SITE_STAFF` receives `403`.
- AC2: `PurchaseOrder` and `Expense` support an optional `vendorId` foreign key referencing `Vendor`. When `vendorId` is provided on create/update, the server auto-populates `vendorName` (and `vendorContact`/`vendorAddress` on PO if omitted) from the `Vendor` record while preserving backwards compatibility with free-text `vendorName`.
- AC3: `Company` gains `poApprovalThreshold` (`Decimal(14, 2)`, nullable — `null` means no approval gate). When a `PROJECT_MANAGER` calls `POST /api/v1/purchase-orders/:id/issue` and `po.total > company.poApprovalThreshold`, the PO transitions to `PENDING_APPROVAL` instead of `ISSUED` (or the PM calls `POST /api/v1/purchase-orders/:id/submit-approval`). Only `OWNER` or `OFFICE` can call `POST /api/v1/purchase-orders/:id/approve` (→ `ISSUED`) or `POST /api/v1/purchase-orders/:id/reject` (→ `DRAFT` with `rejectionReason`).
- AC4: `ProjectBudgetLine` stores budgeted amounts per `(projectId, category)`. `PUT /api/v1/projects/:id/budget` replaces budget lines (`OWNER`, `OFFICE`, `PROJECT_MANAGER`) using `decimal.js`.
- AC5: `GET /api/v1/projects/:id/cost-control` returns server-calculated `decimal.js` totals (as strings) per category and overall:
  - `contractSum` (base contract + approved VOs)
  - `budgetTotal` (sum of `ProjectBudgetLine.budgetAmount`)
  - `committedTotal` (sum of `PurchaseOrder.total` where status is `ISSUED` — excluding `FULFILLED` POs already converted to Expenses so costs are never double-counted)
  - `actualTotal` (sum of `Expense.total` where status != `VOID`)
  - `totalCostExposure` (`committedTotal + actualTotal`)
  - `budgetVariance` (`budgetTotal - totalCostExposure`)
  - `projectedProfit` (`contractSum - totalCostExposure`) and `projectedMarginPercent`
- AC6: All money fields use `Decimal(14, 2)` in PostgreSQL, `decimal.js` in code, and strings in JSON. All mutations are recorded in `AuditLog`.

## 2. Design

### Tables

`Vendor`:
- `id` (UUID v7)
- `code` (String, nullable, e.g. `V001` or `HW01`)
- `name` (String)
- `type` (`VendorType`: `SUPPLIER` | `SUBCONTRACTOR`, default `SUPPLIER`)
- `registrationNo` (String, nullable)
- `tin` (String, nullable)
- `sstNo` (String, nullable)
- `contactPerson` (String, nullable)
- `phone` (String, nullable)
- `email` (String, nullable)
- `address` (String, nullable)
- `bankDetails` (String, nullable)
- `defaultPaymentTermDays` (Int, default `30`)
- `isActive` (Boolean, default `true`)
- `createdAt`, `updatedAt`

`ProjectBudgetLine`:
- `id` (UUID v7)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `category` (`ExpenseCategory`)
- `budgetAmount` (`Decimal(14, 2)`, default `0`)
- `notes` (String, nullable)
- `createdAt`, `updatedAt`
- `@@unique([projectId, category])`

Alter existing tables:
- `Company`: add `poApprovalThreshold Decimal? @db.Decimal(14, 2)`
- `PurchaseOrderStatus` enum: add `PENDING_APPROVAL`
- `PurchaseOrder`: add `vendorId String? @db.Uuid` (-> `Vendor`), `approvedById String? @db.Uuid` (-> `User`), `approvedAt DateTime?`, `rejectionReason String?`
- `Expense`: add `vendorId String? @db.Uuid` (-> `Vendor`)

### API

| Method | Route | Roles |
|---|---|---|
| GET | `/api/v1/vendors` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/vendors` | OWNER, OFFICE |
| GET | `/api/v1/vendors/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/vendors/:id` | OWNER, OFFICE |
| DELETE | `/api/v1/vendors/:id` | OWNER, OFFICE (soft-deactivate `isActive = false`) |
| POST | `/api/v1/purchase-orders/:id/submit-approval` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/purchase-orders/:id/approve` | OWNER, OFFICE |
| POST | `/api/v1/purchase-orders/:id/reject` | OWNER, OFFICE |
| GET | `/api/v1/projects/:id/budget` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/projects/:id/budget` | OWNER, OFFICE, PROJECT_MANAGER |
| GET | `/api/v1/projects/:id/cost-control` | OWNER, OFFICE, PROJECT_MANAGER |

### Key components

- `VendorsModule` (`VendorsService`, `VendorsController`) in `apps/api/src/vendors/`
- `CostControlService` (or extension on `ReportsService` / `ProjectsService`) computing category-level and project-level Budget vs Committed vs Actual using `decimal.js` without double-counting fulfilled POs.
- Approval gate check in `PurchaseOrdersService.issue()` + `submitForApproval()`, `approve()`, `reject()`.

### Screens

- **Vendors & Subcontractors Page (`/vendors`)**: Under **Setup** in `Layout.tsx` (visible to `OWNER`, `OFFICE`; hidden from `SITE_STAFF`). Searchable table + create/edit modal/form showing total PO & Expense spend per vendor.
- **Company Settings (`/settings`)**: Add `PO Approval Threshold (MYR)` input field.
- **Purchase Orders Page (`/purchase-orders`)**: Add Vendor dropdown selector (with option to type custom vendor), `PENDING_APPROVAL` status pill, and `Approve` / `Reject` buttons for `OWNER` / `OFFICE`.
- **Expenses Page (`/expenses`)**: Add Vendor dropdown selector.
- **Project Detail Page (`/projects/:id`)**: Add **Cost Control** tab (hidden from `SITE_STAFF`) showing Budget editor per category + live table of `Category | Budget | Committed (Open POs) | Actual (Expenses) | Variance` and top KPI cards (`Contract Sum`, `Total Cost Exposure`, `Projected Profit & Margin %`).

## 3. Tasks

- [x] T01 Add `VendorType`, `PENDING_APPROVAL` to `PurchaseOrderStatus`, and Zod schemas (`VendorInputSchema`, `ProjectBudgetInputSchema`, `PoRejectSchema`) to `@construction/shared`
- [x] T02 Update `schema.prisma`, `migration.sql`, and `InMemoryDatabase` with `Vendor`, `ProjectBudgetLine`, `Company.poApprovalThreshold`, `PurchaseOrder` approval/vendor fields, and `Expense.vendorId`
- [x] T03 Implement `VendorsModule` (CRUD + spend summary) and wire `vendorId` resolution into `PurchaseOrdersService` and `ExpensesService`
- [x] T04 Implement PO Approval workflow (`PENDING_APPROVAL`, `submit-approval`, `approve`, `reject`) in `PurchaseOrdersService` & `PurchaseOrdersController` and `poApprovalThreshold` in `CompanyService`
- [x] T05 Implement `GET/PUT /projects/:id/budget` and `GET /projects/:id/cost-control` using `decimal.js`
- [x] T06 Build Web `VendorsPage`, update `Layout.tsx` & `App.tsx`, update `PurchaseOrdersPage`, `ExpensesPage`, `CompanySettingsPage`, and add **Cost Control** tab to `ProjectDetailPage`
- [x] T07 Validate Prisma, typecheck all packages/apps, and run integration tests verifying vendor linkage, PO approval threshold, and cost control math (no double-counting)
