import {
  Body,
  Controller,
  Delete,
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
  EotInputSchema,
  MilestoneInputSchema,
  Role,
  SnagInputSchema,
  SnagListQuerySchema,
} from '@construction/shared';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { parseWithZod } from '../common/zod';
import { ProgrammeService } from './programme.service';

@ApiTags('Programme & Snags')
@ApiBearerAuth()
@Controller()
export class ProgrammeController {
  constructor(private readonly programmeService: ProgrammeService) {}

  @Get('projects/:id/programme')
  async getProgramme(@CurrentUser() user: AuthUser, @Param('id') projectId: string) {
    return this.programmeService.getProgramme(user, projectId);
  }

  @Post('projects/:id/milestones')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async createMilestone(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(MilestoneInputSchema, body);
    return this.programmeService.createMilestone(user, projectId, dto);
  }

  @Put('milestones/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async updateMilestone(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(MilestoneInputSchema, body);
    return this.programmeService.updateMilestone(user, id, dto);
  }

  @Delete('milestones/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async deleteMilestone(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.programmeService.deleteMilestone(user, id);
  }

  @Post('projects/:id/eots')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async createEot(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(EotInputSchema, body);
    return this.programmeService.createEot(user, projectId, dto);
  }

  @Put('eots/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async updateEot(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(EotInputSchema, body);
    return this.programmeService.updateEot(user, id, dto);
  }

  @Get('projects/:id/snags')
  async listSnags(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Query() query: unknown,
  ) {
    const parsed = parseWithZod(SnagListQuerySchema, query);
    return this.programmeService.listSnags(user, projectId, parsed);
  }

  @Post('projects/:id/snags')
  async createSnag(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(SnagInputSchema, body);
    return this.programmeService.createSnag(user, projectId, dto);
  }

  @Put('snags/:id')
  async updateSnag(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(SnagInputSchema, body);
    return this.programmeService.updateSnag(user, id, dto);
  }

  @Post('snags/:id/close')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.OK)
  async closeSnag(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.programmeService.closeSnag(user, id);
  }
}
