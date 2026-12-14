import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ProjectBudgetInputSchema,
  Role,
  VendorInputSchema,
  VendorListQuerySchema,
} from '@construction/shared';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { parseWithZod } from '../common/zod';
import { VendorsService } from './vendors.service';

@ApiTags('Vendors & Cost Control')
@ApiBearerAuth()
@Controller()
export class VendorsController {
  constructor(private readonly vendorsService: VendorsService) {}

  @Get('vendors')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async listVendors(@Query() query: unknown) {
    const parsed = parseWithZod(VendorListQuerySchema, query);
    return this.vendorsService.list(parsed);
  }

  @Post('vendors')
  @Roles(Role.OWNER, Role.OFFICE)
  async createVendor(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const dto = parseWithZod(VendorInputSchema, body);
    return this.vendorsService.create(user, dto);
  }

  @Get('vendors/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async getVendor(@Param('id') id: string) {
    return this.vendorsService.getById(id);
  }

  @Put('vendors/:id')
  @Roles(Role.OWNER, Role.OFFICE)
  async updateVendor(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(VendorInputSchema, body);
    return this.vendorsService.update(user, id, dto);
  }

  @Delete('vendors/:id')
  @Roles(Role.OWNER, Role.OFFICE)
  async deactivateVendor(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.vendorsService.deactivate(user, id);
  }

  @Get('projects/:id/budget')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async getProjectBudget(@CurrentUser() user: AuthUser, @Param('id') projectId: string) {
    return this.vendorsService.getProjectBudget(user, projectId);
  }

  @Put('projects/:id/budget')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async replaceProjectBudget(
    @CurrentUser() user: AuthUser,
    @Param('id') projectId: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(ProjectBudgetInputSchema, body);
    return this.vendorsService.replaceProjectBudget(user, projectId, dto);
  }

  @Get('projects/:id/cost-control')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async getProjectCostControl(@CurrentUser() user: AuthUser, @Param('id') projectId: string) {
    return this.vendorsService.getProjectCostControl(user, projectId);
  }
}
