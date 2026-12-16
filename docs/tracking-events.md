# Tracking events

One list of every event the website sends, so marketing, ads and the admin
reports all count the same thing. The names live in
`src/lib/analytics/funnel.js`; a new event goes there first.

## How it works

- **Our own visit log** (`src/instrumentation-client.js`, `src/lib/analytics`):
  anonymous, first-party, always on. Each visit gets an id in the `yg_sid`
  cookie and is classified from the referrer, UTM tags and ad click ids
  (`classify.js`). Ad click ids (gclid, gbraid, wbraid, fbclid…) are kept on
  the visit. A lead stores the visit id, so the lead page shows how they found
  us and what they looked at, and Admin → Traffic shows the funnel by channel.
- **Third-party tags** (Tag Manager, or GA4 + Meta Pixel + Clarity directly)
  load only after the visitor taps "Sure" on the cookie note, never for
  signed-in staff. IDs are set in Admin → Site settings → Tracking. With a
  Tag Manager ID, only GTM loads and every event is pushed to its dataLayer;
  the direct tags are skipped so nothing counts twice.
- **Server-side conversions** (only on the live site, `NODE_ENV=production`):
  - Meta Conversions API: `Lead` when a website enquiry is saved, `Purchase`
    when a booking is paid. Hashed email and phone, the `_fbp`/`_fbc` cookies
    or the ad click, and the same event id as the browser
    (`lead-<id>`, `booking-<id>`) so Meta counts each once.
  - Google Ads offline conversions: a lead the desk marked "Real and planning
    a trip", and a paid booking, when the visit came from a Google ad click.
    Queued in `adConversions` and uploaded by the cron
    (`/api/cron/follow-ups`), retried up to 5 times, with any refusal reason
    kept on the row. Clicks older than 90 days are skipped (Google's limit).
- **Enhanced conversions**: after an enquiry, the browser gets the person's
  own email and phone back as SHA-256 hashes, sent to GA4/Google Ads as
  `user_data` (or in the dataLayer push with GTM). Never in plain text, and
  never in any other event.

## Events

| Event | GA4 name | Meta (browser) | Server | Fired when |
|---|---|---|---|---|
| `trip_viewed` | `view_item` | `ViewContent` | — | Trip page opens |
| `date_picked` | `date_picked` | custom | — | A departure is chosen |
| `seats_picked` | `seats_picked` | custom | — | Seats chosen, reserving starts |
| `checkout_started` | `begin_checkout` | `InitiateCheckout` | own log | Seat hold made, payment opens |
| `booking_paid` | `purchase` | — | own log, Meta `Purchase`, Google Ads | Booking amount captured |
| `enquiry_submitted` | `generate_lead` | `Lead` (event id `lead-<id>`) | own log, Meta `Lead` | Any enquiry form saved |
| (desk check) | — | — | Google Ads "checked lead" | Desk marks the lead real |
| `corporate_brief_sent` | custom | custom | — | Corporate brief sent |
| `chat_started` | custom | custom | — | First message to Yaadi chat |
| `share_clicked` | `share` | custom | — | Share button used (`via`) |
| `coupon_applied`, `trip_saved` | custom / `add_to_wishlist` | custom / `AddToWishlist` | — | With offers and saved trips |
| `exit_nudge_*`, `seats_note_clicked` | custom | custom | — | With the nudges |
| `whatsapp_clicked`, `call_clicked`, `email_clicked`, `outbound_clicked` | custom | custom | — | Link taps |

Values are rupees with `currency: "INR"`. Ids are our own references; no
name, phone or email is ever an event parameter.

GTM setup steps: `docs/gtm-setup.md`.
