-- A booking whose customer says "receipt sent" keeps its slot while an admin verifies it,
-- but not forever: it lapses after booking.review_hours (or at the appointment start, whichever is first).
-- Lapsed bookings go to 'expired' and the admin can still confirm them if the slot is free.
BEGIN;
INSERT INTO settings (key, value) VALUES ('booking.review_hours', '24') ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION expire_stale_holds() RETURNS integer LANGUAGE sql AS $$
  WITH x AS (
    UPDATE appointments SET status = 'expired'
    WHERE status IN ('held', 'payment_submitted') AND hold_expires_at IS NOT NULL AND hold_expires_at < now()
    RETURNING 1
  ) SELECT count(*)::int FROM x;
$$;
COMMIT;
