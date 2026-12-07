-- Bellissimo – initial schema (PostgreSQL 14+)
-- Covers the full catalogue / scheduling / booking / manual-payment / receipt workflow.
-- Multi-branch ready: operational tables hang off branches(id).

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- enums ----------
CREATE TYPE user_role          AS ENUM ('admin', 'manager', 'customer');
CREATE TYPE audience           AS ENUM ('men', 'women', 'unisex');
CREATE TYPE appointment_status AS ENUM (
  'held',               -- slot reserved, waiting for customer to upload screenshot (expires)
  'payment_submitted',  -- screenshot uploaded, waiting for admin verification
  'confirmed',          -- admin verified advance
  'completed',
  'cancelled',
  'rejected',           -- admin rejected payment
  'expired',            -- hold timed out
  'no_show'
);
CREATE TYPE payment_kind   AS ENUM ('advance', 'balance');
CREATE TYPE payment_method AS ENUM ('bank_transfer', 'easypaisa', 'jazzcash', 'cash', 'card_pos');
CREATE TYPE payment_status AS ENUM ('pending', 'submitted', 'verified', 'rejected', 'refunded');
CREATE TYPE receipt_type   AS ENUM ('advance', 'final');
CREATE TYPE notif_channel  AS ENUM ('email', 'sms', 'whatsapp');
CREATE TYPE notif_status   AS ENUM ('queued', 'accepted', 'delivered', 'failed');

-- ---------- generic helpers ----------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

-- ---------- identity ----------
CREATE TABLE branches (
  id          smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        text UNIQUE NOT NULL,
  name        text NOT NULL,
  address     text NOT NULL,
  phone       text,
  email       citext,
  timezone    text NOT NULL DEFAULT 'Asia/Karachi',
  is_active   boolean NOT NULL DEFAULT true
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role          user_role NOT NULL DEFAULT 'customer',
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_users_upd BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A customer may exist without an account (guest booking).
CREATE TABLE customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name  text NOT NULL,
  phone      text NOT NULL,
  email      citext NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_phone_fmt CHECK (phone ~ '^\+?[0-9]{10,15}$')
);
CREATE INDEX customers_phone_idx ON customers(phone);
CREATE INDEX customers_email_idx ON customers(email);
CREATE TRIGGER trg_customers_upd BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- catalogue ----------
CREATE TABLE service_categories (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  audience   audience NOT NULL,
  slug       text NOT NULL,
  name       text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  UNIQUE (audience, slug)
);

CREATE TABLE services (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id      integer NOT NULL REFERENCES service_categories(id),
  slug             text UNIQUE NOT NULL,
  name             text NOT NULL,
  description      text,
  price_pkr        integer CHECK (price_pkr >= 0),            -- NULL = price not yet confirmed (never shown as a number)
  duration_min     integer NOT NULL CHECK (duration_min BETWEEN 5 AND 600),
  image_url        text,
  online_bookable  boolean NOT NULL DEFAULT true,
  is_active        boolean NOT NULL DEFAULT true,
  is_placeholder   boolean NOT NULL DEFAULT false,            -- demo/unverified record, flagged in UI
  price_verified   boolean NOT NULL DEFAULT false,            -- true only once salon has confirmed the price
  duration_is_placeholder boolean NOT NULL DEFAULT true,
  sort_order       integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- a service flagged online-bookable must have a real price
  CONSTRAINT services_bookable_needs_price CHECK (NOT online_bookable OR price_pkr IS NOT NULL)
);
CREATE INDEX services_category_idx ON services(category_id) WHERE is_active;
CREATE TRIGGER trg_services_upd BEFORE UPDATE ON services FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE promotions (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         text NOT NULL,
  description  text,
  percent_off  smallint CHECK (percent_off BETWEEN 1 AND 100),
  amount_off   integer  CHECK (amount_off > 0),
  starts_on    date,
  ends_on      date,
  is_active    boolean NOT NULL DEFAULT false,
  CONSTRAINT promo_one_kind CHECK ((percent_off IS NULL) <> (amount_off IS NULL))
);

CREATE TABLE service_packages (
  id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name      text NOT NULL,
  price_pkr integer NOT NULL CHECK (price_pkr >= 0),
  is_active boolean NOT NULL DEFAULT false
);
CREATE TABLE service_package_items (
  package_id integer NOT NULL REFERENCES service_packages(id) ON DELETE CASCADE,
  service_id integer NOT NULL REFERENCES services(id),
  PRIMARY KEY (package_id, service_id)
);

-- ---------- staff & availability ----------
CREATE TABLE staff (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id     smallint NOT NULL REFERENCES branches(id),
  display_name  text NOT NULL,
  title         text,
  bio           text,
  photo_url     text,
  audience      audience NOT NULL DEFAULT 'unisex',   -- which clientele they serve
  is_active     boolean NOT NULL DEFAULT true,
  is_demo       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE staff_services (
  staff_id   integer NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  service_id integer NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, service_id)
);

-- Weekly recurring hours. weekday: 0 = Sunday … 6 = Saturday (local time of branch).
CREATE TABLE staff_schedules (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id   integer NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time   time NOT NULL,
  CHECK (end_time > start_time),
  UNIQUE (staff_id, weekday, start_time)
);
CREATE TABLE staff_breaks (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id   integer NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time   time NOT NULL,
  CHECK (end_time > start_time)
);
-- Days off / ad-hoc blocked time. staff_id NULL = whole-salon closure (holiday).
CREATE TABLE time_blocks (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id  smallint NOT NULL REFERENCES branches(id),
  staff_id   integer REFERENCES staff(id) ON DELETE CASCADE,
  period     tstzrange NOT NULL,
  reason     text,
  CHECK (NOT isempty(period))
);
CREATE INDEX time_blocks_period_idx ON time_blocks USING gist (branch_id, period);

