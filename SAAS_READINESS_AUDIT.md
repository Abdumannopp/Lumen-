# SaaS readiness audit

Branch `saas-readiness`. Every number below was produced by running the command
named, on PostgreSQL 16 with the mock AI provider.

## Result

Not launch-ready. The code paths that decide money, access and data loss were
fixed and tested; the parts that need real accounts were not, and are listed as
blockers at the end.

Final state: typecheck, lint, `audit:production` clean; `npm audit --omit=dev`
0 vulnerabilities; unit 21/21 in 4 timezones; `db:check-migrations` 8/0; e2e
**998 passed, 0 failed** (26 suites); `e2e-dates` 22/0 under New York.

## Found and fixed

| Area | Problem | Fix | Proof |
| --- | --- | --- | --- |
| Billing | A paid plan could be granted for any Paddle price | Only `PADDLE_PRICE_ID` grants; foreign prices ignored | disabling the rule fails 9 tests |
| Quota | Trial could renew; 31 Jan + 1 month gave 3 March; refunds could double | One-time trial, clamped months, once-only refund | disabling the trial roll fails 6 tests |
| Cost | Retries and failures were not costed; no money ceiling | Per-attempt ledger, spending safeguard | disabling the cap fails 6 tests |
| Access | Members could delete projects and spend; no AI burst limit | Owner-only actions, 40/min per workspace | removing either fails 3 tests |
| Data | Restore deleted weekly plans, tasks and evidence for good | Included in backup and restore | old code fails 7 tests |
| Schema | Migrations, generated DDL and schema.prisma could disagree | `db:check-migrations` | removing RLS fails it |
| Process | CI ran no database, no e2e | Full CI on PostgreSQL | replicated locally, 993/0 at that point |
| Product | A task did not say if it was fact or guess | Provenance labels | e2e 16b |

## Known limits (not hidden)

- Costs are estimates from rates read on the dates in `pricing.ts`.
- `MEMBER` exists but no flow creates one; invites into a workspace do not exist.
- Restore keeps ids, so one archive restored in two workspaces collides.
- Evidence claims come from the model and are not verified.
- No account deletion or per-user data export flow.
- The weekly plan stores a hash of its inputs, not which data it used.
- UI checked as server-rendered HTML, not in a browser, for stages 3 to 7.
- Evaluation of AI output quality (an eval set) was not built.

## Blockers that need you

1. The CI workflow has not run on GitHub.
2. No live call to Anthropic, OpenAI or Gemini (needs your keys; give them only
   through the secure credential form, never in chat).
3. Paddle sandbox flows (checkout, renewal, cancel, portal) untested.
4. Supabase auth and RLS not verified on a real project.
5. Resend domain, monitoring and backups not set up.
6. Privacy policy and terms are launch drafts, not legal advice.

## How to reproduce

See `README.md`, "Verify".
