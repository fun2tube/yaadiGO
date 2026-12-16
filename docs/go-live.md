# YaadiGo go-live checklist (Dec 2026)

Where things stand: the new site runs on the Bluehost VPS as `yaadigo-app`,
built from `main`, **not routed**. yaadigo.com still points at the old deploy
on the Hostinger box (72.60.202.179).

Payments, decided by Pankaj on 16 Dec: standard Razorpay checkout into
YaadiGo's own account. Agents are settled by hand: Admin → Partners → Money →
record each bank transfer (amount, date, UTR) per departure. There is no
Razorpay Route code, so nothing transfers automatically.

## 1. Pankaj: settings only he can enter (never in chat or git)

GitHub → fun2tube/yaadiGO → Settings → Secrets and variables → Actions:

| Secret | For |
|---|---|
| `YAADIGO_ADMIN_PASSWORD` | first staff sign-in, info@yaadigo.com (no ' or $) |
| `YAADIGO_GEMINI_API_KEY` | trip planner and Yaadi chat |
| `YAADIGO_SMTP_PASS` | site email from info@yaadigo.com |
| `YAADIGO_GSTIN` | GSTIN on invoices |

Each takes effect on the next "Deploy to Bluehost" run with stage `app`.
`ADMIN_SESSION_SECRET`, `CRON_SECRET` and `YAADIGO_SECRETS_KEY` are made on
the server once and never leave it. Keep a private copy of
`/root/yaadigo.env`: without `YAADIGO_SECRETS_KEY` the tracking keys saved in
admin have to be entered again.

Razorpay keys go in Admin → Site settings → Payments (stored encrypted,
admin only). Test keys first, live keys after one test booking. Keys in the
server environment, if ever set, win over the admin ones. Razorpay dashboard
→ Webhooks: `https://www.yaadigo.com/api/webhooks/razorpay`, events
`payment_link.paid`, `payment_link.expired`, `payment.captured`, `payment.failed`,
`refund.processed`, `qr_code.credited` and `qr_code.closed`, with the same webhook secret.
QR payments need QR codes switched on in the Razorpay account.

In admin after go-live (Site settings → Tracking): GTM, GA4, Pixel and
Clarity IDs; Meta Conversions API token; Google Ads IDs and keys. Then the
browser session with Pankaj sets up tags and conversions (docs/gtm-setup.md).

## 2. Move the old site's data (only if it has real enquiries)

From a machine with SSH to both servers (docs/deploy-bluehost.md step 4):
back up on Hostinger, copy the two files to Bluehost, run `restore`. Do this
right before the DNS change. Delete the local copies afterwards.

## 3. DNS (Pankaj, at the registrar)

`A @` and `A www` → the Bluehost IP. Leave `be.yaadigo.com`, `api.yaadigo.com`
and every other record as it is. Wait until both names resolve to Bluehost.

## 4. Cut over

Actions → Deploy to Bluehost → stage `cutover`, then stage `schedule`
(nightly backup, weekly restore check, hourly follow-ups). Check
`https://www.yaadigo.com`, `/admin/login`, one trip page, `/sitemap.xml`.

## Rollback

- Before DNS changes: nothing to undo; visitors still see the old site.
- After cutover: stage `rollback` unroutes the app, and pointing DNS back at
  72.60.202.179 returns the old site, which is left untouched.
- Code: run stage `app` on the previous `main` commit. Every `app` run takes
  a database backup first, in `/root/yaadigo-backups` on the server.

## Before real traffic: review

- Legal pages are drafts: /terms, /privacy, /refunds, /cookies need a
  lawyer's read. Existing claims to confirm: corporate wallet terms, the
  14-day notice for cancelled departures, "Same-day first response" in the
  footer, the About page's corporate and partner-account lines.
- CA: GST on YaadiGo's fee, invoices for partner trips, offer discounts.
- Blog posts in src/lib/posts.js: check each fact before promoting them.
- Partner logo strip stays empty until real logos with proof are uploaded.
- Offers, deals, ticker, nudges and invite rewards are all off until set in
  admin.
- Pilot agent: no departure books online until an agent, prices and a booking
  amount are set on it. Until then trips take enquiries.
