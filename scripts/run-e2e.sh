#!/usr/bin/env bash
# Runs every end-to-end suite one after another against the running server and
# prints a per-suite and total count. Exits non-zero if any assertion failed or
# any suite printed no result (a crash must not read as a pass).
#
# One at a time on purpose: the suites share an account and a database, and two
# running together corrupt each other's state. Usage: bash scripts/run-e2e.sh [suite...]
cd "$(dirname "$0")/.."
suites=("$@"); [ ${#suites[@]} -eq 0 ] && suites=(scripts/e2e-*.sh)
total=0; failed=0; broken=0
for f in "${suites[@]}"; do
  out=$(bash "$f" 2>&1); line=$(printf '%s\n' "$out" | grep "RESULT" | tail -1)
  p=$(printf '%s' "$line" | grep -oE "[0-9]+ passed" | grep -oE "[0-9]+"); x=$(printf '%s' "$line" | grep -oE "[0-9]+ failed" | grep -oE "[0-9]+")
  if [ -z "$p" ]; then echo "$f: NO RESULT (crashed?)"; printf '%s\n' "$out" | tail -5; broken=$((broken+1)); continue; fi
  echo "$f: $p passed, ${x:-0} failed"
  printf '%s\n' "$out" | grep -E "^\s+FAIL" | head -8
  total=$((total+p)); failed=$((failed+${x:-0}))
done
echo "TOTAL: $total passed, $failed failed, $broken suites without a result"
[ "$failed" -eq 0 ] && [ "$broken" -eq 0 ]
