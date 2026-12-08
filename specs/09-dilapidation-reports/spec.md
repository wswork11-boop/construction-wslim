# Spec 09 - Dilapidation Reports

Status: DONE
Depends on: 01-foundation, 03-daily-reports, 08-multi-company-and-project-assignment

## 1. Requirements

### User stories

- As OWNER, OFFICE, PROJECT_MANAGER, or SITE_STAFF, I can create a Dilapidation Report under an assigned project (or standalone dilapidation project), recording the property/adjacent unit details, survey date, and a room-by-room / element-by-element defect log with severity and photos stored in S3/R2.
- As OWNER, OFFICE, or PROJECT_MANAGER, I can finalize a Dilapidation Report and download/export its PDF with the project's company letterhead, property/owner details, condition table, and signature block.
- As SITE_STAFF, I can create and view dilapidation reports for my assigned projects without seeing any financial or pricing data.

### Acceptance criteria

- AC1: Every Dilapidation Report is linked to a `Project` and assigned a Style A sequential number `{CO}-DIL-{CLIENT}-{ProjectCode}-{Seq}{Rev}` (e.g. `CB-DIL-ACM-P26014-001`, or `DIL-P26014-001` when company/client codes are absent) via `formatDilapidationReportNumber`, with optional A/B/C... revision suffixes (`...001A`, `...001B`) via `POST /api/v1/dilapidation-reports/:id/revise`.
- AC2: Each Dilapidation Report has `surveyDate`, `title`, `propertyAddress`, `ownerName`, `ownerContact`, `summary`, `status` (`DRAFT` | `FINAL`), and an ordered list of `DilapidationItem` rows (`location`, `element`, `condition`, `description`, optional `photoFileId`).
- AC3: Uploaded item photos are verified and marked `READY` via `FilesService` and stored in S3/R2 (`DAILY_REPORT_PHOTO` / `DILAPIDATION_PHOTO`).
- AC4: `PROJECT_MANAGER` and `SITE_STAFF` can only list, view, or create dilapidation reports for projects they are assigned to (`403 NOT_PROJECT_MEMBER` otherwise). `OFFICE` users only see projects in their assigned companies.
- AC5: `GET /api/v1/dilapidation-reports/:id/pdf` generates a Dilapidation Report PDF using the project's company profile (or primary company) and returns a downloadable PDF.

## 2. Design

### Tables

`DilapidationReport`:
- `id` (UUID v7)
- `number` (String, unique, e.g. `DIL-P26014-001`)
- `projectId` (UUID -> `Project`)
- `surveyDate` (Date)
- `title` (String)
- `propertyAddress` (String, nullable)
- `ownerName` (String, nullable)
- `ownerContact` (String, nullable)
- `summary` (String, nullable)
- `status` (`DRAFT` | `FINAL`, default `DRAFT`)
- `surveyorId` (UUID -> `User`)
- `createdAt`, `updatedAt`

`DilapidationItem`:
- `id` (UUID v7)
- `dilapidationReportId` (UUID -> `DilapidationReport`, cascade delete)
- `sortOrder` (Int)
- `location` (String)
- `element` (String, nullable)
- `condition` (`GOOD` | `MINOR_DEFECT` | `MODERATE_DEFECT` | `SEVERE_DEFECT`)
- `description` (String)
- `photoFileId` (UUID, nullable -> `File`)
- `createdAt`, `updatedAt`

### API

| Method | Route | Roles |
|---|---|---|
| GET | `/api/v1/dilapidation-reports` | OWNER, OFFICE, PROJECT_MANAGER, SITE_STAFF |
| GET | `/api/v1/projects/:id/dilapidation-reports` | Project members / OWNER / OFFICE |
| POST | `/api/v1/projects/:id/dilapidation-reports` | Project members / OWNER / OFFICE |
| GET | `/api/v1/dilapidation-reports/:id` | Project members / OWNER / OFFICE |
| PUT | `/api/v1/dilapidation-reports/:id` | Project members / OWNER / OFFICE (DRAFT only) |
| POST | `/api/v1/dilapidation-reports/:id/finalize` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/dilapidation-reports/:id/revise` | Project members / OWNER / OFFICE |
| GET | `/api/v1/dilapidation-reports/:id/pdf` | Project members / OWNER / OFFICE |

### Screens

- **Dilapidation Reports Page (`/dilapidation-reports`)**: Accessible from sidebar under Work, filtered by Active Company & Active Project, with "+ New Dilapidation Report" form (multi-item location/element/condition/description + photo upload per item), detail view, Finalize button, and PDF download.
- **Project Detail Page (`/projects/:id`)**: Shows Dilapidation Reports in the Reports tab with quick link to create/view.

## 3. Tasks

- [x] T01 Add `DilapidationCondition`, `DilapidationStatus`, `formatDilapidationReportNumber`, and Zod schemas to `@construction/shared`
- [x] T02 Add `DilapidationReport` & `DilapidationItem` to `schema.prisma`, `migration.sql`, and `InMemoryDatabase`
- [x] T03 Implement backend endpoints in `DailyReportsService`, `DailyReportsController`, `FilesService`, and `PdfService`
- [x] T04 Build Web `DilapidationReportsPage`, add sidebar link in `Layout.tsx`, and integrate into `ProjectDetailPage.tsx`
- [x] T05 Verify TypeScript compilation and end-to-end dilapidation report creation & PDF export
- [x] T06 Support Style A (`{CO}-DIL-{CLIENT}-{PROJECT}-{SEQ}{REV}`) numbering and A/B/C... revisions (`rootId`, `revisionNo`, `POST /dilapidation-reports/:id/revise`)
