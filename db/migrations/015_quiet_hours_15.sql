-- Sample quiet-hour rules are 15% (10% online booking + 5% extra). Only sample (demo) rules are touched; rules the owner created are left alone.
UPDATE slow_hour_rules SET percent = 15 WHERE is_demo AND percent = 10;
