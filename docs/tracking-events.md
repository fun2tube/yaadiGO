# Tracking events

One list of every event the marketplace sends, so marketing, ads and the
dashboard all count the same thing. A step of the build is not finished until
the events it owns are wired and listed here.

## What already exists

- First-party visit tracking (`src/instrumentation-client.js`, `src/lib/analytics`).
  Each visit gets an id in the `yg_sid` cookie, and its channel is classified
  from the referrer and UTM tags (`classify.js`).
- A lead stores the visit id, so its source, medium and campaign are known.

## Rules

- **Consent first.** Third-party tags (GA4, Meta Pixel, Google Ads) load only
  after the visitor accepts the consent banner. First-party visit tracking has
  no cookies beyond `yg_sid` and no third party.
- **Money events are sent from the server** as well (Meta Conversions API, GA4
  Measurement Protocol), with the same `event_id` as the browser event, so ad
  blockers don't hide sales and the platforms de-duplicate.
- **UTM is kept on the record**: lead, booking and lead purchase each store the
  visit id, so every report can split by channel.
- **No personal data in event parameters.** Phone and email go to Meta and
  Google only as hashed match keys on server events, never in the browser.
- Values are in rupees with `currency: "INR"`; ids are our own references.

## Events

| Event | GA4 name | Meta | Ads conversion | Fired when | Step |
|---|---|---|---|---|---|
| Trip viewed | `view_item` | `ViewContent` | — | Trip page opens | 3 |
| Date picked | `select_item` | — | — | A departure is chosen | 3 |
| Checkout started | `begin_checkout` | `InitiateCheckout` | — | Seat form opens | 3 |
| Seats held | `add_payment_info` | `AddPaymentInfo` | — | Hold created, before pay | 3 |
| Booking paid | `purchase` | `Purchase` | Booking | Booking amount captured (server) | 3 |
| Balance paid | `purchase` (type=balance) | — | — | Balance captured (server) | 4 |
| Custom enquiry | `generate_lead` | `Lead` | Lead | Enquiry form sent with OTP | 7 |
| Quote opened | `quote_view` | — | — | Customer opens a quote link | 8 |
| Quote accepted | `purchase` (type=quote) | `Purchase` | Booking | Quote paid (server) | 8 |
| Agent signed up | `sign_up` | `CompleteRegistration` | Agent sign-up | Agent application sent | 1 |
| Lead bought | `purchase` (type=lead) | — | — | Agent spends credits (server) | 7 |
| Credits topped up | `purchase` (type=credits) | — | — | Credit pack paid (server) | 7 |

Step 1 has no third-party tags yet; `sign_up` is wired with the consent banner.
