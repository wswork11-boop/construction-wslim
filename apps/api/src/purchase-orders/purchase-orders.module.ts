import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { FilesModule } from '../files/files.module';
import { PdfModule } from '../pdf/pdf.module';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  imports: [CompanyModule, FilesModule, PdfModule, ExpensesModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService],
  exports: [PurchaseOrdersService],
})
export class PurchaseOrdersModule {}
