import { z } from 'zod';

export const Role = {
  OWNER: 'OWNER',
  OFFICE: 'OFFICE',
  PROJECT_MANAGER: 'PROJECT_MANAGER',
  SITE_STAFF: 'SITE_STAFF',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const RoleSchema = z.enum(['OWNER', 'OFFICE', 'PROJECT_MANAGER', 'SITE_STAFF']);

export const ProjectStatus = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  ON_HOLD: 'ON_HOLD',
  COMPLETED: 'COMPLETED',
  CLOSED: 'CLOSED',
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];
export const ProjectStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CLOSED']);

export const FileStatus = {
  PENDING: 'PENDING',
  READY: 'READY',
} as const;
export type FileStatus = (typeof FileStatus)[keyof typeof FileStatus];
export const FileStatusSchema = z.enum(['PENDING', 'READY']);

export const QuotationStatus = {
  DRAFT: 'DRAFT',
  SENT: 'SENT',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  SUPERSEDED: 'SUPERSEDED',
  EXPIRED: 'EXPIRED',
} as const;
export type QuotationStatus = (typeof QuotationStatus)[keyof typeof QuotationStatus];
export const QuotationStatusSchema = z.enum([
  'DRAFT',
  'SENT',
  'ACCEPTED',
  'REJECTED',
  'SUPERSEDED',
  'EXPIRED',
]);

export const VariationStatus = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type VariationStatus = (typeof VariationStatus)[keyof typeof VariationStatus];
export const VariationStatusSchema = z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']);

export const InvoiceType = {
  SIMPLE: 'SIMPLE',
  PROGRESS_CLAIM: 'PROGRESS_CLAIM',
  RETENTION_RELEASE: 'RETENTION_RELEASE',
} as const;
export type InvoiceType = (typeof InvoiceType)[keyof typeof InvoiceType];
export const InvoiceTypeSchema = z.enum(['SIMPLE', 'PROGRESS_CLAIM', 'RETENTION_RELEASE']);

export const InvoiceStatus = {
  DRAFT: 'DRAFT',
  ISSUED: 'ISSUED',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  VOID: 'VOID',
} as const;
export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];
export const InvoiceStatusSchema = z.enum([
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'VOID',
]);

export const DailyReportStatus = {
  SUBMITTED: 'SUBMITTED',
  REVIEWED: 'REVIEWED',
} as const;
export type DailyReportStatus = (typeof DailyReportStatus)[keyof typeof DailyReportStatus];
export const DailyReportStatusSchema = z.enum(['SUBMITTED', 'REVIEWED']);

export const Weather = {
  SUNNY: 'SUNNY',
  CLOUDY: 'CLOUDY',
  RAIN: 'RAIN',
  HEAVY_RAIN: 'HEAVY_RAIN',
} as const;
export type Weather = (typeof Weather)[keyof typeof Weather];
export const WeatherSchema = z.enum(['SUNNY', 'CLOUDY', 'RAIN', 'HEAVY_RAIN']);

export const EInvoiceStatus = {
  NOT_REQUIRED: 'NOT_REQUIRED',
  PENDING: 'PENDING',
  SUBMITTED: 'SUBMITTED',
  VALID: 'VALID',
  INVALID: 'INVALID',
  CANCELLED: 'CANCELLED',
} as const;
export type EInvoiceStatus = (typeof EInvoiceStatus)[keyof typeof EInvoiceStatus];
export const EInvoiceStatusSchema = z.enum([
  'NOT_REQUIRED',
  'PENDING',
  'SUBMITTED',
  'VALID',
  'INVALID',
  'CANCELLED',
]);

export const ExpenseCategory = {
  MATERIALS: 'MATERIALS',
  SUBCONTRACTOR: 'SUBCONTRACTOR',
  TOOLS_EQUIPMENT: 'TOOLS_EQUIPMENT',
  LABOUR: 'LABOUR',
  TRANSPORT: 'TRANSPORT',
  SITE_PETTY_CASH: 'SITE_PETTY_CASH',
  OFFICE_OVERHEAD: 'OFFICE_OVERHEAD',
  OTHER: 'OTHER',
} as const;
export type ExpenseCategory = (typeof ExpenseCategory)[keyof typeof ExpenseCategory];
export const ExpenseCategorySchema = z.enum([
  'MATERIALS',
  'SUBCONTRACTOR',
  'TOOLS_EQUIPMENT',
  'LABOUR',
  'TRANSPORT',
  'SITE_PETTY_CASH',
  'OFFICE_OVERHEAD',
  'OTHER',
]);

export const ExpenseStatus = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
  REIMBURSED: 'REIMBURSED',
  VOID: 'VOID',
} as const;
export type ExpenseStatus = (typeof ExpenseStatus)[keyof typeof ExpenseStatus];
export const ExpenseStatusSchema = z.enum(['UNPAID', 'PAID', 'REIMBURSED', 'VOID']);

