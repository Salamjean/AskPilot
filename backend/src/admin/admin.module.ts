import { Module } from '@nestjs/common';
import { ContactModule } from '../contact/contact.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { StatsService } from './stats.service.js';

@Module({
  imports: [DocumentsModule, ContactModule],
  controllers: [AdminController],
  providers: [AdminService, StatsService],
})
export class AdminModule {}
