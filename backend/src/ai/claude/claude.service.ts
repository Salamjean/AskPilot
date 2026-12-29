import Anthropic, { toFile } from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import { OUTPUT_FORMATS, type OutputFormat } from '../../documents/formats.js';
import {
  type DocumentGenerator,
  extensionOf,
  type GeneratedFile,
  GenerationError,
  type GenerationInput,
} from '../types.js';
import { SYSTEM_PROMPT } from './prompt.js';

type ContentBlock = Anthropic.Beta.BetaContentBlockParam;

// Au-delà de cette limite, l'appel est coupé pour ne pas dépenser sans fin.
const MAX_TURNS = 8;
const MB = 1024 * 1024;
const REMOTE_FILE_TTL = 24 * 60 * 60;
// Savoir-faire fournis par Anthropic pour produire de vrais fichiers bureautiques.
const OFFICE_SKILLS = ['docx', 'xlsx', 'pptx', 'pdf'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const ROLE_LABELS = { template: 'MODÈLE', source: 'données', output: 'VERSION ACTUELLE' };

/** Rédige et fabrique les fichiers avec l'API payante d'Anthropic. Activé par AI_PROVIDER=claude. */
@Injectable()
export class ClaudeService implements DocumentGenerator {
  private readonly logger = new Logger(ClaudeService.name);
  private readonly model: string;
  private readonly effort: 'low' | 'medium' | 'high';

  constructor(private readonly config: ConfigService) {
    this.model = config.get('AI_MODEL', 'claude-opus-5-6');
    this.effort = config.get('AI_EFFORT', 'medium');
  }

  async generate(input: GenerationInput): Promise<{ files: GeneratedFile[]; summary: string }> {
    const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
    if (!apiKey) {
      throw new GenerationError(
        "Le service d'IA n'est pas configuré : la clé ANTHROPIC_API_KEY manque côté serveur.",
      );
    }
    const client = new Anthropic({ apiKey });
    // Tous les fichiers distants (envoyés et produits) sont effacés à la fin.
    const remoteIds = new Set<string>();
    try {
      const content = await this.buildContent(client, input, remoteIds);
      const { outputIds, summary } = await this.converse(client, input, content, remoteIds);
      const files = await this.download(
        client,
        // La conversation peut demander un format de plus.
        input.addedFormats ?? (input.conversation ? OUTPUT_FORMATS : input.formats),
        outputIds,
      );
      if (files.length === 0 && !input.conversation) {
        throw new GenerationError(
          summary || "L'IA n'a produit aucun fichier. Précisez votre demande puis relancez.",
        );
      }
      return { files, summary };
    } catch (error) {
      throw this.toUserError(error);
    } finally {
      await Promise.allSettled([...remoteIds].map((id) => client.files.delete(id)));
    }
  }

  private async buildContent(
    client: Anthropic,
    { title, instructions, formats, addedFormats, files, conversation }: GenerationInput,
    remoteIds: Set<string>,
  ): Promise<ContentBlock[]> {
    const blocks: ContentBlock[] = [];
    const listing: string[] = [];

    for (const [index, file] of files.entries()) {
      // Préfixe unique : deux fichiers de même nom ne doivent pas s'écraser.
      const prefix = { template: 'modele', source: `source${index + 1}`, output: `actuel${index + 1}` }[
        file.role
      ];
      const remoteName = `${prefix}_${file.name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-150)}`;
      const uploaded = await client.files.upload({
        file: await toFile(createReadStream(file.path), remoteName, { type: file.mimeType }),
        expires_in_seconds: REMOTE_FILE_TTL,
      });
      remoteIds.add(uploaded.id);
      listing.push(`- ${remoteName} (${ROLE_LABELS[file.role]}${file.isNew ? ', jointe au dernier message' : ''}${file.role === 'output' ? `, à livrer sous le nom « ${file.name} »` : ''})`);
      blocks.push({ type: 'container_upload', file_id: uploaded.id });

      // PDF et images sont aussi montrés directement, pour que l'IA voie la mise en page.
      const source = { type: 'file' as const, file_id: uploaded.id };
      if (file.mimeType === 'application/pdf' && file.size <= 10 * MB) {
        blocks.push({ type: 'document', source, title: remoteName });
      } else if (IMAGE_TYPES.includes(file.mimeType) && file.size <= 5 * MB) {
        blocks.push({ type: 'image', source });
      }
    }

    const hasTemplate = files.some((file) => file.role === 'template');
    blocks.push({
      type: 'text',
      text: [
        `<titre>${title}</titre>`,
        `<formats>${formats.map((format) => `.${format}`).join(', ')}</formats>`,
        ...(addedFormats
          ? [`<formats_a_ajouter>${addedFormats.map((format) => `.${format}`).join(', ')}</formats_a_ajouter>`]
          : []),
        `<fichiers>\n${listing.join('\n') || 'Aucun fichier fourni.'}\n</fichiers>`,
        `<modele>${hasTemplate ? 'Un modèle est fourni : respecte-le.' : 'Aucun modèle : conçois la mise en page.'}</modele>`,
        `<demande>\n${instructions}\n</demande>`,
        ...(conversation ? [this.describeConversation(conversation)] : []),
      ].join('\n\n'),
    });
    return blocks;
  }

  private describeConversation(messages: NonNullable<GenerationInput['conversation']>): string {
    const speakers = { user: 'Utilisateur', assistant: 'Toi', error: 'Échec technique' };
    const history = messages
      .slice(-31, -1)
      .map(({ role, content }) => `${speakers[role]} : ${content}`)
      .join('\n\n');
    return `<conversation>\n${history}\n</conversation>\n\n<amelioration>\n${messages.at(-1)?.content}\n</amelioration>`;
  }

  /** Laisse l'IA travailler jusqu'à ce que chaque format demandé soit livré. */
  private async converse(
    client: Anthropic,
    { formats, addedFormats, files, conversation }: GenerationInput,
    content: ContentBlock[],
    remoteIds: Set<string>,
  ): Promise<{ outputIds: string[]; summary: string }> {
    const extensions = [...formats, ...files.map((file) => extensionOf(file.name))];
    const skills = OFFICE_SKILLS.filter(
      (skill) => conversation || extensions.includes(skill),
    ).map((skill_id) => ({
      type: 'anthropic' as const,
      skill_id,
      version: 'latest',
    }));
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content }];
    const outputIds: string[] = [];
    const delivered = new Set<string>();
    let containerId: string | undefined;
    let summary = '';
    let reminded = false;

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const message = await client.beta.messages
        .stream({
          model: this.model,
          max_tokens: 64_000,
          system: SYSTEM_PROMPT,
          output_config: { effort: this.effort },
          cache_control: { type: 'ephemeral' },
          container: { ...(containerId && { id: containerId }), skills },
          tools: [{ type: 'code_execution_20260521', name: 'code_execution' }],
          // Si un filtre de sécurité refuse à tort, un autre modèle prend le relais.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          messages,
        })
        .finalMessage();

      containerId = message.container?.id ?? containerId;
      this.logger.log(
        `Tour ${turn + 1} : ${message.stop_reason}, ${message.usage.input_tokens} jetons lus, ${message.usage.output_tokens} écrits`,
      );
      for (const id of this.findFileIds(message)) {
        remoteIds.add(id);
        outputIds.push(id);
        delivered.add(extensionOf((await client.files.retrieveMetadata(id)).filename));
      }

      if (message.stop_reason === 'refusal') {
        throw new GenerationError("L'IA a refusé de traiter cette demande.");
      }
      if (message.stop_reason === 'max_tokens') {
        throw new GenerationError('Le document demandé est trop long. Découpez-le en parties.');
      }
      messages.push({
        role: 'assistant',
        content: message.content as Anthropic.Beta.BetaContentBlockParam[],
      });
      if (message.stop_reason === 'pause_turn') continue;

      // Seul le texte placé après le dernier outil est le message de livraison.
      const lastTool = message.content.findLastIndex((block) => block.type.endsWith('_tool_result'));
      summary = message.content
        .slice(lastTool + 1)
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('')
        .trim();

      const missing = (addedFormats ?? formats).filter((format) => !delivered.has(format));
      if (missing.length === 0) return { outputIds, summary };
      // Une simple question dans la conversation n'appelle pas de nouveau fichier.
      if (conversation && !addedFormats && (reminded || outputIds.length === 0)) return { outputIds, summary };
      if (reminded) {
        throw new GenerationError(
          `L'IA n'a pas livré : ${missing.map((format) => `.${format}`).join(', ')}. ${summary}`.trim(),
        );
      }
      reminded = true;
      messages.push({
        role: 'user',
        content: `Il manque ces formats dans $OUTPUT_DIR : ${missing.map((format) => `.${format}`).join(', ')}. Produis-les et copie-les dans $OUTPUT_DIR. S'il manque une information, laisse un champ « [À compléter] » plutôt que de poser une question.`,
      });
    }
    throw new GenerationError('La génération a pris trop de temps. Simplifiez la demande.');
  }

  private findFileIds(message: Anthropic.Beta.BetaMessage): string[] {
    return message.content.flatMap((block) => {
      if (
        block.type === 'bash_code_execution_tool_result' &&
        block.content.type === 'bash_code_execution_result'
      ) {
        return block.content.content.map((output) => output.file_id);
      }
      if (
        block.type === 'code_execution_tool_result' &&
        block.content.type === 'code_execution_result'
      ) {
        return block.content.content.map((output) => output.file_id);
      }
      return [];
    });
  }

  private async download(
    client: Anthropic,
    formats: readonly OutputFormat[],
    fileIds: string[],
  ): Promise<GeneratedFile[]> {
    // Un fichier corrigé porte le même nom que sa première version : la dernière gagne.
    const latest = new Map<string, { id: string; format: OutputFormat }>();
    for (const id of fileIds) {
      const name = basename((await client.files.retrieveMetadata(id)).filename);
      const format = formats.find((candidate) => candidate === extensionOf(name));
      if (format) latest.set(name, { id, format });
    }
    return Promise.all(
      [...latest].map(async ([name, { id, format }]) => {
        const response = await client.files.download(id);
        return { name, format, content: Buffer.from(await response.arrayBuffer()) };
      }),
    );
  }

  private toUserError(error: unknown): unknown {
    if (!(error instanceof Anthropic.APIError)) return error;
    this.logger.error(`Erreur de l'API Claude (${error.status ?? 'réseau'}) : ${error.message}`);
    if (error instanceof Anthropic.AuthenticationError) {
      return new GenerationError("La clé ANTHROPIC_API_KEY du serveur n'est pas valide.");
    }
    if (error instanceof Anthropic.RateLimitError) {
      return new GenerationError("Le service d'IA est très sollicité. Relancez dans une minute.");
    }
    if (error instanceof Anthropic.BadRequestError) {
      return new GenerationError(
        "Le service d'IA a rejeté la demande (fichier illisible ou trop long, ou crédit épuisé).",
      );
    }
    return new GenerationError("Le service d'IA est momentanément indisponible. Relancez plus tard.");
  }
}
