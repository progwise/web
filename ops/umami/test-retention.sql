-- Temporary tables shadow the Umami tables. No production rows are touched.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
CREATE TEMP TABLE website_event (website_id uuid, session_id uuid, created_at timestamptz, event_type int, event_name text);
CREATE TEMP TABLE event_data (website_id uuid, created_at timestamptz);
CREATE TEMP TABLE session_data (LIKE event_data);
CREATE TEMP TABLE session (website_id uuid, session_id uuid, created_at timestamptz);
CREATE TEMP TABLE monthly_totals (month date PRIMARY KEY, pageviews text, form_opens text, bookings text);
\set site '00000000-0000-0000-0000-000000000001'
INSERT INTO website_event SELECT :'site', gen_random_uuid(), now() - interval '1 month', 1, NULL FROM generate_series(1,7);
INSERT INTO website_event VALUES
(:'site', gen_random_uuid(), now() - interval '1 month', 2, 'booking-confirmed-company'),
(:'site', gen_random_uuid(), now() - interval '25 months', 1, NULL),
(:'site', gen_random_uuid(), now(), 1, NULL),
(gen_random_uuid(), gen_random_uuid(), now() - interval '25 months', 1, NULL);
INSERT INTO session SELECT website_id,session_id,created_at FROM website_event;
INSERT INTO event_data SELECT website_id,created_at FROM website_event;
INSERT INTO session_data SELECT * FROM event_data;
\i retention.sql
\i retention.sql
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM monthly_totals) = 1;
  ASSERT (SELECT pageviews='7' AND form_opens='<5' AND bookings='<5' FROM monthly_totals);
  ASSERT (SELECT count(*) FROM website_event) = 10;
  ASSERT (SELECT count(*) FROM session) = 10;
  ASSERT (SELECT count(*) FROM event_data) = 10;
  ASSERT (SELECT count(*) FROM session_data) = 10;
END $$;
ROLLBACK;
