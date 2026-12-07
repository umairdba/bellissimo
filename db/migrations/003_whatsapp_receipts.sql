-- Payment proof now arrives on WhatsApp and is confirmed manually by an admin.
-- The payment method is chosen by the admin at confirmation time, so it may be NULL until then.
BEGIN;
ALTER TABLE payments ALTER COLUMN method DROP NOT NULL;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_verified_has_method;
ALTER TABLE payments ADD CONSTRAINT payments_verified_has_method CHECK (status <> 'verified' OR method IS NOT NULL);
INSERT INTO settings (key, value) VALUES
  ('payment.whatsapp', '{"number": "923018509040", "placeholder": true}')
ON CONFLICT (key) DO NOTHING;
COMMIT;
