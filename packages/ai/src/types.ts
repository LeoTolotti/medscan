import type { DocumentType, ExtractionResult, Locale } from '@medscan/shared';

export const PROVIDERS = ['anthropic', 'ollama', 'mock'] as const;
export type ProviderName = (typeof PROVIDERS)[number];

export const SUPPORTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

export interface ExtractionInput {
  image: Buffer;
  mimeType: ImageMimeType;
  /** Language the free-text instructions should be returned in. */
  language: Locale;
  /** What the user said the photo is, when they said it. */
  documentType?: DocumentType;
}

/** The only thing the rest of the system knows about an AI provider. */
export interface VisionExtractor {
  readonly provider: ProviderName;
  readonly model: string;
  extract(input: ExtractionInput, signal?: AbortSignal): Promise<ExtractionResult>;
}

export interface ExtractionOutcome {
  result: ExtractionResult;
  provider: ProviderName;
  model: string;
  promptVersion: string;
  latencyMs: number;
  /** Providers that were tried and failed before this one answered. */
  failed: { provider: ProviderName; model: string; error: string }[];
}

export type FetchLike = typeof fetch;
