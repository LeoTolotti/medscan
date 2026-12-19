# Evaluation set

The same images run against every AI provider, so accuracy is measured instead of guessed.
Results go to the main README.

## Adding a case

Put two files with the same name in `cases/`:

- `rx-printed-01.jpg` (or `.png` / `.webp`): the photo
- `rx-printed-01.json`: what a human reads in it

```json
{
  "documentType": "printed_prescription",
  "notes": "good light, slight angle",
  "medications": [
    {
      "name": "Amoxicillin",
      "strength": "500",
      "unit": "mg",
      "dose": 1,
      "timesPerDay": 3,
      "durationDays": 7
    }
  ]
}
```

Leave a field out when it is not written on the document; it is then not scored.

**Never add real patient data.** Use test prescriptions written for this purpose, medicine boxes
and pharmacy labels without names, addresses or dates of birth.

Target mix (about 20 images): printed prescriptions, handwritten prescriptions, medicine boxes
and pharmacy labels, in English, Spanish, Italian and Portuguese, with some bad lighting and angles.

## Running

```bash
pnpm eval --providers mock                  # checks the pipeline, no keys needed
ANTHROPIC_API_KEY=... pnpm eval --providers anthropic,ollama
EVAL_MODEL_OLLAMA=llama3.2-vision pnpm eval --providers ollama
```

The table is printed and saved to `results/latest.md`.
