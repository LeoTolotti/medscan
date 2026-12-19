import { describe, expect, it } from 'vitest';
import {
  ExtractorChain,
  MOCK_RESULT,
  type ExtractionInput,
  type VisionExtractor,
} from '@medscan/ai';
import { scanResponseSchema } from '@medscan/shared';
import { JPEG, multipartBody, PNG, registerUser, useTestApp } from './helpers.js';

const seen: ExtractionInput[] = [];
const recording: VisionExtractor = {
  provider: 'mock',
  model: 'recording',
  extract: async (input) => {
    seen.push(input);
    return { ...MOCK_RESULT, language: input.language };
  },
};

const ctx = useTestApp({
  env: { SCAN_MAX_BYTES: '1024' },
  extractor: new ExtractorChain([recording], 1000),
});

const scan = (token: string, content: Buffer, query = '', field = 'image') => {
  const { payload, headers } = multipartBody(content, field);
  return ctx.app.inject({
    method: 'POST',
    url: `/scan${query}`,
    payload,
    headers: { ...headers, authorization: `Bearer ${token}` },
  });
};

describe('POST /scan', () => {
  it('returns the extraction, the fields to confirm and logs the scan without the image', async () => {
    const { token, userId } = await registerUser(ctx.app);

    const res = await scan(token, JPEG);

    expect(res.statusCode).toBe(200);
    const body = scanResponseSchema.parse(res.json());
    expect(body.result.medications[0]!.name.value).toBe('Amoxicillin');
    expect(body.lowConfidence).toEqual(['medications.0.instructions']);
    expect(body).toMatchObject({
      provider: 'mock',
      model: 'recording',
      promptVersion: 'extraction.v1',
    });

    const rows = await ctx.db.scan.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: body.scanId, medicationCount: 1, fallbackCount: 0 });
    expect(Object.keys(rows[0]!)).not.toContain('image');
  });

  it('detects the real image type and uses the user locale by default', async () => {
    const { token } = await registerUser(ctx.app, 'it');
    seen.length = 0;

    await scan(token, PNG);

    expect(seen[0]).toMatchObject({ mimeType: 'image/png', language: 'it' });
    expect(seen[0]!.documentType).toBeUndefined();
  });

  it('passes the document type and language hints', async () => {
    const { token } = await registerUser(ctx.app);
    seen.length = 0;

    await scan(token, JPEG, '?documentType=pharmacy_label&language=es');

    expect(seen[0]).toMatchObject({ documentType: 'pharmacy_label', language: 'es' });
  });

  it('requires authentication', async () => {
    const { payload, headers } = multipartBody(JPEG);
    const res = await ctx.app.inject({ method: 'POST', url: '/scan', payload, headers });
    expect(res.statusCode).toBe(401);
  });

  it('rejects files that are not images, whatever the name says', async () => {
    const { token } = await registerUser(ctx.app);
    const res = await scan(token, Buffer.from('%PDF-1.7 not an image'));
    expect(res.statusCode).toBe(415);
  });

  it('rejects images above the size limit', async () => {
    const { token } = await registerUser(ctx.app);
    const res = await scan(token, Buffer.concat([JPEG, Buffer.alloc(2048)]));
    expect(res.statusCode).toBe(413);
  });

  it('rejects a missing image field or a non-multipart body', async () => {
    const { token } = await registerUser(ctx.app);
    const wrongField = await scan(token, JPEG, '', 'photo');
    const json = await ctx.app.inject({
      method: 'POST',
      url: '/scan',
      payload: { image: 'x' },
      headers: { authorization: `Bearer ${token}` },
    });
    expect(wrongField.statusCode).toBe(400);
    expect(json.statusCode).toBe(400);
  });

  it('rejects an unknown document type hint', async () => {
    const { token } = await registerUser(ctx.app);
    const res = await scan(token, JPEG, '?documentType=x_ray');
    expect(res.statusCode).toBe(400);
  });
});