-- ---------- appointments ----------
CREATE SEQUENCE booking_ref_seq START 100001;

CREATE TABLE appointments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference        text UNIQUE NOT NULL DEFAULT ('BELL-' || nextval('booking_ref_seq')),
  branch_id        smallint NOT NULL REFERENCES branches(id),
  customer_id      uuid NOT NULL REFERENCES customers(id),
  staff_id         integer NOT NULL REFERENCES staff(id),
  starts_at        timestamptz NOT NULL,
  ends_at          timestamptz NOT NULL,
  status           appointment_status NOT NULL DEFAULT 'held',
  hold_expires_at  timestamptz,
  -- amounts are snapshotted at booking time so later admin edits never change them
  total_pkr        integer NOT NULL CHECK (total_pkr >= 0),
  advance_pkr      integer NOT NULL CHECK (advance_pkr >= 0),
  notes            text,
  cancel_reason    text,
  access_token     text UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex'), -- guest lookup link
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (advance_pkr <= total_pkr),
  CHECK (status <> 'held' OR hold_expires_at IS NOT NULL),
  -- THE double-booking guard: no two active bookings for one stylist may overlap.
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status IN ('held', 'payment_submitted', 'confirmed'))
);
CREATE INDEX appointments_customer_idx ON appointments(customer_id, starts_at DESC);
CREATE INDEX appointments_day_idx      ON appointments(branch_id, starts_at);
CREATE INDEX appointments_status_idx   ON appointments(status, starts_at);
CREATE INDEX appointments_hold_idx     ON appointments(hold_expires_at) WHERE status = 'held';
CREATE TRIGGER trg_appointments_upd BEFORE UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Snapshot of what was booked (name/price/duration frozen at booking time).
CREATE TABLE appointment_services (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  service_id     integer NOT NULL REFERENCES services(id),
  name_snapshot  text NOT NULL,
  price_pkr      integer NOT NULL CHECK (price_pkr >= 0),
  duration_min   integer NOT NULL CHECK (duration_min > 0),
  sort_order     smallint NOT NULL DEFAULT 0,
  UNIQUE (appointment_id, service_id)
);

CREATE TABLE reschedule_requests (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id  uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  requested_start timestamptz NOT NULL,
  note            text,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ---------- payments (manual verification; no card data ever stored) ----------
CREATE TABLE payments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
  kind           payment_kind NOT NULL,
  method         payment_method NOT NULL,
  amount_pkr     integer NOT NULL CHECK (amount_pkr > 0),
  status         payment_status NOT NULL DEFAULT 'pending',
  transaction_ref text,                 -- customer-entered TID / bank reference
  sender_name    text,
  screenshot_key text,                  -- private storage key, never a public URL
  submitted_at   timestamptz,
  verified_by    uuid REFERENCES users(id),
  verified_at    timestamptz,
  reject_reason  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_verified_has_actor CHECK (status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX payments_appt_idx   ON payments(appointment_id);
CREATE INDEX payments_status_idx ON payments(status) WHERE status = 'submitted';
-- Prevent the same bank reference being verified twice (duplicate-processing guard).
CREATE UNIQUE INDEX payments_unique_verified_ref ON payments(method, lower(transaction_ref))
  WHERE status = 'verified' AND transaction_ref IS NOT NULL;
-- At most one verified advance per appointment.
CREATE UNIQUE INDEX payments_one_verified_advance ON payments(appointment_id)
  WHERE kind = 'advance' AND status = 'verified';

CREATE SEQUENCE receipt_no_seq START 1001;
CREATE TABLE receipts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no     text UNIQUE NOT NULL DEFAULT ('RCPT-' || nextval('receipt_no_seq')),
  appointment_id uuid NOT NULL REFERENCES appointments(id),
  type           receipt_type NOT NULL,
  issued_at      timestamptz NOT NULL DEFAULT now(),
  payload        jsonb NOT NULL,        -- frozen copy of figures shown on the receipt
  UNIQUE (appointment_id, type)
);

-- ---------- settings, notifications, audit ----------
CREATE TABLE settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  channel        notif_channel NOT NULL,
  recipient      text NOT NULL,
  template       text NOT NULL,
  status         notif_status NOT NULL DEFAULT 'queued',
  provider_id    text,                   -- id returned by provider; set only on acceptance
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  sent_at        timestamptz
);

CREATE TABLE audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id   uuid REFERENCES users(id),
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text NOT NULL,
  diff       jsonb,
  ip         inet,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_entity_idx ON audit_log(entity, entity_id, at DESC);

-- ---------- hold expiry ----------
-- Called by cron / background job every minute. Frees slots by moving stale holds out of the exclusion set.
CREATE OR REPLACE FUNCTION expire_stale_holds() RETURNS integer LANGUAGE sql AS $$
  WITH x AS (
    UPDATE appointments SET status = 'expired'
    WHERE status = 'held' AND hold_expires_at < now()
    RETURNING 1
  ) SELECT count(*)::int FROM x;
$$;

COMMIT;
