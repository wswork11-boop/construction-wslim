# Spec 13 - Document Control (Drawing Register, RFIs & Site Instructions)

Status: DONE
Depends on: 01-foundation, 04-invoicing, 08-multi-company-and-project-assignment

## 1. Requirements

### User stories

- As OWNER, OFFICE, or PROJECT_MANAGER, I can maintain a **Drawing Register** per project (Architectural, Structural, Civil, M&E) with formal revisions (`Rev 0`, `Rev A`, `Rev B`, ...), automatically marking prior revisions `SUPERSEDED` when a new revision is uploaded so the site team always builds from the latest "For Construction" drawing.
- As SITE_STAFF, I can view and download the latest `ACTIVE` / `FOR_CONSTRUCTION` drawings for my assigned projects (with clear warning badges on `SUPERSEDED` drawings).
- As OWNER, OFFICE, or PROJECT_MANAGER, I can raise and track **RFIs (Request for Information)** sent to consultants/clients (with due date, question, consultant response, and attachments) so design clarifications are formally logged.
- As OWNER, OFFICE, or PROJECT_MANAGER, I can log **Site Instructions (AI / CVI — Architect's Instruction / Confirmation of Verbal Instruction)** and flag whether an instruction has a **Cost Impact** or **Time Impact**, with quick links to create a Variation Order (VO) or EOT.

### Acceptance criteria

- AC1: `ProjectDrawing` tracks `drawingNumber` (e.g. `A-101`, `S-204`), `title`, `discipline` (`ARCHITECTURAL` | `STRUCTURAL` | `CIVIL` | `MEP` | `LANDSCAPE` | `OTHER`), `revisionNo` (`Int`, `0` → `Rev 0`, `1` → `Rev A`, `2` → `Rev B`, ...), `rootId` (linking revisions of the same drawing), `status` (`FOR_CONSTRUCTION` | `FOR_INFO` | `SUPERSEDED`), `issueDate`, and `fileId` (`File`, verified via `FilesService` with purpose `PROJECT_DRAWING`).
- AC2: Uploading a new revision (`POST /api/v1/drawings/:id/revise`) creates a new `ProjectDrawing` with `revisionNo = maxRev + 1` and automatically transitions all previous revisions sharing the same `rootId` to `status = SUPERSEDED`.
- AC3: Every `ProjectRfi` receives a Style A sequential number `{CO}-RFI-{ProjectCode}-{Seq}` (or `RFI-{ProjectCode}-{Seq}`), with `subject`, `question`, `raisedTo` (consultant/client name), `status` (`OPEN` | `ANSWERED` | `CLOSED`), `dueDate`, `response`, `respondedAt`, and optional `attachmentFileId`.
- AC4: Every `SiteInstruction` receives a Style A sequential number `{CO}-SI-{ProjectCode}-{Seq}` (or `SI-{ProjectCode}-{Seq}`), with `instructionType` (`AI` | `CVI` | `EI` | `CLIENT`), `referenceNo` (external consultant ref, nullable), `subject`, `description`, `issuedBy`, `issuedDate`, `hasCostImpact` (Boolean), `hasTimeImpact` (Boolean), `status` (`OPEN` | `ACTIONED` | `CLOSED`), optional `variationOrderId` (-> `VariationOrder`), and optional `attachmentFileId`.
- AC5: `SITE_STAFF` can read `ProjectDrawing`s for their assigned projects (`GET /api/v1/projects/:id/drawings`), and cannot create/revise drawings or access cost-impact/VO fields on Site Instructions. All endpoints enforce `ProjectAccessService.assertMember` for project-scoped users.

## 2. Design

### Tables

`ProjectDrawing`:
- `id` (UUID v7)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `rootId` (UUID, nullable)
- `drawingNumber` (String)
- `title` (String)
- `discipline` (`DrawingDiscipline`: `ARCHITECTURAL` | `STRUCTURAL` | `CIVIL` | `MEP` | `LANDSCAPE` | `OTHER`)
- `revisionNo` (Int, default `0`)
- `revisionLabel` (String, e.g. `Rev 0`, `Rev A`, `Rev B`)
- `status` (`DrawingStatus`: `FOR_CONSTRUCTION` | `FOR_INFO` | `SUPERSEDED`, default `FOR_CONSTRUCTION`)
- `issueDate` (Date)
- `fileId` (UUID -> `File`)
- `notes` (String, nullable)
- `uploadedById` (UUID -> `User`)
- `createdAt`, `updatedAt`

`ProjectRfi`:
- `id` (UUID v7)
- `number` (String, unique)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `subject` (String)
- `question` (String)
- `raisedTo` (String)
- `status` (`RfiStatus`: `OPEN` | `ANSWERED` | `CLOSED`, default `OPEN`)
- `dueDate` (Date, nullable)
- `response` (String, nullable)
- `respondedAt` (DateTime, nullable)
- `attachmentFileId` (UUID, nullable -> `File`)
- `createdById` (UUID -> `User`)
- `createdAt`, `updatedAt`

`SiteInstruction`:
- `id` (UUID v7)
- `number` (String, unique)
- `projectId` (UUID -> `Project`, onDelete Cascade)
- `instructionType` (`SiteInstructionType`: `AI` | `CVI` | `EI` | `CLIENT`, default `AI`)
- `referenceNo` (String, nullable)
- `subject` (String)
- `description` (String)
- `issuedBy` (String)
- `issuedDate` (Date)
- `hasCostImpact` (Boolean, default `false`)
- `hasTimeImpact` (Boolean, default `false`)
- `status` (`SiteInstructionStatus`: `OPEN` | `ACTIONED` | `CLOSED`, default `OPEN`)
- `variationOrderId` (UUID, nullable -> `VariationOrder`)
- `attachmentFileId` (UUID, nullable -> `File`)
- `createdById` (UUID -> `User`)
- `createdAt`, `updatedAt`

### API

| Method | Route | Roles |
|---|---|---|
| GET | `/api/v1/projects/:id/drawings` | Project members / OWNER / OFFICE |
| POST | `/api/v1/projects/:id/drawings` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/drawings/:id/revise` | OWNER, OFFICE, PROJECT_MANAGER |
| GET | `/api/v1/projects/:id/rfis` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/projects/:id/rfis` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/rfis/:id` | OWNER, OFFICE, PROJECT_MANAGER |
| GET | `/api/v1/projects/:id/site-instructions` | OWNER, OFFICE, PROJECT_MANAGER |
| POST | `/api/v1/projects/:id/site-instructions` | OWNER, OFFICE, PROJECT_MANAGER |
| PUT | `/api/v1/site-instructions/:id` | OWNER, OFFICE, PROJECT_MANAGER |

### Key components

- `DocumentControlModule` (`DocumentControlService`, `DocumentControlController`) in `apps/api/src/document-control/`.
- `formatDrawingRevisionLabel(revisionNo)` (`0 -> 'Rev 0'`, `1 -> 'Rev A'`, `2 -> 'Rev B'`, ...), `formatRfiNumber(projectCode, seqNo, companyCode?)`, and `formatSiteInstructionNumber(projectCode, seqNo, companyCode?)` in `@construction/shared`.
- `FilesService` support for `PROJECT_DRAWING`, `RFI_ATTACHMENT`, and `SITE_INSTRUCTION_ATTACHMENT` upload purposes.

### Screens

- **Project Detail Page (`/projects/:id`) — Documents Tab** (with 3 sub-sections: **Drawings**, **RFIs**, **Site Instructions**):
  - **Drawings** (visible to all project members including `SITE_STAFF`): Filter by discipline and toggle "Show Superseded Revisions". Each active drawing shows `Drawing No.`, `Title`, `Rev` badge, `Issue Date`, **Download** link, and **Upload Revision** button (PM/Office/Owner).
  - **RFIs** (hidden from `SITE_STAFF`): List of RFIs with overdue highlight when `status === OPEN && dueDate < today`, "+ New RFI" form, and inline "Record Response / Close" action.
  - **Site Instructions** (hidden from `SITE_STAFF`): List of AI/CVI/EI records with `Cost Impact` and `Time Impact` badges, "+ Log Instruction" form, and quick link to Variation Orders / EOT when impact is flagged.

## 3. Tasks

- [x] T01 Add `DrawingDiscipline`, `DrawingStatus`, `RfiStatus`, `SiteInstructionType`, `SiteInstructionStatus`, number/revision formatters, and Zod schemas to `@construction/shared`
- [x] T02 Add `ProjectDrawing`, `ProjectRfi`, and `SiteInstruction` to `schema.prisma`, `migration.sql`, and `InMemoryDatabase`
- [x] T03 Implement `DocumentControlModule` (`DocumentControlService`, `DocumentControlController`) with automatic `SUPERSEDED` revision transition and register upload purposes in `FilesService`
- [x] T04 Build **Documents (Drawings, RFIs, Site Instructions)** tab inside `ProjectDetailPage.tsx`
- [x] T05 Validate Prisma, typecheck all packages/apps, and run integration tests verifying drawing revision superseding, RFI lifecycle, Site Instruction numbering, and `SITE_STAFF` read-only drawing access
