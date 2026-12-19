import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { extractionResultSchema, type DocumentType, type Locale } from '@medscan/shared';
import { ProviderError } from './errors.js';

/** Bump together with the prompt file; stored with every scan so results stay comparable. */
export const PROMPT_VERSION = 'extraction.v1';

const template = readFileSync(
  fileURLToPath(new URL(`../prompts/${PROMPT_VERSION}.md`, import.meta.url)),
  'utf8',
);

const LANGUAGE_NAMES: Record<Locale, string> = {
  en: 'English',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
};

export function buildPrompt(language: Locale, documentType?: DocumentType): string {
  const hint = documentType
    ? `The user says this photo is a ${documentType}. Trust what you see if it disagrees.`
    : '';
  return template
    .replaceAll('{{language}}', LANGUAGE_NAMES[language])
    .replaceAll('{{documentTypeHint}}', hint)
    .trim();
}

/** JSON Schema of the extraction contract, for providers that support structured output. */
export const extractionJsonSchema: Record<string, unknown> = (() => {
  const schema = z.toJSONSchema(extractionResultSchema, { io: 'input' }) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
})();

/** Validates a provider answer against the shared contract. */
export function parseExtraction(provider: string, raw: unknown) {
  const parsed = extractionResultSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ProviderError(
      provider,
      `returned an answer outside the schema at ${first?.path.join('.') || '(root)'}: ${first?.message}`,
    );
  }
  return parsed.data;
}
