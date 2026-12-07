-- "Book right now": how many minutes ahead a customer may book when using the quick buttons (never longer than the normal minimum notice).
INSERT INTO settings (key, value) VALUES ('booking.quick_lead_min', '15') ON CONFLICT (key) DO NOTHING;
