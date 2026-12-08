-- Security hardening: read-only "viewer" role, session revocation on password change, DB-backed rate limits, safer quick-booking notice.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'viewer';
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

CREATE TABLE IF NOT EXISTS rate_hits (
  id  bigserial PRIMARY KEY,
  key text NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_hits_key_at_idx ON rate_hits (key, at DESC);

-- "Book right now" never closer than 30 minutes (stylist needs time to prepare)
UPDATE settings SET value = '30'::jsonb WHERE key = 'booking.quick_lead_min' AND (value)::text IN ('15', '"15"', '0', '5', '10');
