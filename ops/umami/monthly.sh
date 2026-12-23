#!/bin/sh
# Stream the completed monthly report to the operator. No event-level exports.
set -eu
cd "$(dirname "$0")"
docker compose exec -T db psql -X -U umami -v ON_ERROR_STOP=1 --csv \
  -c 'SELECT month, pageviews, form_opens, bookings FROM progwise.monthly_totals ORDER BY month'
