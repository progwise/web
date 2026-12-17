#!/bin/bash
# Install only after a successful manual daily run. Preserve unrelated jobs.
set -euo pipefail
umask 077
[[ $(timedatectl show -p Timezone --value) == Europe/Berlin ]] ||
  { echo "Expected Europe/Berlin cron time. Review schedule and monitor together." >&2; exit 1; }
[[ -x $HOME/.progwise-prod-tools/daily && -s $HOME/.progwise-prod-tools/last-upload ]]
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export LC_ALL=C
read_jobs() {
  crontab -l > "$1" 2>"$tmp/error" || grep -q '^no crontab for ' "$tmp/error"
}
read_jobs "$tmp/before"
if grep -Eq 'progwise-prod-(backup|tools)|^CRON_TZ=' "$tmp/before"; then
  echo "Existing backup or cron time zone found. Review manually." >&2
  exit 1
fi
cp "$tmp/before" "$tmp/after"
# shellcheck disable=SC2016 # cron expands HOME at runtime
printf '\n%s\n' '17 4 * * * "$HOME/.progwise-prod-tools/daily" || logger -p user.err -t progwise-prod "Backup wrapper failed"' >> "$tmp/after"
read_jobs "$tmp/current"
cmp -s "$tmp/current" "$tmp/before"
crontab "$tmp/after"
crontab -l | cmp -s - "$tmp/after"
