#!/bin/bash
set -euo pipefail
umask 077
dir="$HOME/.progwise-backup-status"
stamp=$(date +%s)
record() {
  if ! { printf '%s %s\n' "$stamp" "$1" > "$dir/.tmp-$$" && mv "$dir/.tmp-$$" "$dir/$stamp"; }; then
    logger -p user.err -t progwise-prod "Backup status write failed"
  fi
}
record started
rc=0
NODE_NO_WARNINGS=1 timeout -k 30s 20m "$HOME/.progwise-prod-tools/upload" || rc=$?
if (( rc == 0 )); then
  record verified
else
  record failed
  logger -p user.err -t progwise-prod "Booking backup or R2 verification failed ($rc)"
fi
find "$dir" -maxdepth 1 -type f -name '[0-9]*' -mtime +14 -delete
exit "$rc"
