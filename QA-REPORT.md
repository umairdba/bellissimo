# Bellissimo — QA Report (Phase 4: offers, self-service, reports)

**Result: 265/265 database, unit, admin, offers, sample-data, style-finder, try-on and club tests and 419/419 browser checks pass.** Production build compiles; `tsc` clean.

## Coverage
| Layer | Tests | What it proves |
|---|---|---|
| Unit | 59 | formatting, Pakistan time, phone rules, passwords, both rate limiters |
| Database & booking engine | 71 | constraints, no double booking (12-way races), availability, holds, WhatsApp-receipt confirm/reject, integrity invariants |
| Admin logic | 46 | settings, services, staff, schedules, days off, cancel/refund/no-show/complete, reschedule, walk-ins, customers, passwords, roles |
| Offers & Phase 4 | 38 | pricing engine (best vs stack, package rules, advance never discounted away, voucher minimum, loyalty maths); default discount snapshot on real bookings and receipts; voucher codes (case-insensitive, single-use, expiry/cancel frees it, bad/expired/inactive/future/minimum-spend refused, nothing written by a failed hold); gift balances; packages (all services required, inactive ignored, hidden when a service stops being bookable); loyalty (Nth visit, configurable, one reward booking at a time, strangers have no stamps); cancel/reschedule requests (cutoff, one pending, approve/decline); reviews (moderation, manual testimonials); reports and visit filters; reminders; archive/restore/delete (typed confirmation, 30-day safety rule, active bookings spared); CSV |
| Browser (Chromium, production build) | 298 | everything in the earlier phases, plus: new public pages (packages, stylists, reviews) and 6 new admin pages (offers, reports, reminders, requests, reviews, data) with 0 WCAG 2.1 AA violations and no overflow; sitemap, robots, canonical, JSON-LD; default 10% shown in the wizard; two matching services open the package pop-up and apply the package price; voucher applied (20% beats 10%), shown on the booking page; invalid voucher refused; customer cancel request -> admin approves -> booking cancelled; review -> hidden until approved -> public as plain text; reports, visit filter and CSV (CSV needs sign-in); reminders and data-clean-up screens; **Find your style** page (camera/upload, no-face message, no uploads during analysis, shape override, Book links, 0 WCAG violations, AI try-on preview after consent with the mock provider); sample data loaded from Admin → Data, shown in reports, then removed |

## Defects found by this QA and fixed
1. **New packages were saved inactive**, so customers never saw them (the "new package" form has no Active box). New packages are now live immediately.
2. **After sending a review the thank-you vanished** (the form re-rendered away) unless a Google link was set. The booking page now keeps a permanent thank-you note.
3. **Header overflowed at 768px** after the new menu links were added; the desktop menu now starts at 1024px.
4. Pages `/packages`, `/stylists`, `/reviews` had no H1, and stylist initials failed colour contrast; both fixed.
5. Server-action file used arrow-function exports, which the build refuses; converted to `async function`.
6. Test fixtures: fixed slot times collided with the seeded 14:00–15:00 break; the loyalty test now expects the reward to be capped so the Rs. 500 advance is still paid (by design).
7. Earlier phases: walk-in slot API path, login limiter counting successes, duplicate customers, stale policy text, contrast/ARIA/tap-target issues (all fixed and re-verified).

## Limits
- Chromium only; please eyeball Safari/iPhone.
- Tested on embedded PostgreSQL (PGlite). Run the migrations once against a real PostgreSQL before launch.
- Reminders are a one-tap WhatsApp list, not automatic (automatic sending needs the paid WhatsApp Business API). Emails are queued, not sent.
- Real data still needed: payment details + WhatsApp number (Settings), women's services/prices, durations, real staff and photos, hours, Google review link, `SITE_URL`.

## Phase 6: club (memberships, birthday gift, waiting list), owner switches
- **Memberships**: plans (percent, price, months) managed in Admin → Members; the discount applies automatically in the booking quote; renewals add time; sold amounts count in Insights revenue. **Birthday gift**: off by default, percent and window set by the owner. **Waiting list**: public `/waitlist` form, admin list with a WhatsApp "a time opened" link.
- Tests: pricing (member/birthday, best vs stack, advance protected), real quotes for members and strangers, switch-off means off, birthday window, waiting-list validation and limit, sample data consistency (members' bookings carry the discount; membership revenue equals sales; clear removes only sample rows).
- Fixed: the try-on tests did not know about the new owner switch; win-back demo had no lapsed regulars (sample data now includes 8).
- Not built: multi-branch (the schema has branches but the booking flow assumes one), automatic WhatsApp sending (links only, to avoid paid APIs), a stored "birthday used" record (the once-per-year check looks at past bookings).
- The "once per birthday" rule is implemented but not covered by a test.

## Motion (home page)
Opening curtain (once per visit, never blocks clicks), staged hero entrance with a slow photo drift, scroll reveals, a scissors divider that cuts a bronze line across the page, and a sliding fill on buttons. All of it is decoration: content is visible without it, and reduced-motion visitors get none of it (no hidden content). Checked at 1280, 390 and 320px: curtain gone, everything revealed after scrolling, no horizontal scroll, 0 WCAG violations with motion on.

## Phase 7: Emerald & Brass theme and hair animation
- 426/426 browser checks pass (7 new: canvas draws and fills the hero, is aria-hidden, is switched off under reduced motion).
- Unit/DB suites all pass; build and tsc clean.
- Contrast: the first brass (#9a7a35) failed AA on small text; bronze darkened to #7d6226, axe reports 0 violations across all public pages and admin login.

## Phase 8: test numbers and hosting-as-is
- Sample customer and waiting-list phone numbers are fake (+923000001xxx); form examples use 0300 0000001. The salon's own contact number stays real. Migrations 010 (mask sample numbers) and 011 (restore salon number) fix existing databases.
- render.yaml now runs the app unchanged (embedded database) and reloads the demo data on each wake-up. Memory use measured at about 400 MB of the free plan's 512 MB.
- 426/426 browser checks, all unit suites pass. The face-detection check is timing-sensitive and passed on rerun.

## Phase 9: client extras
- 450/450 browser checks and all 11 unit/DB suites pass (new: tests/extras.test.ts, 12 tests; 24 new browser checks).
- Found and fixed by the new tests: the waiting-list form cleared everything the customer had typed after an error (React 19 form reset); bridal and waiting-list forms now submit through onSubmit.
- Poster page fixed for 320px phones.
- The face-shape check had a timing race in the test itself (clicking before the new photo was ready); the test now waits.

## Staff photo upload
- 458/458 browser checks, 11 unit/DB suites pass (16 tests in extras: upload validation, keep/replace/remove rules, served image, base64 in backups).
