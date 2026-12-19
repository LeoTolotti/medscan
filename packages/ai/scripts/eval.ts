/**
 * Runs every test image in eval/cases against the configured providers and prints a
 * Markdown table with accuracy per field and latency.
 *
 *   pnpm eval --providers anthropic,ollama
 *
 * Each case is an image (jpg, png or webp) plus a JSON file with the same name holding
 * the expected reading (see eval/README.md).
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  createExtractorChain,
  DEFAULT_MODELS,
  expectedCaseSchema,
  parseProviderList,
  scoreCase,
  summarize,
  type CaseScore,
  type ImageMimeType,
} from '../src/index.js';

const MIME: Record<string, ImageMimeType> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const { values } = parseArgs({
  options: {
    providers: { type: 'string', default: process.env.AI_PROVIDER ?? 'mock' },
    dir: { type: 'string', default: resolve(import.meta.dirname, '../../../eval') },
  },
});

const dir = values.dir;
const providers = parseProviderList(values.providers);
const files = (await readdir(join(dir, 'cases'))).filter((f) => extname(f).toLowerCase() in MIME);

if (files.length === 0) {
  process.stdout.write(`No test images in ${join(dir, 'cases')}. See eval/README.md.\n`);
  process.exit(0);
}

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);
const rows: string[] = [];

for (const provider of providers) {
  const chain = createExtractorChain({
    provider,
    model: process.env[`EVAL_MODEL_${provider.toUpperCase()}`],
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    ollamaHost: process.env.OLLAMA_HOST,
    timeoutMs: 120_000,
  });
  const scores: CaseScore[] = [];
  const latencies: number[] = [];
  let failures = 0;

  for (const file of files) {
    const id = basename(file, extname(file));
    const expected = expectedCaseSchema.parse(
      JSON.parse(await readFile(join(dir, 'cases', `${id}.json`), 'utf8')),
    );
    try {
      const outcome = await chain.extract({
        image: await readFile(join(dir, 'cases', file)),
        mimeType: MIME[extname(file).toLowerCase()]!,
        language: 'en',
      });
      scores.push(scoreCase(expected, outcome.result));
      latencies.push(outcome.latencyMs);
    } catch (err) {
      failures += 1;
      process.stderr.write(`${provider} failed on ${id}: ${(err as Error).message}\n`);
    }
  }

  const s = summarize(scores);
  const avgLatency = latencies.length
    ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
    : 0;
  rows.push(
    `| ${provider} | ${process.env[`EVAL_MODEL_${provider.toUpperCase()}`] ?? DEFAULT_MODELS[provider]} | ${pct(s.accuracy.name)} | ${pct(s.accuracy.strength)} | ${pct(s.accuracy.dose)} | ${pct(s.accuracy.timesPerDay)} | ${pct(s.accuracy.durationDays)} | ${pct(s.documentTypeAccuracy)} | ${avgLatency} ms | ${failures} |`,
  );
}

const table = [
  `Evaluation on ${files.length} images (${new Date().toISOString().slice(0, 10)})`,
  '',
  '| Provider | Model | Name | Strength | Dose | Times/day | Duration | Doc type | Avg latency | Failures |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...rows,
  '',
].join('\n');

await mkdir(join(dir, 'results'), { recursive: true });
await writeFile(join(dir, 'results', 'latest.md'), table);
process.stdout.write(table);
