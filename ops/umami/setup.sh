#!/bin/sh
set -eu
umask 077
if [ ! -e .env ]; then
  (set -C; printf 'DB_PASSWORD=%s\nAPP_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
fi
docker compose up -d --wait --wait-timeout 120
for i in $(seq 1 60); do
  if curl -fs http://127.0.0.1:3344/api/heartbeat >/dev/null; then exit 0; fi
  sleep 2
done
exit 1
