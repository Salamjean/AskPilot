import { extname } from 'node:path';
import type { OutputFormat } from '../documents/formats.js';

export interface InputFile {
  /** « output » : version actuelle du document, à améliorer. */
  role: 'template' | 'source' | 'output';
  /** Joint au message à traiter. */
  isNew?: boolean;
  name: string;
  mimeType: string;
  size: number;
  path: string;
}

export interface GenerationInput {
  title: string;
  instructions: string;
  formats: OutputFormat[];
  /** Seuls types à produire quand on complète un document déjà livré. */
  addedFormats?: OutputFormat[];
  files: InputFile[];
  /** Présente quand le document est déjà livré : le dernier message est la demande à traiter. */
  conversation?: { role: 'user' | 'assistant' | 'error'; content: string }[];
  /** Contenu rédigé la fois précédente, tel que rendu par `GenerationResult.draft`. */
  draft?: unknown;
}

export interface GeneratedFile {
  name: string;
  format: OutputFormat;
  content: Buffer;
}

export interface GenerationResult {
  files: GeneratedFile[];
  summary: string;
  draft?: unknown;
}

export interface DocumentGenerator {
  generate(input: GenerationInput): Promise<GenerationResult>;
}

/** Erreur dont le message peut être montré tel quel à l'utilisateur. */
export class GenerationError extends Error {}

export const extensionOf = (name: string) => extname(name).slice(1).toLowerCase();
