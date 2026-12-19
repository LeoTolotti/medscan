import { createAnthropicExtractor } from './adapters/anthropic.js';
import { createMockExtractor } from './adapters/mock.js';
import { createOllamaExtractor } from './adapters/ollama.js';
import { AllProvidersFailedError, ProviderError } from './errors.js';
import { PROMPT_VERSION } from './prompt.js';
import {
  PROVIDERS,
  type ExtractionInput,
  type ExtractionOutcome,
  type FetchLike,
  type ProviderName,
  type VisionExtractor,
} from './types.js';

/** Model used when AI_MODEL is not set for a provider. */
export const DEFAULT_MODELS: Record<ProviderName, string> = {
  anthropic: 'claude-sonnet-5-5',
  ollama: 'qwen2.5vl:7b',
  mock: 'mock',
};

export interface AiConfig {
  /** Main provider, e.g. AI_PROVIDER=anthropic */
  provider: ProviderName;
  /** Model of the main provider; defaults per provider */
  model?: string;
  /** Providers tried in order when the main one fails, e.g. AI_FALLBACK=ollama,mock */
  fallback?: ProviderName[];
  anthropicApiKey?: string;
  ollamaHost?: string;
  /** Per-provider timeout in milliseconds */
  timeoutMs?: number;
  fetch?: FetchLike;
}

export function parseProviderList(value: string | undefined): ProviderName[] {
  if (!value) return [];
  return value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      if (!(PROVIDERS as readonly string[]).includes(p)) {
        throw new Error(`Unknown AI provider "${p}". Use one of: ${PROVIDERS.join(', ')}`);
      }
      return p as ProviderName;
    });
}

function createExtractor(provider: ProviderName, model: string, config: AiConfig): VisionExtractor {
  switch (provider) {
    case 'anthropic':
      if (!config.anthropicApiKey) {
        throw new Error('ANTHROPIC_API_KEY is required when anthropic is a configured provider');
      }
      return createAnthropicExtractor({
        apiKey: config.anthropicApiKey,
        model,
        fetch: config.fetch,
      });
    case 'ollama':
      return createOllamaExtractor({ model, host: config.ollamaHost, fetch: config.fetch });
    case 'mock':
      return createMockExtractor();
  }
}

/**
 * Builds the provider chain from configuration. Switching AI is a matter of changing
 * environment variables, never code.
 */
export function createExtractorChain(config: AiConfig) {
  const main = createExtractor(
    config.provider,
    config.model ?? DEFAULT_MODELS[config.provider],
    config,
  );
  const fallbacks = (config.fallback ?? [])
    .filter((p) => p !== config.provider)
    .map((p) => createExtractor(p, DEFAULT_MODELS[p], config));
  return new ExtractorChain([main, ...fallbacks], config.timeoutMs ?? 30_000);
}

export class ExtractorChain {
  constructor(
    readonly extractors: VisionExtractor[],
    private readonly timeoutMs: number,
  ) {
    if (extractors.length === 0) throw new Error('At least one extractor is required');
  }

  /** Tries each provider in order until one returns an answer that fits the schema. */
  async extract(input: ExtractionInput): Promise<ExtractionOutcome> {
    const failed: ExtractionOutcome['failed'] = [];

    for (const extractor of this.extractors) {
      const started = performance.now();
      try {
        const result = await extractor.extract(input, AbortSignal.timeout(this.timeoutMs));
        return {
          result,
          provider: extractor.provider,
          model: extractor.model,
          promptVersion: PROMPT_VERSION,
          latencyMs: Math.round(performance.now() - started),
          failed,
        };
      } catch (err) {
        failed.push({
          provider: extractor.provider,
          model: extractor.model,
          error: describe(err),
        });
      }
    }

    throw new AllProvidersFailedError(failed);
  }
}

function describe(err: unknown): string {
  if (err instanceof ProviderError) return err.message;
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return 'timeout';
  }
  return err instanceof Error ? err.message : String(err);
}
