import { describe, expect, it } from 'vitest';
import { buildPrompt, extractionJsonSchema } from '../src/prompt.js';

describe('prompt', () => {
  it('fills in the language and the document hint', () => {
    const prompt = buildPrompt('it', 'pharmacy_label');
    expect(prompt).toContain('translated to Italian');
    expect(prompt).toContain('The user says this photo is a pharmacy_label');
    expect(prompt).not.toContain('{{');
  });

  it('leaves the hint out when the user did not say what the photo is', () => {
    expect(buildPrompt('en')).not.toContain('The user says');
  });

  it('exposes the extraction contract as JSON Schema', () => {
    expect(extractionJsonSchema).toMatchObject({ type: 'object' });
    expect(extractionJsonSchema).not.toHaveProperty('$schema');
    expect(JSON.stringify(extractionJsonSchema)).toContain('handwritten_prescription');
  });
});
