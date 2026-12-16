# Google Tag Manager setup (after go-live)

For setting up YaadiGo's GTM container once the site is live. The site pushes
every event to `dataLayer` as `{ event: "<name>", ...params }` (names in
`docs/tracking-events.md`). After an enquiry the push also carries
`event_id` and `user_data` (`sha256_email_address`, `sha256_phone_number`).

Before starting: the GTM container, a GA4 property, the Meta Pixel and a
Clarity project exist, and you can sign in to each.

## 1. In YaadiGo admin

Site settings → Tracking: paste the GTM ID (GTM-…). Leave GA4, Pixel and
Clarity IDs empty there (GTM loads them), or they would count twice.
Paste the Meta Conversions API token and, for Google Ads uploads, the
customer ID, conversion action IDs and the four Google keys.

## 2. Variables (Variables → User-defined)

| Name | Type | Value |
|---|---|---|
| DLV event_id | Data Layer Variable | `event_id` |
| DLV user_data | Data Layer Variable | `user_data` |
| DLV trip | Data Layer Variable | `trip` |
| DLV value | Data Layer Variable | `value` |
| UPD enquiry | User-Provided Data | Manual: email = `{{DLV user_data}}.sha256_email_address`, phone = `.sha256_phone_number` (pick "already hashed") |

## 3. Triggers (Custom Event)

`trip_viewed`, `checkout_started`, `enquiry_submitted`, `share_clicked`,
`whatsapp_clicked`, `call_clicked`, `chat_started`, `corporate_brief_sent`.
Optionally one regex trigger `.*` for "all site events" to GA4.

## 4. Tags

| Tag | Type | Trigger | Notes |
|---|---|---|---|
| GA4 config | Google Tag (G-…) | Initialization, all pages | |
| GA4 event | GA4 Event, name `{{Event}}` | All site events | Map `view_item`, `generate_lead`, `begin_checkout` names if wanted |
| Google Ads lead | Google Ads Conversion Tracking | `enquiry_submitted` | Turn on "Include user-provided data" = UPD enquiry |
| Conversion Linker | Conversion Linker | All pages | Needed for Google Ads |
| Meta Pixel base | Custom HTML (Pixel code) | All pages | |
| Meta Lead | Custom HTML `fbq('track','Lead',{}, {eventID: {{DLV event_id}}})` | `enquiry_submitted` | Same id as the server, so Meta counts it once |
| Meta ViewContent | Custom HTML `fbq('track','ViewContent',{content_ids:[{{DLV trip}}]})` | `trip_viewed` | |
| Clarity | Custom HTML (Clarity code) | All pages | |

Paid bookings are reported from the server (Meta Conversions API and Google
Ads offline upload), so no browser purchase tag is needed.

## 5. Check and publish

GTM Preview on the live site → accept cookies → send a test enquiry →
confirm the tags fire once. Meta Events Manager → Test events shows Lead from
"Browser" and "Server" as one deduplicated event. Then Submit → Publish.
