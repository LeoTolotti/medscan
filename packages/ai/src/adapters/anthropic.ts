import type { ExtractionResult } from '@medscan/shared';
import { ProviderError } from '../errors.js';
import { buildPrompt, extractionJsonSchema, parseExtraction } from '../prompt.js';
import type { ExtractionInput, FetchLike, VisionExtractor } from '../types.js';

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  maxTokens?: number;
  fetch?: FetchLike;
}

const TOOL_NAME = 'record_extraction';

interface AnthropicResponse {
  content?: { type: string; name?: string; input?: unknown }[];
  stop_reason?: string;
}

/** Claude through the Messages API, with structured output forced through a tool call. */
export function createAnthropicExtractor(options: AnthropicOptions): VisionExtractor {
  const fetchFn = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? 'https://api.anthropic.com';

  return {
    provider: 'anthropic',
    model: options.model,
    async extract(input: ExtractionInput, signal?: AbortSignal): Promise<ExtractionResult> {
      const res = await fetchFn(`${baseUrl}/v1/messages`, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: options.maxTokens ?? 2048,
          temperature: 0,
          system: buildPrompt(input.language, input.documentType),
          tools: [
            {
              name: TOOL_NAME,
              description: 'Record the medications extracted from the image.',
              input_schema: extractionJsonSchema,
            },
          ],
          tool_choice: { type: 'tool', name: TOOL_NAME },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: input.mimeType,
                    data: input.image.toString('base64'),
                  },
                },
                { type: 'text', text: 'Extract the medications from this image.' },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        // 4xx other than rate limit means our request is wrong: trying again will not help
        const retryable = res.status === 429 || res.status >= 500;
        throw new ProviderError('anthropic', `HTTP ${res.status}`, retryable);
      }

      const body = (await res.json()) as AnthropicResponse;
      const toolUse = body.content?.find((c) => c.type === 'tool_use' && c.name === TOOL_NAME);
      if (!toolUse) throw new ProviderError('anthropic', 'no tool_use block in the answer');
      return parseExtraction('anthropic', toolUse.input);
    },
  };
}
