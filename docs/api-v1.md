# YaadiGo partner API (v1)

For the TechYaadi CRM, or any system a partner agent uses. An agent makes a
key and a webhook on **Profile → Connect a CRM** in the partner app.

## Reading (pull)

Every call sends `Authorization: Bearer yg_…`. Money is in paise.

| GET | Gives |
|---|---|
| `/api/v1/me` | The agent's own details |
| `/api/v1/bookings` | Bookings on the agent's trips, with traveller contact |
| `/api/v1/payouts` | Payouts YaadiGo sent, and totals owed |
| `/api/v1/leads` | Leads the agent bought, with contact, and credit balance |

A wrong or removed key gets `401`. Keys only ever see their own agent.

## Events (push)

YaadiGo POSTs JSON to the agent's https address for: `booking.confirmed`,
`payout.recorded`, `lead.bought`, `lead.credited`, `lead.offered`,
`departure.approved`, `departure.returned`.

```json
{ "id": "…", "type": "payout.recorded", "at": "2026-12-16T09:00:00Z",
  "data": { "reference": null, "summary": "…", "message": "…", "bookingId": null, "amount": 5000 } }
```

Headers: `X-YaadiGo-Event`, `X-YaadiGo-Delivery` (same on retries; use it to
skip duplicates) and `X-YaadiGo-Signature: t=<unix>,v1=<hex>`.

Check the signature: HMAC-SHA256 with the signing secret over `"<t>.<raw body>"`,
compare in constant time, and refuse anything older than 5 minutes.
`verifySignature` in `src/lib/partners/techyaadi-shared.js` does exactly this.

Answer 2xx within 10 seconds. Anything else is retried with backoff by the
outbox worker, then given up and shown on the outbox screen.
