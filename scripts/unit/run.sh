#!/usr/bin/env bash
# Runs the unit tests once per timezone, including ones on either side of UTC
# and one that is a day ahead of it, because date maths is where timezone bugs hide.
set -euo pipefail
for tz in UTC America/New_York Pacific/Kiritimati Pacific/Pago_Pago; do
  echo "--- TZ=$tz"
  TZ="$tz" node --test scripts/unit/*.test.mjs
done
