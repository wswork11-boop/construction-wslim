import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  DrawingInputSchema,
  DrawingListQuerySchema,
  DrawingReviseInputSchema,
  RfiInputSchema,
  Role,
  SiteInstructionInputSchema,
} from '@construction/shared';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { parseWithZod } from '../common/zod';
import { DocumentControlService } from './document-control.service';

@ApiTags('Document Control')
@ApiBearerAuth()
@Controller()
export class DocumentControlController {
  constructor(private readonly docService: DocumentControlService) {}

  @Get('projects/:id/drawings')
  async listDrawings(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Query() query: unknown,
  ) {
    const parsed = parseWithZod(DrawingListQuerySchema, query);
    return this.docService.listDrawings(user, projectId, parsed);
  }

  @Post('projects/:id/drawings')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async createDrawing(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(DrawingInputSchema, body);
    return this.docService.createDrawing(user, projectId, dto);
  }

  @Post('drawings/:id/revise')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.CREATED)
  async reviseDrawing(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(DrawingReviseInputSchema, body);
    return this.docService.reviseDrawing(user, id, dto);
  }

  @Get('projects/:id/rfis')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async listRfis(@CurrentUser() user: AuthUser, @Param('id') projectId: string) {
    return this.docService.listRfis(user, projectId);
  }

  @Post('projects/:id/rfis')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async createRfi(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(RfiInputSchema, body);
    return this.docService.createRfi(user, projectId, dto);
  }

  @Put('rfis/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async updateRfi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(RfiInputSchema, body);
    return this.docService.updateRfi(user, id, dto);
  }

  @Get('projects/:id/site-instructions')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async listSiteInstructions(@CurrentUser() user: AuthUser, @Param('id') projectId: string) {
    return this.docService.listSiteInstructions(user, projectId);
  }

  @Post('projects/:id/site-instructions')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async createSiteInstruction(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(SiteInstructionInputSchema, body);
    return this.docService.createSiteInstruction(user, projectId, dto);
  }

  @Put('site-instructions/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async updateSiteInstruction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(SiteInstructionInputSchema, body);
    return this.docService.updateSiteInstruction(user, id, dto);
  }
}
