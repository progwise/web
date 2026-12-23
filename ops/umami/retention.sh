#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
site=$(sed -n 's/^UMAMI_WEBSITE_ID=//p' site.env)
test -n "$site"
docker compose exec -T db psql -X -U umami -v ON_ERROR_STOP=1 -v site="$site" -1 -f - <<SQL
CREATE SCHEMA IF NOT EXISTS progwise;
SET LOCAL search_path TO progwise, public;
$(cat retention.sql)
SQL
date -u > last-retention