export const DilapidationCondition = {
  GOOD: 'GOOD',
  MINOR_DEFECT: 'MINOR_DEFECT',
  MODERATE_DEFECT: 'MODERATE_DEFECT',
  SEVERE_DEFECT: 'SEVERE_DEFECT',
} as const;
export type DilapidationCondition =
  (typeof DilapidationCondition)[keyof typeof DilapidationCondition];
export const DilapidationConditionSchema = z.enum([
  'GOOD',
  'MINOR_DEFECT',
  'MODERATE_DEFECT',
  'SEVERE_DEFECT',
]);

export const DilapidationStatus = {
  DRAFT: 'DRAFT',
  FINAL: 'FINAL',
} as const;
export type DilapidationStatus = (typeof DilapidationStatus)[keyof typeof DilapidationStatus];
export const DilapidationStatusSchema = z.enum(['DRAFT', 'FINAL']);

export const PurchaseOrderStatus = {
  DRAFT: 'DRAFT',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  ISSUED: 'ISSUED',
  FULFILLED: 'FULFILLED',
  CANCELLED: 'CANCELLED',
} as const;
export type PurchaseOrderStatus = (typeof PurchaseOrderStatus)[keyof typeof PurchaseOrderStatus];
export const PurchaseOrderStatusSchema = z.enum([
  'DRAFT',
  'PENDING_APPROVAL',
  'ISSUED',
  'FULFILLED',
  'CANCELLED',
]);

export const VendorType = {
  SUPPLIER: 'SUPPLIER',
  SUBCONTRACTOR: 'SUBCONTRACTOR',
} as const;
export type VendorType = (typeof VendorType)[keyof typeof VendorType];
export const VendorTypeSchema = z.enum(['SUPPLIER', 'SUBCONTRACTOR']);

export const MilestoneStatus = {
  NOT_STARTED: 'NOT_STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  DELAYED: 'DELAYED',
  COMPLETED: 'COMPLETED',
} as const;
export type MilestoneStatus = (typeof MilestoneStatus)[keyof typeof MilestoneStatus];
export const MilestoneStatusSchema = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'DELAYED', 'COMPLETED']);

export const EotStatus = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type EotStatus = (typeof EotStatus)[keyof typeof EotStatus];
export const EotStatusSchema = z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']);

export const SnagPriority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const;
export type SnagPriority = (typeof SnagPriority)[keyof typeof SnagPriority];
export const SnagPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

export const SnagStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  RECTIFIED: 'RECTIFIED',
  CLOSED: 'CLOSED',
} as const;
export type SnagStatus = (typeof SnagStatus)[keyof typeof SnagStatus];
export const SnagStatusSchema = z.enum(['OPEN', 'IN_PROGRESS', 'RECTIFIED', 'CLOSED']);

export const DrawingDiscipline = {
  ARCHITECTURAL: 'ARCHITECTURAL',
  STRUCTURAL: 'STRUCTURAL',
  CIVIL: 'CIVIL',
  MEP: 'MEP',
  LANDSCAPE: 'LANDSCAPE',
  OTHER: 'OTHER',
} as const;
export type DrawingDiscipline = (typeof DrawingDiscipline)[keyof typeof DrawingDiscipline];
export const DrawingDisciplineSchema = z.enum([
  'ARCHITECTURAL',
  'STRUCTURAL',
  'CIVIL',
  'MEP',
  'LANDSCAPE',
  'OTHER',
]);

export const DrawingStatus = {
  FOR_CONSTRUCTION: 'FOR_CONSTRUCTION',
  FOR_INFO: 'FOR_INFO',
  SUPERSEDED: 'SUPERSEDED',
} as const;
export type DrawingStatus = (typeof DrawingStatus)[keyof typeof DrawingStatus];
export const DrawingStatusSchema = z.enum(['FOR_CONSTRUCTION', 'FOR_INFO', 'SUPERSEDED']);

export const RfiStatus = {
  OPEN: 'OPEN',
  ANSWERED: 'ANSWERED',
  CLOSED: 'CLOSED',
} as const;
export type RfiStatus = (typeof RfiStatus)[keyof typeof RfiStatus];
export const RfiStatusSchema = z.enum(['OPEN', 'ANSWERED', 'CLOSED']);

export const SiteInstructionType = {
  AI: 'AI',
  CVI: 'CVI',
  EI: 'EI',
  CLIENT: 'CLIENT',
} as const;
export type SiteInstructionType = (typeof SiteInstructionType)[keyof typeof SiteInstructionType];
export const SiteInstructionTypeSchema = z.enum(['AI', 'CVI', 'EI', 'CLIENT']);

export const SiteInstructionStatus = {
  OPEN: 'OPEN',
  ACTIONED: 'ACTIONED',
  CLOSED: 'CLOSED',
} as const;
export type SiteInstructionStatus =
  (typeof SiteInstructionStatus)[keyof typeof SiteInstructionStatus];
export const SiteInstructionStatusSchema = z.enum(['OPEN', 'ACTIONED', 'CLOSED']);

