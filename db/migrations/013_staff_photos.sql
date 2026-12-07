-- Staff photos uploaded in the admin area are stored here (already shrunk in the browser), so they travel with backups.
CREATE TABLE staff_photos (
  staff_id   integer PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
  mime       text NOT NULL CHECK (mime = 'image/jpeg'),
  data       bytea NOT NULL CHECK (octet_length(data) BETWEEN 100 AND 400000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
