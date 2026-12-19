import { describe, expect, it } from 'vitest';
import {
  extractionResultSchema,
  lowConfidenceFields,
  registerBodySchema,
  type ExtractionResult,
} from '../src/index.js';

const sample: ExtractionResult = {
  documentType: 'printed_prescription',
  language: 'en',
  medications: [
    {
      name: { value: 'Amoxicillin', confidence: 0.97 },
      strength: { value: '500', unit: 'mg', confidence: 0.95 },
      dose: { value: 1, unit: 'capsule', confidence: 0.9 },
      frequency: { timesPerDay: 3, intervalHours: 8, confidence: 0.88 },
      durationDays: { value: 7, confidence: 0.8 },
      route: { value: 'oral', confidence: 0.9 },
      instructions: { value: 'after meals', confidence: 0.7 },
    },
  ],
  warnings: [],
};

describe('extractionResultSchema', () => {
  it('accepts the documented example', () => {
    expect(extractionResultSchema.parse(sample)).toEqual(sample);
  });

  it('accepts null values when the model cannot read a field', () => {
    const unreadable = structuredClone(sample);
    unreadable.medications[0]!.dose = { value: null, unit: null, confidence: 0.2 };
    expect(extractionResultSchema.safeParse(unreadable).success).toBe(true);
  });

  it('rejects confidence outside 0..1', () => {
    const bad = structuredClone(sample);
    bad.medications[0]!.name.confidence = 1.5;
    expect(extractionResultSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects unknown document types', () => {
    expect(extractionResultSchema.safeParse({ ...sample, documentType: 'x_ray' }).success).toBe(
      false,
    );
  });

  it('defaults warnings to an empty list', () => {
    const { warnings: _warnings, ...rest } = sample;
    expect(extractionResultSchema.parse(rest).warnings).toEqual([]);
  });
});

describe('lowConfidenceFields', () => {
  it('lists fields below the default threshold of 0.8', () => {
    expect(lowConfidenceFields(sample)).toEqual(['medications.0.instructions']);
  });

  it('respects a custom threshold', () => {
    expect(lowConfidenceFields(sample, 0.9)).toEqual([
      'medications.0.frequency',
      'medications.0.durationDays',
      'medications.0.instructions',
    ]);
  });
});

describe('registerBodySchema', () => {
  it('normalizes the email and defaults the locale', () => {
    const body = registerBodySchema.parse({
      email: '  Leo@Example.COM ',
      password: 'correct horse battery',
    });
    expect(body).toEqual({
      email: 'leo@example.com',
      password: 'correct horse battery',
      locale: 'en',
    });
  });

  it('rejects short passwords', () => {
    expect(registerBodySchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(
      false,
    );
  });
});
