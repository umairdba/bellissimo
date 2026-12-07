# Google Business & SEO checklist

The site already ships the technical basics: `sitemap.xml`, `robots.txt`, canonical and OpenGraph tags, and `HairSalon` structured data (name, address, phone, hours, social links). Admin and booking pages are marked noindex.

## One-time setup (owner, about 30 minutes)
1. **Google Business Profile** (business.google.com): claim or create "Bellissimo Hair Salon", choose the category *Hair salon*, and verify by the method Google offers.
2. Make the **name, address, phone and opening hours identical** to the website (Admin -> Settings). Mismatches hurt local ranking.
3. Add the website address and a **"Book" link** pointing to `/book`.
4. Upload real photos of the salon and work (the gallery images are fine).
5. In Admin -> Offers, paste your **Google review link** (Business Profile -> *Ask for reviews*). Customers who review on the site are then invited to share it on Google too.
6. **Google Search Console:** add the property, verify it, and submit `https://YOUR-DOMAIN/sitemap.xml`.
7. Set `SITE_URL=https://YOUR-DOMAIN` in the server environment.

## Notes
- Reviews on the website appear only after you approve them. Add only genuine customer feedback manually.
- No star-rating structured data is published for the site's own reviews: Google does not show it for a business's own site.
- Keep the opening hours current; they feed the structured data.
