import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiService } from '../ai/ai.service.js';
import { GenerationError } from '../ai/types.js';
import { DocumentMessage } from './document-message.entity.js';
import { DocumentRequest } from './document-request.entity.js';
import { MIME_TYPES, OUTPUT_FORMATS } from './formats.js';
import { StorageService } from './storage.service.js';
import { StoredFile } from './stored-file.entity.js';

/**
 * Traite les demandes en arrière-plan. La table MySQL sert de file d'attente :
 * une demande en attente survit donc à un redémarrage. Prévu pour une seule instance du serveur.
 */
@Injectable()
export class GenerationWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger(GenerationWorker.name);
  private readonly concurrency: number;
  private running = 0;
  private wakeRequested = false;

  constructor(
    @InjectRepository(DocumentRequest) private readonly requests: Repository<DocumentRequest>,
    @InjectRepository(StoredFile) private readonly files: Repository<StoredFile>,
    @InjectRepository(DocumentMessage) private readonly messages: Repository<DocumentMessage>,
    private readonly storage: StorageService,
    private readonly ai: AiService,
    config: ConfigService,
  ) {
    this.concurrency = Number(config.get('WORKER_CONCURRENCY', 2));
  }

  async onApplicationBootstrap(): Promise<void> {
    // Pas de relance automatique : l'appel interrompu a déjà pu être facturé.
    for (const { id } of await this.requests.findBy({ status: 'processing' })) {
      await this.fail(id, 'Le travail a été interrompu par un redémarrage du serveur. Relancez-le.');
    }
    this.wake();
  }

  /** À appeler dès qu'une demande passe en attente. */
  wake(): void {
    // Si tout est occupé, on revérifie la file dès qu'une place se libère.
    this.wakeRequested = this.running >= this.concurrency;
    while (this.running < this.concurrency) {
      this.running++;
      void this.drain().finally(() => {
        this.running--;
        if (this.wakeRequested) this.wake();
      });
    }
  }

  private async drain(): Promise<void> {
    try {
      for (let next = await this.claimNext(); next; next = await this.claimNext()) {
        await this.process(next);
      }
    } catch (error) {
      this.logger.error("Erreur de la file d'attente", error);
    }
  }

  private async claimNext(): Promise<DocumentRequest | null> {
    for (;;) {
      const candidate = await this.requests.findOne({
        where: { status: 'pending' },
        order: { createdAt: 'ASC' },
      });
      if (!candidate) return null;
      // Le filtre sur le statut garantit qu'une seule tâche obtient la demande.
      const { affected } = await this.requests.update(
        { id: candidate.id, status: 'pending' },
        { status: 'processing' },
      );
      if (affected) return candidate;
    }
  }

  private async process(request: DocumentRequest): Promise<void> {
    const storedKeys: string[] = [];
    try {
      const stored = await this.files.find({
        where: { requestId: request.id },
        select: {
          id: true,
          messageId: true,
          kind: true,
          name: true,
          mimeType: true,
          size: true,
          storageKey: true,
        },
        order: { kind: 'ASC', name: 'ASC' }, // l'ordre de l'enum place le modèle en premier
      });
      const previous = stored.filter((file) => file.kind === 'output');
      const messages = await this.messages.find({
        where: { requestId: request.id },
        order: { createdAt: 'ASC' },
      });
      const lastMessage = messages.at(-1);
      const saved = await this.requests.findOne({
        where: { id: request.id },
        select: { id: true, draft: true },
      });
      const result = await this.ai.generate({
        draft: saved?.draft ?? undefined,
        title: request.title,
        instructions: request.instructions,
        formats: request.formats,
        addedFormats: lastMessage?.addedFormats ?? undefined,
        files: stored.map((file) => ({
          role: file.kind,
          isNew: file.messageId !== null && file.messageId === lastMessage?.id,
          name: file.name,
          mimeType: file.mimeType,
          size: file.size,
          path: this.storage.pathOf(file.storageKey),
        })),
        conversation:
          previous.length > 0
            ? [
                { role: 'assistant' as const, content: request.summary ?? '' },
                ...messages.map((message) => ({
                  role: message.role,
                  content: withAttachments(message, stored),
                })),
              ]
            : undefined,
      });

      const outputs: StoredFile[] = [];
      for (const { name, format, content } of result.files) {
        const storageKey = await this.storage.write(content);
        storedKeys.push(storageKey);
        outputs.push(
          this.files.create({
            requestId: request.id,
            kind: 'output',
            name,
            mimeType: MIME_TYPES[format],
            size: content.length,
            storageKey,
          }),
        );
      }
      const replaced = previous.filter((old) => isReplaced(old, previous, outputs));
      await this.requests.manager.transaction(async (manager) => {
        await manager.save(outputs);
        if (replaced.length > 0) await manager.delete(StoredFile, replaced.map((file) => file.id));
        if (previous.length > 0) {
          await manager.save(
            this.messages.create({
              requestId: request.id,
              role: 'assistant',
              content: result.summary || 'Le document est à jour.',
            }),
          );
        }
        await manager.update(DocumentRequest, request.id, {
          status: 'completed',
          draft: (result.draft ?? null) as object,
          // Un format demandé dans la conversation s'ajoute à ceux du départ.
          formats: OUTPUT_FORMATS.filter(
            (format) =>
              request.formats.includes(format) || result.files.some((file) => file.format === format),
          ),
          ...(previous.length === 0 && { summary: result.summary }),
          finishedAt: new Date(),
        });
      });
      storedKeys.length = 0;
      await this.storage.remove(replaced.map((file) => file.storageKey));
    } catch (error) {
      await this.storage.remove(storedKeys);
      this.logger.error(`Échec de la demande ${request.id}`, error);
      await this.fail(
        request.id,
        error instanceof GenerationError
          ? error.message
          : 'Une erreur inattendue est survenue pendant la génération.',
      );
    }
  }

  /** Une amélioration ratée ne retire pas le document déjà livré. */
  private async fail(requestId: string, message: string): Promise<void> {
    const delivered = await this.files.existsBy({ requestId, kind: 'output' });
    if (delivered) {
      await this.messages.save(
        this.messages.create({ requestId, role: 'error', content: message }),
      );
    }
    await this.requests.update(requestId, {
      status: delivered ? 'completed' : 'failed',
      error: delivered ? null : message,
      finishedAt: new Date(),
    });
  }
}

/** Cite les fichiers joints, pour que l'IA sache de quoi parle le message. */
function withAttachments({ id, content }: DocumentMessage, files: StoredFile[]): string {
  const names = files.filter((file) => file.messageId === id).map((file) => `« ${file.name} »`);
  return names.length > 0 ? `${content}\n(Fichiers joints à ce message : ${names.join(', ')})` : content;
}

/** Même nom, ou seul fichier de ce format : la nouvelle version prend sa place. */
function isReplaced(old: StoredFile, previous: StoredFile[], outputs: StoredFile[]): boolean {
  if (outputs.some((file) => file.name === old.name)) return true;
  const sameFormat = (file: StoredFile) => file.mimeType === old.mimeType;
  return previous.filter(sameFormat).length === 1 && outputs.some(sameFormat);
}
