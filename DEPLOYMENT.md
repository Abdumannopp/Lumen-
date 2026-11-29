# Deployment

Nothing here has been run against real accounts yet (see the last section).

## What you need

PostgreSQL 16 (Supabase works), a Supabase project for auth, a Paddle account
with one product and price, a Resend account with a verified sending domain, and
one AI provider key (Anthropic, OpenAI or Gemini). A host that runs a Node 22
server (`npm start`) behind HTTPS.

## Settings

All are listed in `.env.example` and validated at start by `src/lib/env.ts`;
the app refuses to boot on an unsafe combination. For production:

- `APP_ENV=production` (a plain runtime variable, never `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_APP_URL` on https; `TRUST_PROXY_HEADERS=true` only if your proxy
  overwrites forwarding headers
- `DATABASE_URL`: the table-owner role (Supabase `postgres`) or a `BYPASSRLS`
  role. Row level security is on and has no policies, so any other role sees
  nothing.
- `AUTH_PROVIDER=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `AI_PROVIDER` and its key, never `mock`
- `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`
- `PADDLE_ENVIRONMENT=production`, `PADDLE_PRICE_ID`, `PADDLE_NOTIFICATION_SECRET`,
  `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `PADDLE_API_KEY` (prefixes are checked)
- `FOUNDER_EMAILS`, `SUPPORT_EMAIL`; `BETA_SIGNUP=invite` until a public launch

Never commit or paste real keys. `npm run launch:preflight` checks the settings
without printing values.

## Steps

1. `npm ci && npm run build`
2. `npm run db:deploy` on an empty database. A database made earlier with
   `npm run setup` must first be marked: `npx prisma migrate resolve --applied 20261001000000_baseline`.
3. `npm run db:drift` must say no drift.
4. `npm start`. Point Paddle's webhook at `/api/webhooks/paddle`.
5. `npm run launch:smoke` against the live URL.

Rollback: redeploy the previous build. Migrations are additive; the newest
(`20261008_ai_attempts`) can be undone by dropping `ai_attempts`.

## Before the first real customer

- [ ] CI has run green on GitHub at least once
- [ ] Paddle sandbox: checkout, renewal, cancel, portal, a webhook for another
      product's price (must be ignored)
- [ ] One real call per AI provider you will use; compare the usage panel's
      estimate to the vendor invoice
- [ ] Supabase: sign up, confirm email, reset password, RLS check with the anon key
- [ ] Resend domain verified; reset and confirmation emails arrive
- [ ] Privacy policy and terms reviewed by a lawyer (they are launch drafts)
- [ ] Error monitoring and a database backup schedule you have restored from
- [ ] Re-check `src/lib/usage/pricing.ts` rates (Gemini rises on 2027-01-01)
