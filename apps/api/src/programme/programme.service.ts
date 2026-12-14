import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { v7 as uuidv7 } from 'uuid';
import {
  EotInput,
  EotStatus,
  formatEotNumber,
  formatPercent,
  formatSnagNumber,
  MilestoneInput,
  roundMoney,
  SnagInput,
  SnagStatus,
  toDecimal,
} from '@construction/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/decorators';
import { AppException } from '../common/errors';
import { ProjectAccessService } from '../common/project-access.service';
import { FilesService } from '../files/files.service';

function formatDateOnly(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  return val.toISOString().slice(0, 10);
}

function addDaysYmd(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function computePlannedProgressForMilestone(
  plannedStartStr: string,
  plannedEndStr: string,
  todayStr: string,
): Decimal {
  if (todayStr <= plannedStartStr) return new Decimal(0);
  if (todayStr >= plannedEndStr) return new Decimal(100);
  const startMs = new Date(`${plannedStartStr}T00:00:00.000Z`).getTime();
  const endMs = new Date(`${plannedEndStr}T00:00:00.000Z`).getTime();
  const todayMs = new Date(`${todayStr}T00:00:00.000Z`).getTime();
  const total = Math.max(1, endMs - startMs);
  const elapsed = Math.max(0, todayMs - startMs);
  return roundMoney(new Decimal(elapsed).div(total).mul(100));
}

@Injectable()
export class ProgrammeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectAccessService: ProjectAccessService,
    private readonly filesService: FilesService,
  ) {}

  private serializeMilestone(m: any) {
    return {
      id: m.id,
      projectId: m.projectId,
      sortOrder: m.sortOrder,
      name: m.name,
      plannedStart: formatDateOnly(m.plannedStart),
      plannedEnd: formatDateOnly(m.plannedEnd),
      actualStart: formatDateOnly(m.actualStart),
      actualEnd: formatDateOnly(m.actualEnd),
      weightPercent: formatPercent(m.weightPercent ?? 0),
      progressPercent: formatPercent(m.progressPercent ?? 0),
      status: m.status,
      notes: m.notes ?? null,
    };
  }

  private serializeEot(e: any) {
    return {
      id: e.id,
      number: e.number,
      projectId: e.projectId,
      title: e.title,
      reason: e.reason,
      requestedDays: e.requestedDays,
      approvedDays: e.approvedDays ?? 0,
      status: e.status,
      submittedDate: formatDateOnly(e.submittedDate),
      approvedDate: formatDateOnly(e.approvedDate),
      createdById: e.createdById,
      createdBy: e.createdBy ? { id: e.createdBy.id, name: e.createdBy.name } : undefined,
    };
  }

  private serializeSnag(s: any) {
    return {
      id: s.id,
      number: s.number,
      projectId: s.projectId,
      title: s.title,
      description: s.description ?? null,
      location: s.location,
      trade: s.trade ?? null,
      priority: s.priority,
      status: s.status,
      assignedToUserId: s.assignedToUserId ?? null,
      assignedTo: s.assignedTo ? { id: s.assignedTo.id, name: s.assignedTo.name } : null,
      assignedSubcontractor: s.assignedSubcontractor ?? null,
      dueDate: formatDateOnly(s.dueDate),
      beforePhotoFileId: s.beforePhotoFileId ?? null,
      afterPhotoFileId: s.afterPhotoFileId ?? null,
      rectificationNotes: s.rectificationNotes ?? null,
      reportedById: s.reportedById,
      reportedBy: s.reportedBy ? { id: s.reportedBy.id, name: s.reportedBy.name } : undefined,
      closedById: s.closedById ?? null,
      closedBy: s.closedBy ? { id: s.closedBy.id, name: s.closedBy.name } : null,
      closedAt: s.closedAt instanceof Date ? s.closedAt.toISOString() : s.closedAt ?? null,
      createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt,
    };
  }

  async getProgramme(user: AuthUser, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw AppException.notFound('NOT_FOUND', 'Project not found');
    }
    await this.projectAccessService.assertMember(user, projectId);

    const [milestones, eots] = await Promise.all([
      this.prisma.projectMilestone.findMany({
        where: { projectId },
        orderBy: [{ sortOrder: 'asc' }, { plannedStart: 'asc' }],
      }),
      this.prisma.projectEot.findMany({
        where: { projectId },
        include: { createdBy: true },
        orderBy: [{ createdAt: 'desc' }],
      }),
    ]);

    const todayStr = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let totalWeightDec = new Decimal(0);
    let weightedActualDec = new Decimal(0);
    let weightedPlannedDec = new Decimal(0);

    for (const m of milestones) {
      const w = toDecimal(m.weightPercent || 0);
      const act = toDecimal(m.progressPercent || 0);
      const pStart = formatDateOnly(m.plannedStart) || todayStr;
      const pEnd = formatDateOnly(m.plannedEnd) || todayStr;
      const plan = computePlannedProgressForMilestone(pStart, pEnd, todayStr);
      totalWeightDec = totalWeightDec.add(w);
      weightedActualDec = weightedActualDec.add(w.mul(act));
      weightedPlannedDec = weightedPlannedDec.add(w.mul(plan));
    }

    let actualProgressDec = new Decimal(0);
    let plannedProgressDec = new Decimal(0);
    if (totalWeightDec.gt(0)) {
      actualProgressDec = roundMoney(weightedActualDec.div(totalWeightDec));
      plannedProgressDec = roundMoney(weightedPlannedDec.div(totalWeightDec));
    } else if (milestones.length > 0) {
      const sumAct = milestones.reduce(
        (acc: Decimal, m: any) => acc.add(toDecimal(m.progressPercent || 0)),
        new Decimal(0),
      );
      const sumPlan = milestones.reduce((acc: Decimal, m: any) => {
        const pStart = formatDateOnly(m.plannedStart) || todayStr;
        const pEnd = formatDateOnly(m.plannedEnd) || todayStr;
        return acc.add(computePlannedProgressForMilestone(pStart, pEnd, todayStr));
      }, new Decimal(0));
      actualProgressDec = roundMoney(sumAct.div(milestones.length));
      plannedProgressDec = roundMoney(sumPlan.div(milestones.length));
    }

    const varianceDec = actualProgressDec.sub(plannedProgressDec);
    const totalApprovedEotDays = eots
      .filter((e: any) => e.status === EotStatus.APPROVED)
      .reduce((acc: number, e: any) => acc + Number(e.approvedDays || 0), 0);

    const originalEndDate = formatDateOnly(project.endDate);
    const revisedCompletionDate = originalEndDate
      ? addDaysYmd(originalEndDate, totalApprovedEotDays)
      : null;

    return {
      projectId,
      originalEndDate,
      totalApprovedEotDays,
      revisedCompletionDate,
      actualProgressPercent: formatPercent(actualProgressDec),
      plannedProgressPercent: formatPercent(plannedProgressDec),
      scheduleVariancePercent: formatPercent(varianceDec),
      milestones: milestones.map((m: any) => this.serializeMilestone(m)),
      eots: eots.map((e: any) => this.serializeEot(e)),
    };
  }

  async createMilestone(user: AuthUser, projectId: string, dto: MilestoneInput) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const id = uuidv7();
    const created = await this.prisma.projectMilestone.create({
      data: {
        id,
        projectId,
        sortOrder: dto.sortOrder ?? 0,
        name: dto.name.trim(),
        plannedStart: new Date(`${dto.plannedStart}T00:00:00.000Z`),
        plannedEnd: new Date(`${dto.plannedEnd}T00:00:00.000Z`),
        actualStart: dto.actualStart ? new Date(`${dto.actualStart}T00:00:00.000Z`) : null,
        actualEnd: dto.actualEnd ? new Date(`${dto.actualEnd}T00:00:00.000Z`) : null,
        weightPercent: dto.weightPercent ?? '0.00',
        progressPercent: dto.progressPercent ?? '0.00',
        status: dto.status ?? 'NOT_STARTED',
        notes: dto.notes?.trim() || null,
      },
    });
    const serialized = this.serializeMilestone(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectMilestone',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async updateMilestone(user: AuthUser, id: string, dto: MilestoneInput) {
    const existing = await this.prisma.projectMilestone.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'Milestone not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    const updated = await this.prisma.projectMilestone.update({
      where: { id },
      data: {
        sortOrder: dto.sortOrder ?? existing.sortOrder,
        name: dto.name.trim(),
        plannedStart: new Date(`${dto.plannedStart}T00:00:00.000Z`),
        plannedEnd: new Date(`${dto.plannedEnd}T00:00:00.000Z`),
        actualStart: dto.actualStart ? new Date(`${dto.actualStart}T00:00:00.000Z`) : null,
        actualEnd: dto.actualEnd ? new Date(`${dto.actualEnd}T00:00:00.000Z`) : null,
        weightPercent: dto.weightPercent ?? '0.00',
        progressPercent: dto.progressPercent ?? '0.00',
        status: dto.status ?? existing.status,
        notes: dto.notes?.trim() || null,
      },
    });
    const serialized = this.serializeMilestone(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectMilestone',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }

  async deleteMilestone(user: AuthUser, id: string) {
    const existing = await this.prisma.projectMilestone.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'Milestone not found');
    await this.projectAccessService.assertMember(user, existing.projectId);
    await this.prisma.projectMilestone.delete({ where: { id } });
    return { deleted: true };
  }

  async createEot(user: AuthUser, projectId: string, dto: EotInput) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { company: true },
    });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const existingCount = await this.prisma.projectEot.count({ where: { projectId } });
    const number = formatEotNumber(project.code, existingCount + 1, project.company?.code);
    const id = uuidv7();
    const created = await this.prisma.projectEot.create({
      data: {
        id,
        number,
        projectId,
        title: dto.title.trim(),
        reason: dto.reason.trim(),
        requestedDays: dto.requestedDays,
        approvedDays: dto.approvedDays ?? 0,
        status: dto.status ?? EotStatus.DRAFT,
        submittedDate: dto.submittedDate ? new Date(`${dto.submittedDate}T00:00:00.000Z`) : null,
        approvedDate: dto.approvedDate ? new Date(`${dto.approvedDate}T00:00:00.000Z`) : null,
        createdById: user.id,
      },
      include: { createdBy: true },
    });
    const serialized = this.serializeEot(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectEot',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async updateEot(user: AuthUser, id: string, dto: EotInput) {
    const existing = await this.prisma.projectEot.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'EOT not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    const updated = await this.prisma.projectEot.update({
      where: { id },
      data: {
        title: dto.title.trim(),
        reason: dto.reason.trim(),
        requestedDays: dto.requestedDays,
        approvedDays: dto.approvedDays ?? 0,
        status: dto.status ?? existing.status,
        submittedDate: dto.submittedDate ? new Date(`${dto.submittedDate}T00:00:00.000Z`) : null,
        approvedDate: dto.approvedDate ? new Date(`${dto.approvedDate}T00:00:00.000Z`) : null,
      },
      include: { createdBy: true },
    });
    const serialized = this.serializeEot(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectEot',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }

  async listSnags(user: AuthUser, projectId: string, query: { status?: string; priority?: string }) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const rows = await this.prisma.projectSnag.findMany({
      where: {
        projectId,
        ...(query.status ? { status: query.status as any } : {}),
        ...(query.priority ? { priority: query.priority as any } : {}),
      },
      include: { assignedTo: true, reportedBy: true, closedBy: true },
      orderBy: [{ createdAt: 'desc' }],
    });
    return {
      items: rows.map((r: any) => this.serializeSnag(r)),
      total: rows.length,
    };
  }

  async createSnag(user: AuthUser, projectId: string, dto: SnagInput) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { company: true },
    });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    if (dto.beforePhotoFileId) {
      await this.filesService.verifyAndMarkReady(dto.beforePhotoFileId);
    }
    if (dto.afterPhotoFileId) {
      await this.filesService.verifyAndMarkReady(dto.afterPhotoFileId);
    }

    const existingCount = await this.prisma.projectSnag.count({ where: { projectId } });
    const number = formatSnagNumber(project.code, existingCount + 1, project.company?.code);
    const id = uuidv7();

    const created = await this.prisma.projectSnag.create({
      data: {
        id,
        number,
        projectId,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        location: dto.location.trim(),
        trade: dto.trade?.trim() || null,
        priority: dto.priority ?? 'MEDIUM',
        status: dto.status === SnagStatus.CLOSED ? SnagStatus.RECTIFIED : dto.status ?? SnagStatus.OPEN,
        assignedToUserId: dto.assignedToUserId ?? null,
        assignedSubcontractor: dto.assignedSubcontractor?.trim() || null,
        dueDate: dto.dueDate ? new Date(`${dto.dueDate}T00:00:00.000Z`) : null,
        beforePhotoFileId: dto.beforePhotoFileId ?? null,
        afterPhotoFileId: dto.afterPhotoFileId ?? null,
        rectificationNotes: dto.rectificationNotes?.trim() || null,
        reportedById: user.id,
      },
      include: { assignedTo: true, reportedBy: true, closedBy: true },
    });
    const serialized = this.serializeSnag(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectSnag',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async updateSnag(user: AuthUser, id: string, dto: SnagInput) {
    const existing = await this.prisma.projectSnag.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'Snag not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    if (dto.beforePhotoFileId && dto.beforePhotoFileId !== existing.beforePhotoFileId) {
      await this.filesService.verifyAndMarkReady(dto.beforePhotoFileId);
    }
    if (dto.afterPhotoFileId && dto.afterPhotoFileId !== existing.afterPhotoFileId) {
      await this.filesService.verifyAndMarkReady(dto.afterPhotoFileId);
    }

    const nextStatus =
      dto.status === SnagStatus.CLOSED ? existing.status : dto.status ?? existing.status;

    const updated = await this.prisma.projectSnag.update({
      where: { id },
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        location: dto.location.trim(),
        trade: dto.trade?.trim() || null,
        priority: dto.priority ?? existing.priority,
        status: nextStatus,
        assignedToUserId: dto.assignedToUserId ?? null,
        assignedSubcontractor: dto.assignedSubcontractor?.trim() || null,
        dueDate: dto.dueDate ? new Date(`${dto.dueDate}T00:00:00.000Z`) : null,
        beforePhotoFileId: dto.beforePhotoFileId ?? existing.beforePhotoFileId,
        afterPhotoFileId: dto.afterPhotoFileId ?? existing.afterPhotoFileId,
        rectificationNotes: dto.rectificationNotes?.trim() || null,
      },
      include: { assignedTo: true, reportedBy: true, closedBy: true },
    });
    const serialized = this.serializeSnag(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectSnag',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }

  async closeSnag(user: AuthUser, id: string) {
    const existing = await this.prisma.projectSnag.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'Snag not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    const updated = await this.prisma.projectSnag.update({
      where: { id },
      data: {
        status: SnagStatus.CLOSED,
        closedById: user.id,
        closedAt: new Date(),
      },
      include: { assignedTo: true, reportedBy: true, closedBy: true },
    });
    const serialized = this.serializeSnag(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectSnag',
      entityId: id,
      action: 'CLOSE',
      after: serialized,
    });
    return serialized;
  }
}
