# Changelog: SaaS readiness work (branch `saas-readiness`)

One entry per commit. Each can be reverted on its own unless it says otherwise.

## 7. Plan provenance (`61b7068`)
Each task says "Has a source", "Based on your data" or "AI suggestion"; the
header counts them; confidence is in words. UI only. Rollback: revert.

## 6. CI (`9c254e3`)
PostgreSQL service; audit, lint, typecheck, unit, migration check, deploy,
drift, build, production audit, every e2e suite, dates under New York.
New `scripts/run-e2e.sh`. Rollback: revert (workflow and script only).

## 5. Database integrity (`b7194ed`)
`npm run db:check-migrations`. Backup and restore now keep weekly plans, tasks
and evidence (restore used to delete them for good). Rollback: revert.

## 4. Auth hardening (`65037ee`)
Owner-only: settings, connection test, clear data, delete project. 40 AI
actions per minute per workspace. Zod on dev endpoints. No schema change.

## 3. AI cost accounting (`8f85b36`)
`ai_attempts` ledger (every provider request), cost-aware pricing, spending
safeguard ($1 trial, $5 paid window), usage panel. Rollback: revert and drop
table `ai_attempts` (migration `20261008_ai_attempts`).

## 2. Quota (`ebcff5a`)
Trial of 50 actions once per workspace, never renewed; paid windows roll by
calendar months (31 Jan + 1 month = 28 Feb); refunds work once. Migration
`20261007_trial_allowance` adds `trialUsed`.

## 1. Billing (`86b1fea`)
A paid plan is granted only for Lumen's own `PADDLE_PRICE_ID`; foreign prices
are ignored; a priceless cancel or pause still applies.

Also: Next 16.4.6, zod 4.6.x and an `effect` override to clear advisories.
