#!/bin/bash
# Run on a manager. The web service and its private overlay must exist first.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
: "${ORIGIN_CA_FILE:?absolute path to the verified public Origin Pull CA}" "${EDGE_NETWORK:?required}" "${GATEWAY_CONFIG:?use a fresh config name}" "${WORKER:?required}"
[[ $ORIGIN_CA_FILE == /* ]]
openssl x509 -in "$ORIGIN_CA_FILE" -checkend 86400 -noout
ORIGIN_CA_DER=$(openssl x509 -in "$ORIGIN_CA_FILE" -outform DER | openssl base64 -A)
export ORIGIN_CA_DER
cidr=$(docker network inspect "$EDGE_NETWORK" --format '{{range .IPAM.Config}}{{println .Subnet}}{{end}}' | grep -v ':')
tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT
python3 render.py "$cidr" > "$tmp"
docker stack config -c stack.yml >/dev/null
docker network inspect progwise-prod_private >/dev/null
docker config create "$GATEWAY_CONFIG" "$tmp"
docker stack deploy -c stack.yml progwise-prod
