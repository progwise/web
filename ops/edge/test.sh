#!/bin/bash
# Test both hops on loopback with no published ports or external network.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
gateway=
proxy=
cleanup() {
  for id in "$proxy" "$gateway"; do
    if [[ -n $id ]]; then docker rm -f "$id" >/dev/null; fi
  done
  rm -rf -- "$tmp"
}
trap cleanup EXIT
./issue.sh "$tmp/keys"
mkdir "$tmp/server" "$tmp/client"
cp "$tmp/keys/"{ca.pem,gateway.pem,gateway.key} "$tmp/server/"
cp "$tmp/keys/"{ca.pem,caddy.pem,caddy.key} "$tmp/client/"
python3 render.py 10.0.0.0/24 | sed 's/tasks.web:8080/127.0.0.1:8081/;$d' > "$tmp/nginx.conf"
cat >> "$tmp/nginx.conf" <<'CONF'
  server {
    listen 127.0.0.1:8081;
    return 200 "$http_x_real_ip";
  }
}
CONF
# Use the actual upstream transport settings from the service labels.
{
  echo ':8090 {'
  echo '  reverse_proxy 127.0.0.1:8443 {'
  sed -n 's/^ *caddy.reverse_proxy.header_up: "\(.*\)"$/    header_up \1/p' stack.yml
  echo '    transport http {'
  sed -n 's/^ *caddy.reverse_proxy.transport\.\([a-z_]*\): "\(.*\)"$/      \1 \2/p' stack.yml
  printf '    }\n  }\n}\n'
} > "$tmp/Caddyfile"
gateway=$(docker create --network none --entrypoint nginx "$(awk '/image:/{print $2}' stack.yml)" -g 'daemon off;')
docker cp "$tmp/server" "$gateway:/run/secrets"
docker cp "$tmp/nginx.conf" "$gateway:/etc/nginx/nginx.conf"
docker start "$gateway" >/dev/null
proxy=$(docker create --network "container:$gateway" caddy@sha256:d8542f48d34a9cf4e4c11a478865229840e87e4c96ea3f439101f31a5d35f75f)
docker cp "$tmp/client" "$proxy:/run/secrets"
docker cp "$tmp/Caddyfile" "$proxy:/etc/caddy/Caddyfile"
docker start "$proxy" >/dev/null
request() {
  docker exec "$gateway" curl -sS --max-time 3 -H 'CF-Connecting-IP: 192.0.2.1' "$@"
}
for _ in {1..15}; do
  if [[ $(request http://127.0.0.1:8090/ 2>/dev/null) == 192.0.2.1 ]]; then break; fi
  sleep 1
done
if [[ $(request http://127.0.0.1:8090/) != 192.0.2.1 ]]; then
  docker logs "$proxy" >&2
  exit 1
fi
status=$(request --cacert /run/secrets/ca.pem --resolve www.progwise.net:8443:127.0.0.1 \
  -o /dev/null -w '%{http_code}' https://www.progwise.net:8443/)
test "$status" = 400
echo 'Authenticated proxy passed and direct request without client certificate rejected'
