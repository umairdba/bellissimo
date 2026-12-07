-- Put the salon's real contact number back where an earlier build had replaced it with the test number.
UPDATE branches SET phone = '+923018509040' WHERE phone = '+923000000001';
UPDATE settings SET value = replace(value::text, '923000000001', '923018509040')::jsonb WHERE key = 'payment.whatsapp' AND value::text LIKE '%923000000001%';
