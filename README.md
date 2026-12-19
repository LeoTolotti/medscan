# MedScan

[![CI](https://github.com/LeoTolotti/medscan/actions/workflows/ci.yml/badge.svg)](https://github.com/LeoTolotti/medscan/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Take a photo of a prescription, a medicine box or a pharmacy label and get medication reminders, **after you review and confirm every field**.

MedScan is an offline-first mobile app (iOS, Android and web) backed by a thin API in the EU that handles authentication, sync and a swappable AI vision layer (Claude, OpenAI, Gemini or a local Ollama model, chosen by configuration).

> **Status:** in development (MVP target: end of February 2027). Done so far: monorepo, CI, API with authentication, the swappable AI layer and `POST /scan`.

> **Not medical advice.** MedScan does not suggest doses, check interactions or replace a doctor or pharmacist. Nothing becomes a reminder without the user's confirmation.

## Architecture

```
medscan/
├─ apps/
│  ├─ api/           # Fastify 5 + Prisma + PostgreSQL         ✅ auth, health, scan
│  └─ mobile/        # Expo + Expo Router + NativeWind          ⏳ week 3
├─ packages/
│  ├─ shared/        # Zod schemas shared by app and API        ✅ auth, extraction contract
│  └─ ai/            # Vision provider interface + adapters     ✅ Anthropic, Ollama, mock
└─ eval/             # Test images and expected answers         ✅ runner · ⏳ images
```

```mermaid
flowchart LR
  App[Expo app<br/>SQLite + sync queue] -- HTTPS --> API[Fastify API<br/>EU]
  API --> DB[(PostgreSQL)]
  API -- /scan --> AI{{VisionExtractor}}
  AI --> Claude & OpenAI & Gemini & Ollama
```

The photo travels in memory from the app to `/scan`, goes to the configured AI provider and is discarded: it is never written to disk or logged.

## Tech stack

| Layer            | Choice                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------- |
| Monorepo         | pnpm workspaces + Turborepo                                                             |
| API              | Node 22, Fastify 5, fastify-type-provider-zod, Swagger UI at `/docs`                    |
| Database         | PostgreSQL + Prisma 7                                                                   |
| Auth             | argon2id, 15-minute JWT access tokens, rotating refresh tokens stored as SHA-256 hashes |
| Shared contracts | Zod 4 (`@medscan/shared`)                                                               |
| App (planned)    | Expo, expo-sqlite + Drizzle, TanStack Query, NativeWind, i18next (EN, ES, IT, PT)       |
| Tests            | Vitest (API and shared), Jest + Testing Library and Maestro (app, planned)              |
| CI               | GitHub Actions: format, lint, types, tests against Postgres, build and Docker image     |

## Getting started

Requirements: Node 22, pnpm 10 (`corepack enable`), Docker.

```bash
pnpm install
docker compose up -d db                  # Postgres with medscan and medscan_test databases
cp apps/api/.env.example apps/api/.env   # set JWT_SECRET (openssl rand -base64 48)
pnpm --filter @medscan/api db:deploy     # apply migrations
pnpm dev                                 # API on http://localhost:3333, docs on /docs
```

## Scripts

| Command                                 | What it does                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev`                              | Runs the API in watch mode                                                         |
| `pnpm build`                            | Builds every package (Turborepo, cached)                                           |
| `pnpm test`                             | Runs all tests (the API needs Postgres; `DATABASE_URL` defaults to `medscan_test`) |
| `pnpm lint` / `pnpm typecheck`          | ESLint and TypeScript in every package                                             |
| `pnpm format` / `pnpm format:check`     | Prettier                                                                           |
| `pnpm --filter @medscan/api db:migrate` | Creates a new migration in development                                             |

## API

| Method | Route            | Purpose                              |
| ------ | ---------------- | ------------------------------------ |
| POST   | `/auth/register` | Create an account (email + password) |
| POST   | `/auth/login`    | Log in                               |
| POST   | `/auth/refresh`  | Rotate the refresh token             |
| POST   | `/auth/logout`   | Revoke a refresh token               |
| GET    | `/me`            | Current user (Bearer token)          |
| GET    | `/health`        | API and database health              |

Every error uses the same body: `{ statusCode, error, message, details? }`.

`/scan` accepts optional `?documentType=` and `?language=` hints, checks the real image type from its bytes (not the file name), is limited per user per hour, and answers `502` only when every configured provider failed.

## AI providers

Switching AI is configuration only:

| Variable                            | Example             | Meaning                                                  |
| ----------------------------------- | ------------------- | -------------------------------------------------------- |
| `AI_PROVIDER`                       | `anthropic`         | Main provider: `anthropic`, `ollama` or `mock`           |
| `AI_MODEL`                          | `claude-sonnet-5-5` | Model of the main provider (each provider has a default) |
| `AI_FALLBACK`                       | `ollama,mock`       | Tried in order when the main provider fails or times out |
| `AI_TIMEOUT_MS`                     | `30000`             | Timeout per provider                                     |
| `ANTHROPIC_API_KEY` / `OLLAMA_HOST` |                     | Credentials and endpoints, server side only              |

Every adapter sends the same versioned prompt (`packages/ai/prompts/extraction.v1.md`) and must return the shared schema; answers outside it count as a failure and trigger the fallback. Each scan records provider, model, prompt version and latency (never the image). OpenAI and Gemini adapters come in week 3.

## Evaluation

```bash
pnpm eval --providers anthropic,ollama
```

Runs every image in `eval/cases` against each provider and reports accuracy per field (name, strength, dose, times per day, duration), document type and latency. See [eval/README.md](eval/README.md). Results will be published here once the test set is complete.

## Technical decisions

- **Swappable AI layer behind one interface.** The scan endpoint only knows a `VisionExtractor`; provider and model come from environment variables (`AI_PROVIDER`, `AI_MODEL`, `AI_FALLBACK`), so switching AI never needs a code change, and the same evaluation set can compare providers on accuracy, latency and cost.
- **One extraction contract.** Every provider must return the Zod schema in `@medscan/shared`, with a confidence per field and `null` instead of a guess. Fields below 0.8 confidence are highlighted for the user.
- **Offline-first with a simple sync.** SQLite on the device, a change queue, push/pull and last-write-wins per record with soft deletes. Simple enough to finish, honest about its limits.
- **Own auth instead of a hosted service.** argon2id with OWASP parameters, short-lived access tokens and rotating refresh tokens. Reusing a rotated token revokes every session of the user (theft detection). Login answers the same error and takes the same time whether or not the email exists.
- **Rate limits on auth** (and later on `/scan`, which costs money per call).
- **Zero-cost infrastructure in the EU:** Koyeb or Render (Frankfurt) for the API, Neon (Frankfurt) for Postgres, EAS for builds. The Dockerfile keeps the API portable.

## Known limitations

- Only email and password sign-in for now; Apple and Google sign-in come in week 5.
- Access tokens are stateless: a revoked session keeps its current access token until it expires (15 minutes).
- The mobile app, AI layer, sync and reminders are not built yet (see the roadmap).

## Roadmap

- [x] Week 1: monorepo, CI, shared schemas, API with authentication
- [x] Week 2: AI layer (interface, provider registry with fallback, Anthropic and Ollama adapters), `POST /scan`, evaluation runner
- [ ] Evaluation set: ~20 test images without personal data
- [ ] Week 3: Expo app with login, camera and review screen; Gemini and OpenAI adapters; provider comparison
- [ ] Week 4: local database, medications and schedules, notifications with taken / skip / snooze
- [ ] Week 5: sync, stock and end-of-treatment alerts, Apple and Google sign-in
- [ ] Week 6: four languages, data export and account deletion (GDPR), web demo
- [ ] Week 7: Maestro E2E in CI, evaluation results and demo GIF

## License

[MIT](LICENSE) © 2026 Leonardo Tolotti
