# Moving yaadigo.com to the new traveller site

Status: plan only. Nothing here runs without Pankaj's yes.

## What changes for visitors

The live yaadigo.com is an older deploy of this same app. Its sitemap lists
54 addresses (12 main pages, 14 `/group-tours/*`, 20 `/customized-tours/*`,
8 `/blog/*`), and every one of them exists in the new build with the same
address. So:

- No redirects are needed for existing pages.
- Titles, canonical links, the sitemap and robots.txt stay as they are, so
  search listings carry over.
- New on the site: Verified Departures home, vibe and month browsing, the
  trip page's Lock my seat bar and share, booking-amount checkout, custom-trip
  leads, the partner app and the admin money screens.

## Before the switch (needs Pankaj)

1. Merge the branch `site/genz-traveller` into `main` (it also carries the
   admin link fix, manual payouts and the local sample data script).
2. Back up the live database and photos: run "Deploy to Bluehost" with stage
   `backup`.
3. Set production secrets in GitHub, by hand, never in the repo:
   `YAADIGO_SECRETS_KEY` and the Razorpay keys.
4. Remove any `@example.test` sample data if it was ever loaded anywhere but a
   laptop. The seed script refuses non-local databases, so it should not be.

## The switch

1. Run "Deploy to Bluehost" with stage `app` (pulls main, runs migrations,
   builds and restarts).
2. Run `npm run check:pages https://www.yaadigo.com` from a laptop. Admin and
   partner checks need the admin password in `.env.local`; the traveller part
   needs nothing.

## After the switch

- Search Console: resubmit `/sitemap.xml`, watch Pages and 404s for a week.
- Share one trip link in WhatsApp to see the photo preview.
- Book one seat with a test card on Razorpay test keys before real keys go in.

## Rolling back

Run the deploy workflow on the previous `main` commit. The database backup
from step 2 restores data if a migration has to be undone.
