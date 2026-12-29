import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClaudeService } from './claude/claude.service.js';
import { OpenRouterService } from './openrouter/openrouter.service.js';
import type { DocumentGenerator, GenerationInput, GenerationResult } from './types.js';

/** Confie la demande au fournisseur d'IA choisi par AI_PROVIDER. */
@Injectable()
export class AiService implements DocumentGenerator {
  private readonly provider: DocumentGenerator;

  constructor(config: ConfigService, openRouter: OpenRouterService, claude: ClaudeService) {
    this.provider = config.get('AI_PROVIDER') === 'claude' ? claude : openRouter;
  }

  generate(input: GenerationInput): Promise<GenerationResult> {
    return this.provider.generate(input);
  }
}
