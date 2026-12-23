#!/bin/bash
# No private configuration, credentials or running Swarm required.
set -euo pipefail
cd "$(dirname "$0")"
for file in *.sh backup/*.sh edge/*.sh; do bash -n "$file"; done
python3 -B monitor/test.py
python3 -B backup/restore.py --help >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
python3 edge/render.py 10.0.0.0/24 > "$tmp/nginx.conf"
grep -q 'allow 10.0.0.0/24;' "$tmp/nginx.conf"
if python3 edge/render.py 0.0.0.0/0 2>/dev/null; then exit 1; fi
export IMAGE=example.invalid/web:test WORKER=worker MANAGER=manager
export WORKER_HOME=/tmp/worker MANAGER_HOME=/tmp/manager MONITOR_VERSION=test
export MAILJET_FROM=sender@example.org ALERT_TO=ops@example.org CALENDAR_OWNER=calendar@example.org
export TURNSTILE_SITE_KEY=test
export EDGE_CA_PEM=ca EDGE_CADDY_PEM=client EDGE_CADDY_KEY=client_key EDGE_GATEWAY_PEM=server EDGE_GATEWAY_KEY=server_key
export EDGE_NETWORK=edge GATEWAY_CONFIG=fixture ORIGIN_CA_DER=fixture CADDY_PROXY_IMAGE=example.invalid/caddy:test
for field in CLIENT_ID CLIENT_SECRET REFRESH_TOKEN MAILJET_API_KEY MAILJET_SECRET_KEY TURNSTILE_SECRET_KEY; do
  export "SECRET_$field=fixture_$field"
done
for file in production.yml edge/bootstrap.yml edge/stack.yml monitor/stack.yml; do
  docker stack config -c "$file" >/dev/null
done
if SSH_ORIGINAL_COMMAND='deploy latest' ./release.sh; then exit 1; else test "$?" = 64; fi
echo 'Stack rendering, gateway subnet and command restrictions passed'
docker stack config -c production.yml -c staging.yml > "$tmp/stage"
grep -q 'ORIGIN: http://127.0.0.1:4388' "$tmp/stage"
export SECRET_OPENAI_API_KEY=fixture_OPENAI_API_KEY
docker stack config -c production.yml -c appointment-ai.yml > "$tmp/ai"
grep -q 'target: OPENAI_API_KEY' "$tmp/ai"
grep -q 'target: GOOGLE_REFRESH_TOKEN' "$tmp/ai"
export UMAMI_WEBSITE_ID=test
docker stack config -c production.yml -c umami/web.yml > "$tmp/stats"
grep -q 'name: progwise-stats' "$tmp/stats"
grep -q 'UMAMI_WEBSITE_ID: test' "$tmp/stats"
DB_PASSWORD=test APP_SECRET=test docker compose -f umami/compose.yaml config -q
