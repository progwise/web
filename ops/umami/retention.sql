-- Called in a transaction. Archive only complete UTC months, before expiring raw data.
SET LOCAL TIME ZONE 'UTC';
SET LOCAL lock_timeout = '5s';
CREATE TABLE IF NOT EXISTS monthly_totals (
  month date PRIMARY KEY,
  pageviews text NOT NULL,
  form_opens text NOT NULL,
  bookings text NOT NULL
);
WITH counts AS (
  SELECT date_trunc('month', created_at)::date AS month,
    count(*) FILTER (WHERE event_type = 1) AS views,
    count(*) FILTER (WHERE event_name LIKE 'booking-open-%') AS opens,
    count(*) FILTER (WHERE event_name LIKE 'booking-confirmed-%') AS confirmed
  FROM website_event
  WHERE website_id = :'site'::uuid
    AND created_at < date_trunc('month', now())
    AND created_at >= date_trunc('month', now()) - interval '24 months'
  GROUP BY 1
)
INSERT INTO monthly_totals
SELECT month,
  CASE WHEN views < 5 THEN '<5' ELSE views::text END,
  CASE WHEN opens < 5 THEN '<5' ELSE opens::text END,
  CASE WHEN confirmed < 5 THEN '<5' ELSE confirmed::text END
FROM counts ON CONFLICT (month) DO NOTHING;

DELETE FROM event_data WHERE website_id = :'site'::uuid AND created_at < now() - interval '24 months';
DELETE FROM website_event WHERE website_id = :'site'::uuid AND created_at < now() - interval '24 months';
DELETE FROM session_data WHERE website_id = :'site'::uuid AND created_at < now() - interval '24 months';
DELETE FROM session s WHERE s.website_id = :'site'::uuid AND s.created_at < now() - interval '24 months'
  AND NOT EXISTS (SELECT 1 FROM website_event e WHERE e.session_id = s.session_id);
