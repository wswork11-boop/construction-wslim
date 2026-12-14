# Spec 12 - Work Programme (Milestones & EOT) and Defect / Snag Tracker

Status: DONE
Depends on: 01-foundation, 03-daily-reports, 08-multi-company-and-project-assignment

## 1. Requirements

### User stories

- As OWNER, OFFICE, or PROJECT_MANAGER, I can define a **Work Programme** of construction milestones/phases (e.g. Site Clearance, Piling, Substructure, Superstructure, M&E, Finishing, Handover) with planned start/end dates, actual start/end dates, weightage %, and progress %, so I can track whether the project is ahead or behind schedule.
- As OWNER, OFFICE, or PROJECT_MANAGER, I can log **Extension of Time (EOT)** applications (reason, requested days, approved days, revised completion date, status) so schedule delays (e.g. heavy rain, client variations) are formally tracked.
- As OWNER, OFFICE, PROJECT_MANAGER, or SITE_STAFF, I can log **Defects / Snags / NCRs** on a project with location, trade/category, priority, assignee (internal user or vendor/subcontractor name), due date, and before/after photos, and close them once rectified.
- As SITE_STAFF, I can view the project's Milestones (dates & % only — zero financial values) and create/update/resolve Snags for my assigned projects.

### Acceptance criteria

