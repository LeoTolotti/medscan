import { describe, expect, it } from 'vitest';
import { createOllamaExtractor } from '../src/adapters/ollama.js';
import { input, stubFetch, validResult } from './fixtures.js';

describe('ollama adapter', () => {
  it('sends the image with the JSON schema as format', async () => {
    const { fn, calls } = stubFetch(200, { message: { content: JSON.stringify(validResult) } });
    const extractor = createOllamaExtractor({
      model: 'qwen',
      host: 'http://gpu:11434/',
      fetch: fn,
    });

    await expect(extractor.extract(input)).resolves.toEqual(validResult);

    expect(calls[0]!.url).toBe('http://gpu:11434/api/chat');
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body.stream).toBe(false);
    expect(body.format.type).toBe('object');
    expect(body.messages[1].images).toEqual([input.image.toString('base64')]);
  });

  it('rejects invalid JSON', async () => {
    const { fn } = stubFetch(200, { message: { content: 'not json' } });
    const extractor = createOllamaExtractor({ model: 'qwen', fetch: fn });
    await expect(extractor.extract(input)).rejects.toThrow(/not valid JSON/);
  });
});
