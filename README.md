# Bellissimo Hair Salon – website & booking platform

Next.js 16 · TypeScript · Tailwind 4 · PostgreSQL 14+ (plain SQL migrations, `pg` driver)

## Run locally (no database install needed)
```bash
npm install
npm run dev          # http://localhost:3000
```
With `DATABASE_URL` unset, the app uses an embedded PostgreSQL (PGlite) stored in `.data/pglite`.
On first start it applies `db/migrations/*.sql` and `db/seed/*.sql` automatically.
To reset the data, stop the server and delete the `.data` folder.

### Using a real PostgreSQL server instead
```bash
export DATABASE_URL=postgres://user:pass@localhost:5432/bellissimo
npm run db:migrate && npm run db:seed
```

## Status
- **Phase 1 (done):** Home, About, Men's / Women's services, Gallery, Contact.
- **Phase 2 (done):** availability engine, booking wizard (`/book`), 15-minute slot hold, bank/Easypaisa details + WhatsApp receipt link (`/booking/<token>`), admin payment verification, advance receipt (printable to PDF).
- **Phase 3 (done):** full admin: dashboard, bookings (cancel / reschedule / complete / no-show), walk-in & phone bookings, services & categories, staff (services, weekly schedule, days off), customers, contact messages, settings (payment details, WhatsApp number, advance amount, booking rules, opening hours, salon details), logins & roles, activity log, final receipts.
- **Phase 4 (done):**
  - **Offers:** a default discount for everyone who books online (10% to start), voucher codes (percent, fixed amount, gift vouchers with a balance), discounted **packages** with a pop-up in the booking wizard, and a **loyalty stamp card** (reward on every Nth completed visit; N and the reward % are editable). "Best offer only" or "stack" is a setting. The Rs. 500 advance is never discounted away.
  - **Customers:** ask to cancel or move a booking (the salon approves), leave a review (the salon approves before it shows), stylist profile pages (`/stylists`), `/packages`, `/reviews`.
  - **Admin:** Offers (settings, vouchers, packages), Requests, Reviews, Reports (revenue, services, stylists, new vs returning, CSV), Customers visit filter (most visits, not seen for N days, CSV) for targeted offers, **Reminders** (due list with a pre-filled WhatsApp link per booking), **Data** (archive or permanently delete old records: 3 months / 6 months / 1 year / custom date, preview and CSV backup first).
  - **SEO:** sitemap, robots, canonical + OpenGraph, HairSalon JSON-LD. See `docs/GOOGLE-BUSINESS.md`.
- **Not built (by decision):** email sending, AI booking assistant, Urdu, payment gateway.

## Booking & payment flow
1. Customer picks services, date, time, stylist, enters details -> a **hold** is created (`held`, expires in `booking.hold_minutes`, default 15).
2. The booking page shows the bank / Easypaisa / JazzCash details for the advance (Rs. 500 by default, `booking.advance_pkr`) and a **WhatsApp link** (pre-filled with the booking reference) to send the receipt to the salon. No files are uploaded.
3. Customer taps "I've sent the receipt" -> `payment_submitted`. The slot stays reserved for `booking.review_hours` (default 24, never beyond the appointment time).
4. An admin checks the receipt against the bank/wallet and opens `/admin/payments` -> **Confirm** (choose method + optional transaction ID) = `confirmed` + advance receipt, or **Reject** = slot released with a reason shown to the customer.
5. At the salon the admin marks the booking **completed**, records the balance and a final receipt is issued (`/booking/<token>/receipt?type=final`).
6. Unpaid holds expire and slots free automatically. Double-booking is impossible: PostgreSQL exclusion constraint `appointments_no_overlap`.

