import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";

/**
 * Paying on the quotation, through the real routes, against a stand-in for
 * Razorpay that keeps links, takes one payment on each and signs its
 * messages the way the real one does.
 */

const db = {};
const emitted = [];
const listeners = {};
let seq = 0;

vi.mock("@/lib/cms/records", () => ({
  createRecord: vi.fn(async (c, data) => {
    if (c === "payments" && data.reference && (db.payments ?? []).some((p) => p.reference === data.reference)) throw Object.assign(new Error("duplicate"), { code: "23505" });
    const row = { createdAt: new Date(Date.now() + seq).toISOString(), ...data, id: data.id ?? `${c}_${++seq}` };
    (db[c] ??= []).push(row);
    return { ...row };
  }),
  updateRecord: vi.fn(async (c, id, patch) => {
    const i = (db[c] ?? []).findIndex((r) => r.id === id);
    if (i === -1) return null;
    db[c][i] = { ...db[c][i], ...patch };
    return { ...db[c][i] };
  }),
  listRecords: vi.fn(async (c) => (db[c] ?? []).map((r) => ({ ...r }))),
  getRecord: vi.fn(async (c, id) => {
    const row = (db[c] ?? []).find((r) => r.id === id);
    return row ? { ...row } : null;
  }),
  removeRecord: vi.fn(async () => true),
  upsertBy: vi.fn(async () => null),
}));
const { permissionsForRole } = await vi.importActual("@/lib/crm/schema");
const PRIYA = { id: "u_priya", name: "Priya", email: "priya@example.test", role: "sales", status: "active", permissions: permissionsForRole("sales") };
vi.mock("@/lib/cms/users", () => ({ listUsers: vi.fn(async () => [PRIYA]), getUser: vi.fn(async () => PRIYA) }));
vi.mock("@/lib/cms/auth", () => ({ currentUser: vi.fn(async () => PRIYA), authorise: vi.fn(async () => ({ user: PRIYA })) }));
vi.mock("@/lib/crm/events", () => ({
  on: vi.fn(),
  emit: vi.fn(async (type, payload, meta) => {
    emitted.push({ type, payload, meta });
    await listeners[type]?.(meta);
  }),
  timelineFor: vi.fn(async () => []),
}));
vi.mock("@/lib/crm", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics/visit", () => ({ currentVisitId: vi.fn(async () => null), trackServerEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/analytics/conversions", () => ({ recordConversion: vi.fn(async () => {}) }));
const trips = vi.hoisted(() => ({ agentId: null }));
vi.mock("@/lib/cms/catalogue", () => ({
  getTrip: vi.fn(async (slug) => ({ slug, title: slug, departures: [{ id: "dep_1", start: "2027-06-15", agentId: trips.agentId }] })),
  getTrips: vi.fn(async () => []),
}));

process.env.RAZORPAY_KEY_ID = "rzp_test_standin00";
process.env.RAZORPAY_KEY_SECRET = "standin";
process.env.RAZORPAY_WEBHOOK_SECRET = "whsec";

