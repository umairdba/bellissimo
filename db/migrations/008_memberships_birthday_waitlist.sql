-- Phase 6: membership plans, birthday offer, waitlist. All switchable from the admin.
INSERT INTO settings (key, value) VALUES
  ('membership.enabled',   'true'),
  ('birthday.enabled',     'false'),
  ('birthday.percent',     '15'),
  ('birthday.window_days', '7'),
  ('waitlist.enabled',     'true')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE customers ADD COLUMN birthday date;          -- only month and day are used

CREATE TABLE membership_plans (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL,
  description text,
  percent     smallint NOT NULL CHECK (percent BETWEEN 1 AND 60),   -- discount on every booking while the membership is active
  price_pkr   integer NOT NULL CHECK (price_pkr >= 0),
  months      smallint NOT NULL DEFAULT 3 CHECK (months BETWEEN 1 AND 36),
  is_active   boolean NOT NULL DEFAULT true,
  is_demo     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  plan_id     integer NOT NULL REFERENCES membership_plans(id),
  starts_on   date NOT NULL,
  ends_on     date NOT NULL,
  paid_pkr    integer NOT NULL CHECK (paid_pkr >= 0),
  is_demo     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on > starts_on)
);
CREATE INDEX memberships_customer_idx ON memberships(customer_id, ends_on);

CREATE TABLE waitlist (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name   text NOT NULL,
  phone       text NOT NULL CHECK (phone ~ '^\+?[0-9]{10,15}$'),
  service_id  integer REFERENCES services(id) ON DELETE SET NULL,
  want_date   date NOT NULL,
  from_time   time,
  to_time     time,
  note        text,
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','notified','booked','cancelled')),
  is_demo     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX waitlist_status_idx ON waitlist(status, want_date);
