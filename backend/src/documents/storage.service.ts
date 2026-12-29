import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** Fichiers sur le disque, sous un nom aléatoire : le nom d'origine ne sert jamais de chemin. */
@Injectable()
export class StorageService {
  readonly root: string;

  constructor(config: ConfigService) {
    this.root = resolve(config.get('UPLOAD_DIR', 'uploads'));
    mkdirSync(this.root, { recursive: true });
  }

  pathOf(storageKey: string): string {
    return join(this.root, storageKey);
  }

  async write(content: Buffer): Promise<string> {
    const storageKey = randomUUID();
    await writeFile(this.pathOf(storageKey), content);
    return storageKey;
  }

  async remove(storageKeys: string[]): Promise<void> {
    await Promise.all(storageKeys.map((key) => rm(this.pathOf(key), { force: true })));
  }
}