/** The stand-in. */
const rzp = { links: new Map(), down: false, made: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = vi.fn(async (url, { method = "GET", body } = {}) => {
  const path = new URL(url).pathname.replace("/v1", "");
  if (new URL(url).host !== "api.razorpay.com") throw new Error(`unexpected call to ${url}`);
  if (rzp.down) throw new Error("connect timeout");
  const say = (status, json) => new Response(JSON.stringify(json), { status });
  const no = (description) => say(400, { error: { description } });
  if (method === "POST" && path === "/payment_links") {
    await new Promise((r) => setTimeout(r, 5));
    const sent = JSON.parse(body);
    const id = `plink_${++rzp.made}`;
    const link = { ...sent, id, short_url: `https://rzp.io/i/${id}`, status: "created", payments: [] };
    rzp.links.set(id, link);
    return say(200, link);
  }
  const [, id, act] = /^\/payment_links\/([^/]+)(\/cancel)?$/.exec(path) ?? [];
  const link = rzp.links.get(id);
  if (!link) return no("no such link");
  if (act) {
    if (link.status !== "created") return no(`Payment link is already ${link.status}`);
    link.status = "cancelled";
  }
  return say(200, link);
});
afterAll(() => void (globalThis.fetch = realFetch));

const quotes = await import("@/lib/crm/quotations");
const { captureLead } = await import("@/lib/crm/leads");
const { recordPayment } = await import("@/lib/crm/payments");
const { cancelBooking, cancelQuote } = await import("@/lib/crm/cancel");
const { closeStaleLinks, moneyOn, setAdvance, versionPaid } = await import("@/lib/crm/quote-pay");
const { checkBookingPayments } = await import("@/lib/crm/razorpay-check");
const payApi = await import("@/app/api/q/[token]/pay/route");
const decideApi = await import("@/app/api/q/[token]/route");
const linkApi = await import("@/app/api/admin/payments/link/route");
const hookApi = await import("@/app/api/webhooks/razorpay/route");

// What lib/crm/index.js wires in the app.
for (const type of ["payment.received", "booking.cancelled", "booking.updated", "quotation.sent"]) listeners[type] = (m) => closeStaleLinks({ bookingId: m.bookingId, leadId: m.leadId });

const post = async (handler, body, params) => {
  const res = await handler(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve(params ?? {}) });
  return { status: res.status, ...(await res.json()) };
};
const pay = (q, amount, extra = {}) => post(payApi.POST, { amount, seen: 0, ...extra }, { token: q.token });
const deskLink = (bookingId, amount) => post(linkApi.POST, { bookingId, amount });
const linkOf = (url) => [...rzp.links.values()].find((l) => l.short_url === url);

let payNo = 0;
/** The customer pays on Razorpay's page. */
function takeMoney(url) {
  const link = linkOf(url);
  if (link.status !== "created") throw new Error(`link is ${link.status}`);
  link.status = "paid";
  const payment = { id: `pay_T${++payNo}`, payment_id: `pay_T${payNo}`, amount: link.amount, method: "upi", status: "captured", notes: link.notes };
  link.payments = [payment];
  return { link, payment };
}
async function hook(event, { signed = true } = {}) {
  const raw = JSON.stringify(event);
  const signature = signed ? crypto.createHmac("sha256", "whsec").update(raw).digest("hex") : "0".repeat(64);
  const res = await hookApi.POST(new Request("http://localhost/x", { method: "POST", body: raw, headers: { "x-razorpay-signature": signature } }));
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
}
const paidMessage = ({ link, payment }) => ({ event: "payment_link.paid", payload: { payment: { entity: payment }, payment_link: { entity: link } } });
const settle = async (url) => {
  const done = takeMoney(url);
  await hook(paidMessage(done));
  return done;
};

const DRAFT = { title: "Spiti, 8 nights", travellers: 2, taxPercent: 5, startDate: "2027-06-15", lines: [{ kind: "hotel", label: "Trip", quantity: 1, unitPrice: 50000, perPerson: true }] };
const TOTAL = 105000;
async function sent(draft = DRAFT, person = {}) {
  const lead = await captureLead({ name: "Asha Test", phone: "9811122233", email: "asha@example.test", destination: "Spiti", source: "walk-in", ...person }, { ownerId: PRIYA.id, quietForCustomer: true });
  const { quotation } = await quotes.createQuotation({ leadId: lead.id, draft, actor: PRIYA });
  return { lead, q: (await quotes.sendQuotation(quotation.id, { actor: PRIYA })).quotation };
}
const booking = () => db.bookings.at(-1);
const of = (type) => emitted.filter((e) => e.type === type);

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  emitted.length = 0;
  rzp.links.clear();
  rzp.down = false;
  trips.agentId = null;
  seq = 0;
});

