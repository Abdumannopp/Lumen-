#!/usr/bin/env bash
# End-to-end tests for Reports.
#
# A report is a read of what is already recorded, so what this suite has to
# prove is what it counts: only this project, only this period, only real rows,
# and nothing at all for someone who is not signed in.

BASE=http://localhost:3000
JAR=/tmp/lumen-reports-jar.txt
PSQL="./scripts/db.sh"
. "$(dirname "$0")/lib/session.sh"

pass=0; fail=0
check() {
  if grep -qF -- "$2" <<< "$3"; then echo "  PASS  $1"; pass=$((pass+1));
  else echo "  FAIL  $1 (expected: $2)"; fail=$((fail+1)); fi
}
absent() {
  if grep -qF -- "$2" <<< "$3"; then echo "  FAIL  $1 (found: $2)"; fail=$((fail+1));
  else echo "  PASS  $1"; pass=$((pass+1)); fi
}
page() { curl -s -c $JAR -b $JAR "$BASE/reports$1"; }

lumen_session_start "$JAR"
W=$LUMEN_WORKSPACE_ID
PID=report-test-1
OTHER=report-test-2
$PSQL "DELETE FROM projects WHERE \"workspaceId\"='$W';" > /dev/null
$PSQL "INSERT INTO projects (id,\"workspaceId\",name,industry,country,\"businessStage\",\"primaryGoal\",\"updatedAt\") VALUES ('$PID','$W','Report Testbed','saas','US','SCALING','ACQUISITION',now()),('$OTHER','$W','Other Business','saas','US','SCALING','ACQUISITION',now() - interval '1 day');" > /dev/null
$PSQL "INSERT INTO weekly_plans (id,\"workspaceId\",\"projectId\",version,\"weekStart\",\"inputHash\",model,\"promptVersion\",\"updatedAt\") VALUES ('rp-plan','$W','$PID',1,now(),'h','mock-model-1','weekly-plan/1',now()),('rp-plan-2','$W','$OTHER',1,now(),'h','mock-model-1','weekly-plan/1',now());" > /dev/null
$PSQL "INSERT INTO marketing_tasks (id,\"planId\",title,why,channel,\"expectedResult\",status,\"completedAt\",\"completionNote\",\"skippedAt\",\"skipReason\",\"updatedAt\") VALUES
 ('rp-t1','rp-plan','Publish the pricing page','w','seo','r','DONE',now() - interval '2 days','Three sign-ups the first day',NULL,NULL,now()),
 ('rp-t2','rp-plan','Old finished task','w','seo','r','DONE',now() - interval '40 days',NULL,NULL,NULL,now()),
 ('rp-t3','rp-plan','Skipped outreach','w','email','r','SKIPPED',NULL,NULL,now() - interval '1 day','no-time',now()),
 ('rp-t4','rp-plan-2','Other project task','w','seo','r','DONE',now() - interval '1 day',NULL,NULL,NULL,now());" > /dev/null
$PSQL "INSERT INTO content_items (id,\"projectId\",platform,type,objective,status,\"updatedAt\") VALUES ('rp-c1','$PID','LINKEDIN','POST','Launch post','PUBLISHED',now());" > /dev/null
$PSQL "INSERT INTO campaigns (id,\"projectId\",name,objective,channels,\"budgetAllocation\",messaging,\"kpiFramework\",funnel,status,\"updatedAt\") VALUES ('rp-camp','$PID','Spring Launch Push','o','[]','[]','{}','{}','{}','ACTIVE',now());" > /dev/null
$PSQL "INSERT INTO marketing_metrics (id,\"projectId\",date,channel,currency,spend,clicks,leads,source,\"updatedAt\") VALUES ('rp-m1','$PID',now() - interval '3 days','SEO','USD',120,40,6,'MANUAL',now());" > /dev/null
aid() { node -e "const m=require('$PWD/.next/server/server-reference-manifest.json').node;for(const[k,v]of Object.entries(m))if(v.exportedName==='$1')console.log(k)"; }
curl -s -c $JAR -b $JAR -X POST "$BASE/projects" -H "Next-Action: $(aid setActiveProjectAction)" -H "Content-Type: text/plain;charset=UTF-8" --data-raw "[\"$PID\"]" > /dev/null

echo "===== 1. SIGNED OUT, NOTHING ====="
OUT=$(curl -s -o /tmp/lumen-reports-signedout.html -w "%{http_code} %{redirect_url}" "$BASE/reports")
check  "sends you to sign in"       "307 $BASE/login" "$OUT"
absent "and leaks no task"          "Publish the pricing page" "$(cat /tmp/lumen-reports-signedout.html)"

echo "===== 2. THE SUMMARY COUNTS THIS PERIOD ====="
P=$(page "?days=30")
check  "the report renders"                 "Marketing summary" "$P"
check  "it says no AI is involved"          "No AI, no guesses" "$P"
check  "a task done in the period is listed" "Publish the pricing page" "$P"
check  "with the outcome the person wrote"  "Three sign-ups the first day" "$P"
check  "the sentence counts it"             "1 planned task finished" "$P"
check  "published content is counted"       "1 piece of content published" "$P"
absent "work from before the period is not" "Old finished task" "$P"
check  "the skip reason is named"           "No time this week" "$P"

echo "===== 3. A LONGER PERIOD INCLUDES OLDER WORK ====="
P=$(page "?days=90")
check  "90 days reaches the 40-day-old task" "Old finished task" "$P"
check  "and counts two"                      "2 planned tasks finished" "$P"

echo "===== 4. ONLY THIS PROJECT ====="
absent "another project's task never appears" "Other project task" "$(page "?days=90")"

echo "===== 5. AN UNKNOWN PERIOD FALLS BACK TO 30 DAYS ====="
P=$(page "?days=9999")
absent "the old task is outside the fallback window" "Old finished task" "$P"

echo "===== 6. CONTENT AND CAMPAIGN VIEWS ====="
P=$(page "?days=30&view=content")
check  "the channel table uses entered numbers" "SEO" "$P"
check  "with the entered spend"                  "120" "$P"
P=$(page "?days=30&view=campaigns")
check  "the active campaign is listed"           "Spring Launch Push" "$P"

$PSQL "DELETE FROM projects WHERE id IN ('$PID','$OTHER');" > /dev/null

echo
echo "===== RESULT: $pass passed, $fail failed ====="
[ "$fail" -eq 0 ]
