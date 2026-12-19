import { z } from 'zod';
import { localeSchema } from './auth.js';

/**
 * Contract every AI provider must return for a scanned document.
 * Each field carries its own confidence so the review screen can highlight
 * uncertain values. When the model cannot read a value it must return null
 * instead of guessing.
 */

export const DOCUMENT_TYPES = [
  'printed_prescription',
  'handwritten_prescription',
  'medicine_box',
  'pharmacy_label',
] as const;
export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const confidenceSchema = z.number().min(0).max(1);

/** Fields below this confidence must be confirmed explicitly by the user. */
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.8;

const field = <T extends z.ZodType>(value: T) =>
  z.object({ value: value.nullable(), confidence: confidenceSchema });

export const ROUTES = [
  'oral',
  'sublingual',
  'topical',
  'inhaled',
  'nasal',
  'ophthalmic',
  'otic',
  'rectal',
  'vaginal',
  'subcutaneous',
  'intramuscular',
  'intravenous',
  'transdermal',
  'other',
] as const;
export const routeSchema = z.enum(ROUTES);

export const extractedMedicationSchema = z.object({
  name: field(z.string().min(1).max(200)),
  strength: z.object({
    value: z.string().max(50).nullable(),
    unit: z.string().max(20).nullable(),
    confidence: confidenceSchema,
  }),
  dose: z.object({
    value: z.number().positive().nullable(),
    unit: z.string().max(30).nullable(),
    confidence: confidenceSchema,
  }),
  frequency: z.object({
    timesPerDay: z.number().int().min(1).max(24).nullable(),
    intervalHours: z.number().positive().max(168).nullable(),
    confidence: confidenceSchema,
  }),
  durationDays: field(z.number().int().positive().max(3650)),
  route: field(routeSchema),
  instructions: field(z.string().max(500)),
});
export type ExtractedMedication = z.infer<typeof extractedMedicationSchema>;

export const extractionResultSchema = z.object({
  documentType: documentTypeSchema,
  language: localeSchema,
  medications: z.array(extractedMedicationSchema).max(30),
  warnings: z.array(z.string().max(100)).max(50).default([]),
});
export type ExtractionResult = z.infer<typeof extractionResultSchema>;

/** Paths of every field whose confidence is below the threshold, e.g. "medications.0.dose". */
export function lowConfidenceFields(
  result: ExtractionResult,
  threshold = DEFAULT_CONFIDENCE_THRESHOLD,
): string[] {
  const keys = [
    'name',
    'strength',
    'dose',
    'frequency',
    'durationDays',
    'route',
    'instructions',
  ] as const;
  return result.medications.flatMap((med, i) =>
    keys.filter((k) => med[k].confidence < threshold).map((k) => `medications.${i}.${k}`),
  );
}

export const scanQuerySchema = z.object({
  /** What the user says the photo is; the model may still disagree. */
  documentType: documentTypeSchema.optional(),
  /** Language for free-text instructions; defaults to the user's locale. */
  language: localeSchema.optional(),
});
export type ScanQuery = z.infer<typeof scanQuerySchema>;

export const scanResponseSchema = z.object({
  scanId: z.uuid(),
  result: extractionResultSchema,
  /** Fields the review screen must highlight and ask the user to confirm. */
  lowConfidence: z.array(z.string()),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  latencyMs: z.number().int().nonnegative(),
});
export type ScanResponse = z.infer<typeof scanResponseSchema>;
