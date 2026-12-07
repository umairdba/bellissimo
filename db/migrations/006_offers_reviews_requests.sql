-- Phase 4: offers (default discount, vouchers, gift vouchers, packages, loyalty), reviews,
-- self-service requests, stylist profiles, reminders, archive.

-- ---------- settings ----------
INSERT INTO settings (key, value) VALUES
  ('offers.default_percent',   '10'),        -- online-booking discount for everyone (0 = off)
  ('offers.default_label',     '"Online booking offer"'),
  ('offers.stacking',          '"best"'),    -- "best" = single best offer, "stack" = apply all in order
  ('loyalty.enabled',          'true'),
  ('loyalty.every_n_visits',   '10'),        -- every Nth completed-visit booking earns the reward
  ('loyalty.reward_percent',   '20'),
  ('selfservice.cutoff_hours', '24'),        -- customers can request changes only this far ahead
  ('reminders.template',       '"Assalam o Alaikum {name}, this is a reminder from {salon}: your appointment ({services}) is today at {time}. Booking {reference}. See you soon!"'),
  ('reminders.window_minutes', '120'),
  ('google.review_url',        'null'),
  ('seo.site_url',             '"http://localhost:3000"')
ON CONFLICT (key) DO NOTHING;

-- ---------- vouchers ----------
CREATE TABLE vouchers (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code           citext UNIQUE NOT NULL CHECK (code ~ '^[A-Za-z0-9-]{3,24}$'),
  kind           text NOT NULL CHECK (kind IN ('percent','amount','gift')),
  percent_off    smallint CHECK (percent_off BETWEEN 1 AND 100),
  amount_off     integer  CHECK (amount_off > 0),       -- fixed value; for gift = starting balance
  min_spend_pkr  integer  NOT NULL DEFAULT 0 CHECK (min_spend_pkr >= 0),
  max_uses       integer  CHECK (max_uses > 0),         -- NULL = unlimited (never for gift)
  starts_on      date,
  ends_on        date,
  is_active      boolean NOT NULL DEFAULT true,
  note           text,
  buyer_name     text,
  recipient_name text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'percent' AND percent_off IS NOT NULL AND amount_off IS NULL)
      OR (kind IN ('amount','gift') AND amount_off IS NOT NULL AND percent_off IS NULL)),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);

-- ---------- appointments: discount snapshot, reminder, archive ----------
ALTER TABLE appointments
  ADD COLUMN subtotal_pkr     integer,
  ADD COLUMN discount_pkr     integer NOT NULL DEFAULT 0 CHECK (discount_pkr >= 0),
  ADD COLUMN discount_lines   jsonb   NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN loyalty_applied  boolean NOT NULL DEFAULT false,
  ADD COLUMN reminder_sent_at timestamptz,
  ADD COLUMN archived_at      timestamptz;
CREATE OR REPLACE FUNCTION set_subtotal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.subtotal_pkr IS NULL THEN NEW.subtotal_pkr := NEW.total_pkr + NEW.discount_pkr; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_appointments_subtotal BEFORE INSERT ON appointments FOR EACH ROW EXECUTE FUNCTION set_subtotal();
UPDATE appointments SET subtotal_pkr = total_pkr WHERE subtotal_pkr IS NULL;
ALTER TABLE appointments ALTER COLUMN subtotal_pkr SET NOT NULL;
ALTER TABLE appointments ADD CONSTRAINT appointments_discount_math CHECK (subtotal_pkr - discount_pkr = total_pkr);
CREATE INDEX appointments_archived_idx ON appointments(archived_at) WHERE archived_at IS NOT NULL;

-- voucher use is tied to an appointment; it counts only while that appointment is alive (so expiry/cancel frees it)
CREATE TABLE voucher_redemptions (
  appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  voucher_id     integer NOT NULL REFERENCES vouchers(id),
  customer_id    uuid REFERENCES customers(id) ON DELETE SET NULL,
  amount_pkr     integer NOT NULL CHECK (amount_pkr >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voucher_redemptions_voucher_idx ON voucher_redemptions(voucher_id);

-- ---------- packages ----------
ALTER TABLE service_packages
  ADD COLUMN description text,
  ADD COLUMN sort_order  smallint NOT NULL DEFAULT 0;

-- ---------- stylist profiles ----------
ALTER TABLE staff
  ADD COLUMN slug             citext UNIQUE,
  ADD COLUMN years_experience smallint CHECK (years_experience BETWEEN 0 AND 60),
  ADD COLUMN specialties      text;
CREATE OR REPLACE FUNCTION set_staff_slug() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS NULL THEN
    NEW.slug := trim(both '-' from lower(regexp_replace(NEW.display_name, '[^A-Za-z0-9]+', '-', 'g'))) || '-' || NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_staff_slug BEFORE INSERT ON staff FOR EACH ROW EXECUTE FUNCTION set_staff_slug();
UPDATE staff SET slug = trim(both '-' from lower(regexp_replace(display_name, '[^A-Za-z0-9]+', '-', 'g'))) || '-' || id WHERE slug IS NULL;

-- ---------- self-service requests ----------
ALTER TABLE reschedule_requests
  ADD COLUMN kind text NOT NULL DEFAULT 'reschedule' CHECK (kind IN ('reschedule','cancel')),
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN admin_note text,
  ALTER COLUMN requested_start DROP NOT NULL,
  ADD CONSTRAINT requests_kind_start CHECK ((kind = 'cancel') OR requested_start IS NOT NULL);
CREATE UNIQUE INDEX one_pending_request ON reschedule_requests(appointment_id) WHERE status = 'pending';

-- ---------- reviews ----------
CREATE TABLE reviews (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid UNIQUE REFERENCES appointments(id) ON DELETE SET NULL,
  customer_id    uuid REFERENCES customers(id) ON DELETE SET NULL,
  staff_id       integer REFERENCES staff(id) ON DELETE SET NULL,
  display_name   text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 60),
  rating         smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        text CHECK (length(comment) <= 800),
  source         text NOT NULL DEFAULT 'online' CHECK (source IN ('online','manual')),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_status_idx ON reviews(status, created_at DESC);
