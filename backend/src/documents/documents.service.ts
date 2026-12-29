import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { SettingsService } from '../settings/settings.service.js';
import { User } from '../users/user.entity.js';
import type { CreateDocumentDto } from './create-document.dto.js';
import type { SendMessageDto } from './send-message.dto.js';
import { DocumentMessage } from './document-message.entity.js';
import { DocumentRequest } from './document-request.entity.js';
import { GenerationWorker } from './generation.worker.js';
import { StorageService } from './storage.service.js';
import { StoredFile, type FileKind } from './stored-file.entity.js';

const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(DocumentRequest) private readonly requests: Repository<DocumentRequest>,
    @InjectRepository(StoredFile) private readonly files: Repository<StoredFile>,
    @InjectRepository(DocumentMessage) private readonly messages: Repository<DocumentMessage>,
    private readonly storage: StorageService,
    private readonly worker: GenerationWorker,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly settings: SettingsService,
  ) {}

  async create(
    userId: string,
    dto: CreateDocumentDto,
    uploads: { template?: Express.Multer.File[]; sources?: Express.Multer.File[] },
  ): Promise<DocumentRequest> {
    await this.settings.checkDocumentsOpen();
    await this.checkDailyLimit(userId);

    const saved = await this.requests.manager.transaction(async (manager) => {
      const request = await manager.save(
        this.requests.create({
          userId,
          title: dto.title,
          instructions: dto.instructions,
          formats: dto.formats,
        }),
      );
      await manager.save([
        ...(uploads.template ?? []).map((upload) => this.toFile(upload, 'template', request.id)),
        ...(uploads.sources ?? []).map((upload) => this.toFile(upload, 'source', request.id)),
      ]);
      return request;
    });

    this.worker.wake();
    return this.findOne(userId, saved.id);
  }

  findAll(userId: string): Promise<DocumentRequest[]> {
    return this.requests.find({
      where: { userId },
      relations: { files: true },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async findOne(userId: string, id: string): Promise<DocumentRequest> {
    const request = await this.requests.findOne({
      where: { id, userId },
      relations: { files: true, messages: true },
      order: { messages: { createdAt: 'ASC' } },
    });
    if (!request) throw new NotFoundException('Document introuvable.');
    return request;
  }

  async retry(userId: string, id: string): Promise<DocumentRequest> {
    await this.findOne(userId, id);
    const { affected } = await this.requests.update(
      { id, userId, status: 'failed' },
      { status: 'pending', error: null, finishedAt: null },
    );
    if (!affected) throw new ConflictException('Seule une demande en échec peut être relancée.');
    this.worker.wake();
    return this.findOne(userId, id);
  }

  /** Retire de la file une demande que l'IA n'a pas encore commencée. */
  async cancel(id: string): Promise<void> {
    // Prise comme le ferait une tâche : l'IA ne peut plus la commencer.
    const { affected } = await this.requests.update({ id, status: 'pending' }, { status: 'processing' });
    if (!affected) throw new ConflictException('Seule une demande en attente peut être annulée.');
    await this.worker.fail(id, "Demande annulée par l'administrateur.");
  }

  /** Demande une amélioration : l'IA repart des fichiers actuels et de la conversation. */
  async sendMessage(
    userId: string,
    id: string,
    { content, addedFormats }: SendMessageDto,
    attachments: Express.Multer.File[] = [],
  ): Promise<DocumentRequest> {
    const { formats } = await this.findOne(userId, id);
    if (addedFormats?.some((format) => formats.includes(format))) {
      throw new ConflictException('Le document existe déjà dans ce format.');
    }
    await this.settings.checkDocumentsOpen();
    await this.checkDailyLimit(userId);
    await this.requests.manager.transaction(async (manager) => {
      const { affected } = await manager.update(
        DocumentRequest,
        { id, userId, status: 'completed' },
        { status: 'pending' },
      );
      if (!affected) throw new ConflictException("Attendez que l'IA ait terminé.");
      const message = await manager.save(
        this.messages.create({ requestId: id, role: 'user', content, addedFormats }),
      );
      await manager.save(attachments.map((upload) => this.toFile(upload, 'source', id, message.id)));
    });
    this.worker.wake();
    return this.findOne(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const request = await this.findOne(userId, id);
    if (request.status === 'processing') {
      throw new ConflictException('Attendez la fin de la génération avant de supprimer.');
    }
    const files = await this.files.find({
      where: { requestId: id },
      select: { id: true, storageKey: true },
    });
    await this.requests.delete({ id, userId });
    await this.storage.remove(files.map((file) => file.storageKey));
  }

  async getDownload(userId: string, fileId: string): Promise<{ path: string; name: string }> {
    const file = await this.files.findOne({
      where: { id: fileId, request: { userId } },
      select: { id: true, name: true, storageKey: true },
    });
    if (!file) throw new NotFoundException('Fichier introuvable.');
    return { path: this.storage.pathOf(file.storageKey), name: file.name };
  }

  private toFile(
    upload: Express.Multer.File,
    kind: FileKind,
    requestId: string,
    messageId: string | null = null,
  ): StoredFile {
    return this.files.create({
      requestId,
      messageId,
      kind,
      name: upload.originalname.slice(-255),
      mimeType: upload.mimetype.slice(0, 150),
      size: upload.size,
      storageKey: upload.filename,
    });
  }

  /** Chaque demande consomme du crédit IA : on borne ce qu'un compte peut dépenser. */
  private async checkDailyLimit(userId: string): Promise<void> {
    const createdAt = MoreThan(new Date(Date.now() - DAY));
    const [user, site, documents, improvements] = await Promise.all([
      this.users.findOneBy({ id: userId }),
      this.settings.get(),
      this.requests.countBy({ userId, createdAt }),
      this.messages.countBy({ role: 'user', createdAt, request: { userId } }),
    ]);
    const limit = user?.dailyLimit ?? site.dailyLimit;
    if (documents + improvements >= limit) {
      throw new HttpException(
        `Limite de ${limit} demandes par 24 h atteinte. Réessayez plus tard.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