describe("approve and pay on the quotation", () => {
  it("starts at half, makes one booking and confirms it only when the money is there", async () => {
    const { q } = await sent();
    expect(await moneyOn(q)).toMatchObject({ total: TOTAL, advance: 52500, suggest: 52500, due: TOTAL, why: null });

    const { status, url } = await pay(q, 52500);
    expect(status).toBe(200);
    expect(linkOf(url)).toMatchObject({ amount: 5250000, currency: "INR", accept_partial: false, callback_url: `https://yaadigo.com/q/${q.token}?paid=1` });
    expect(db.bookings).toHaveLength(1);
    // Opening the page is not paying.
    expect(booking()).toMatchObject({ status: "requested", collected: 0 });

    await settle(url);
    expect(booking()).toMatchObject({ status: "part-paid", collected: 52500 });
    const heard = of("payment.received").at(-1);
    expect(heard.payload).toMatchObject({ customerEmail: "asha@example.test", confirmedNow: true, outstanding: 52500, nextDue: { amount: 52500, words: "by 5 June 2027" } });
    expect(heard.payload.summary).toContain("₹52,500 of ₹1,05,000 paid, ₹52,500 due");
    expect(heard.meta.ownerId).toBe(PRIYA.id);
  });

  it("takes any amount: less keeps the booking waiting, and the rest confirms it", async () => {
    const { q } = await sent();
    await settle((await pay(q, 10000)).url);
    expect(booking()).toMatchObject({ status: "requested", collected: 10000 });
    expect(of("payment.received").at(-1).payload).toMatchObject({ toConfirm: 42500 });
    expect(of("payment.received").at(-1).payload.customerMessage).toContain("₹42,500 more confirms your booking");
    expect(await moneyOn(await quotes.getQuotation(q.id))).toMatchObject({ toConfirm: 42500, suggest: 42500, confirmed: false, why: null });

    await settle((await pay(q, 42500, { seen: 10000 })).url);
    expect(booking()).toMatchObject({ status: "part-paid", collected: 52500 });
    // And the balance, on the same page.
    await settle((await pay(q, 52500, { seen: 52500 })).url);
    expect(booking()).toMatchObject({ status: "paid", collected: TOTAL });
    expect(await moneyOn(await quotes.getQuotation(q.id))).toMatchObject({ why: "paid", due: 0 });
    expect((await pay(q, 1, { seen: TOTAL })).status).toBe(409);
    expect(db.payments.map((p) => p.kind)).toEqual(["advance", "instalment", "balance"]);
  });

  it("refuses a wrong amount, and makes nothing for it", async () => {
    const { q } = await sent();
    for (const bad of [0, -5, 1.5, "52500", null, TOTAL + 1, 1e12]) expect((await pay(q, bad)).status, String(bad)).toBeGreaterThanOrEqual(400);
    expect(rzp.links.size).toBe(0);
    expect(db.bookings ?? []).toHaveLength(0);
    expect((await quotes.getQuotation(q.id)).status).toBe("sent");
  });

  it("a wrong token pays for nothing", async () => {
    await sent();
    expect((await pay({ token: "x".repeat(24) }, 100)).status).toBe(404);
  });
});

