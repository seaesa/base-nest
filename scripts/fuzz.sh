#!/usr/bin/env bash
# Fuzz every operation from the live OpenAPI document: no 5xx, responses match the contract.
# Needs the compose.yaml stack, a migrated database and a build (`pnpm build`).
set -euo pipefail

port="${FUZZ_PORT:-8766}"
base="http://127.0.0.1:${port}"
PORT="$port" node --env-file-if-exists=.env dist/main.js >/tmp/fuzz-api.log 2>&1 &
api=$!
trap 'kill "$api"' EXIT

for _ in $(seq 60); do
  if curl -fs "$base/api/v1/health/live" >/dev/null; then break; fi
  sleep 0.5
done

email="fuzz-$(date +%s)@example.com"
password="fuzz-password-$RANDOM-$RANDOM"
# An admin with a verified email, so the fuzzer reaches every protected route.
printf '%s\n' "$password" |
  node --env-file-if-exists=.env dist/cli/create-user.js --email "$email" --name "Fuzz Admin" --role admin >/dev/null
token=$(curl -fs -X POST "$base/api/v1/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$email\",\"password\":\"$password\"}" |
  node -e 'let s="";process.stdin.on("data",(c)=>(s+=c)).on("end",()=>console.log(JSON.parse(s).accessToken))')

uvx schemathesis@4.36.2 run "$base/openapi.json" \
  --header "Authorization: Bearer $token" \
  --suppress-health-check all
