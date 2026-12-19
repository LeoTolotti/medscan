import type { ExtractionInput } from '../src/types.js';
import { MOCK_RESULT } from '../src/adapters/mock.js';

export const input: ExtractionInput = {
  image: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
  mimeType: 'image/jpeg',
  language: 'pt',
  documentType: 'medicine_box',
};

export const validResult = MOCK_RESULT;

/** A fetch stub that records the request and answers with the given status and body. */
export function stubFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { fn, calls };
}
