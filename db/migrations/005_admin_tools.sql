-- Admin phase: bookings made by staff (walk-in / phone) are tagged, and contact messages can be marked handled.
BEGIN;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'online';
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_source_chk;
ALTER TABLE appointments ADD CONSTRAINT appointments_source_chk CHECK (source IN ('online', 'admin'));
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS handled_at timestamptz;
CREATE INDEX IF NOT EXISTS audit_at_idx ON audit_log(at DESC);
COMMIT;
