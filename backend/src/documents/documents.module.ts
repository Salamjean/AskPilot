import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { AiService } from '../ai/ai.service.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { OpenRouterClient } from '../ai/openrouter/openrouter.client.js';
import { OpenRouterService } from '../ai/openrouter/openrouter.service.js';
import { DocumentMessage } from './document-message.entity.js';
import { DocumentRequest } from './document-request.entity.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { GenerationWorker } from './generation.worker.js';
import { StorageService } from './storage.service.js';
import { StoredFile } from './stored-file.entity.js';

const MAX_FILE_SIZE = 25 * 1024 * 1024;

@Module({
  providers: [StorageService],
  exports: [StorageService],
})
class StorageModule {}

@Module({
  imports: [
    TypeOrmModule.forFeature([DocumentRequest, DocumentMessage, StoredFile]),
    StorageModule,
    MulterModule.registerAsync({
      imports: [StorageModule],
      inject: [StorageService],
      useFactory: (storage: StorageService) => ({
        storage: diskStorage({
          destination: storage.root,
          filename: (_req, _file, done) => done(null, randomUUID()),
        }),
        limits: { fileSize: MAX_FILE_SIZE },
        defParamCharset: 'utf8', // conserve les accents des noms de fichiers
      }),
    }),
  ],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    GenerationWorker,
    AiService,
    OpenRouterClient,
    OpenRouterService,
    ClaudeService,
  ],
  exports: [DocumentsService, StorageModule, TypeOrmModule],
})
export class DocumentsModule {}
