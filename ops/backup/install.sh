#!/bin/bash
# Run as the worker's service account, never through the public website.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
tools="$HOME/.progwise-prod-tools"
install -d -m 700 "$tools" "$HOME/.progwise-backup-status" "$HOME/.progwise-prod-backups"
for file in endpoint recipient r2.curl; do
  [[ -s "$tools/$file" && -O "$tools/$file" ]] || { echo "Missing private $file" >&2; exit 1; }
  chmod 600 "$tools/$file"
done
for binary in flock timeout docker logger curl python3 sha256sum cmp; do
  command -v "$binary" >/dev/null
done
age_bin="$tools/usr/bin/age"
if [[ ! -x "$age_bin" ]]; then age_bin=$(type -P age); fi
[[ $age_bin == /* && -f $age_bin && -x $age_bin ]] || exit 1
printf '%s\n' "$age_bin" > "$tools/age.path.tmp"
mv "$tools/age.path.tmp" "$tools/age.path"
install -m 700 snapshot.sh "$HOME/.progwise-prod-backup"
install -m 700 upload.sh "$tools/upload"
install -m 700 daily.sh "$tools/daily"
echo "Installed scripts. Verify recovery before scheduling."
