import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Settings } from './settings.entity.js';

/** Affichées tant que l'administrateur n'a rien enregistré dans les réglages. */
const DEFAULT_CONTACT = {
  contactEmail: 'salamjeanlouis3@gmail.com',
  contactPhone: '+225 07 98 27 89 81',
  contactPhone2: '+225 05 56 79 17 73',
};

export interface SiteSettings {
  signupsOpen: boolean;
  documentsOpen: boolean;
  dailyLimit: number;
  contactEmail: string | null;
  contactPhone: string | null;
  contactPhone2: string | null;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Settings) private readonly settings: Repository<Settings>,
    private readonly config: ConfigService,
  ) {}

  async get(): Promise<SiteSettings> {
    const saved = await this.settings.findOneBy({ id: 1 });
    const { contactEmail, contactPhone, contactPhone2 } = saved ?? DEFAULT_CONTACT;
    return {
      signupsOpen: saved?.signupsOpen ?? true,
      documentsOpen: saved?.documentsOpen ?? true,
      dailyLimit: saved?.dailyLimit ?? Number(this.config.get('MAX_DOCUMENTS_PER_DAY', 20)),
      contactEmail,
      contactPhone,
      contactPhone2,
    };
  }

  async update(changes: SiteSettings): Promise<SiteSettings> {
    const { signupsOpen, documentsOpen, dailyLimit, contactEmail, contactPhone, contactPhone2 } = changes;
    await this.settings.save({
      id: 1,
      signupsOpen,
      documentsOpen,
      dailyLimit,
      contactEmail,
      contactPhone,
      contactPhone2,
    });
    return this.get();
  }

  async checkSignupsOpen(): Promise<void> {
    if (!(await this.get()).signupsOpen) {
      throw new ForbiddenException('Les inscriptions sont fermées pour le moment.');
    }
  }

  async checkDocumentsOpen(): Promise<void> {
    if (!(await this.get()).documentsOpen) {
      throw new ForbiddenException('La rédaction de documents est suspendue pour le moment. Réessayez plus tard.');
    }
  }
}
