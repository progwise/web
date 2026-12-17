#!/bin/bash
# Issue a new pair of internal identities on a trusted workstation.
set -euo pipefail
umask 077
dir=${1:?new absolute directory outside the checkout}
[[ $dir == /* ]] || exit 64
mkdir -m 700 "$dir"
cd "$dir"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Use a private directory outside Git" >&2
  exit 64
fi
openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
  -subj /CN=InternalGatewayCA -days 400 -addext 'basicConstraints=critical,CA:TRUE' \
  -addext 'keyUsage=critical,keyCertSign' -keyout ca.key -out ca.pem
issue() {
  local name=$1 purpose=$2
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -subj "/CN=$name" -keyout "$name.key" -out "$name.csr"
  printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'keyUsage=critical,digitalSignature' \
    "extendedKeyUsage=$purpose" > "$name.ext"
  if [[ $purpose == serverAuth ]]; then echo 'subjectAltName=DNS:www.progwise.net' >> "$name.ext"; fi
  openssl x509 -req -in "$name.csr" -CA ca.pem -CAkey ca.key -CAcreateserial \
    -days 365 -extfile "$name.ext" -out "$name.pem"
}
issue gateway serverAuth
issue caddy clientAuth
openssl verify -CAfile ca.pem -purpose sslserver -verify_hostname www.progwise.net gateway.pem
openssl verify -CAfile ca.pem -purpose sslclient caddy.pem
