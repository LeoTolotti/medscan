import type { ExtractionResult } from '@medscan/shared';
import type { ExtractionInput, VisionExtractor } from '../types.js';

/** Deterministic answer for local development, demos without API keys and tests. */
export const MOCK_RESULT: ExtractionResult = {
  documentType: 'printed_prescription',
  language: 'en',
  medications: [
    {
      name: { value: 'Amoxicillin', confidence: 0.97 },
      strength: { value: '500', unit: 'mg', confidence: 0.95 },
      dose: { value: 1, unit: 'capsule', confidence: 0.92 },
      frequency: { timesPerDay: 3, intervalHours: 8, confidence: 0.9 },
      durationDays: { value: 7, confidence: 0.85 },
      route: { value: 'oral', confidence: 0.93 },
      instructions: { value: 'after meals', confidence: 0.72 },
    },
  ],
  warnings: [],
};

export function createMockExtractor(result: ExtractionResult = MOCK_RESULT): VisionExtractor {
  return {
    provider: 'mock',
    model: 'mock',
    async extract(input: ExtractionInput): Promise<ExtractionResult> {
      return {
        ...structuredClone(result),
        documentType: input.documentType ?? result.documentType,
        language: input.language,
      };
    },
  };
}
