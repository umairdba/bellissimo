-- Databases created earlier hold random-looking phone numbers on sample customers and possibly the salon's old number.
-- Give sample customers/waitlist entries clearly fake numbers, and swap the old salon number wherever it was typed in.
UPDATE customers c SET phone = '+923000' || lpad((1000 + x.n)::text, 6, '0')
FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM customers WHERE email LIKE '%@demo.bellissimo.test') x
WHERE c.id = x.id;
UPDATE waitlist w SET phone = '+923000' || lpad((900 + x.n)::text, 6, '0')
FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM waitlist WHERE is_demo) x
WHERE w.id = x.id;
UPDATE customers SET phone = '+923000000001' WHERE phone = '+923018509040';
UPDATE waitlist SET phone = '+923000000001' WHERE phone = '+923018509040';
UPDATE contact_messages SET phone = '+923000000001' WHERE phone IN ('+923018509040', '03018509040', '0301 8509040');