## Admin access
- **Dev (`npm run dev`):** http://localhost:3000/admin/login with `admin@bellissimo.local` / `bellissimo-dev` (created on first sign-in). Change it under **Account**.
- **Production:** set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SESSION_SECRET` (no default password is ever created in production).
- **Roles:** *Admin* can change everything. *Manager* handles bookings, payments, customers and messages only.
- Sign-in is limited to 8 failed attempts per IP / 10 per email in 10 minutes. Successful sign-ins aren't counted.

## Before going live, in Admin -> Settings
- **Payment details** (bank, Easypaisa, JazzCash) and the **WhatsApp number** that receives receipts. Until saved they are flagged "Demo details" on the booking page.
- **Opening hours**, **advance amount** and booking rules.
- **Services:** real durations, women's services and prices (tick *Price confirmed*, *Can be booked online*, assign stylists).
- **Staff:** replace the demo stylists and set real weekly schedules.

## Offers, vouchers and reminders in practice
- **Admin -> Offers:** set the default discount (0 turns it off), the stacking rule, the loyalty visit count and reward, how far ahead customers may ask for changes, the reminder message text, and your Google review link. Vouchers and packages are on the same page.
- A booking stores its full price breakdown (subtotal, each discount line, total), so later edits never change an existing booking. `total = subtotal - discount` is enforced by the database.
- A voucher counts as used only while its booking is alive; an expired or cancelled booking frees it again. A gift voucher's balance is derived the same way.
- **Reminders** are not sent automatically (a fully automatic WhatsApp message needs the paid WhatsApp Business API). Open **Admin -> Reminders**, tap **Open WhatsApp** (message pre-written), send, then **Mark as sent**.
- **Data -> Delete:** archive first (reversible, hides old bookings). Permanent delete needs you to type DELETE, refuses cut-offs under 30 days, and never touches upcoming or active bookings.

## Known limits
- Confirmation emails are **queued** in `notifications` but not sent (no email provider yet). Automatic SMS/WhatsApp reminders would be paid services and are not included.
- Set `SITE_URL` (or `seo.site_url`) to your real address before launch so the sitemap and canonical links are correct.
- Rate limiting is in-memory (single process). Use a shared limiter if you run several servers.
- Sessions are stateless cookies (12 h). Deactivating a login blocks it immediately; changing a password doesn't sign out other open sessions.

## Tests
```bash
npm test                          # unit + database + admin tests (isolated embedded DB per file)
npm run build && npm run test:e2e # browser: booking journey, admin area, security, WCAG 2.1 AA (axe), responsive 320–1920px, performance
```
The browser tests need Google Chrome at `/usr/bin/google-chrome` (or Chromium). See `QA-REPORT.md`.

## Data honesty
| Data | State |
|---|---|
| Men's names & prices, address, phone, email, socials | Verified from bellissimo.com.pk |
| Durations (all) | Placeholder, editable (`duration_is_placeholder`) |
| Women's services | Placeholder, no prices, not bookable (`is_placeholder`) |
| Staff | Demo records (`staff.is_demo`) |
| Hours 10:00–22:00 | Initial value, unconfirmed (`salon.hours`) |
| Bank / wallet details, WhatsApp number | Placeholder until saved in Settings (`payment.methods`, `payment.whatsapp`) |
| Images | Hot-linked from bellissimo.com.pk/wp-content/uploads until originals are supplied (`lib/images.ts`) |


## Find your style (face-shape match + AI try-on) — hidden by default
The page is **off** and not in the menu or sitemap until the owner ticks "Find your style page" in Admin → Features. The AI "See it on me" preview is a second, separate switch.

`/find-your-style`: the customer adds a front photo (and optionally two side angles) by camera or upload. The face shape is measured **on their own device** (face-api.js, models in `public/models`); nothing is uploaded for this. Suggested haircuts and beards link to bookable services.

"See it on me" shows the style on the customer's own photo using an AI image service. It is **off until you set a key** in `.env`:

```
TRYON_PROVIDER=gemini   # or openai
GEMINI_API_KEY=...      # or OPENAI_API_KEY=...
```
Only after the customer ticks the consent box is their front photo sent (once per preview); nothing is stored. Limit: 6 previews per IP per hour. Each preview is a paid API call, so watch your usage. `TRYON_PROVIDER=mock` returns the photo unchanged (testing only). The real providers could not be called from the test environment (no key), so try one preview with your own key before going live. Results are AI-made approximations.

Face-shape thresholds are rule-of-thumb values; customers can always pick their shape by hand. Women's styles are not included until the women's menu is confirmed.

## Sample data
Admin → Data → "Load sample data" fills ~90 days of made-up bookings, customers, payments, vouchers and reviews (all labelled demo) so you can try reports and filters. From a terminal: `npm run demo:load` / `npm run demo:clear`. Remove it before going live; real data is never touched.


## Club: memberships, birthday gift, waiting list (Admin → Members, Waiting list)
- **Memberships:** create plans (e.g. 15% off for 3 months), sign a member up by phone number (they must already have a booking or walk-in record), see who is active. The discount applies by itself when they book with the same phone and email. Turn the whole thing off with one checkbox.
- **Birthday gift:** off by default. Enter a customer's birthday (Admin → Members), choose the percent and the number of days around the birthday; the next 30 days of birthdays are listed with a WhatsApp greeting link.
- **Waiting list:** `/waitlist` (linked from the booking page when a day is full). Admin → Waiting list shows requests with a WhatsApp link to message the customer when a slot opens.
- **Owner switches:** Admin → Features (AI "See it on me", slow-hour discounts), Admin → Members (memberships, birthday, waiting list), Admin → Offers (default discount, loyalty, vouchers, packages), Admin → Slow hours (rules).
- Sample data now also contains membership plans and members, birthdays, waiting-list entries and a few lapsed regulars.


## Animation
Home page only: opening curtain (once per visit), staged hero entrance, scroll reveals, a scissors-cutting-a-line divider, sliding button fills. Styles are at the end of `app/globals.css`; components: `Curtain`, `RevealInit`, `SnipDivider`. Everything respects "reduce motion" in the visitor's system settings. To remove the curtain, delete `<Curtain />` from `app/(site)/page.tsx`.

## Look and hero animation (Phase 7)
- Colour theme is now Emerald & Brass (variables in the `@theme` block of `app/globals.css`). `--color-bronze` is #7d6226 so small brass text passes WCAG AA contrast.
- Home hero has a faint hair-cutting background (`components/HairCanvas.tsx`): strands, a comb sweep, snipping scissors and falling cut pieces. Overall visibility is the `VIS` constant (0.6). It is decoration only (aria-hidden, no pointer events), runs at about 30 fps, pauses off-screen or in a hidden tab, and is not drawn for visitors who prefer reduced motion.
- Real video was considered; stock clips need a licence check, so none is bundled.

## Free demo hosting
See `docs/DEPLOY-DEMO.md` (Render + Neon, `render.yaml`). Verified locally against PostgreSQL 16: migrations, seed, demo load and public pages work through `DATABASE_URL`. Not yet run on Render/Neon themselves.

## Phone numbers
The salon's own contact number (site, contact page, WhatsApp receipts) is Bellissimo's real one. All sample customers and waiting-list entries use clearly fake numbers (+923000001xxx / +923000000900+); migration 010 masks the numbers of sample customers already in existing databases, and migration 011 restores the salon number where an earlier build had swapped it.

## Phase 9: client extras
- **Bridal enquiry** (`/bridal`): wedding date, party size, services, trial, budget. Lands in Admin > Messages (filter "Bridal enquiries") with a ready-written WhatsApp reply. Migration 012 adds `kind` and `details` to `contact_messages`.
- **Offer banner** (Admin > Features): message, optional link and dates; shows across the top of the public site and switches itself off after the end date.
- **Open-now badge**: the top strip shows "Open now · until 10:00 PM" or when the salon next opens, from the opening hours in Settings (Karachi time). Confirm the hours before launch.
- **QR poster** (Admin > Poster): printable "Scan to book" poster. The code uses `SITE_URL`.
- **Install as app**: web manifest and icons (`/manifest.webmanifest`, `public/icons`); on a phone use "Add to home screen".
- **Full backup** (Admin > Data): one JSON file with all tables, never including passwords.
- Forms that use client-side submit (bridal, waiting list) now keep what the customer typed when there is an error.

## Staff photos
Admin > Staff: "Choose a picture" uploads from the phone or computer. The picture is shrunk in the browser (max 640 px, JPEG) and stored in the database (`staff_photos`, migration 013), so it works on any host and travels with backups. Pasting an https link to an already-online photo still works.

## Phase 10: quiet-hour wording, "Book right now", new colours
- **Quiet-hour offer 15%.** Default rule is 15%. With the default "best offer wins" setting it shows as "15% off (10% online booking + 5% extra)". Change each rule's % in Admin > Slow-hour discounts and the online % in Admin > Offers. The wording follows automatically.
- **Book right now.** On the booking step "Date & time" there are Next 30 minutes / Next 1 hour / Next 2 hours buttons. They search today from this moment. Tapping a time jumps straight to "Your details". Home page has a "Book right now" link (`/book?now=60`). The shortest notice for these buttons is Admin > Settings > "Book right now notice" (default 15 min); normal bookings still use "Minimum notice".
- **Theme.** Cream (#f3ece0), ink (#1c1917), burnt orange (#b5390a, passes AA on cream). Rounded buttons, italic serif accent word with an orange underline.

## One-paste database script
`db/deploy/bellissimo-full.sql` rebuilds the whole database on PostgreSQL 16 (Neon etc.): drops every Bellissimo table/type/function/sequence, creates the full schema (migrations 001-015), loads the lookup data (branch, categories, services, staff, schedules, settings) and 30 days of marked DEMO data (customers, bookings, payments, receipts, 138 reviews, vouchers, packages, quiet-hour rules, promotions, inventory). Safe to run again; it resets everything.
The first admin is created by the app from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (set them in the host). Remove demo data later in Admin > Data. Regenerate the file whenever a migration is added.

## Phase 11: luxury redesign (dark hero, cream content)
- **Palette:** night #0F0F10, nav #151515, dark card #1F1F1F, copper #D97706 / accent #F97316 / hover #FB923C, cream #FAF8F5 and #F5EFE6, borders #E7E2DA. Text on cream uses a deeper copper (#A04A08) and muted #5B6270 so contrast stays AA. Tokens live in `app/globals.css` (`@theme`).
- **Dark:** top strip, navigation, hero, "one tap away" booking band, footer. **Cream:** services, stylists, packages, reviews, contact, visit.
- **Buttons:** primary = copper gradient with dark text (white text on orange fails contrast), lift on hover; secondary = outline.
- **New:** hero trust cards (rating, online discount), "Most requested" tap-to-book cards, numbered "why" list, review cards with average rating, phone-only sticky Call / Book bar, card styling on service, stylist, package and review pages.
- Kept: opening curtain, hair-cutting canvas, slow image drift, scroll reveals and the scissors divider.

## Security hardening (migration 016)
- **Read-only logins:** Admin > Account > Add a login > *Read-only*. A read-only user can view bookings, payments, customers, reports and messages but every change is refused by the server (not just hidden), exports and backups return 403, and owner-only pages are closed.
- **Sessions:** changing a password signs out every other session of that user.
- **Rate limits:** sign-in, hold, receipt-sent and customer-request limits are stored in the database (`rate_hits`), so they work on Vercel. One phone number may create 8 holds per hour.
- **Quick booking:** "Book right now" notice is never under 30 minutes; a booking whose time has passed cannot be confirmed.
- **Data:** customer CSV export is admin-only; permanent delete needs the "I downloaded the CSV" tick plus typing DELETE.
- **Headers/pages:** CSP (frame-ancestors, form-action, base-uri, object-src), HSTS, branded error and 404 pages.
- Deploy: re-run `db/deploy/bellissimo-full.sql` (resets data) or just `npm run build` with `DATABASE_URL` set and run `node scripts/migrate.mjs` to apply 016 to an existing database.
