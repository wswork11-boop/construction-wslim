import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { v7 as uuidv7 } from 'uuid';
import {
  formatMoney,
  formatPercent,
  formatPurchaseOrderNumber,
  PoReject,
  PurchaseOrderInput,
  PurchaseOrderStatus,
  Role,
  roundMoney,
  toDecimal,
} from '@construction/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/decorators';
import { AppException } from '../common/errors';
import { ProjectAccessService } from '../common/project-access.service';
import { CompanyService } from '../company/company.service';
import { SequenceService } from '../company/sequence.service';
import { PdfService } from '../pdf/pdf.service';
import { ExpensesService } from '../expenses/expenses.service';
import { FilesService } from '../files/files.service';

function formatDateOnly(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  return val.toISOString().slice(0, 10);
}

function getKlTodayDateStr(): string {
  const now = new Date();
  const kl = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return kl.toISOString().slice(0, 10);
}

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectAccessService: ProjectAccessService,
    private readonly companyService: CompanyService,
    private readonly sequenceService: SequenceService,
    private readonly pdfService: PdfService,
    private readonly expensesService: ExpensesService,
    private readonly filesService: FilesService,
  ) {}

  private async resolveTaxPercent(taxRateId?: string | null): Promise<string> {
    if (!taxRateId) return '0.00';
    const rate = await this.prisma.taxRate.findUnique({ where: { id: taxRateId } });
    if (!rate || !rate.isActive) {
      throw AppException.unprocessable(
        'TAX_RATE_NOT_FOUND',
        'taxRateId does not exist or is inactive',
      );
    }
    return formatPercent(rate.percent);
  }

  private computeTotals(items: PurchaseOrderInput['items'], taxPercentStr: string) {
    let subtotalDec = new Decimal(0);
    const computedItems = items.map((it, idx) => {
      const qtyDec = toDecimal(it.quantity).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
      const unitPriceDec = roundMoney(it.unitPrice);
      const amountDec = roundMoney(qtyDec.mul(unitPriceDec));
      subtotalDec = subtotalDec.add(amountDec);
      return {
        sortOrder: idx,
        description: it.description.trim(),
        unit: it.unit?.trim() || null,
        quantity: qtyDec.toFixed(3),
        unitPrice: formatMoney(unitPriceDec),
        amount: formatMoney(amountDec),
      };
    });
    const taxAmountDec = roundMoney(subtotalDec.mul(toDecimal(taxPercentStr)).div(100));
    const totalDec = subtotalDec.add(taxAmountDec);

    return {
      computedItems,
      subtotal: formatMoney(subtotalDec),
      taxAmount: formatMoney(taxAmountDec),
      total: formatMoney(totalDec),
    };
  }

  private serialize(row: any) {
    const resolvedCompany = row.company || row.project?.company || null;
    const resolvedCompanyId = row.companyId ?? row.project?.companyId ?? resolvedCompany?.id ?? null;

    return {
      id: row.id,
      number: row.number,
      companyId: resolvedCompanyId,
      company: resolvedCompany
        ? {
            id: resolvedCompany.id,
            code: resolvedCompany.code ?? null,
            name: resolvedCompany.name,
          }
        : null,
      projectId: row.projectId ?? null,
      project: row.project
        ? {
            id: row.project.id,
            code: row.project.code,
            name: row.project.name,
            status: row.project.status,
          }
        : null,
      category: row.category,
      status: row.status,
      orderDate: formatDateOnly(row.orderDate),
      expectedDeliveryDate: formatDateOnly(row.expectedDeliveryDate),
      vendorId: row.vendorId ?? null,
      vendor: row.vendor
        ? {
            id: row.vendor.id,
            code: row.vendor.code ?? null,
            name: row.vendor.name,
            type: row.vendor.type,
          }
        : null,
      vendorName: row.vendorName,
      vendorContact: row.vendorContact ?? null,
      vendorAddress: row.vendorAddress ?? null,
      deliveryAddress: row.deliveryAddress ?? null,
      subtotal: formatMoney(row.subtotal),
      taxRateId: row.taxRateId ?? null,
      taxPercent: formatPercent(row.taxPercent ?? 0),
      taxAmount: formatMoney(row.taxAmount),
      total: formatMoney(row.total),
      notes: row.notes ?? null,
      expenseId: row.expenseId ?? null,
      expense: row.expense
        ? {
            id: row.expense.id,
            number: row.expense.number,
            status: row.expense.status,
          }
        : null,
      approvedById: row.approvedById ?? null,
      approvedBy: row.approvedBy
        ? {
            id: row.approvedBy.id,
            name: row.approvedBy.name,
            role: row.approvedBy.role,
          }
        : null,
      approvedAt:
        row.approvedAt instanceof Date ? row.approvedAt.toISOString() : row.approvedAt ?? null,
      rejectionReason: row.rejectionReason ?? null,
      createdById: row.createdById,
      createdBy: row.createdBy
        ? {
            id: row.createdBy.id,
            name: row.createdBy.name,
            role: row.createdBy.role,
          }
        : undefined,
      items: (row.items || []).map((it: any) => ({
        id: it.id,
        sortOrder: it.sortOrder,
        description: it.description,
        unit: it.unit ?? null,
        quantity: toDecimal(it.quantity).toFixed(3),
        unitPrice: formatMoney(it.unitPrice),
        amount: formatMoney(it.amount),
      })),
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
    };
  }

  async list(
    user: AuthUser,
    query: {
      page: number;
      pageSize: number;
      q?: string;
      projectId?: string;
      companyId?: string;
      category?: string;
      status?: string;
      from?: string;
      to?: string;
    },
  ) {
    const allowedProjectIds = await this.projectAccessService.getAccessibleProjectIds(user);
    const accessibleCompanyIds = await this.projectAccessService.getAccessibleCompanyIds(user);

    const all = await this.prisma.purchaseOrder.findMany({
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        company: true,
        project: { include: { company: true } },
        vendor: true,
        taxRate: true,
        expense: true,
        createdBy: true,
        approvedBy: true,
        items: { orderBy: { sortOrder: 'asc' } },
      },
    });

    const filtered = all.filter((row: any) => {
      if (allowedProjectIds !== null) {
        if (!row.projectId || !allowedProjectIds.includes(row.projectId)) return false;
      }
      if (accessibleCompanyIds !== null) {
        const effCompanyId = row.companyId ?? row.project?.companyId ?? null;
        if (!effCompanyId || !accessibleCompanyIds.includes(effCompanyId)) return false;
      }
      if (query.companyId) {
        const effCompanyId = row.companyId ?? row.project?.companyId ?? null;
        if (effCompanyId !== query.companyId) return false;
      }
      if (query.projectId && row.projectId !== query.projectId) return false;
      if (query.category && row.category !== query.category) return false;
      if (query.status && row.status !== query.status) return false;

      const dateStr = formatDateOnly(row.orderDate) || '';
      if (query.from && dateStr < query.from) return false;
      if (query.to && dateStr > query.to) return false;

      if (query.q) {
        const q = query.q.toLowerCase();
        const hay = `${row.number} ${row.vendorName} ${row.project?.code || ''} ${row.project?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    const paged = filtered.slice(start, start + query.pageSize);
    return {
      items: paged.map((r: any) => this.serialize(r)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getById(user: AuthUser, id: string, tx?: any) {
    const client = tx || this.prisma;
    const row = await client.purchaseOrder.findUnique({
      where: { id },
      include: {
        company: true,
        project: { include: { company: true } },
        vendor: true,
        taxRate: true,
        expense: true,
        createdBy: true,
        approvedBy: true,
        items: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!row) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (row.projectId) {
      await this.projectAccessService.assertMember(user, row.projectId);
    }
    return this.serialize(row);
  }

  private async resolveVendorFields(dto: PurchaseOrderInput) {
    const vendorId = dto.vendorId ?? null;
    let vendorName = dto.vendorName?.trim() || '';
    let vendorContact = dto.vendorContact?.trim() || null;
    let vendorAddress = dto.vendorAddress?.trim() || null;

    if (vendorId) {
      const v = await this.prisma.vendor.findUnique({ where: { id: vendorId } });
      if (!v) {
        throw AppException.unprocessable('VENDOR_NOT_FOUND', 'vendorId does not exist');
      }
      if (!vendorName) vendorName = v.name;
      if (!vendorContact) vendorContact = v.contactPerson || v.phone || null;
      if (!vendorAddress) vendorAddress = v.address || null;
    }

    if (!vendorName) {
      throw AppException.unprocessable('VENDOR_REQUIRED', 'Either vendorId or vendorName is required');
    }

    return { vendorId, vendorName, vendorContact, vendorAddress };
  }

  async create(user: AuthUser, dto: PurchaseOrderInput) {
    let projectCompanyId: string | null = null;
    if (dto.projectId) {
      const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
      if (!project) {
        throw AppException.unprocessable('PROJECT_NOT_FOUND', 'projectId does not exist');
      }
      await this.projectAccessService.assertMember(user, dto.projectId);
      projectCompanyId = project.companyId ?? null;
    } else if (user.role === Role.PROJECT_MANAGER) {
      throw AppException.forbidden(
        'PROJECT_REQUIRED',
        'Project managers must link purchase orders to an assigned project',
      );
    }

    const vendorFields = await this.resolveVendorFields(dto);
    const fallbackCompany = await this.companyService.getCompany(user);
    const resolvedCompanyId = projectCompanyId ?? dto.companyId ?? fallbackCompany.id;
    const resolvedCompany = await this.companyService.getCompanyById(resolvedCompanyId);

    const taxPercentStr = await this.resolveTaxPercent(dto.taxRateId);
    const { computedItems, subtotal, taxAmount, total } = this.computeTotals(dto.items, taxPercentStr);

    const orderDateStr = dto.orderDate || getKlTodayDateStr();
    const orderYear = new Date(`${orderDateStr}T00:00:00.000Z`).getUTCFullYear();

    return this.prisma.$transaction(async (tx: any) => {
      const rawSeq = await this.sequenceService.next('PO', tx, orderYear, resolvedCompany.code);
      const number = formatPurchaseOrderNumber(rawSeq, resolvedCompany.code);
      const id = uuidv7();

      await tx.purchaseOrder.create({
        data: {
          id,
          number,
          companyId: resolvedCompanyId,
          projectId: dto.projectId ?? null,
          category: dto.category,
          status: PurchaseOrderStatus.DRAFT,
          orderDate: new Date(`${orderDateStr}T00:00:00.000Z`),
          expectedDeliveryDate: dto.expectedDeliveryDate
            ? new Date(`${dto.expectedDeliveryDate}T00:00:00.000Z`)
            : null,
          vendorId: vendorFields.vendorId,
          vendorName: vendorFields.vendorName,
          vendorContact: vendorFields.vendorContact,
          vendorAddress: vendorFields.vendorAddress,
          deliveryAddress: dto.deliveryAddress?.trim() || null,
          subtotal,
          taxRateId: dto.taxRateId ?? null,
          taxPercent: taxPercentStr,
          taxAmount,
          total,
          notes: dto.notes?.trim() || null,
          createdById: user.id,
        },
      });

      for (const it of computedItems) {
        await tx.purchaseOrderItem.create({
          data: {
            id: uuidv7(),
            purchaseOrderId: id,
            ...it,
          },
        });
      }

      const full = await this.getById(user, id, tx);
      await this.auditService.log(
        {
          userId: user.id,
          entity: 'PurchaseOrder',
          entityId: id,
          action: 'CREATE',
          after: full,
        },
        tx,
      );
      return full;
    });
  }

  async update(user: AuthUser, id: string, dto: PurchaseOrderInput) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw AppException.conflict(
        'PO_NOT_DRAFT',
        'Only DRAFT purchase orders can be edited',
      );
    }

    let projectCompanyId: string | null = null;
    if (dto.projectId) {
      const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
      if (!project) {
        throw AppException.unprocessable('PROJECT_NOT_FOUND', 'projectId does not exist');
      }
      await this.projectAccessService.assertMember(user, dto.projectId);
      projectCompanyId = project.companyId ?? null;
    }

    const vendorFields = await this.resolveVendorFields(dto);
    const resolvedCompanyId = projectCompanyId ?? dto.companyId ?? existing.companyId;
    const taxPercentStr = await this.resolveTaxPercent(dto.taxRateId);
    const { computedItems, subtotal, taxAmount, total } = this.computeTotals(dto.items, taxPercentStr);
    const orderDateStr = dto.orderDate || formatDateOnly(existing.orderDate) || getKlTodayDateStr();

    return this.prisma.$transaction(async (tx: any) => {
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          companyId: resolvedCompanyId,
          projectId: dto.projectId ?? null,
          category: dto.category,
          orderDate: new Date(`${orderDateStr}T00:00:00.000Z`),
          expectedDeliveryDate: dto.expectedDeliveryDate
            ? new Date(`${dto.expectedDeliveryDate}T00:00:00.000Z`)
            : null,
          vendorId: vendorFields.vendorId,
          vendorName: vendorFields.vendorName,
          vendorContact: vendorFields.vendorContact,
          vendorAddress: vendorFields.vendorAddress,
          deliveryAddress: dto.deliveryAddress?.trim() || null,
          subtotal,
          taxRateId: dto.taxRateId ?? null,
          taxPercent: taxPercentStr,
          taxAmount,
          total,
          notes: dto.notes?.trim() || null,
          rejectionReason: null,
        },
      });

      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
      for (const it of computedItems) {
        await tx.purchaseOrderItem.create({
          data: {
            id: uuidv7(),
            purchaseOrderId: id,
            ...it,
          },
        });
      }

      const full = await this.getById(user, id, tx);
      await this.auditService.log(
        {
          userId: user.id,
          entity: 'PurchaseOrder',
          entityId: id,
          action: 'UPDATE',
          after: full,
        },
        tx,
      );
      return full;
    });
  }

  async delete(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw AppException.conflict('PO_NOT_DRAFT', 'Only DRAFT purchase orders can be deleted');
    }
    await this.prisma.purchaseOrder.delete({ where: { id } });
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'DELETE',
    });
    return { deleted: true };
  }

  async issue(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw AppException.conflict('PO_INVALID_STATUS', 'Only DRAFT purchase orders can be issued');
    }

    const company = existing.companyId
      ? await this.companyService.getCompanyById(existing.companyId)
      : await this.companyService.getCompany(user);

    const threshold =
      company?.poApprovalThreshold !== null && company?.poApprovalThreshold !== undefined
        ? toDecimal(company.poApprovalThreshold)
        : null;

    if (
      user.role === Role.PROJECT_MANAGER &&
      threshold !== null &&
      toDecimal(existing.total).gt(threshold)
    ) {
      await this.prisma.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.PENDING_APPROVAL, rejectionReason: null },
      });
      const full = await this.getById(user, id);
      await this.auditService.log({
        userId: user.id,
        entity: 'PurchaseOrder',
        entityId: id,
        action: 'SUBMIT_FOR_APPROVAL',
        after: full,
      });
      return full;
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.ISSUED,
        approvedById: user.id,
        approvedAt: new Date(),
        rejectionReason: null,
      },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'ISSUE',
      after: full,
    });
    return full;
  }

  async submitForApproval(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only DRAFT purchase orders can be submitted for approval',
      );
    }
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: PurchaseOrderStatus.PENDING_APPROVAL, rejectionReason: null },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'SUBMIT_FOR_APPROVAL',
      after: full,
    });
    return full;
  }

  async approve(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.status !== PurchaseOrderStatus.PENDING_APPROVAL) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only PENDING_APPROVAL purchase orders can be approved',
      );
    }
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.ISSUED,
        approvedById: user.id,
        approvedAt: new Date(),
        rejectionReason: null,
      },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'APPROVE',
      after: full,
    });
    return full;
  }

  async reject(user: AuthUser, id: string, dto: PoReject) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.status !== PurchaseOrderStatus.PENDING_APPROVAL) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only PENDING_APPROVAL purchase orders can be rejected',
      );
    }
    await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.DRAFT,
        rejectionReason: dto.reason.trim(),
      },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'REJECT',
      after: full,
    });
    return full;
  }

  async revertToDraft(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (existing.status !== PurchaseOrderStatus.ISSUED) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only ISSUED purchase orders can be reverted to DRAFT',
      );
    }
    if (existing.expenseId) {
      throw AppException.conflict(
        'PO_ALREADY_CONVERTED',
        'Cannot revert a purchase order that has already been converted to an expense',
      );
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.DRAFT,
        approvedById: null,
        approvedAt: null,
      },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'REVERT_TO_DRAFT',
      after: full,
    });
    return full;
  }

  async cancel(user: AuthUser, id: string) {
    const existing = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Purchase order not found');
    }
    if (existing.projectId) {
      await this.projectAccessService.assertMember(user, existing.projectId);
    }
    if (
      existing.status !== PurchaseOrderStatus.DRAFT &&
      existing.status !== PurchaseOrderStatus.ISSUED
    ) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only DRAFT or ISSUED purchase orders can be cancelled',
      );
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: PurchaseOrderStatus.CANCELLED },
    });
    const full = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'CANCEL',
      after: full,
    });
    return full;
  }

  async convertToExpense(user: AuthUser, id: string) {
    const po = await this.getById(user, id);
    if (po.status !== PurchaseOrderStatus.ISSUED) {
      throw AppException.conflict(
        'PO_INVALID_STATUS',
        'Only ISSUED purchase orders can be converted to an expense',
      );
    }
    if (po.expenseId) {
      throw AppException.conflict(
        'PO_ALREADY_CONVERTED',
        'This purchase order has already been converted to an expense',
      );
    }

    const itemSummary = (po.items || [])
      .map((i: any) => i.description)
      .join(', ')
      .slice(0, 200);

    const expense = await this.expensesService.create(user, {
      companyId: po.companyId ?? null,
      projectId: po.projectId ?? null,
      category: po.category,
      status: 'UNPAID',
      expenseDate: getKlTodayDateStr(),
      vendorId: po.vendorId ?? null,
      vendorName: po.vendorName,
      billReference: po.number,
      description: `PO ${po.number}: ${itemSummary || po.vendorName}`,
      amount: po.subtotal,
      taxRateId: po.taxRateId ?? null,
      notes: po.notes ?? null,
    });

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.FULFILLED,
        expenseId: expense.id,
      },
    });

    const updatedPo = await this.getById(user, id);
    await this.auditService.log({
      userId: user.id,
      entity: 'PurchaseOrder',
      entityId: id,
      action: 'CONVERT_TO_EXPENSE',
      after: { purchaseOrderId: id, expenseId: expense.id },
    });

    return { purchaseOrder: updatedPo, expense };
  }

  async generatePdf(user: AuthUser, id: string): Promise<Buffer> {
    const po = await this.getById(user, id);
    const company = await this.companyService.getCompanyById(po.companyId);
    const project = po.projectId
      ? await this.prisma.project.findUnique({ where: { id: po.projectId } })
      : null;

    let signatureImage: { buffer: Buffer; mimeType: string } | null = null;
    if (company?.signatureFileId) {
      try {
        const loaded = await this.filesService.getLocalContent(company.signatureFileId);
        if (loaded.buffer && loaded.buffer.byteLength > 0) {
          signatureImage = { buffer: loaded.buffer, mimeType: loaded.mimeType };
        }
      } catch {
        signatureImage = null;
      }
    }

    return this.pdfService.renderPurchaseOrderPdf({
      company,
      project,
      po,
      signatureImage,
    });
  }
}
