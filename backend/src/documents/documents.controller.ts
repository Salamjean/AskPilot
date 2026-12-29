import {
  Body,
  CallHandler,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  Injectable,
  NestInterceptor,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { catchError, from, type Observable, switchMap, throwError } from 'rxjs';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { SettingsService } from '../settings/settings.service.js';
import { CreateDocumentDto } from './create-document.dto.js';
import { SendMessageDto } from './send-message.dto.js';
import { DocumentsService } from './documents.service.js';
import { StorageService } from './storage.service.js';

type Uploads = { template?: Express.Multer.File[]; sources?: Express.Multer.File[] };

/** Efface les fichiers déjà reçus quand la demande est refusée (formulaire invalide, limite…). */
@Injectable()
class CleanupUploadsOnError implements NestInterceptor {
  constructor(private readonly storage: StorageService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { files } = context.switchToHttp().getRequest<Request>() as { files?: Uploads };
    return next.handle().pipe(
      catchError((error) => {
        const keys = Object.values(files ?? {}).flatMap((list) => list.map((f) => f.filename));
        return from(this.storage.remove(keys)).pipe(switchMap(() => throwError(() => error)));
      }),
    );
  }
}

@Controller()
@UseGuards(AuthGuard)
export class DocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly settings: SettingsService,
  ) {}

  @Post('documents')
  @UseGuards(ThrottlerGuard)
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'template', maxCount: 1 },
      { name: 'sources', maxCount: 10 },
    ]),
    CleanupUploadsOnError,
  )
  create(
    @UserId() userId: string,
    @Body() dto: CreateDocumentDto,
    @UploadedFiles() uploads: Uploads | undefined,
  ) {
    return this.documents.create(userId, dto, uploads ?? {});
  }

  @Get('documents')
  findAll(@UserId() userId: string) {
    return this.documents.findAll(userId);
  }

  @Get('documents/:id')
  findOne(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.findOne(userId, id);
  }

  @Post('documents/:id/retry')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async retry(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.settings.checkDocumentsOpen();
    return this.documents.retry(userId, id);
  }

  /** JSON, ou formulaire quand des fichiers sont joints au message. */
  @Post('documents/:id/messages')
  @UseGuards(ThrottlerGuard)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'sources', maxCount: 10 }]), CleanupUploadsOnError)
  sendMessage(
    @UserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @UploadedFiles() uploads: Uploads | undefined,
  ) {
    return this.documents.sendMessage(userId, id, dto, uploads?.sources);
  }

  @Delete('documents/:id')
  @HttpCode(204)
  remove(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.remove(userId, id);
  }

  @Get('files/:id')
  async download(
    @UserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { path, name } = await this.documents.getDownload(userId, id);
    res.download(path, name);
  }
}
