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
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PoRejectSchema,
  PurchaseOrderInputSchema,
  PurchaseOrderListQuerySchema,
  Role,
} from '@construction/shared';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { parseWithZod } from '../common/zod';
import { PurchaseOrdersService } from './purchase-orders.service';

@ApiTags('Purchase Orders')
@ApiBearerAuth()
@Controller()
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Get('purchase-orders')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async list(@CurrentUser() user: AuthUser, @Query() query: unknown) {
    const parsed = parseWithZod(PurchaseOrderListQuerySchema, query);
    return this.purchaseOrdersService.list(user, parsed);
  }

  @Post('purchase-orders')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const dto = parseWithZod(PurchaseOrderInputSchema, body);
    return this.purchaseOrdersService.create(user, dto);
  }

  @Get('purchase-orders/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async getById(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.getById(user, id);
  }

  @Put('purchase-orders/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(PurchaseOrderInputSchema, body);
    return this.purchaseOrdersService.update(user, id, dto);
  }

  @Delete('purchase-orders/:id')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async delete(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.delete(user, id);
  }

  @Post('purchase-orders/:id/issue')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.OK)
  async issue(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.issue(user, id);
  }

  @Post('purchase-orders/:id/submit-approval')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.OK)
  async submitForApproval(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.submitForApproval(user, id);
  }

  @Post('purchase-orders/:id/approve')
  @Roles(Role.OWNER, Role.OFFICE)
  @HttpCode(HttpStatus.OK)
  async approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.approve(user, id);
  }

  @Post('purchase-orders/:id/reject')
  @Roles(Role.OWNER, Role.OFFICE)
  @HttpCode(HttpStatus.OK)
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseWithZod(PoRejectSchema, body);
    return this.purchaseOrdersService.reject(user, id, dto);
  }

  @Post('purchase-orders/:id/revert-to-draft')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.OK)
  async revertToDraft(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.revertToDraft(user, id);
  }

  @Post('purchase-orders/:id/cancel')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  @HttpCode(HttpStatus.OK)
  async cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.cancel(user, id);
  }

  @Post('purchase-orders/:id/convert-to-expense')
  @Roles(Role.OWNER, Role.OFFICE)
  @HttpCode(HttpStatus.CREATED)
  async convertToExpense(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.purchaseOrdersService.convertToExpense(user, id);
  }

  @Get('purchase-orders/:id/pdf')
  @Roles(Role.OWNER, Role.OFFICE, Role.PROJECT_MANAGER)
  async getPdf(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: any,
  ) {
    const pdfBuffer = await this.purchaseOrdersService.generatePdf(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="purchase-order-${id}.pdf"`);
    res.status(HttpStatus.OK).send(pdfBuffer);
  }
}
