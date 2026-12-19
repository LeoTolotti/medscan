import { describe, expect, it } from 'vitest';
import type { ExtractionResult } from '@medscan/shared';
import { scoreCase, summarize, type ExpectedCase } from '../src/evaluation.js';
import { MOCK_RESULT } from '../src/adapters/mock.js';

const expected: ExpectedCase = {
  documentType: 'printed_prescription',
  medications: [
    { name: 'amoxicilina', strength: '500', unit: 'mg', dose: 1, timesPerDay: 3, durationDays: 7 },
  ],
};

const actual = (
  overrides: Partial<ExtractionResult['medications'][number]> = {},
): ExtractionResult => ({
  ...MOCK_RESULT,
  medications: [
    {
      ...MOCK_RESULT.medications[0]!,
      name: { value: 'Amoxicilina', confidence: 0.9 },
      ...overrides,
    },
  ],
});

describe('scoreCase', () => {
  it('scores every field when the reading is right (name match ignores case and accents)', () => {
    const score = scoreCase(expected, actual());
    expect(score.fields).toEqual({
      name: [1, 1],
      strength: [1, 1],
      dose: [1, 1],
      timesPerDay: [1, 1],
      durationDays: [1, 1],
    });
    expect(score.documentTypeCorrect).toBe(true);
    expect(score.extraMedications).toBe(0);
  });

  it('counts wrong values and missing medications', () => {
    const score = scoreCase(
      expected,
      actual({ dose: { value: 2, unit: 'capsule', confidence: 0.9 } }),
    );
    expect(score.fields.dose).toEqual([0, 1]);

    const missing = scoreCase(expected, { ...MOCK_RESULT, medications: [] });
    expect(missing.fields.name).toEqual([0, 1]);
    expect(missing.fields.strength).toEqual([0, 1]);
  });

  it('does not score fields the document does not show', () => {
    const score = scoreCase(
      { documentType: 'medicine_box', medications: [{ name: 'Amoxicilina' }] },
      actual(),
    );
    expect(score.fields.dose).toEqual([0, 0]);
    expect(score.documentTypeCorrect).toBe(false);
  });

  it('counts medications the model invented', () => {
    const extra = actual();
    extra.medications.push({
      ...extra.medications[0]!,
      name: { value: 'Ibuprofen', confidence: 0.5 },
    });
    expect(scoreCase(expected, extra).extraMedications).toBe(1);
  });
});

describe('summarize', () => {
  it('turns scores into accuracy per field', () => {
    const good = scoreCase(expected, actual());
    const bad = scoreCase(expected, actual({ dose: { value: 2, unit: null, confidence: 0.4 } }));
    const summary = summarize([good, bad]);
    expect(summary.accuracy.dose).toBe(0.5);
    expect(summary.accuracy.name).toBe(1);
    expect(summary.documentTypeAccuracy).toBe(1);
  });

  it('returns null when nothing was scored', () => {
    expect(summarize([]).accuracy.name).toBeNull();
  });
});
