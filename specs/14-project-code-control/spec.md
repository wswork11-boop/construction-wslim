# Spec 14 - Project Code Control

Status: IN PROGRESS
Depends on: `specs/01-foundation`, `specs/02-quotations`, `specs/08-multi-company-and-project-assignment`

## 1. Requirements

### User stories

- As OFFICE or OWNER, when I create a project without specifying a code, the system automatically generates a sequential code in `{COMP}-P{YY}-{NNN}` format (or `P{YY}-{NNN}` if the company has no code), so project codes stay consistent and collision-free.
- As OWNER, I can optionally override the project code at creation (for legacy or migrated jobs) or rename a `DRAFT` project's code before any documents are linked to it.
- As OWNER or OFFICE, once a project is no longer `DRAFT` or has any linked document, its project code is permanently locked so downstream PDFs, site reports, POs, invoices, and accounting exports never go out of sync.

### Acceptance criteria

- AC1: `POST /projects` without `code` auto-generates `{COMP}-P{YY}-{NNN}` via `SequenceService` inside a database transaction (falling back to `P{YY}-{NNN}` when the company has no `code`).
- AC2: `POST /projects` with a custom `code` is allowed only for `OWNER`; non-`OWNER` roles (e.g. `OFFICE`) receive `403 PROJECT_CODE_OVERRIDE_FORBIDDEN`.
- AC3: Custom project codes are trimmed, uppercased, and validated to 3–30 characters matching `^[A-Z0-9]+(?:-[A-Z0-9]+)*$`. Duplicate codes return `409 PROJECT_CODE_TAKEN`.
- AC4: `PATCH /projects/:id` changing `code` is allowed only when the caller is `OWNER`, `project.status === 'DRAFT'`, and the project has zero linked documents (quotations, contract items, variation orders, invoices, daily/progress/inspection/dilapidation reports, expenses, purchase orders, EOTs, snags, drawings, RFIs, site instructions). Otherwise:
  - Non-`OWNER` receives `403 PROJECT_CODE_EDIT_FORBIDDEN`.
  - Non-`DRAFT` or project with linked documents receives `409 PROJECT_CODE_LOCKED`.
- AC5: `POST /quotations/:id/accept` with `createProject: true` (and no `projectCode` override) auto-generates `{COMP}-P{YY}-{NNN}` via `SequenceService` inside the transaction. Passing `projectCode` requires `OWNER`.
- AC6: `GET /projects/:id` includes `codeLocked: boolean` so the UI accurately reflects whether the code can still be edited.
- AC7: Every project code creation or rename is recorded in `AuditLog`.

## 2. Design

### Tables

No schema migration required. Uses existing `Project.code` (unique) and `DocumentSequence` (`docType = 'P'` scoped by company code and year).

### API

| Method | Route | Roles | Change |
|---|---|---|---|
| POST | `/projects` | OWNER, OFFICE | `code` optional; auto-generated via `SequenceService` when omitted; custom `code` restricted to `OWNER` |
| GET | `/projects/:id` | member / OFFICE+ | Adds `codeLocked: boolean` |
| PATCH | `/projects/:id` | OWNER, OFFICE | Changing `code` requires `OWNER`, `DRAFT` status, and 0 linked documents |
| POST | `/quotations/:id/accept` | OWNER, OFFICE | Auto-generates `{COMP}-P{YY}-{NNN}` via `SequenceService` when creating a project; custom `projectCode` restricted to `OWNER` |

### Key components

- `packages/shared/src/doc-links.ts`: `formatProjectCode(rawSeqNumber, companyCode)` and `PROJECT_CODE_REGEX`
- `packages/shared/src/schemas.ts`: `ProjectCodeSchema`, optional `code` on `ProjectCreateSchema`, validated `code` on `ProjectUpdateSchema` and `QuotationAcceptRequestSchema`
- `apps/api/src/projects/projects.service.ts`: `generateNextProjectCode(tx, companyCode)`, `hasLinkedDocuments(tx, projectId)`, role & lock enforcement
- `apps/api/src/quotations/quotations.service.ts`: `SequenceService` project code generation on `accept`

### Screens

- `ProjectsPage.tsx`: auto-generated code display for `OFFICE`; optional custom override input for `OWNER`
- `ProjectDetailPage.tsx`: shows lock badge when locked; inline `Edit code` control for `OWNER` while unlocked

## 3. Tasks

- [ ] T01 Add `formatProjectCode`, `PROJECT_CODE_REGEX`, and updated Zod schemas in `packages/shared`
- [ ] T02 Implement transaction-safe `{COMP}-P{YY}-{NNN}` auto-generation, `OWNER`-only override, and lock rules in `ProjectsService` and `QuotationsService`
- [ ] T03 Update `ProjectsPage` and `ProjectDetailPage` in `apps/web`
- [ ] T04 Add/update unit tests and e2e tests covering AC1–AC7
