# Free demo hosting on Render (app as it is, no database change)

Cost: Rs. 0. The app runs exactly as on your computer, with its built-in database. No Neon, no code changes.

## What to expect (please read)
- The free host sleeps after 15 idle minutes and takes about a minute to wake.
- It also forgets everything it saved when it sleeps or redeploys. So each wake-up starts from a fresh database with the sample data loaded automatically (`DEMO_AUTOLOAD=1`). Anything the client books or changes during review is lost afterwards. That is fine for a look-around, not for keeping data.
- The app uses about 400 MB of the 512 MB the free plan gives. It should fit, but if Render shows "out of memory" restarts, the options are a paid plan (about $7/month) or the Neon route in the last section.

## 1. Put the code on GitHub
1. Create a free account at github.com and a **private** repository named `bellissimo`.
2. In WSL:
   ```bash
   cd /mnt/e/Website/Barber/app
   git init && git add . && git commit -m "Bellissimo demo"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/bellissimo.git
   git push -u origin main
   ```
   (`.gitignore` already leaves out node_modules, .next and .data.)

## 2. Create the website on Render
1. Sign up at render.com with your GitHub account.
2. **New > Blueprint**, pick the `bellissimo` repository. Render reads `render.yaml`.
3. Fill in the two values it asks for:
   - `ADMIN_EMAIL`: the client's login email
   - `ADMIN_PASSWORD`: a long unique password (12+ characters)
4. Click **Apply**. The first build takes 5 to 10 minutes.
5. When it says Live, open the `https://bellissimo-xxxx.onrender.com` address.

## 3. Send to the client
- Customer site: the `onrender.com` address
- Admin: the same address plus `/admin`, with his login
- Sample data (marked DEMO) is already in. Tell him the first load after a quiet spell takes about a minute, and that changes reset.

## Updating
Push to GitHub and Render redeploys on its own.

## Optional later: keep the data (Neon)
If the client needs the data to survive, create a free Neon database, add its connection string as `DATABASE_URL` in Render, remove `DEMO_AUTOLOAD`, and change the start command to `node scripts/migrate.mjs --seed && npm run start`. Tested locally against PostgreSQL 16, not yet on Neon.

## Neon / Vercel quick path (one script)
1. Create a Neon project (Postgres 16). Copy the pooled connection string.
2. Open Neon SQL Editor, paste all of `db/deploy/bellissimo-full.sql`, run. (Or: `psql "CONNECTION_STRING" -f db/deploy/bellissimo-full.sql`.)
3. Host env vars: `DATABASE_URL`, `SESSION_SECRET` (30+ random characters), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NOINDEX=1`.