describe("the same money never counts twice", () => {
  it("two people tapping together get one link and one booking", async () => {
    const { q } = await sent();
    const [a, b, c] = await Promise.all([pay(q, 52500), pay(q, 52500), pay(q, 52500)]);
    expect(new Set([a.url, b.url, c.url]).size).toBe(1);
    expect(rzp.links.size).toBe(1);
    expect(db.bookings).toHaveLength(1);
    expect(of("quotation.approved")).toHaveLength(1);
  });

  it("approving and paying at the same moment makes one booking", async () => {
    const { q } = await sent();
    await Promise.all([post(decideApi.POST, { decision: "approved" }, { token: q.token }), pay(q, 52500)]);
    expect(db.bookings).toHaveLength(1);
  });

  it("another amount switches the first link off", async () => {
    const { q } = await sent();
    const first = await pay(q, 52500);
    const second = await pay(q, 20000);
    expect(linkOf(first.url).status).toBe("cancelled");
    expect(linkOf(second.url).status).toBe("created");
    expect(() => takeMoney(first.url)).toThrow();
  });

  it("the second person is told when the first has paid, and pays nothing", async () => {
    const { q } = await sent();
    await settle((await pay(q, 52500)).url);
    const late = await pay(q, 52500);
    expect(late).toMatchObject({ status: 409, reload: true });
    expect(late.message).toContain("₹52,500 is already paid");
    expect(rzp.links.size).toBe(1);
  });

  it("finds a payment whose message never came before it asks for another", async () => {
    const { q } = await sent();
    takeMoney((await pay(q, 52500)).url);
    expect(await pay(q, 52500)).toMatchObject({ paid: true });
    expect(booking()).toMatchObject({ collected: 52500, status: "part-paid" });
    expect(rzp.links.size).toBe(1);
  });

  it("a repeated, late or doubled message changes nothing", async () => {
    const { q } = await sent();
    const done = takeMoney((await pay(q, 52500)).url);
    const captured = { event: "payment.captured", payload: { payment: { entity: done.payment } } };
    await Promise.all([hook(paidMessage(done)), hook(paidMessage(done)), hook(captured)]);
    await hook(paidMessage(done));
    await checkBookingPayments(booking().id);
    expect(db.payments).toHaveLength(1);
    expect(booking().collected).toBe(52500);
    expect(of("payment.received")).toHaveLength(1);
  });

  it("the plain message arriving first still confirms, and the link reads paid", async () => {
    const { q } = await sent();
    const done = takeMoney((await pay(q, 52500)).url);
    await hook({ event: "payment.captured", payload: { payment: { entity: done.payment } } });
    expect(booking()).toMatchObject({ collected: 52500, status: "part-paid" });
    expect(booking().paymentLinks[0].status).toBe("paid");
  });

  it("a message without the right signature is not money", async () => {
    const { q } = await sent();
    const done = takeMoney((await pay(q, 52500)).url);
    expect((await hook(paidMessage(done), { signed: false })).status).toBeGreaterThanOrEqual(400);
    expect(booking().collected).toBe(0);
  });
});

describe("when paying does not work out", () => {
  it("a failed try leaves the quotation payable, and the salesperson hears once", async () => {
    const { q } = await sent();
    const { url } = await pay(q, 52500);
    const failed = (id) => ({ event: "payment.failed", payload: { payment: { entity: { id, amount: 5250000, method: "upi", error_description: "Timed out", notes: linkOf(url).notes } } } });
    await hook(failed("pay_F1"));
    await hook(failed("pay_F2"));
    expect(of("payment.failed")).toHaveLength(1);
    expect(of("payment.failed")[0].payload.quietForCustomer).toBe(true);
    expect((await pay(q, 52500)).url).toBe(url);
    await settle(url);
    expect(booking().status).toBe("part-paid");
  });

  it("Razorpay not answering keeps the yes and opens no second link later", async () => {
    const { q } = await sent();
    rzp.down = true;
    expect(await pay(q, 52500)).toMatchObject({ status: 502 });
    expect((await quotes.getQuotation(q.id)).status).toBe("approved");
    rzp.down = false;
    const { url } = await pay(q, 52500);
    // An open link nobody can look at: another amount has to wait.
    rzp.down = true;
    expect(await pay(q, 20000)).toMatchObject({ status: 502 });
    rzp.down = false;
    expect(linkOf(url).status).toBe("created");
    expect(rzp.links.size).toBe(1);
  });
});

