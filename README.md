# Lumen

AI marketing for businesses and startups that cannot afford an agency. Lumen
reads what you tell it about your business and produces a **weekly plan** of
marketing work you can finish, marks it TODO / DONE / SKIPPED, and learns from
what you did.

Status: invite-only beta, **not yet launched**. See `SAAS_READINESS_AUDIT.md`
for what is verified and what still needs real accounts and keys.

## Stack

Next.js 16 (App Router), React 19, TypeScript strict, Prisma 7 on PostgreSQL 16,
Tailwind 4, Zod 4. Auth: Supabase (a memory double for tests). Billing: Paddle,
one plan, granted only by verified webhooks. Email: Resend. AI: Anthropic,
OpenAI or Gemini behind one runtime (`mock` for tests).

## Run it locally

```bash
npm ci
npm run setup          # creates .env; put a PostgreSQL DATABASE_URL in it, run again
npm run build
npm start              # http://localhost:3000
```

For local use keep `AUTH_PROVIDER=local`, `AI_PROVIDER=mock`, `EMAIL_PROVIDER=log`,
`APP_ENV=local`. The app refuses to start with those in production. Every
setting is documented in `.env.example` and validated in `src/lib/env.ts`.

## Verify

```bash
npm run typecheck && npm run lint && npm run test:unit
npm run db:check-migrations      # migrations == generated DDL == schema.prisma
npm run build && npm run audit:production
npm start                        # in another shell:
bash scripts/run-e2e.sh          # all suites, one at a time
```

Latest recorded run: 998 e2e assertions across 26 suites, 0 failing. CI
(`.github/workflows/ci.yml`) runs the same sequence on PostgreSQL.

## Where things are

| Path | What |
| --- | --- |
| `src/lib/<domain>/` | `queries.ts` (reads), `actions.ts` (writes, Server Actions), `agent.ts` (AI contract) |
| `src/lib/ai/` | provider adapters, `runAgent` (the only path to a provider) |
| `src/lib/usage/` | allowance, cost ledger, spending safeguard, pricing |
| `src/lib/billing/` | Paddle webhook, entitlements |
| `src/lib/auth/dal.ts` | every access decision |
| `prisma/` | schema, migrations, generated DDL (`npm run db:sql`) |
| `scripts/` | e2e suites, unit tests, drift and migration checks |

## Documents

- `CLAUDE.md` is the engineering contract and the detailed record of decisions.
- `SAAS_READINESS_AUDIT.md` is the current readiness audit, with open blockers.
- `DEPLOYMENT.md` is how to deploy and the launch checklist.
- `CHANGELOG.md` lists what changed in the readiness work.
- `AUDIT.md` and `docs/PHASE_NOTES.md` are historical (local MVP).
