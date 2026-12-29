import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { ContactMessage } from '../contact/contact-message.entity.js';
import { DocumentRequest, type RequestStatus } from '../documents/document-request.entity.js';
import { DocumentsService } from '../documents/documents.service.js';
import { StorageService } from '../documents/storage.service.js';
import { StoredFile } from '../documents/stored-file.entity.js';
import { User } from '../users/user.entity.js';
import type { DocumentsQueryDto, MessagesQueryDto, UpdateUserDto, UsersQueryDto } from './admin.dto.js';

const PAGE_SIZE = 20;
const STATUSES: Record<DocumentsQueryDto['filter'], RequestStatus[] | null> = {
  all: null,
  running: ['pending', 'processing'],
  completed: ['completed'],
  failed: ['failed'],
};
// Sans caractères qui se confondent (0/O, 1/l/I) : le mot de passe est dicté ou recopié.
const PASSWORD_CHARACTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const nameOf = ({ firstName, lastName }: User) => [firstName, lastName].filter(Boolean).join(' ');
/** Le texte cherché est pris tel quel, même s'il contient % ou _. */
const contains = (text: string) => `%${text.trim().replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @InjectRepository(DocumentRequest) private readonly requests: Repository<DocumentRequest>,
    @InjectRepository(StoredFile) private readonly files: Repository<StoredFile>,
    @InjectRepository(ContactMessage) private readonly contactMessages: Repository<ContactMessage>,
    private readonly documentsService: DocumentsService,
    private readonly storage: StorageService,
  ) {}

  async me(id: string) {
    const [user, admins, unread] = await Promise.all([
      this.findUser(id),
      this.usersRepository.countBy({ isAdmin: true }),
      this.contactMessages.countBy({ isRead: false }),
    ]);
    return { id, name: nameOf(user), email: user.email, admins, unread };
  }

  async users({ search, page, filter }: UsersQueryDto) {
    const query = this.usersRepository.createQueryBuilder('user');
    // Les administrateurs ont leur propre filtre et ne comptent pas parmi les utilisateurs.
    query.where('user.isAdmin = :isAdmin', { isAdmin: filter === 'admin' });
    if (filter === 'blocked') query.andWhere('user.blocked = true');
    if (filter === 'active') query.andWhere('user.blocked = false');
    if (search.trim()) {
      query.andWhere(
        `(user.email LIKE :search OR user.phone LIKE :search
          OR CONCAT_WS(' ', user.firstName, user.lastName, user.firstName) LIKE :search)`,
        { search: contains(search) },
      );
    }
    const [users, total] = await query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id')
      .skip((page - 1) * PAGE_SIZE)
      .take(PAGE_SIZE)
      .getManyAndCount();
    const counts = await this.countDocuments(users.map((user) => user.id));
    return {
      total,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      items: users.map((user) => ({ ...user, name: nameOf(user), documents: counts.get(user.id) ?? 0 })),
    };
  }

  async user(id: string) {
    const user = await this.findUser(id);
    const [counts, storage, documents] = await Promise.all([
      this.countDocuments([id]),
      this.files
        .createQueryBuilder('file')
        .innerJoin('file.request', 'request')
        .where('request.userId = :id', { id })
        .select('COALESCE(SUM(file.size), 0)', 'bytes')
        .getRawOne<{ bytes: string }>(),
      this.requests.find({
        where: { userId: id },
        select: { id: true, formats: true, status: true, createdAt: true },
        order: { createdAt: 'DESC' },
        take: 50,
      }),
    ]);
    return {
      ...user,
      name: nameOf(user),
      documents: counts.get(id) ?? 0,
      storage: Number(storage?.bytes ?? 0),
      latest: documents,
    };
  }

  async updateUser(adminId: string, id: string, { blocked, dailyLimit }: UpdateUserDto) {
    await this.findUser(id);
    if (blocked && id === adminId) {
      throw new ConflictException('Vous ne pouvez pas suspendre votre propre compte.');
    }
    if (blocked !== undefined || dailyLimit !== undefined) {
      await this.usersRepository.update(id, { blocked, dailyLimit });
    }
    return this.user(id);
  }

  async resetPassword(adminId: string, id: string): Promise<{ password: string }> {
    const user = await this.findUser(id);
    if (user.isAdmin && id !== adminId) {
      throw new ConflictException("Le mot de passe d'un autre administrateur ne se change pas ici.");
    }
    const password = Array.from(
      { length: 12 },
      () => PASSWORD_CHARACTERS[randomInt(PASSWORD_CHARACTERS.length)],
    ).join('');
    await this.usersRepository.update(id, { passwordHash: await bcrypt.hash(password, 12) });
    return { password };
  }

  async removeUser(adminId: string, id: string): Promise<void> {
    const user = await this.findUser(id);
    if (id === adminId) throw new ConflictException('Vous ne pouvez pas supprimer votre propre compte.');
    if (user.isAdmin) throw new ConflictException('Un compte administrateur ne se supprime pas ici.');
    if (await this.requests.existsBy({ userId: id, status: 'processing' })) {
      throw new ConflictException("L'IA rédige un document pour ce compte. Attendez la fin.");
    }
    const files = await this.files.find({
      where: { request: { userId: id } },
      select: { id: true, storageKey: true },
    });
    await this.usersRepository.delete(id);
    await this.storage.remove(files.map((file) => file.storageKey));
  }

  /** Suivi seulement : ni titre, ni texte, ni fichier. Les documents restent privés. */
  async documents({ search, page, filter }: DocumentsQueryDto) {
    const query = this.requests
      .createQueryBuilder('request')
      .innerJoin('request.user', 'user')
      .select([
        'request.id',
        'request.formats',
        'request.status',
        'request.createdAt',
        'user.id',
        'user.firstName',
        'user.lastName',
      ]);
    const statuses = STATUSES[filter];
    if (statuses) query.andWhere('request.status IN (:...statuses)', { statuses });
    if (search.trim()) {
      query.andWhere(
        `(user.email LIKE :search
          OR CONCAT_WS(' ', user.firstName, user.lastName, user.firstName) LIKE :search)`,
        { search: contains(search) },
      );
    }
    const [requests, total] = await query
      .orderBy('request.createdAt', 'DESC')
      .addOrderBy('request.id')
      .skip((page - 1) * PAGE_SIZE)
      .take(PAGE_SIZE)
      .getManyAndCount();
    return {
      total,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      items: requests.map(({ user, ...request }) => ({ ...request, user: { id: user.id, name: nameOf(user) } })),
    };
  }

  async retryDocument(id: string): Promise<void> {
    const { userId } = await this.findRequest(id);
    await this.documentsService.retry(userId, id);
  }

  async cancelDocument(id: string): Promise<void> {
    await this.findRequest(id);
    await this.documentsService.cancel(id);
  }

  async removeDocument(id: string): Promise<void> {
    const { userId } = await this.findRequest(id);
    await this.documentsService.remove(userId, id);
  }

  async messages({ search, page, filter }: MessagesQueryDto) {
    const query = this.contactMessages.createQueryBuilder('message');
    if (filter === 'unread') query.andWhere('message.isRead = false');
    if (search.trim()) {
      query.andWhere(
        '(message.name LIKE :search OR message.replyTo LIKE :search OR message.content LIKE :search)',
        { search: contains(search) },
      );
    }
    const [items, total] = await query
      .orderBy('message.createdAt', 'DESC')
      .addOrderBy('message.id')
      .skip((page - 1) * PAGE_SIZE)
      .take(PAGE_SIZE)
      .getManyAndCount();
    return { total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), items };
  }

  async readMessage(id: string, isRead: boolean): Promise<void> {
    await this.contactMessages.update(id, { isRead });
  }

  async removeMessage(id: string): Promise<void> {
    await this.contactMessages.delete(id);
  }

  private async findUser(id: string): Promise<User> {
    const user = await this.usersRepository.findOneBy({ id });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    return user;
  }

  private async findRequest(id: string): Promise<DocumentRequest> {
    const request = await this.requests.findOneBy({ id });
    if (!request) throw new NotFoundException('Document introuvable.');
    return request;
  }

  private async countDocuments(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.requests
      .createQueryBuilder('request')
      .select('request.userId', 'userId')
      .addSelect('COUNT(*)', 'count')
      .where({ userId: In(userIds) })
      .groupBy('request.userId')
      .getRawMany<{ userId: string; count: string }>();
    return new Map(rows.map(({ userId, count }) => [userId, Number(count)]));
  }
}
