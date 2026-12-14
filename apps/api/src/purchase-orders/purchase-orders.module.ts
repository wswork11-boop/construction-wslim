import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { PdfModule } from '../pdf/pdf.module';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  imports: [CompanyModule, PdfModule, ExpensesModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService],
  exports: [PurchaseOrdersService],
})
export class PurchaseOrdersModule {}
