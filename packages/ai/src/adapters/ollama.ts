import type { ExtractionResult } from '@medscan/shared';
import { ProviderError } from '../errors.js';
import { buildPrompt, extractionJsonSchema, parseExtraction } from '../prompt.js';
import type { ExtractionInput, FetchLike, VisionExtractor } from '../types.js';

export interface OllamaOptions {
  model: string;
  host?: string;
  fetch?: FetchLike;
}

interface OllamaResponse {
  message?: { content?: string };
}

/** A local vision model through Ollama's chat API, with JSON-schema structured output. */
export function createOllamaExtractor(options: OllamaOptions): VisionExtractor {
  const fetchFn = options.fetch ?? fetch;
  const host = (options.host ?? 'http://127.0.0.1:11434').replace(/\/$/, '');

  return {
    provider: 'ollama',
    model: options.model,
    async extract(input: ExtractionInput, signal?: AbortSignal): Promise<ExtractionResult> {
      const res = await fetchFn(`${host}/api/chat`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: options.model,
          stream: false,
          format: extractionJsonSchema,
          options: { temperature: 0 },
          messages: [
            { role: 'system', content: buildPrompt(input.language, input.documentType) },
            {
              role: 'user',
              content: 'Extract the medications from this image.',
              images: [input.image.toString('base64')],
            },
          ],
        }),
      });

      if (!res.ok) throw new ProviderError('ollama', `HTTP ${res.status}`, res.status >= 500);

      const body = (await res.json()) as OllamaResponse;
      const content = body.message?.content;
      if (!content) throw new ProviderError('ollama', 'empty answer');

      let json: unknown;
      try {
        json = JSON.parse(content);
      } catch {
        throw new ProviderError('ollama', 'answer is not valid JSON');
      }
      return parseExtraction('ollama', json);
    },
  };
}