- AC1: Every `ProjectMilestone` belongs to a `Project` with `sortOrder`, `name`, `plannedStart`, `plannedEnd`, `actualStart`, `actualEnd`, `weightPercent` (`Decimal(5, 2)`), `progressPercent` (`Decimal(5, 2)`), and `status` (`NOT_STARTED` | `IN_PROGRESS` | `DELAYED` | `COMPLETED`).
- AC2: `GET /api/v1/projects/:id/programme` returns ordered milestones, EOT records, overall weighted `actualProgressPercent` (computed via `decimal.js`), `plannedProgressPercent` (time-elapsed weighted calculation as of today), `scheduleVariancePercent` (`actual - planned`), `totalApprovedEotDays`, and `revisedCompletionDate` (`project.endDate + totalApprovedEotDays`).
- AC3: Every `ProjectEot` has a Style A sequential number `{CO}-EOT-{ProjectCode}-{Seq}` (or `EOT-{ProjectCode}-{Seq}` when `company.code` is empty), `reason`, `requestedDays`, `approvedDays`, `status` (`DRAFT` | `SUBMITTED` | `APPROVED` | `REJECTED`), and `submittedDate` / `approvedDate`. Only `OWNER`, `OFFICE`, and `PROJECT_MANAGER` can create/manage EOTs.
- AC4: Every `ProjectSnag` has a Style A sequential number `{CO}-SNG-{ProjectCode}-{Seq}` (or `SNG-{ProjectCode}-{Seq}`), `title`, `location`, `trade`, `priority` (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`), `status` (`OPEN` | `IN_PROGRESS` | `RECTIFIED` | `CLOSED`), `assignedToUserId` (nullable), `assignedSubcontractor` (nullable), `dueDate` (nullable), `beforePhotoFileId` (nullable), `afterPhotoFileId` (nullable), `reportedById`, and `closedAt`.
- AC5: Uploaded `beforePhotoFileId` and `afterPhotoFileId` are verified and marked `READY` via `FilesService` (`SNAG_PHOTO`).
- AC6: `SITE_STAFF` can list/view milestones and create/update/rectify snags only on projects they are assigned to (`403 NOT_PROJECT_MEMBER` otherwise), and can close snags only if `OWNER`, `OFFICE`, or `PROJECT_MANAGER`. No pricing or financial fields are ever returned by any endpoint in this spec.

## 2. Design

### Tables

`ProjectMilestone`:
- `id` (UUID v7)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `sortOrder` (Int, default `0`)
- `name` (String)
- `plannedStart` (Date)
- `plannedEnd` (Date)
- `actualStart` (Date, nullable)
- `actualEnd` (Date, nullable)
- `weightPercent` (`Decimal(5, 2)`, default `0`)
- `progressPercent` (`Decimal(5, 2)`, default `0`)
- `status` (`MilestoneStatus`: `NOT_STARTED` | `IN_PROGRESS` | `DELAYED` | `COMPLETED`, default `NOT_STARTED`)
- `notes` (String, nullable)
- `createdAt`, `updatedAt`

`ProjectEot`:
- `id` (UUID v7)
- `number` (String, unique)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `title` (String)
- `reason` (String)
- `requestedDays` (Int)
- `approvedDays` (Int, default `0`)
- `status` (`EotStatus`: `DRAFT` | `SUBMITTED` | `APPROVED` | `REJECTED`, default `DRAFT`)
- `submittedDate` (Date, nullable)
- `approvedDate` (Date, nullable)
- `createdById` (UUID -> `User`)
- `createdAt`, `updatedAt`

`ProjectSnag`:
- `id` (UUID v7)
- `number` (String, unique)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `title` (String)
- `description` (String, nullable)
- `location` (String)
- `trade` (String, nullable, e.g. `Architectural`, `M&E`, `Structural`, `Plumbing`)
- `priority` (`SnagPriority`: `LOW` | `MEDIUM` | `HIGH` | `CRITICAL`, default `MEDIUM`)
- `status` (`SnagStatus`: `OPEN` | `IN_PROGRESS` | `RECTIFIED` | `CLOSED`, default `OPEN`)
- `assignedToUserId` (UUID, nullable -> `User`)
- `assignedSubcontractor` (String, nullable)
- `dueDate` (Date, nullable)
- `beforePhotoFileId` (UUID, nullable -> `File`)
- `afterPhotoFileId` (UUID, nullable -> `File`)
- `rectificationNotes` (String, nullable)
- `reportedById` (UUID -> `User`)
- `closedById` (UUID, nullable -> `User`)
- `closedAt` (DateTime, nullable)
- `createdAt`, `updatedAt`

### API

| Method | Route | Roles |
|---|---|---|
| GET | `/api/v1/projects/:id/programme` | Project members / OWNER / OFFICE |
| POST | `/api/v1/projects/:id/milestones` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/milestones/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| DELETE | `/api/v1/milestones/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/projects/:id/eots` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/eots/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| GET | `/api/v1/projects/:id/snags` | Project members / OWNER / OFFICE |
| POST | `/api/v1/projects/:id/snags` | Project members / OWNER / OFFICE |
| PUT | `/api/v1/snags/:id` | Project members / OWNER / OFFICE |
| POST | `/api/v1/snags/:id/close` | OWNER, OFFICE, PROJECT_MANAGER |

### Key components

- `ProgrammeModule` (`ProgrammeService`, `ProgrammeController`) in `apps/api/src/programme/` handling milestones, schedule variance math (`decimal.js`), EOTs, and Snags/Defects.
- `formatEotNumber(projectCode, seqNo, companyCode?)` and `formatSnagNumber(projectCode, seqNo, companyCode?)` in `@construction/shared`.
- `FilesService` support for `SNAG_PHOTO` upload purpose.

### Screens

- **Project Detail Page (`/projects/:id`) — Programme Tab**:
  - Top schedule summary bar: Planned % vs Actual %, Schedule Variance (`+X% Ahead` / `-X% Behind`), Original End Date, Approved EOT Days, Revised End Date.
  - Visual timeline bar per milestone (planned bar vs actual progress fill) + inline add/edit/delete milestone form.
  - EOT log table + "+ Log EOT" form.
- **Project Detail Page (`/projects/:id`) — Snags / Defects Tab** (visible to all project members including `SITE_STAFF`):
  - Filter by status (`OPEN`, `IN_PROGRESS`, `RECTIFIED`, `CLOSED`) and priority.
  - "+ Log Snag" form with location, trade, priority, assignee, due date, and Before Photo upload.
  - Snag detail drawer/card allowing After Photo upload, rectification notes, and **Close Snag** button (for PM/Office/Owner).

## 3. Tasks

- [x] T01 Add `MilestoneStatus`, `EotStatus`, `SnagPriority`, `SnagStatus`, `formatEotNumber`, `formatSnagNumber`, and Zod schemas to `@construction/shared`
- [x] T02 Add `ProjectMilestone`, `ProjectEot`, and `ProjectSnag` to `schema.prisma`, `migration.sql`, and `InMemoryDatabase`
- [x] T03 Implement `ProgrammeModule` (`ProgrammeService`, `ProgrammeController`) and register `SNAG_PHOTO` in `FilesService`
- [x] T04 Build **Programme (Milestones & EOT)** and **Snags / Defects** tabs inside `ProjectDetailPage.tsx` (and show Open Snags + Schedule % KPIs on the Project Overview tab)
- [x] T05 Validate Prisma, typecheck all packages/apps, and run integration tests verifying schedule variance math, EOT revised date, snag lifecycle, and `SITE_STAFF` project-member isolation
