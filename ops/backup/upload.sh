#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/.progwise-prod-tools"
exec 9>.upload-lock
flock -w 30 9
export LC_ALL=C
url=$(cat endpoint)
[[ $url =~ ^https://[a-f0-9]{32}\.eu\.r2\.cloudflarestorage\.com/[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || exit 64
age_bin=$(cat age.path)
[[ $age_bin == /* && -f $age_bin && -x $age_bin ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
case "${1:-}" in
  --synthetic)
    python3 -c 'import sqlite3,sys; c=sqlite3.connect(":memory:");c.execute("create table synthetic_test(value integer)");c.execute("insert into synthetic_test values (42)");sys.stdout.buffer.write(c.serialize())' | "$age_bin" -R recipient > "$tmp/data.age"
    name="synthetic-$(date -u +%Y%m%dT%H%M%SZ).sqlite.age";;
  "")
    file=$(NODE_NO_WARNINGS=1 "$HOME/.progwise-prod-backup")
    [[ -s "$file" && $file == "$HOME"/.progwise-prod-backups/????????T??????Z.sqlite ]] || exit 1
    name="$(basename "$file").age"
    "$age_bin" -R recipient "$file" > "$tmp/data.age";;
  *) exit 2;;
esac
request() {
  curl -q --config ./r2.curl --aws-sigv4 'aws:amz:auto:s3' --proto '=https' --fail --silent --show-error --max-time 60 "$@" "$url/$name"
}
digest=$(sha256sum "$tmp/data.age" | cut -d' ' -f1)
request -H "x-amz-content-sha256: $digest" --upload-file "$tmp/data.age" >/dev/null || echo "Checking for completed upload" >&2
request --retry 3 -o "$tmp/verify.age"
cmp "$tmp/data.age" "$tmp/verify.age"
if [[ ${1:-} == --synthetic ]]; then
  cat "$tmp/verify.age"
else
  printf '%s %s\n' "$name" "$digest" > last-upload.tmp
  mv last-upload.tmp last-upload
  logger -t progwise-prod "Verified off-site encrypted backup $name"
fi
