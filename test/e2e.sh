#!/usr/bin/env bash
# Runs the real workflows in n8n against the mock services. Needs n8n on PATH (or set N8N=/path/to/n8n).
set -euo pipefail
cd "$(dirname "$0")/.."
export N8N_USER_FOLDER="$PWD/.n8n-test" N8N_BLOCK_ENV_ACCESS_IN_NODE=false N8N_DIAGNOSTICS_ENABLED=false N8N_LOG_LEVEL=error
export AIRTABLE_API_URL=http://127.0.0.1:4010 AIRTABLE_TOKEN=demo AIRTABLE_BASE_ID=appDEMO
export LLM_BASE_URL=http://127.0.0.1:4010/v1 LLM_API_KEY=demo LLM_MODEL=mock
export NOTIFY_WEBHOOK_URL=http://127.0.0.1:4010/notify BOT_USER_AGENT=NewsDeskTest/1.0
N8N="${N8N:-n8n}"
rm -rf "$N8N_USER_FOLDER"
node test/mock-server.mjs & MOCK=$!
trap 'kill $MOCK' EXIT
sleep 1
"$N8N" import:workflow --separate --input=workflows
run() { "$N8N" execute --id="$1" > "$N8N_USER_FOLDER/$1.log" 2>&1 || { tail -40 "$N8N_USER_FOLDER/$1.log"; exit 1; }; }
run newsdeskcollect1
curl -sf http://127.0.0.1:4010/state > "$N8N_USER_FOLDER/first.json"
run newsdeskcollect1   # second run must add nothing
run newsdeskdigest01
curl -sf http://127.0.0.1:4010/state > "$N8N_USER_FOLDER/last.json"
node test/check-e2e.mjs "$N8N_USER_FOLDER"
