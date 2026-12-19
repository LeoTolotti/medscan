import { describe, expect, it } from 'vitest';
import { createAnthropicExtractor } from '../src/adapters/anthropic.js';
import { ProviderError } from '../src/errors.js';
import { input, stubFetch, validResult } from './fixtures.js';

const toolAnswer = (toolInput: unknown) => ({
  content: [{ type: 'tool_use', name: 'record_extraction', input: toolInput }],
});

describe('anthropic adapter', () => {
  it('sends the image and forces the extraction tool', async () => {
    const { fn, calls } = stubFetch(200, toolAnswer(validResult));
    const extractor = createAnthropicExtractor({ apiKey: 'k', model: 'claude-x', fetch: fn });

    await extractor.extract(input);

    expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/messages');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('k');
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body.model).toBe('claude-x');
    expect(body.tool_choice).toEqual({ type: 'tool', name: 'record_extraction' });
    expect(body.tools[0].input_schema.type).toBe('object');
    expect(body.messages[0].content[0].source).toMatchObject({
      type: 'base64',
      media_type: 'image/jpeg',
      data: input.image.toString('base64'),
    });
    expect(body.system).toContain('Portuguese');
    expect(body.system).toContain('medicine_box');
  });

  it('returns the validated extraction', async () => {
    const { fn } = stubFetch(200, toolAnswer(validResult));
    const extractor = createAnthropicExtractor({ apiKey: 'k', model: 'm', fetch: fn });
    await expect(extractor.extract(input)).resolves.toEqual(validResult);
  });

  it('rejects an answer outside the schema', async () => {
    const { fn } = stubFetch(200, toolAnswer({ ...validResult, documentType: 'x_ray' }));
    const extractor = createAnthropicExtractor({ apiKey: 'k', model: 'm', fetch: fn });
    await expect(extractor.extract(input)).rejects.toThrow(/outside the schema at documentType/);
  });

  it('rejects an answer without the tool call', async () => {
    const { fn } = stubFetch(200, { content: [{ type: 'text' }] });
    const extractor = createAnthropicExtractor({ apiKey: 'k', model: 'm', fetch: fn });
    await expect(extractor.extract(input)).rejects.toBeInstanceOf(ProviderError);
  });

  it('marks client errors as not retryable and server errors as retryable', async () => {
    const bad = createAnthropicExtractor({ apiKey: 'k', model: 'm', fetch: stubFetch(400, {}).fn });
    const down = createAnthropicExtractor({
      apiKey: 'k',
      model: 'm',
      fetch: stubFetch(529, {}).fn,
    });
    await expect(bad.extract(input)).rejects.toMatchObject({ retryable: false });
    await expect(down.extract(input)).rejects.toMatchObject({ retryable: true });
  });
});
