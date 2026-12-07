-- Bellissimo seed data.
-- VERIFIED  = taken from bellissimo.com.pk (men's price list, contact details).
-- PLACEHOLDER = demo values flagged in the DB (is_placeholder / is_demo / duration_is_placeholder) and in the UI.
BEGIN;

INSERT INTO branches (slug, name, address, phone, email) VALUES
('islamabad-o9', 'Bellissimo Hair Salon',
 'First Floor, Enigys Plaza, Plot 174, Block A, National Police Foundation O-9, Islamabad, Pakistan',
 '+923018509040', 'info@bellissimo.com.pk');

-- Business settings (all editable from the admin dashboard in Phase 3)
INSERT INTO settings (key, value) VALUES
('salon.name',        '"Bellissimo Hair Salon"'),
('salon.tagline',     '"Beauty Meets Excellence"'),
('salon.hours',       '{"verified": false, "days": {"0":["10:00","22:00"],"1":["10:00","22:00"],"2":["10:00","22:00"],"3":["10:00","22:00"],"4":["10:00","22:00"],"5":["10:00","22:00"],"6":["10:00","22:00"]}}'),
('salon.social',      '{"facebook":"https://www.facebook.com/bellissimo.pakistan","instagram":"https://www.instagram.com/bellissimo.pakistan"}'),
('salon.whatsapp',    'null'),
('booking.advance_pkr',        '500'),
('booking.hold_minutes',       '15'),
('booking.slot_interval_min',  '15'),
('booking.min_lead_minutes',   '120'),
('booking.max_advance_days',   '30'),
('booking.policy_text', '"An advance payment of Rs. 500 is required to confirm your appointment. The remaining service charges will be payable at the salon after completion of your service. Advance payment refund and cancellation requests are subject to salon policy."'),
('payment.methods', '{"placeholder": true, "bank_transfer": {"enabled": true, "bank": "Sample Bank (PLACEHOLDER)", "account_title": "Bellissimo (PLACEHOLDER)", "iban": "PK00SAMP0000000000000000"}, "easypaisa": {"enabled": true, "number": "03XX-XXXXXXX", "account_title": "PLACEHOLDER"}, "jazzcash": {"enabled": false, "number": "", "account_title": ""}}');

-- Categories (Men's from live site; Women's = structure only)
INSERT INTO service_categories (audience, slug, name, sort_order) VALUES
('men','hair','Haircuts & Grooming',1),
('men','hair-treatments','Hair Treatments',2),
('men','colour','Hair & Beard Colour',3),
('men','facials','Facials',4),
('men','massage','Massage',5),
('men','hands-feet','Manicure & Pedicure',6),
('men','waxing','Waxing',7),
('women','haircuts-styling','Haircuts & Styling',1),
('women','colour','Hair Colour',2),
('women','treatments','Hair Treatments',3),
('women','skin','Facials & Skincare',4),
('women','hands-feet','Manicure & Pedicure',5),
('women','beauty','Beauty Treatments',6);

-- Men's services: names & prices from bellissimo.com.pk/mens-services (verified, PKR). Durations are placeholders.
WITH c AS (SELECT id, slug FROM service_categories WHERE audience='men')
INSERT INTO services (category_id, slug, name, price_pkr, duration_min, price_verified, sort_order)
SELECT c.id, v.slug, v.name, v.price, v.dur, true, v.ord
FROM (VALUES
 ('hair','haircut','Hair Cut',800,30,1),
 ('hair','fade-haircut','Fade Haircut',1000,40,2),
 ('hair','haircut-styling','Hair Cut & Styling',1100,45,3),
 ('hair','kids-haircut','Kids Hair Cut',500,25,4),
 ('hair','french-beard','French / Beard',500,20,5),
 ('hair','shave','Shave',500,20,6),
 ('hair','shave-steam','Shave with Steam',800,30,7),
 ('hair','hair-wash','Hair Wash',300,15,8),
 ('hair-treatments','hair-treatment-short','Hair Treatment – Short',12000,90,1),
 ('hair-treatments','hair-treatment-medium','Hair Treatment – Medium',15000,105,2),
 ('hair-treatments','hair-treatment-long','Hair Treatment – Long',18000,120,3),
 ('hair-treatments','keratin','Keratin Treatment',25000,120,4),
 ('colour','kune-beard-dye','Kune Beard Dye',1500,30,1),
 ('colour','kune-hair-dye','Kune Hair Dye',2000,45,2),
 ('colour','loreal-beard-dye','L''Oréal Beard Dye',2000,30,3),
 ('colour','loreal-hair-dye','L''Oréal Hair Dye',3500,60,4),
 ('colour','revlon-beard-dye','Revlon Beard Dye',1200,30,5),
 ('colour','revlon-hair-dye','Revlon Hair Dye',1800,45,6),
 ('facials','casmira-facial','Casmira Facial',3000,45,1),
 ('facials','dermarcos-facial','DerMarcos Facial',4000,50,2),
 ('facials','derma-clear-facial','Derma Clear Facial',5000,60,3),
 ('facials','janssen-facial','Janssen Facial',9000,75,4),
 ('facials','charcoal-mask','Face Mask Charcoal',800,20,5),
 ('massage','head-massage','Head Massage',1000,20,1),
 ('massage','half-body-massage','Half Body Massage',2000,40,2),
 ('massage','full-body-massage','Full Body Massage',4000,60,3),
 ('hands-feet','manicure','Manicure',1300,40,1),
 ('hands-feet','pedicure','Pedicure',1500,50,2),
 ('hands-feet','mani-pedi','Mani & Pedicure',2500,90,3),
 ('waxing','ear-wax','Ear Wax',300,10,1),
 ('waxing','nose-wax','Nose Wax',300,10,2),
 ('waxing','face-wax','Face Wax',500,20,3),
 ('waxing','full-body-wax','Full Body Wax',8000,90,4)
) AS v(cat, slug, name, price, dur, ord)
JOIN c ON c.slug = v.cat;

-- Women's services: PLACEHOLDERS ONLY. No price, not bookable, hidden from checkout until the salon supplies real data.
WITH c AS (SELECT id, slug FROM service_categories WHERE audience='women')
INSERT INTO services (category_id, slug, name, price_pkr, duration_min, is_placeholder, price_verified, online_bookable, sort_order)
SELECT c.id, 'w-' || v.slug, v.name, NULL, v.dur, true, false, false, v.ord
FROM (VALUES
 ('haircuts-styling','haircut','Haircut',45,1),
 ('haircuts-styling','blow-dry','Blow Dry & Styling',45,2),
 ('colour','global-colour','Global Colour',120,1),
 ('treatments','hair-treatment','Hair Treatment',90,1),
 ('treatments','keratin','Keratin / Straightening',150,2),
 ('skin','facial','Facial',60,1),
 ('hands-feet','manicure','Manicure',40,1),
 ('hands-feet','pedicure','Pedicure',50,2),
 ('beauty','waxing','Waxing & Threading',30,1)
) AS v(cat, slug, name, dur, ord)
JOIN c ON c.slug = v.cat;

-- Demo staff (NOT real people)
INSERT INTO staff (branch_id, display_name, title, audience, is_demo)
SELECT b.id, s.n, s.t, s.a::audience, true FROM branches b, (VALUES
 ('Demo Stylist A','Senior Stylist (demo)','men'),
 ('Demo Stylist B','Stylist (demo)','men'),
 ('Demo Stylist C','Stylist (demo)','women')
) AS s(n,t,a);

INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time)
SELECT st.id, d, '10:00', '22:00' FROM staff st, generate_series(0,6) d;
INSERT INTO staff_breaks (staff_id, weekday, start_time, end_time)
SELECT st.id, d, '14:00', '15:00' FROM staff st, generate_series(0,6) d;
INSERT INTO staff_services (staff_id, service_id)
SELECT st.id, sv.id FROM staff st
JOIN services sv ON sv.category_id IN (SELECT id FROM service_categories
  WHERE audience = CASE st.audience WHEN 'women' THEN 'women'::audience ELSE 'men'::audience END);

COMMIT;
