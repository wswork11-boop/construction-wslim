import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { DocumentControlController } from './document-control.controller';
import { DocumentControlService } from './document-control.service';

@Module({
  imports: [FilesModule],
  controllers: [DocumentControlController],
  providers: [DocumentControlService],
  exports: [DocumentControlService],
})
export class DocumentControlModule {}