describe("versions, dates and cancelling", () => {
  it("a newer version takes over: the old page can't be paid, and what was paid carries over", async () => {
    const { q } = await sent();
    await settle((await pay(q, 10000)).url);
    const open = await pay(q, 42500, { seen: 10000 });

    const { quotation: v2 } = await quotes.reviseQuotation(q.id, { actor: PRIYA });
    await quotes.updateDraft(v2.id, { lines: [{ ...DRAFT.lines[0], unitPrice: 60000 }] });
    await quotes.sendQuotation(v2.id, { actor: PRIYA });
    expect(linkOf(open.url).status).toBe("cancelled");
    expect(await pay(q, 42500, { seen: 10000 })).toMatchObject({ status: 409, reload: true });

    const now = await quotes.getQuotation(v2.id);
    expect(await moneyOn(now)).toMatchObject({ total: 126000, advance: 63000, collected: 10000, toConfirm: 53000 });
    await settle((await pay(now, 53000, { seen: 10000 })).url);
    expect(db.bookings).toHaveLength(1);
    expect(booking()).toMatchObject({ quotationId: v2.id, total: 126000, collected: 63000, status: "part-paid" });
    expect(db.payments.map((p) => versionPaid(p, booking()))).toEqual([1, 2]);
  });

  it("money that lands on an old link anyway is kept on the booking", async () => {
    const { q } = await sent();
    const { url } = await pay(q, 52500);
    const done = takeMoney(url);
    const { quotation: v2 } = await quotes.reviseQuotation(q.id, { actor: PRIYA });
    await quotes.sendQuotation(v2.id, { actor: PRIYA });
    await hook(paidMessage(done));
    expect(db.payments).toHaveLength(1);
    expect(booking().collected).toBe(52500);
    expect(await moneyOn(await quotes.getQuotation(v2.id))).toMatchObject({ collected: 52500, toConfirm: 0, due: 52500 });
  });

  it("seats that are not confirmed, and trips an agent runs, are not paid here", async () => {
    const { lead, q } = await sent();
    (db.bookings ??= []).push({ id: "b_seat", leadId: lead.id, status: "requested", departureId: "dep_1", tripSlug: "spiti", travellers: 2, total: 40000, collected: 0, notes: [], createdAt: new Date().toISOString() });
    expect(await pay(q, 5000)).toMatchObject({ status: 409 });
    expect((await moneyOn(q)).why).toBe("seats");
    db.bookings[0].status = "confirmed";
    expect((await moneyOn(q)).why).toBeNull();
    trips.agentId = "agent_1";
    expect((await moneyOn(q)).why).toBe("partner");
    expect(await pay(q, 5000)).toMatchObject({ status: 409 });
    expect(rzp.links.size).toBe(0);
  });

  it("a cancelled booking switches its link off and says nothing is due", async () => {
    const { q } = await sent();
    const { url } = await pay(q, 52500);
    await cancelBooking(booking().id, { by: "customer" });
    expect(linkOf(url).status).toBe("cancelled");
    expect(await pay(q, 52500)).toMatchObject({ status: 409 });
  });

  it("gives back what the website's Standard policy says", async () => {
    const { q } = await sent();
    await settle((await pay(q, 52500)).url);
    const back = async (today) => (await cancelQuote(booking(), { today })).refund;
    expect(await back("2027-05-01")).toBe(47250);
    expect(await back("2027-05-30")).toBe(26250);
    expect(await back("2027-06-06")).toBe(13125);
    expect(await back("2027-06-12")).toBe(0);
  });
});

