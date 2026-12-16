# Lead market

How a trip enquiry gets from a traveller to an agent who pays for it.

## The flow

1. **One inbox.** Every enquiry lands in Admin → Leads, tagged with where it came from:
   - website forms and the AI planner,
   - Yaadi chat (`trip-chat`, `concierge`),
   - Meta lead ads (`meta-ads`), through the signed webhook `/api/leads/meta`,
   - leads staff add by hand ("+ Add a lead": phone call, WhatsApp, Instagram DM, Meta ads sheet, referral, walk-in).

   A repeat phone number or email inside `DUPLICATE_WINDOW_DAYS` merges into the open lead as a note instead of making a second lead.
2. **Check it is real.** On the lead page, "Is it real?" opens WhatsApp with a ready message (`verifyMessage`) or dials the number. Staff record the outcome: real and planning, no answer, not interested, wrong number, or fake. The lead keeps who checked, how and when, plus the last 20 checks. Nothing is sent from the server; the WhatsApp link opens on the staff member's own phone.
3. **List it.** Only a lead checked as real can be listed (setting `verifyRequired`). The sell form adds the facts agents filter on: travel month, people, budget band, trip type. Contact details are hidden until someone buys.
4. **First look.** If an agent already sells trips to that destination, they see the lead first for `YAADIGO_LEAD_FIRST_LOOK_HOURS` (default 24, 0 turns it off). After that it opens to everyone.
5. **Agents filter and buy.** Partner → Leads filters by destination, travel month, budget per person, trip type, source, minimum people and how new. Buying spends credits and unlocks name, phone and email.
6. **Bad lead.** Within `badLeadHours` of buying, an agent can report a wrong number, a duplicate or an already-booked traveller. The credits come back at once, so the agent picks another lead. That one mechanism covers both "refund" and "replace".

## Packs and credits

- Agents buy packs of **50, 100 or 200 leads**. A pack gives `leads × creditsPerLead` credits.
- Pack prices are set in Admin → Partners → Lead settings. A pack with no price cannot be sold. No price is filled in by default.
- The books value each credit at what the agent paid for it, so a cheaper big pack shows as lower revenue per lead. Bonus credits are worth ₹0 and post nothing to the ledger.

## Settings (Admin → Partners → Lead settings)

| Setting | Default | Range |
|---|---|---|
| Price of the 50, 100, 200 lead packs | not set | any whole rupee amount |
| Credits one lead costs | 1 | 1–20 |
| Agents who can buy the same lead | 3 (1 = exclusive) | 1–10 |
| Hours to report a bad lead | 48 | 0–168 |
| Only checked leads can be listed | on | on/off |

## Meta lead ads setup

The webhook does nothing until these three server settings exist. None of them goes in the repo.

- `META_APP_SECRET`: checks each call really comes from Meta.
- `META_LEADS_VERIFY_TOKEN`: any string you choose; enter the same one in the Meta app's webhook setup.
- `META_PAGE_TOKEN`: lets the server read each lead's answers from Meta.

Webhook address: `https://<site>/api/leads/meta`, subscribed to the Page's `leadgen` field.
Until it is set up, staff can add Meta leads from the downloaded sheet with source "Meta ads (sheet)".

## Business choices still open (owner decides)

Each has a working default, so nothing waits on these. Change them in Lead settings once decided.

1. **Pack prices** for 50, 100 and 200 leads. Default: not set, so no pack can be sold yet.
2. **Exclusive or shared.** Default: up to 3 agents can buy the same lead. Setting it to 1 makes every lead exclusive (worth a higher price).
3. **Bad-lead rule.** Default: credits back within 48 hours for a wrong number, a duplicate or an already-booked traveller, and the agent picks another lead.
4. **Credits per lead.** Default: 1.
5. **Check before selling.** Default: on.
6. **First look for the destination's own agent.** Default: 24 hours.
7. **Do packs expire?** Not built. Credits never expire today.
8. **Meta lead ads.** Needs the three Meta settings above when the ads go live.

## Corporate enquiries

The /corporate page (also corporate.yaadigo.com) sends a short brief with source `corporate-offsite`, `corporate-mice` or `corporate-desk`. These land in the same inbox labelled Corporate and stay with YaadiGo's own team: they cannot be listed in the agent market unless "Let corporate enquiries go to agents too" is on in Lead settings (default off).

Client logos and quotes go in `CLIENTS` and `QUOTES` at the top of `src/app/corporate/page.js`, only with the client's written permission. The section stays hidden while both are empty.
