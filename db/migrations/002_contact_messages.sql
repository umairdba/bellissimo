CREATE TABLE contact_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name  text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  email      citext,
  phone      text,
  message    text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  ip         inet,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
