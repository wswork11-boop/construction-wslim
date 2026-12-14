import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { v7 as uuidv7 } from 'uuid';
import {
  ExpenseCategory,
  ExpenseStatus,
  formatMoney,
  formatPercent,
  ProjectBudgetInput,
  PurchaseOrderStatus,
  roundMoney,
  toDecimal,
  VendorInput,
} from '@construction/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/decorators';
import { AppException } from '../common/errors';
import { ProjectAccessService } from '../common/project-access.service';

const ALL_CATEGORIES = Object.values(ExpenseCategory);

@Injectable()
export class VendorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectAccessService: ProjectAccessService,
  ) {}

  private serializeVendor(v: any, stats?: { totalPoAmount: string; totalExpenseAmount: string }) {
    return {
      id: v.id,
      code: v.code ?? null,
      name: v.name,
      type: v.type,
      registrationNo: v.registrationNo ?? null,
      tin: v.tin ?? null,
      sstNo: v.sstNo ?? null,
      contactPerson: v.contactPerson ?? null,
      phone: v.phone ?? null,
      email: v.email ?? null,
      address: v.address ?? null,
      bankDetails: v.bankDetails ?? null,
      defaultPaymentTermDays: v.defaultPaymentTermDays ?? 30,
      isActive: v.isActive ?? true,
      ...(stats ? stats : {}),
      createdAt: v.createdAt instanceof Date ? v.createdAt.toISOString() : v.createdAt,
      updatedAt: v.updatedAt instanceof Date ? v.updatedAt.toISOString() : v.updatedAt,
    };
  }

  async list(query: {
    page: number;
    pageSize: number;
    q?: string;
    type?: string;
    isActive?: boolean;
  }) {
    const [all, allPos, allExpenses] = await Promise.all([
      this.prisma.vendor.findMany({ orderBy: [{ name: 'asc' }] }),
      this.prisma.purchaseOrder.findMany({}),
      this.prisma.expense.findMany({}),
    ]);

    const poSumByVendor = new Map<string, Decimal>();
    for (const po of allPos) {
      if (po.vendorId && po.status !== PurchaseOrderStatus.CANCELLED) {
        const cur = poSumByVendor.get(po.vendorId) || new Decimal(0);
        poSumByVendor.set(po.vendorId, cur.add(toDecimal(po.total)));
      }
    }

    const expSumByVendor = new Map<string, Decimal>();
    for (const exp of allExpenses) {
      if (exp.vendorId && exp.status !== ExpenseStatus.VOID) {
        const cur = expSumByVendor.get(exp.vendorId) || new Decimal(0);
        expSumByVendor.set(exp.vendorId, cur.add(toDecimal(exp.total)));
      }
    }

    const filtered = all.filter((v: any) => {
      if (query.type && v.type !== query.type) return false;
      if (query.isActive !== undefined && Boolean(v.isActive) !== query.isActive) return false;
      if (query.q) {
        const needle = query.q.toLowerCase();
        const hay = `${v.code || ''} ${v.name} ${v.contactPerson || ''} ${v.phone || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    const paged = filtered.slice(start, start + query.pageSize);

    return {
      items: paged.map((v: any) =>
        this.serializeVendor(v, {
          totalPoAmount: formatMoney(poSumByVendor.get(v.id) || 0),
          totalExpenseAmount: formatMoney(expSumByVendor.get(v.id) || 0),
        }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getById(id: string) {
    const v = await this.prisma.vendor.findUnique({ where: { id } });
    if (!v) {
      throw AppException.notFound('NOT_FOUND', 'Vendor not found');
    }
    return this.serializeVendor(v);
  }

  async create(user: AuthUser, dto: VendorInput) {
    const id = uuidv7();
    const created = await this.prisma.vendor.create({
      data: {
        id,
        code: dto.code?.trim().toUpperCase() || null,
        name: dto.name.trim(),
        type: dto.type,
        registrationNo: dto.registrationNo?.trim() || null,
        tin: dto.tin?.trim() || null,
        sstNo: dto.sstNo?.trim() || null,
        contactPerson: dto.contactPerson?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        bankDetails: dto.bankDetails?.trim() || null,
        defaultPaymentTermDays: dto.defaultPaymentTermDays ?? 30,
        isActive: dto.isActive ?? true,
      },
    });
    const serialized = this.serializeVendor(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'Vendor',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async update(user: AuthUser, id: string, dto: VendorInput) {
    const existing = await this.prisma.vendor.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Vendor not found');
    }
    const updated = await this.prisma.vendor.update({
      where: { id },
      data: {
        code: dto.code?.trim().toUpperCase() || null,
        name: dto.name.trim(),
        type: dto.type,
        registrationNo: dto.registrationNo?.trim() || null,
        tin: dto.tin?.trim() || null,
        sstNo: dto.sstNo?.trim() || null,
        contactPerson: dto.contactPerson?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        address: dto.address?.trim() || null,
        bankDetails: dto.bankDetails?.trim() || null,
        defaultPaymentTermDays: dto.defaultPaymentTermDays ?? 30,
        isActive: dto.isActive ?? existing.isActive,
      },
    });
    const serialized = this.serializeVendor(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'Vendor',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }

  async deactivate(user: AuthUser, id: string) {
    const existing = await this.prisma.vendor.findUnique({ where: { id } });
    if (!existing) {
      throw AppException.notFound('NOT_FOUND', 'Vendor not found');
    }
    const updated = await this.prisma.vendor.update({
      where: { id },
      data: { isActive: false },
    });
    const serialized = this.serializeVendor(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'Vendor',
      entityId: id,
      action: 'DEACTIVATE',
      after: serialized,
    });
    return serialized;
  }

  // ---------------------------------------------------------------------------
  // Project Budget & Cost Control (Spec 11)
  // ---------------------------------------------------------------------------

  async getProjectBudget(user: AuthUser, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw AppException.notFound('NOT_FOUND', 'Project not found');
    }
    await this.projectAccessService.assertMember(user, projectId);

    const lines = await this.prisma.projectBudgetLine.findMany({
      where: { projectId },
    });
    const byCat = new Map<string, any>();
    for (const l of lines) byCat.set(l.category, l);

    const items = ALL_CATEGORIES.map((category) => {
      const found = byCat.get(category);
      return {
        id: found?.id ?? null,
        projectId,
        category,
        budgetAmount: formatMoney(found?.budgetAmount ?? 0),
        notes: found?.notes ?? null,
      };
    });

    const totalDec = items.reduce((acc, it) => acc.add(toDecimal(it.budgetAmount)), new Decimal(0));
    return {
      projectId,
      budgetTotal: formatMoney(totalDec),
      lines: items,
    };
  }

  async replaceProjectBudget(user: AuthUser, projectId: string, dto: ProjectBudgetInput) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw AppException.notFound('NOT_FOUND', 'Project not found');
    }
    await this.projectAccessService.assertMember(user, projectId);

    await this.prisma.$transaction(async (tx: any) => {
      await tx.projectBudgetLine.deleteMany({ where: { projectId } });
      for (const line of dto.lines) {
        const amtDec = roundMoney(line.budgetAmount);
        if (amtDec.gt(0) || line.notes?.trim()) {
          await tx.projectBudgetLine.create({
            data: {
              id: uuidv7(),
              projectId,
              category: line.category,
              budgetAmount: formatMoney(amtDec),
              notes: line.notes?.trim() || null,
            },
          });
        }
      }
    });

    const result = await this.getProjectBudget(user, projectId);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectBudget',
      entityId: projectId,
      action: 'UPDATE',
      after: result,
    });
    return result;
  }

  async getProjectCostControl(user: AuthUser, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw AppException.notFound('NOT_FOUND', 'Project not found');
    }
    await this.projectAccessService.assertMember(user, projectId);

    const [vos, budgetLines, pos, expenses] = await Promise.all([
      this.prisma.variationOrder.findMany({ where: { projectId, status: 'APPROVED' } }),
      this.prisma.projectBudgetLine.findMany({ where: { projectId } }),
      this.prisma.purchaseOrder.findMany({ where: { projectId } }),
      this.prisma.expense.findMany({ where: { projectId } }),
    ]);

    const baseContractDec = toDecimal(project.contractSum || 0);
    const approvedVosDec = vos.reduce(
      (acc: Decimal, vo: any) => acc.add(toDecimal(vo.total || 0)),
      new Decimal(0),
    );
    const contractSumDec = baseContractDec.add(approvedVosDec);

    const budgetByCat = new Map<string, Decimal>();
    for (const l of budgetLines) {
      budgetByCat.set(l.category, toDecimal(l.budgetAmount || 0));
    }

    // Committed = ONLY status === ISSUED (never count FULFILLED POs since they are already in Expenses)
    const committedByCat = new Map<string, Decimal>();
    for (const po of pos) {
      if (po.status === PurchaseOrderStatus.ISSUED) {
        const cur = committedByCat.get(po.category) || new Decimal(0);
        committedByCat.set(po.category, cur.add(toDecimal(po.total || 0)));
      }
    }

    // Actual = Expenses where status !== VOID
    const actualByCat = new Map<string, Decimal>();
    for (const exp of expenses) {
      if (exp.status !== ExpenseStatus.VOID) {
        const cur = actualByCat.get(exp.category) || new Decimal(0);
        actualByCat.set(exp.category, cur.add(toDecimal(exp.total || 0)));
      }
    }

    let budgetTotalDec = new Decimal(0);
    let committedTotalDec = new Decimal(0);
    let actualTotalDec = new Decimal(0);

    const categories = ALL_CATEGORIES.map((category) => {
      const budgetDec = budgetByCat.get(category) || new Decimal(0);
      const committedDec = committedByCat.get(category) || new Decimal(0);
      const actualDec = actualByCat.get(category) || new Decimal(0);
      const exposureDec = committedDec.add(actualDec);
      const varianceDec = budgetDec.sub(exposureDec);

      budgetTotalDec = budgetTotalDec.add(budgetDec);
      committedTotalDec = committedTotalDec.add(committedDec);
      actualTotalDec = actualTotalDec.add(actualDec);

      return {
        category,
        budget: formatMoney(budgetDec),
        committed: formatMoney(committedDec),
        actual: formatMoney(actualDec),
        totalExposure: formatMoney(exposureDec),
        variance: formatMoney(varianceDec),
      };
    });

    const totalExposureDec = committedTotalDec.add(actualTotalDec);
    const budgetVarianceDec = budgetTotalDec.sub(totalExposureDec);
    const projectedProfitDec = contractSumDec.sub(totalExposureDec);
    const projectedMarginPercent = contractSumDec.gt(0)
      ? formatPercent(roundMoney(projectedProfitDec.div(contractSumDec).mul(100)))
      : '0.00';

    return {
      projectId,
      projectCode: project.code,
      projectName: project.name,
      contractSum: formatMoney(contractSumDec),
      budgetTotal: formatMoney(budgetTotalDec),
      committedTotal: formatMoney(committedTotalDec),
      actualTotal: formatMoney(actualTotalDec),
      totalCostExposure: formatMoney(totalExposureDec),
      budgetVariance: formatMoney(budgetVarianceDec),
      projectedProfit: formatMoney(projectedProfitDec),
      projectedMarginPercent,
      categories,
    };
  }
}
