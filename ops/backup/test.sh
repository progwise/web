#!/bin/bash
# Linux integration test. Exercise real SQLite and age with local Docker and R2 stand-ins.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp PATH="$tmp/bin:$PATH"
tools="$HOME/.progwise-prod-tools"
mkdir "$tmp/bin" "$tools"
age-keygen -o "$tmp/identity" 2>/dev/null
age-keygen -y "$tmp/identity" > "$tools/recipient"
printf 'https://%032d.eu.r2.cloudflarestorage.com/fixture\n' 0 > "$tools/endpoint"
echo '# test configuration' > "$tools/r2.curl"
export DB_PATH="$tmp/fixture.db"
python3 - <<'PY'
import os,sqlite3
with sqlite3.connect(os.environ['DB_PATH']) as db:
    db.execute('pragma journal_mode=wal')
    for table in ('requests','bookings','contacts','consultation_focus','limits','mail_usage','conversations'):
        db.execute(f'create table {table}(id integer primary key)')
        db.execute(f'insert into {table} values (1)')
PY
cat > "$tmp/bin/docker" <<'STUB'
#!/bin/bash
case $1 in
  ps) echo 123456789abc ;;
  exec) shift 3; exec "$@" ;;
  *) exit 1 ;;
esac
STUB
cat > "$tmp/bin/curl" <<'STUB'
#!/bin/bash
set -eu
while (($#)); do
  case $1 in
    --upload-file) cp "$2" "$HOME/object"; exit 0 ;;
    -o) cp "$HOME/object" "$2"; exit 0 ;;
  esac
  shift
done
exit 1
STUB
printf '#!/bin/bash\nexit 0\n' > "$tmp/bin/logger"
chmod 700 "$tmp/bin/"*
# Only the installer sees the manual install. Cron must use the pinned path.
mkdir "$tmp/manual" "$tmp/cron"
ln -s "$(command -v age)" "$tmp/manual/age"
ln -s /bin/false "$tmp/cron/age"
PATH="$tmp/manual:$PATH" ./install.sh
test "$(cat "$tools/age.path")" = "$tmp/manual/age"
PATH="$tmp/cron:$PATH" "$tools/daily"
read -r name digest < "$tools/last-upload"
test "$digest" = "$(sha256sum "$tmp/object" | cut -d' ' -f1)"
plain=$(sha256sum "$HOME/.progwise-prod-backups/${name%.age}" | cut -d' ' -f1)
restore() { python3 restore.py "$tmp/object" --identity "$tmp/identity" "$@"; }
restore --sha256 "$plain" --output "$tmp/restored"
cmp "$tmp/restored" "$HOME/.progwise-prod-backups/${name%.age}"
if restore --output "$tmp/restored" 2>/dev/null; then exit 1; fi
"$tools/upload" --synthetic > "$tmp/roundtrip"
python3 restore.py "$tmp/roundtrip" --identity "$tmp/identity" --synthetic
truncate -s 100 "$tmp/object"
if restore 2>/dev/null; then exit 1; fi
printf '#!/bin/bash\nexit 22\n' > "$tmp/bin/curl"
if "$tools/daily" 2>/dev/null; then exit 1; fi
grep -q ' failed$' "$HOME"/.progwise-backup-status/*
echo 'Backup round trip, no-overwrite, corruption and upload failure tests passed'