describe("the desk's side", () => {
  it("another advance for one customer: more or less than half, never more than the price", async () => {
    const { q } = await sent();
    expect((await setAdvance(q.id, { amount: TOTAL + 1, actor: PRIYA })).error).toBeTruthy();
    expect(await setAdvance(q.id, { amount: 30000, actor: PRIYA })).toMatchObject({ advance: 30000 });
    expect(await moneyOn(await quotes.getQuotation(q.id))).toMatchObject({ suggest: 30000, due: TOTAL });
    await settle((await pay(q, 20000)).url);
    expect(booking().status).toBe("requested");
    // "Fine, ₹20,000 will do."
    await setAdvance(q.id, { amount: 20000, actor: PRIYA });
    expect(booking()).toMatchObject({ status: "part-paid", advance: 20000 });
    expect((await setAdvance(q.id, { amount: 50000, actor: PRIYA })).error).toMatch(/already paid/);
  });

  it("a link sent by hand works as before, and the page's own link goes first", async () => {
    const { q } = await sent();
    const page = await pay(q, 52500);
    const made = await deskLink(booking().id, 30000);
    expect(made.status).toBe(200);
    expect(linkOf(page.url).status).toBe("cancelled");
    // The same amount on the page uses the desk's link, not a second one.
    expect((await pay(q, 30000)).url).toBe(made.link.url);
    await settle(made.link.url);
    // Any amount on a link the desk sent confirms, as it did.
    expect(booking()).toMatchObject({ status: "part-paid", collected: 30000 });
  });

  it("a desk link asking for more than is left is switched off", async () => {
    const { q } = await sent();
    await post(decideApi.POST, { decision: "approved" }, { token: q.token });
    const all = await deskLink(booking().id, TOTAL);
    const small = await deskLink(booking().id, 1000);
    await recordPayment({ bookingId: booking().id, amount: 50000, kind: "advance", method: "Cash", actor: PRIYA });
    expect(linkOf(all.link.url).status).toBe("cancelled");
    expect(linkOf(small.link.url).status).toBe("created");
  });

  it("an email is needed before a quotation goes out", async () => {
    const lead = await captureLead({ name: "No Mail", phone: "9811100009", source: "walk-in" }, { ownerId: PRIYA.id });
    const { quotation } = await quotes.createQuotation({ leadId: lead.id, draft: DRAFT, actor: PRIYA });
    expect(await quotes.sendQuotation(quotation.id, { actor: PRIYA })).toMatchObject({ needsEmail: true });
    expect(await quotes.sendQuotation(quotation.id, { actor: PRIYA, email: "nope" })).toMatchObject({ needsEmail: true });
    expect((await quotes.sendQuotation(quotation.id, { actor: PRIYA, email: " New@Example.test " })).quotation.status).toBe("sent");
    expect(db.leads.at(-1).email).toBe("new@example.test");
  });
});

describe("quotations sent before", () => {
  it("keep the terms their customer saw", async () => {
    const { q } = await sent();
    const row = db.quotations.find((r) => r.id === q.id);
    const { paymentSchedule, cancellation, howToBook, policy, paymentOptions, ...content } = row.content;
    expect(JSON.stringify(paymentOptions)).toContain("We send a secure link.");
    expect(JSON.stringify(row)).not.toContain("2.5%");
    expect([paymentSchedule[0].percent, policy, howToBook.length]).toEqual([50, "standard", 4]);
    expect(cancellation[0]).toEqual({ window: "30 or more days before", charge: "90% of what you paid comes back" });
    row.content = content;
    const { customerContent } = await import("@/lib/crm/quote-view");
    const old = await customerContent(row);
    expect(old.cancellation.some((c) => c.charge === "Not refundable")).toBe(true);
    expect(await moneyOn(row)).toMatchObject({ advance: 10000, suggest: 10000 });
    expect(JSON.stringify(old.paymentOptions)).toContain("2.5%");
    expect(old.owner.phone).toBe("+91 73737 34778");
    // Said yes to it: a new version keeps those terms. Not yet: it gets today's.
    const fresh = await quotes.reviseQuotation(q.id, { actor: PRIYA });
    expect(fresh.quotation.content.policy).toBe("standard");
    await quotes.discardDraft(fresh.quotation.id, { actor: PRIYA });
    await post(decideApi.POST, { decision: "approved" }, { token: q.token });
    const kept = await quotes.reviseQuotation(q.id, { actor: PRIYA });
    expect(kept.quotation.content.policy).toBeUndefined();
    expect(kept.quotation.content.paymentSchedule[0].amountPerPerson).toBe(5000);
  });
});
