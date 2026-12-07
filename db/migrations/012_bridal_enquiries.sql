-- Bridal enquiries share the contact inbox. "kind" tells them apart; "details" keeps the structured answers.
ALTER TABLE contact_messages ADD COLUMN kind text NOT NULL DEFAULT 'contact' CHECK (kind IN ('contact', 'bridal'));
ALTER TABLE contact_messages ADD COLUMN details jsonb;
CREATE INDEX contact_messages_kind_idx ON contact_messages (kind, created_at DESC);
