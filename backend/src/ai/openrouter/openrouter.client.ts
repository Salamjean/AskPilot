import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GenerationError } from '../types.js';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/** Réponse inexploitable : on essaie le modèle suivant. */
export class BadReplyError extends Error {}

/** Échec propre à un modèle ; `status` vaut 0 s'il a été trop lent. */
class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// Modèles gratuits (« :free »), du plus capable au plus sûr en secours. Liste relevée fin 2026 :
// OpenRouter en retire et en ajoute souvent, voir https://openrouter.ai/models?q=free
const DEFAULT_MODELS = [
  'z-ai/glm-5.3:free',
  'prime-intellect/intellect-4:free',
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
].join(',');

const MAX_OUTPUT_TOKENS = 32_000;

@Injectable()
export class OpenRouterClient {
  private readonly logger = new Logger(OpenRouterClient.name);
  private readonly models: string[];
  private readonly url: string;
  private readonly silence: number;
  private readonly total: number;

  constructor(private readonly config: ConfigService) {
    this.models = config
      .get<string>('OPENROUTER_MODELS', DEFAULT_MODELS)
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean);
    this.url = `${config.get<string>('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1')}/chat/completions`;
    this.silence = Number(config.get('AI_SWITCH_AFTER_SECONDS', 45)) * 1000;
    this.total = Number(config.get('AI_MODEL_MAX_SECONDS', 300)) * 1000;
  }

  /**
   * Interroge les modèles dans l'ordre. On passe au suivant quand l'un d'eux est lent, saturé,
   * en panne, ou quand `parse` refuse sa réponse.
   */
  async complete<T>(messages: ChatMessage[], parse: (reply: string) => Promise<T>): Promise<T> {
    const key = this.config.get<string>('OPENROUTER_API_KEY');
    if (!key) {
      throw new GenerationError(
        "Le service d'IA n'est pas configuré : la clé OPENROUTER_API_KEY manque côté serveur.",
      );
    }
    const failures: Error[] = [];
    for (const model of this.models) {
      const start = Date.now();
      try {
        const result = await parse(await this.ask(key, model, messages));
        this.logger.log(`${model} : réponse en ${Math.round((Date.now() - start) / 1000)} s`);
        return result;
      } catch (error) {
        if (!(error instanceof ModelError || error instanceof BadReplyError)) throw error;
        failures.push(error);
        this.logger.warn(`${model} écarté après ${Math.round((Date.now() - start) / 1000)} s : ${error.message}`);
        if (error instanceof ModelError) {
          if (error.status === 401) {
            throw new GenerationError("La clé OPENROUTER_API_KEY du serveur n'est pas valide.");
          }
          // Le quota du jour vaut pour tous les modèles gratuits : inutile d'insister.
          if (error.status === 429 && /per[- ]day|daily/i.test(error.message)) {
            throw new GenerationError(
              "La limite quotidienne des modèles d'IA gratuits est atteinte. Réessayez demain.",
            );
          }
        }
      }
    }
    throw new GenerationError(this.explain(failures));
  }

  private explain(failures: Error[]): string {
    const statuses = failures.map((error) => (error instanceof ModelError ? error.status : -1));
    if (statuses.length > 0 && statuses.every((status) => status === 404)) {
      return "Aucun modèle d'IA gratuit n'est accessible. Vérifiez OPENROUTER_MODELS et les réglages de confidentialité du compte OpenRouter.";
    }
    if (statuses.includes(-1)) {
      return "Aucun modèle d'IA n'a donné de réponse exploitable. Relancez, ou découpez une demande très longue.";
    }
    return "Tous les modèles d'IA gratuits sont saturés ou trop lents. Relancez dans quelques minutes.";
  }

  private async ask(key: string, model: string, messages: ChatMessage[]): Promise<string> {
    const abort = new AbortController();
    let reason = '';
    const stop = (message: string) => {
      reason = message;
      abort.abort();
    };
    const deadline = setTimeout(() => stop('trop long à terminer'), this.total);
    let quiet: NodeJS.Timeout | undefined;
    // Remis à zéro à chaque morceau de texte ou de réflexion reçu.
    const active = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => stop('trop lent à répondre'), this.silence);
    };
    active();
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        signal: abort.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          max_tokens: MAX_OUTPUT_TOKENS,
          response_format: { type: 'json_object' },
          reasoning: { effort: this.config.get<string>('AI_EFFORT', 'medium') },
          // « deny » écarte les fournisseurs qui conservent les textes ou s'en servent pour l'entraînement.
          provider: {
            data_collection: this.config.get('OPENROUTER_PRIVATE') === 'true' ? 'deny' : 'allow',
          },
        }),
      });
      if (!response.ok || !response.body) {
        const body = await response.text();
        throw new ModelError(`erreur ${response.status} ${body.slice(0, 500)}`, response.status);
      }
      return await this.read(response.body, active);
    } catch (error) {
      if (error instanceof ModelError || error instanceof BadReplyError) throw error;
      throw new ModelError(reason || `connexion interrompue (${(error as Error).message})`, 0);
    } finally {
      clearTimeout(deadline);
      clearTimeout(quiet);
      abort.abort();
    }
  }

  /** Lit le flux SSE. Les lignes « : OPENROUTER PROCESSING » ne comptent pas comme une activité. */
  private async read(body: ReadableStream<Uint8Array>, active: () => void): Promise<string> {
    const decoder = new TextDecoder();
    let buffer = '';
    let reply = '';
    let finish = '';
    for await (const chunk of body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) {
        const data = line.startsWith('data:') ? line.slice(5).trim() : '';
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data) as {
          error?: { code?: number; message?: string };
          choices?: { delta?: { content?: string; reasoning?: string }; finish_reason?: string }[];
        };
        if (event.error) {
          throw new ModelError(event.error.message ?? 'erreur en cours de réponse', Number(event.error.code) || 500);
        }
        const choice = event.choices?.[0];
        if (choice?.delta?.content || choice?.delta?.reasoning) active();
        reply += choice?.delta?.content ?? '';
        finish = choice?.finish_reason ?? finish;
      }
    }
    if (finish === 'length') throw new BadReplyError('réponse coupée, trop longue');
    if (!reply.trim()) throw new BadReplyError('réponse vide');
    return reply;
  }
}
