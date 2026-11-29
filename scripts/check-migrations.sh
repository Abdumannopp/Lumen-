#!/usr/bin/env bash
# Proves the three ways of building the schema agree.
#
#   A. `prisma migrate deploy` on an EMPTY database (the production path)
#   B. the generated DDL (`npm run setup`, for machines without the Prisma engine)
#   C. prisma/schema.prisma itself
#
# A must equal C (no drift), A must equal B (table by table, column by column,
# and row level security on every table), and deploying twice must change
# nothing. Needs a DATABASE_URL whose role may create databases; it creates two
# scratch databases and drops them on exit. Never touches DATABASE_URL's own.
set -u
cd "$(dirname "$0")/.."
[ -f .env ] && { set -a; . ./.env; set +a; }
: "${DATABASE_URL:?DATABASE_URL is required}"

pass=0; fail=0
ok()  { echo "  PASS  $1"; pass=$((pass+1)); }
bad() { echo "  FAIL  $1"; fail=$((fail+1)); }

base="${DATABASE_URL%/*}"
A="lumen_mig_a_$$"; B="lumen_mig_b_$$"
urlA="$base/$A"; urlB="$base/$B"
admin() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAtc "$1"; }
trap 'admin "DROP DATABASE IF EXISTS $A" >/dev/null 2>&1; admin "DROP DATABASE IF EXISTS $B" >/dev/null 2>&1' EXIT
admin "CREATE DATABASE $A" && admin "CREATE DATABASE $B" || { echo "cannot create scratch databases"; exit 2; }

echo "===== 1. MIGRATIONS BUILD AN EMPTY DATABASE ====="
if DATABASE_URL="$urlA" npx prisma migrate deploy >/tmp/mig-a.log 2>&1; then ok "migrate deploy on an empty database"; else bad "migrate deploy failed (see /tmp/mig-a.log)"; fi
before=$(psql "$urlA" -Atc "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
DATABASE_URL="$urlA" npx prisma migrate deploy >/dev/null 2>&1
after=$(psql "$urlA" -Atc "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
[ "$before" = "$after" ] && ok "deploying twice applies nothing new ($after migrations)" || bad "second deploy changed state ($before -> $after)"

echo "===== 2. THE RESULT MATCHES schema.prisma ====="
if DATABASE_URL="$urlA" npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code >/tmp/mig-diff.log 2>&1; then ok "prisma migrate diff: no difference"; else bad "migrations differ from schema.prisma (see /tmp/mig-diff.log)"; fi
if DATABASE_URL="$urlA" node scripts/check-drift.mjs >/tmp/mig-drift.log 2>&1; then ok "db:drift clean (includes RLS on every table)"; else bad "db:drift found disagreement (see /tmp/mig-drift.log)"; fi

echo "===== 3. THE GENERATED DDL BUILDS THE SAME DATABASE ====="
if psql "$urlB" -v ON_ERROR_STOP=1 -q -f prisma/sql/schema.postgresql.sql >/tmp/mig-b.log 2>&1; then ok "generated DDL applies to an empty database"; else bad "generated DDL failed (see /tmp/mig-b.log)"; fi
# Prisma 7 reads one datasource, so B is compared with schema.prisma too; A
# already equals it, so A equals B (tables, columns, indexes, keys).
if DATABASE_URL="$urlB" npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code >/tmp/mig-ab.log 2>&1; then ok "generated DDL matches schema.prisma, so it equals what the migrations build"; else bad "generated DDL differs from schema.prisma (see /tmp/mig-ab.log)"; fi
if DATABASE_URL="$urlB" node scripts/check-drift.mjs >/tmp/mig-driftb.log 2>&1; then ok "db:drift clean on the generated-DDL database"; else bad "db:drift on generated DDL (see /tmp/mig-driftb.log)"; fi
rls() { psql "$1" -Atc "SELECT relname||':'||relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r' AND relname NOT LIKE '\\_prisma%' ORDER BY 1"; }
if [ "$(rls "$urlA")" = "$(rls "$urlB")" ] && ! rls "$urlB" | grep -q ":f"; then ok "row level security is on for every table in both"; else bad "RLS differs between migrations and generated DDL, or a table lacks it"; fi

echo
echo "===== RESULT: $pass passed, $fail failed ====="
[ "$fail" -eq 0 ]
