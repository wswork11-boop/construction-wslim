import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  DrawingInput,
  DrawingReviseInput,
  DrawingStatus,
  formatDrawingRevisionLabel,
  formatRfiNumber,
  formatSiteInstructionNumber,
  RfiInput,
  RfiStatus,
  SiteInstructionInput,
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

function getKlTodayDateStr(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

@Injectable()
export class DocumentControlService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectAccessService: ProjectAccessService,
    private readonly filesService: FilesService,
  ) {}

  private serializeDrawing(d: any) {
    return {
      id: d.id,
      projectId: d.projectId,
      rootId: d.rootId ?? d.id,
      drawingNumber: d.drawingNumber,
      title: d.title,
      discipline: d.discipline,
      revisionNo: Number(d.revisionNo ?? 0),
      revisionLabel: d.revisionLabel,
      status: d.status,
      issueDate: formatDateOnly(d.issueDate),
      fileId: d.fileId,
      fileName: d.file?.fileName ?? null,
      notes: d.notes ?? null,
      uploadedById: d.uploadedById,
      uploadedBy: d.uploadedBy ? { id: d.uploadedBy.id, name: d.uploadedBy.name } : undefined,
      createdAt: d.createdAt instanceof Date ? d.createdAt.toISOString() : d.createdAt,
    };
  }

  private serializeRfi(r: any) {
    return {
      id: r.id,
      number: r.number,
      projectId: r.projectId,
      subject: r.subject,
      question: r.question,
      raisedTo: r.raisedTo,
      status: r.status,
      dueDate: formatDateOnly(r.dueDate),
      response: r.response ?? null,
      respondedAt: r.respondedAt instanceof Date ? r.respondedAt.toISOString() : r.respondedAt ?? null,
      attachmentFileId: r.attachmentFileId ?? null,
      createdById: r.createdById,
      createdBy: r.createdBy ? { id: r.createdBy.id, name: r.createdBy.name } : undefined,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    };
  }

  private serializeSiteInstruction(si: any) {
    return {
      id: si.id,
      number: si.number,
      projectId: si.projectId,
      instructionType: si.instructionType,
      referenceNo: si.referenceNo ?? null,
      subject: si.subject,
      description: si.description,
      issuedBy: si.issuedBy,
      issuedDate: formatDateOnly(si.issuedDate),
      hasCostImpact: Boolean(si.hasCostImpact),
      hasTimeImpact: Boolean(si.hasTimeImpact),
      status: si.status,
      variationOrderId: si.variationOrderId ?? null,
      variationOrder: si.variationOrder
        ? { id: si.variationOrder.id, number: si.variationOrder.number, status: si.variationOrder.status }
        : null,
      attachmentFileId: si.attachmentFileId ?? null,
      createdById: si.createdById,
      createdBy: si.createdBy ? { id: si.createdBy.id, name: si.createdBy.name } : undefined,
      createdAt: si.createdAt instanceof Date ? si.createdAt.toISOString() : si.createdAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Drawings
  // ---------------------------------------------------------------------------

  async listDrawings(
    user: AuthUser,
    projectId: string,
    query: { discipline?: string; includeSuperseded?: boolean },
  ) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const rows = await this.prisma.projectDrawing.findMany({
      where: {
        projectId,
        ...(query.discipline ? { discipline: query.discipline as any } : {}),
        ...(query.includeSuperseded ? {} : { status: { not: DrawingStatus.SUPERSEDED } as any }),
      },
      include: { file: true, uploadedBy: true },
      orderBy: [{ drawingNumber: 'asc' }, { revisionNo: 'desc' }],
    });

    return {
      items: rows.map((d: any) => this.serializeDrawing(d)),
      total: rows.length,
    };
  }

  async createDrawing(user: AuthUser, projectId: string, dto: DrawingInput) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    await this.filesService.verifyAndMarkReady(dto.fileId);

    const id = uuidv7();
    const issueDateStr = dto.issueDate || getKlTodayDateStr();
    const created = await this.prisma.projectDrawing.create({
      data: {
        id,
        projectId,
        rootId: id,
        drawingNumber: dto.drawingNumber.trim().toUpperCase(),
        title: dto.title.trim(),
        discipline: dto.discipline,
        revisionNo: 0,
        revisionLabel: formatDrawingRevisionLabel(0),
        status: dto.status ?? DrawingStatus.FOR_CONSTRUCTION,
        issueDate: new Date(`${issueDateStr}T00:00:00.000Z`),
        fileId: dto.fileId,
        notes: dto.notes?.trim() || null,
        uploadedById: user.id,
      },
      include: { file: true, uploadedBy: true },
    });
    const serialized = this.serializeDrawing(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectDrawing',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async reviseDrawing(user: AuthUser, id: string, dto: DrawingReviseInput) {
    const source = await this.prisma.projectDrawing.findUnique({ where: { id } });
    if (!source) throw AppException.notFound('NOT_FOUND', 'Drawing not found');
    await this.projectAccessService.assertMember(user, source.projectId);

    await this.filesService.verifyAndMarkReady(dto.fileId);

    const rootId = source.rootId ?? source.id;
    const siblings = await this.prisma.projectDrawing.findMany({ where: { rootId } });
    const maxRev = siblings.reduce(
      (max: number, r: any) => Math.max(max, Number(r.revisionNo ?? 0)),
      Number(source.revisionNo ?? 0),
    );
    const nextRev = maxRev + 1;
    const issueDateStr = dto.issueDate || getKlTodayDateStr();

    return this.prisma.$transaction(async (tx: any) => {
      // Mark all previous revisions SUPERSEDED
      await tx.projectDrawing.updateMany({
        where: { rootId },
        data: { status: DrawingStatus.SUPERSEDED },
      });

      const newId = uuidv7();
      const created = await tx.projectDrawing.create({
        data: {
          id: newId,
          projectId: source.projectId,
          rootId,
          drawingNumber: source.drawingNumber,
          title: dto.title?.trim() || source.title,
          discipline: source.discipline,
          revisionNo: nextRev,
          revisionLabel: formatDrawingRevisionLabel(nextRev),
          status: dto.status ?? DrawingStatus.FOR_CONSTRUCTION,
          issueDate: new Date(`${issueDateStr}T00:00:00.000Z`),
          fileId: dto.fileId,
          notes: dto.notes?.trim() || null,
          uploadedById: user.id,
        },
        include: { file: true, uploadedBy: true },
      });

      const serialized = this.serializeDrawing(created);
      await this.auditService.log(
        {
          userId: user.id,
          entity: 'ProjectDrawing',
          entityId: newId,
          action: 'REVISE',
          after: serialized,
        },
        tx,
      );
      return serialized;
    });
  }

  // ---------------------------------------------------------------------------
  // RFIs
  // ---------------------------------------------------------------------------

  async listRfis(user: AuthUser, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const rows = await this.prisma.projectRfi.findMany({
      where: { projectId },
      include: { createdBy: true },
      orderBy: [{ createdAt: 'desc' }],
    });
    return { items: rows.map((r: any) => this.serializeRfi(r)), total: rows.length };
  }

  async createRfi(user: AuthUser, projectId: string, dto: RfiInput) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { company: true },
    });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    if (dto.attachmentFileId) {
      await this.filesService.verifyAndMarkReady(dto.attachmentFileId);
    }

    const existingCount = await this.prisma.projectRfi.count({ where: { projectId } });
    const number = formatRfiNumber(project.code, existingCount + 1, project.company?.code);
    const id = uuidv7();

    const created = await this.prisma.projectRfi.create({
      data: {
        id,
        number,
        projectId,
        subject: dto.subject.trim(),
        question: dto.question.trim(),
        raisedTo: dto.raisedTo.trim(),
        status: dto.status ?? RfiStatus.OPEN,
        dueDate: dto.dueDate ? new Date(`${dto.dueDate}T00:00:00.000Z`) : null,
        response: dto.response?.trim() || null,
        respondedAt: dto.response?.trim() ? new Date() : null,
        attachmentFileId: dto.attachmentFileId ?? null,
        createdById: user.id,
      },
      include: { createdBy: true },
    });
    const serialized = this.serializeRfi(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectRfi',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async updateRfi(user: AuthUser, id: string, dto: RfiInput) {
    const existing = await this.prisma.projectRfi.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'RFI not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    if (dto.attachmentFileId && dto.attachmentFileId !== existing.attachmentFileId) {
      await this.filesService.verifyAndMarkReady(dto.attachmentFileId);
    }

    const hasNewResponse = Boolean(dto.response?.trim()) && !existing.respondedAt;
    const updated = await this.prisma.projectRfi.update({
      where: { id },
      data: {
        subject: dto.subject.trim(),
        question: dto.question.trim(),
        raisedTo: dto.raisedTo.trim(),
        status: dto.status ?? existing.status,
        dueDate: dto.dueDate ? new Date(`${dto.dueDate}T00:00:00.000Z`) : null,
        response: dto.response?.trim() || null,
        respondedAt: hasNewResponse ? new Date() : existing.respondedAt,
        attachmentFileId: dto.attachmentFileId ?? existing.attachmentFileId,
      },
      include: { createdBy: true },
    });
    const serialized = this.serializeRfi(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'ProjectRfi',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }

  // ---------------------------------------------------------------------------
  // Site Instructions (AI / CVI / EI)
  // ---------------------------------------------------------------------------

  async listSiteInstructions(user: AuthUser, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    const rows = await this.prisma.siteInstruction.findMany({
      where: { projectId },
      include: { createdBy: true, variationOrder: true },
      orderBy: [{ issuedDate: 'desc' }, { createdAt: 'desc' }],
    });
    return {
      items: rows.map((si: any) => this.serializeSiteInstruction(si)),
      total: rows.length,
    };
  }

  async createSiteInstruction(user: AuthUser, projectId: string, dto: SiteInstructionInput) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { company: true },
    });
    if (!project) throw AppException.notFound('NOT_FOUND', 'Project not found');
    await this.projectAccessService.assertMember(user, projectId);

    if (dto.attachmentFileId) {
      await this.filesService.verifyAndMarkReady(dto.attachmentFileId);
    }

    const existingCount = await this.prisma.siteInstruction.count({ where: { projectId } });
    const number = formatSiteInstructionNumber(
      project.code,
      existingCount + 1,
      project.company?.code,
    );
    const id = uuidv7();
    const issuedDateStr = dto.issuedDate || getKlTodayDateStr();

    const created = await this.prisma.siteInstruction.create({
      data: {
        id,
        number,
        projectId,
        instructionType: dto.instructionType,
        referenceNo: dto.referenceNo?.trim() || null,
        subject: dto.subject.trim(),
        description: dto.description.trim(),
        issuedBy: dto.issuedBy.trim(),
        issuedDate: new Date(`${issuedDateStr}T00:00:00.000Z`),
        hasCostImpact: Boolean(dto.hasCostImpact),
        hasTimeImpact: Boolean(dto.hasTimeImpact),
        status: dto.status ?? 'OPEN',
        variationOrderId: dto.variationOrderId ?? null,
        attachmentFileId: dto.attachmentFileId ?? null,
        createdById: user.id,
      },
      include: { createdBy: true, variationOrder: true },
    });
    const serialized = this.serializeSiteInstruction(created);
    await this.auditService.log({
      userId: user.id,
      entity: 'SiteInstruction',
      entityId: id,
      action: 'CREATE',
      after: serialized,
    });
    return serialized;
  }

  async updateSiteInstruction(user: AuthUser, id: string, dto: SiteInstructionInput) {
    const existing = await this.prisma.siteInstruction.findUnique({ where: { id } });
    if (!existing) throw AppException.notFound('NOT_FOUND', 'Site instruction not found');
    await this.projectAccessService.assertMember(user, existing.projectId);

    if (dto.attachmentFileId && dto.attachmentFileId !== existing.attachmentFileId) {
      await this.filesService.verifyAndMarkReady(dto.attachmentFileId);
    }

    const issuedDateStr = dto.issuedDate || formatDateOnly(existing.issuedDate) || getKlTodayDateStr();
    const updated = await this.prisma.siteInstruction.update({
      where: { id },
      data: {
        instructionType: dto.instructionType,
        referenceNo: dto.referenceNo?.trim() || null,
        subject: dto.subject.trim(),
        description: dto.description.trim(),
        issuedBy: dto.issuedBy.trim(),
        issuedDate: new Date(`${issuedDateStr}T00:00:00.000Z`),
        hasCostImpact: Boolean(dto.hasCostImpact),
        hasTimeImpact: Boolean(dto.hasTimeImpact),
        status: dto.status ?? existing.status,
        variationOrderId: dto.variationOrderId ?? null,
        attachmentFileId: dto.attachmentFileId ?? existing.attachmentFileId,
      },
      include: { createdBy: true, variationOrder: true },
    });
    const serialized = this.serializeSiteInstruction(updated);
    await this.auditService.log({
      userId: user.id,
      entity: 'SiteInstruction',
      entityId: id,
      action: 'UPDATE',
      after: serialized,
    });
    return serialized;
  }
}
