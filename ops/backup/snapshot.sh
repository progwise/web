#!/bin/bash
set -euo pipefail
umask 077
dir="$HOME/.progwise-prod-backups"
install -d -m 700 "$dir"
cd "$dir"
exec 9>.lock
flock -n 9
cid=$(docker ps -q --filter label=com.docker.swarm.service.name=progwise-prod_web)
[[ $cid =~ ^[a-f0-9]{12}$ ]]
tmp=$(mktemp .snapshot.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
docker exec -i "$cid" node --input-type=module > "$tmp" <<'JS'
import {DatabaseSync,backup} from "node:sqlite";
import {createReadStream,unlinkSync} from "node:fs";
import {pipeline} from "node:stream/promises";
const db=new DatabaseSync(process.env.DB_PATH,{readOnly:true});
const tmp="/tmp/prod-snapshot-"+process.pid;
try {
  await backup(db,tmp);
  await pipeline(createReadStream(tmp),process.stdout);
} finally {
  db.close();
  unlinkSync(tmp);
}
JS
python3 - "$tmp" <<'PY'
import sqlite3,sys
with sqlite3.connect("file:"+sys.argv[1]+"?mode=ro",uri=True) as db:
 if db.execute("pragma integrity_check").fetchall()!=[("ok",)] or not db.execute("select 1 from sqlite_master where type='table'").fetchone(): raise RuntimeError("Backup failed verification")
PY
name="$(date -u +%Y%m%dT%H%M%SZ).sqlite"
mv "$tmp" "$name"
find . -maxdepth 1 -name '????????T??????Z.sqlite' -type f -mtime +6 -delete
printf '%s\n' "$dir/$name"
