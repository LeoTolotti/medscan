import { describe, expect, it } from 'vitest';
import type { ExtractionResult } from '@medscan/shared';
import { AllProvidersFailedError } from '../src/errors.js';
import { PROMPT_VERSION } from '../src/prompt.js';
import { createExtractorChain, ExtractorChain, parseProviderList } from '../src/registry.js';
import type { VisionExtractor } from '../src/types.js';
import { input, validResult } from './fixtures.js';

const ok = (provider: 'anthropic' | 'ollama' | 'mock'): VisionExtractor => ({
  provider,
  model: `${provider}-model`,
  extract: async () => validResult,
});
const failing = (provider: 'anthropic' | 'ollama', message = 'HTTP 500'): VisionExtractor => ({
  provider,
  model: `${provider}-model`,
  extract: async () => {
    throw new Error(message);
  },
});
const slow = (provider: 'anthropic'): VisionExtractor => ({
  provider,
  model: 'slow',
  extract: (_input, signal) =>
    new Promise<ExtractionResult>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
    }),
});

describe('ExtractorChain', () => {
  it('returns the first provider that answers', async () => {
    const outcome = await new ExtractorChain([ok('anthropic'), ok('ollama')], 1000).extract(input);
    expect(outcome).toMatchObject({
      provider: 'anthropic',
      model: 'anthropic-model',
      promptVersion: PROMPT_VERSION,
      failed: [],
    });
    expect(outcome.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('falls back to the next provider and reports the failure', async () => {
    const outcome = await new ExtractorChain([failing('anthropic'), ok('ollama')], 1000).extract(
      input,
    );
    expect(outcome.provider).toBe('ollama');
    expect(outcome.failed).toEqual([
      { provider: 'anthropic', model: 'anthropic-model', error: 'HTTP 500' },
    ]);
  });

  it('treats a timeout as a failure', async () => {
    const outcome = await new ExtractorChain([slow('anthropic'), ok('mock')], 20).extract(input);
    expect(outcome.provider).toBe('mock');
    expect(outcome.failed[0]!.error).toBe('timeout');
  });

  it('throws when every provider fails', async () => {
    const chain = new ExtractorChain([failing('anthropic'), failing('ollama', 'down')], 1000);
    await expect(chain.extract(input)).rejects.toBeInstanceOf(AllProvidersFailedError);
  });
});

describe('createExtractorChain', () => {
  it('builds main provider plus fallbacks from configuration', () => {
    const chain = createExtractorChain({
      provider: 'anthropic',
      anthropicApiKey: 'k',
      fallback: ['ollama', 'anthropic', 'mock'],
    });
    expect(chain.extractors.map((e) => `${e.provider}:${e.model}`)).toEqual([
      'anthropic:claude-sonnet-5-5',
      'ollama:qwen2.5vl:7b',
      'mock:mock',
    ]);
  });

  it('uses AI_MODEL for the main provider', () => {
    const chain = createExtractorChain({ provider: 'ollama', model: 'llama3.2-vision' });
    expect(chain.extractors[0]!.model).toBe('llama3.2-vision');
  });

  it('requires the Anthropic key when Anthropic is configured', () => {
    expect(() => createExtractorChain({ provider: 'anthropic' })).toThrow(/ANTHROPIC_API_KEY/);
  });
});

describe('parseProviderList', () => {
  it('parses a comma-separated list', () => {
    expect(parseProviderList(' ollama, mock ')).toEqual(['ollama', 'mock']);
    expect(parseProviderList(undefined)).toEqual([]);
  });

  it('rejects unknown providers', () => {
    expect(() => parseProviderList('gpt')).toThrow(/Unknown AI provider "gpt"/);
  });
});
