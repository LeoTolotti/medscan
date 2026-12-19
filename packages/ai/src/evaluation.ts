import { z } from 'zod';
import { documentTypeSchema, type ExtractionResult } from '@medscan/shared';

/** What a human wrote down as the correct reading of one test image. */
export const expectedCaseSchema = z.object({
  documentType: documentTypeSchema,
  /** Optional free text about the image (lighting, handwriting quality...) */
  notes: z.string().optional(),
  medications: z.array(
    z.object({
      name: z.string(),
      strength: z.string().nullable().optional(),
      unit: z.string().nullable().optional(),
      dose: z.number().nullable().optional(),
      timesPerDay: z.number().nullable().optional(),
      durationDays: z.number().nullable().optional(),
    }),
  ),
});
export type ExpectedCase = z.infer<typeof expectedCaseSchema>;

export const SCORED_FIELDS = ['name', 'strength', 'dose', 'timesPerDay', 'durationDays'] as const;
export type ScoredField = (typeof SCORED_FIELDS)[number];

export interface CaseScore {
  /** Per field: [correct, total] */
  fields: Record<ScoredField, [number, number]>;
  documentTypeCorrect: boolean;
  /** Medications the model returned that are not in the expected list */
  extraMedications: number;
}

const normalize = (value: string | null | undefined) =>
  (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Compares a provider answer with the expected reading. Medications are matched by
 * normalized name; a field only counts when the expected value is known (not undefined).
 */
export function scoreCase(expected: ExpectedCase, actual: ExtractionResult): CaseScore {
  const fields = Object.fromEntries(SCORED_FIELDS.map((f) => [f, [0, 0]])) as CaseScore['fields'];
  const used = new Set<number>();

  for (const exp of expected.medications) {
    const index = actual.medications.findIndex(
      (m, i) =>
        !used.has(i) &&
        (normalize(m.name.value).includes(normalize(exp.name)) ||
          normalize(exp.name).includes(normalize(m.name.value))) &&
        normalize(m.name.value) !== '',
    );
    const got = index >= 0 ? actual.medications[index] : undefined;
    if (index >= 0) used.add(index);

    const check = (field: ScoredField, ok: boolean) => {
      fields[field][1] += 1;
      if (ok) fields[field][0] += 1;
    };

    check('name', got !== undefined);
    if (exp.strength !== undefined) {
      check(
        'strength',
        got !== undefined &&
          normalize(got.strength.value) === normalize(exp.strength) &&
          normalize(got.strength.unit) === normalize(exp.unit ?? got.strength.unit),
      );
    }
    if (exp.dose !== undefined) check('dose', got?.dose.value === exp.dose);
    if (exp.timesPerDay !== undefined) {
      check('timesPerDay', got?.frequency.timesPerDay === exp.timesPerDay);
    }
    if (exp.durationDays !== undefined) {
      check('durationDays', got?.durationDays.value === exp.durationDays);
    }
  }

  return {
    fields,
    documentTypeCorrect: actual.documentType === expected.documentType,
    extraMedications: actual.medications.length - used.size,
  };
}

/** Adds up several case scores into accuracy per field (0..1, or null when nothing was scored). */
export function summarize(scores: CaseScore[]) {
  const accuracy = Object.fromEntries(
    SCORED_FIELDS.map((field) => {
      const [correct, total] = scores.reduce(
        ([c, t], s) => [c + s.fields[field][0], t + s.fields[field][1]],
        [0, 0],
      );
      return [field, total === 0 ? null : correct / total];
    }),
  ) as Record<ScoredField, number | null>;

  return {
    accuracy,
    documentTypeAccuracy:
      scores.length === 0
        ? null
        : scores.filter((s) => s.documentTypeCorrect).length / scores.length,
    extraMedications: scores.reduce((n, s) => n + s.extraMedications, 0),
  };
}
