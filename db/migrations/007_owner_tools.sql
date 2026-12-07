-- Phase 5: slow-hour discounts, optional-feature toggles, expenses, products & inventory, staff commission, demo flags.

INSERT INTO settings (key, value) VALUES
  ('features.tryon_enabled',     'false'),   -- AI "See it on me" preview (needs a paid AI key; off by default)
  ('slowhour.enabled',           'false'),
  ('slowhour.show_on_site',      'true')
ON CONFLICT (key) DO NOTHING;

-- ---------- slow-hour discount rules ----------
CREATE TABLE slow_hour_rules (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label       text NOT NULL DEFAULT 'Quiet-hour offer',
  days        smallint[] NOT NULL CHECK (cardinality(days) BETWEEN 1 AND 7),   -- 0 = Sunday .. 6 = Saturday (Pakistan time)
  from_time   time NOT NULL,
  to_time     time NOT NULL,
  percent     smallint NOT NULL CHECK (percent BETWEEN 1 AND 90),
  service_ids integer[],                                                        -- NULL = every service
  min_spend_pkr integer NOT NULL DEFAULT 0 CHECK (min_spend_pkr >= 0),
  is_active   boolean NOT NULL DEFAULT true,
  is_demo     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (to_time > from_time)
);

-- ---------- demo flags ----------
ALTER TABLE services ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE staff    ADD COLUMN commission_pct smallint NOT NULL DEFAULT 0 CHECK (commission_pct BETWEEN 0 AND 100);

-- ---------- expenses ----------
CREATE TABLE expenses (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  spent_on    date NOT NULL,
  category    text NOT NULL CHECK (category IN ('rent','salaries','utilities','products','marketing','maintenance','other')),
  description text NOT NULL DEFAULT '',
  amount_pkr  integer NOT NULL CHECK (amount_pkr > 0),
  is_demo     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_day_idx ON expenses(spent_on);

-- ---------- retail products & inventory ----------
CREATE TABLE products (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  kind          text NOT NULL DEFAULT 'retail' CHECK (kind IN ('retail','salon_use')),  -- sold to customers, or used on the chair
  price_pkr     integer NOT NULL DEFAULT 0 CHECK (price_pkr >= 0),                      -- selling price (retail)
  cost_pkr      integer NOT NULL DEFAULT 0 CHECK (cost_pkr >= 0),                       -- buying cost per unit
  stock         integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reorder_level integer NOT NULL DEFAULT 3 CHECK (reorder_level >= 0),
  is_active     boolean NOT NULL DEFAULT true,
  is_demo       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE inventory_movements (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  moved_at   timestamptz NOT NULL DEFAULT now(),
  qty        integer NOT NULL CHECK (qty <> 0),            -- + in, - out
  reason     text NOT NULL CHECK (reason IN ('purchase','sale','usage','adjustment')),
  unit_price_pkr integer,                                  -- sale price for 'sale'
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  staff_id   integer REFERENCES staff(id) ON DELETE SET NULL,
  note       text,
  is_demo    boolean NOT NULL DEFAULT false
);
CREATE INDEX inv_moves_product_idx ON inventory_movements(product_id, moved_at);

-- a category for bridal / party makeup and mehndi (women)
INSERT INTO service_categories (audience, slug, name, sort_order) VALUES ('women', 'bridal', 'Bridal, Makeup & Mehndi', 7) ON CONFLICT DO NOTHING;
