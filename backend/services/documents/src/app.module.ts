import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { OutboxWorker } from './outbox.worker';

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService, OutboxWorker],
})
export class AppModule {}
