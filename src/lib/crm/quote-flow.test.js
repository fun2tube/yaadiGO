import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * A customer who is on the phone, at the desk or on WhatsApp, from their
 * first word to a finished trip, through the real API routes.
 *
 * Pankaj, 25 Dec 2026: "I tried to create a new quotation, it goes to pick an
 * enquiry, and when I click there it goes to all quotations." And: "we might
 * need to change quotation multiple times for one customer."
 */

const db = {};
const emitted = [];
let seq = 0;

vi.mock("@/lib/cms/records", () => ({
  createRecord: vi.fn(async (c, data) => {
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
const person = (id, name, role) => ({ id, name, email: `${id}@example.test`, role, status: "active", permissions: permissionsForRole(role) });
const PRIYA = person("u_priya", "Priya", "sales");
const KABIR = person("u_kabir", "Kabir", "sales");
const BOSS = person("u_boss", "Boss", "admin");
const ARUN = person("u_arun", "Arun", "ops");
const MEERA = person("u_meera", "Meera", "accounts");
const STAFF = [PRIYA, KABIR, BOSS, ARUN, MEERA];
let me = PRIYA;

vi.mock("@/lib/cms/users", () => ({ listUsers: vi.fn(async () => STAFF), getUser: vi.fn(async (id) => STAFF.find((u) => u.id === id) ?? null) }));
vi.mock("@/lib/cms/auth", async () => {
  const { userCan } = await vi.importActual("@/lib/crm/schema");
  return {
    currentUser: vi.fn(async () => me),
    authorise: vi.fn(async (permission) =>
      permission && !userCan(me, permission) ? { denied: Response.json({ message: "no" }, { status: 403 }) } : { user: me }
    ),
  };
});
vi.mock("@/lib/crm/events", () => ({
  on: vi.fn(),
  emit: vi.fn(async (type, payload, meta) => void emitted.push({ type, payload, meta })),
  timelineFor: vi.fn(async () => []),
}));
vi.mock("@/lib/crm", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const visit = vi.hoisted(() => ({ current: vi.fn(async () => "staff-browser-visit") }));
vi.mock("@/lib/analytics/visit", () => ({ currentVisitId: visit.current, trackServerEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/analytics/conversions", () => ({ recordConversion: vi.fn(async () => {}) }));

const leadsApi = await import("@/app/api/admin/leads/route");
const quotesApi = await import("@/app/api/admin/quotations/route");
const startApi = await import("@/app/api/admin/quotations/start/route");
const tripApi = await import("@/app/api/admin/bookings/trip/route");
const opsApi = await import("@/app/api/admin/operations/route");
const customerApi = await import("@/app/api/q/[token]/route");
const { recordPayment } = await import("@/lib/crm/payments");
const { captureLead } = await import("@/lib/crm/leads");
const { getByToken, newerVersionOf } = await import("@/lib/crm/quotations");

const call = async (handler, body, as = me) => {
  me = as;
  const res = await handler(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, ...(await res.json()) };
};
const ask = async (query, as) => {
  me = as;
  return (await startApi.GET(new Request(`http://localhost/x?${new URLSearchParams(query)}`))).json();
};
const answer = async (token, decision, note) => {
  const res = await customerApi.POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ decision, note }) }), {
    params: Promise.resolve({ token }),
  });
  return { status: res.status, ...(await res.json()) };
};

const WALK_IN = { name: "Test Sharma", phone: "98111 22233", email: "sharma@example.test", destination: "Spiti", departureDate: "2027-06-15", groupSize: "3", source: "walk-in", forQuote: true };
const DRAFT = {
  title: "Spiti, 8 nights",
  travellers: 3,
  taxPercent: 5,
  lines: [
    { kind: "hotel", label: "Hotels, 8 nights", quantity: 1, unitPrice: 24000, unitCost: 18000, perPerson: true },
    { kind: "transport", label: "Tempo traveller", quantity: 1, unitPrice: 45000, perPerson: false },
    { kind: "service", label: "Service charge", quantity: 1, unitPrice: 1000, perPerson: false },
  ],
};
const priced = (unitPrice) => ({ ...DRAFT, lines: [{ ...DRAFT.lines[0], unitPrice }, ...DRAFT.lines.slice(1)] });

async function quoted(as = PRIYA) {
  const { lead } = await call(leadsApi.POST, WALK_IN, as);
  const { quotation } = await call(quotesApi.POST, { leadId: lead.id, draft: DRAFT }, as);
  const sent = await call(quotesApi.PATCH, { id: quotation.id, action: "send" }, as);
  return { lead, quotation: sent.quotation };
}
const row = (c, id) => db[c].find((r) => r.id === id);

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  emitted.length = 0;
  seq = 0;
  me = PRIYA;
  visit.current.mockClear();
});

describe("adding a customer who called or walked in", () => {
  it("keeps the lead with whoever added it, with its date, source and follow-up", async () => {
    // Kabir has fewer leads, so taking turns would have given it to him.
    await captureLead({ name: "Someone", phone: "9000000001", source: "contact" }, { ownerId: PRIYA.id });
    const { lead, existed } = await call(leadsApi.POST, WALK_IN, PRIYA);
    expect(existed).toBe(false);
    expect(lead).toMatchObject({ ownerId: PRIYA.id, source: "walk-in", departureDate: "2027-06-15", groupSize: 3, status: "new" });
    expect(lead.followUpAt).toBeTruthy();
    expect(lead.customerId).toBeTruthy();
  });

  it("does not credit the walk-in to the staff member's own visit to the site", async () => {
    const { lead } = await call(leadsApi.POST, WALK_IN, PRIYA);
    expect(lead.visitId).toBeNull();
    expect(visit.current).not.toHaveBeenCalled();
    const web = await captureLead({ name: "Web", phone: "9000000002", source: "contact" });
    expect(web.visitId).toBe("staff-browser-visit");
  });

  it("an admin adding a lead for the desk still leaves it to take turns", async () => {
    const { lead } = await call(leadsApi.POST, { ...WALK_IN, forQuote: false }, BOSS);
    expect([PRIYA.id, KABIR.id]).toContain(lead.ownerId);
    const mine = await call(leadsApi.POST, { ...WALK_IN, phone: "9811122299", email: "other@example.test" }, BOSS);
    expect(mine.lead.ownerId).toBe(BOSS.id);
  });

  it("carries on with the enquiry they already have instead of making a second", async () => {
    const web = await captureLead({ name: "Test Sharma", phone: "+91-98111-22233", source: "contact" }, { ownerId: PRIYA.id });
    expect((await ask({ phone: "9811122233" }, PRIYA)).match.lead).toMatchObject({ id: web.id });
    const { lead, existed } = await call(leadsApi.POST, WALK_IN, PRIYA);
    expect(existed).toBe(true);
    expect(lead.id).toBe(web.id);
    expect(db.leads).toHaveLength(1);
    // What the first enquiry left blank is filled, and the note says who wrote it.
    expect(lead).toMatchObject({ destination: "Spiti", groupSize: 3, departureDate: "2027-06-15" });
    expect(lead.notes.at(-1).byName).toBe("Priya");
  });

  it("says whose customer it is, without opening the record, and passes a note on", async () => {
    await captureLead({ name: "Test Sharma", phone: "9811122233", destination: "Goa", source: "contact" }, { ownerId: KABIR.id });
    expect((await ask({ phone: "9811122233" }, PRIYA)).match).toEqual({ heldBy: "Kabir" });

    const refused = await call(leadsApi.POST, WALK_IN, PRIYA);
    expect(refused).toMatchObject({ status: 409, heldBy: "Kabir" });
    expect(JSON.stringify(refused)).not.toContain("Goa");
    expect(db.leads[0].notes).toHaveLength(0);

    expect(await call(leadsApi.POST, { ...WALK_IN, tellOwner: true }, PRIYA)).toEqual({ status: 200, passedOn: true });
    expect(db.leads).toHaveLength(1);
    expect(emitted.at(-1)).toMatchObject({ type: "lead.repeat", meta: { ownerId: KABIR.id } });
  });
});

describe("finding who to quote", () => {
  it("lists only this person's open enquiries, and customers from before once", async () => {
    await quoted(PRIYA);
    await captureLead({ name: "Test Kapoor", phone: "9000000003", source: "contact" }, { ownerId: KABIR.id });
    const old = await captureLead({ name: "Test Old", phone: "9000000004", source: "contact" }, { ownerId: PRIYA.id });
    row("leads", old.id).status = "won";

    const all = await ask({ q: "" }, PRIYA);
    expect(all.leads.map((l) => l.name)).toEqual(["Test Sharma"]);
    expect(all.leads[0].quotation).toMatchObject({ version: 1, draft: false });

    const found = await ask({ q: "test" }, PRIYA);
    expect(found.leads.map((l) => l.name)).toEqual(["Test Sharma"]);
    expect(found.customers.map((c) => c.name)).toEqual(["Test Old"]);
    expect((await ask({ q: "90000 00003" }, PRIYA)).leads).toEqual([]);
  });
});

describe("sending what is on the screen", () => {
  it("sends the edited price, not the last saved one", async () => {
    const { lead } = await call(leadsApi.POST, WALK_IN, PRIYA);
    const { quotation } = await call(quotesApi.POST, { leadId: lead.id, draft: DRAFT }, PRIYA);
    const { quotation: sent } = await call(quotesApi.PATCH, { id: quotation.id, action: "send", draft: priced(30000) }, PRIYA);
    expect(sent.status).toBe("sent");
    expect(sent.subtotal).toBe(30000 * 3 + 46000);
    expect(emitted.find((e) => e.type === "quotation.sent").meta.amount).toBe(sent.total);
  });

  it("will not send a quotation of ₹0", async () => {
    const { lead } = await call(leadsApi.POST, WALK_IN, PRIYA);
    const empty = { ...DRAFT, lines: [{ kind: "hotel", label: "Hotel", quantity: 1, unitPrice: 0, perPerson: false }] };
    const { quotation } = await call(quotesApi.POST, { leadId: lead.id, draft: empty }, PRIYA);
    expect(await call(quotesApi.PATCH, { id: quotation.id, action: "send" }, PRIYA)).toMatchObject({ status: 409, message: expect.stringMatching(/price/) });
  });

  it("moves the lead along: contacted when a quotation is written, quoted when it goes", async () => {
    const { lead } = await call(leadsApi.POST, WALK_IN, PRIYA);
    const { quotation } = await call(quotesApi.POST, { leadId: lead.id, draft: DRAFT }, PRIYA);
    expect(row("leads", lead.id).status).toBe("contacted");
    expect(quotation.startDate).toBe("2027-06-15");
    await call(quotesApi.PATCH, { id: quotation.id, action: "send" }, PRIYA);
    expect(row("leads", lead.id).status).toBe("quoted");
  });
});

describe("changing a quotation again and again", () => {
  it("keeps every version, shows the customer the newest and chases it afresh", async () => {
    const { lead, quotation: v1 } = await quoted();
    row("quotations", v1.id).reminders = [{ step: 1, at: new Date().toISOString() }];

    const reply = await answer(v1.token, "rejected", "Cheaper hotels please");
    expect(reply.ok).toBe(true);
    const after = row("leads", lead.id);
    expect(after.status).toBe("negotiating");
    expect(after.notes.at(-1)).toMatchObject({ byName: "Test Sharma", body: expect.stringContaining("Cheaper hotels please") });
    expect(emitted.findLast((e) => e.type === "quotation.rejected").payload.summary).toContain("Cheaper hotels please");

    let last = v1;
    for (const price of [20000, 19000, 18000]) {
      const { quotation: draft } = await call(quotesApi.PATCH, { id: last.id, action: "revise" }, PRIYA);
      expect(draft).toMatchObject({ status: "draft", version: last.version + 1, reminders: [], startDate: "2027-06-15" });
      last = (await call(quotesApi.PATCH, { id: draft.id, action: "send", draft: priced(price) }, PRIYA)).quotation;
    }
    expect(last.version).toBe(4);
    expect(db.quotations).toHaveLength(4);
    expect(db.quotations.filter((q) => q.status === "sent").map((q) => q.version)).toEqual([4]);

    // The link in the customer's second message leads on to the fourth.
    const second = await getByToken(db.quotations.find((q) => q.version === 2).token);
    expect((await newerVersionOf(second)).id).toBe(last.id);
    expect(await answer(second.token, "approved")).toMatchObject({ status: 409, message: expect.stringMatching(/newer version/) });
  });

  it("can start again from an older version, and points to a draft already begun", async () => {
    const { quotation: v1 } = await quoted();
    const { quotation: d2 } = await call(quotesApi.PATCH, { id: v1.id, action: "revise" }, PRIYA);
    expect(await call(quotesApi.PATCH, { id: v1.id, action: "revise" }, PRIYA)).toMatchObject({ status: 409, draftId: d2.id });
    await call(quotesApi.PATCH, { id: d2.id, action: "send", draft: priced(40000) }, PRIYA);
    const { quotation: v3 } = await call(quotesApi.PATCH, { id: v1.id, action: "revise" }, PRIYA);
    expect(v3).toMatchObject({ version: 3, total: v1.total });
  });

  it("a draft thrown away has no working link", async () => {
    const { quotation: v1 } = await quoted();
    const { quotation: d2 } = await call(quotesApi.PATCH, { id: v1.id, action: "revise" }, PRIYA);
    await call(quotesApi.PATCH, { id: d2.id, action: "discard" }, PRIYA);
    expect(await getByToken(d2.token)).toBeNull();
    expect((await getByToken(v1.token)).id).toBe(v1.id);
  });

  it("a colleague cannot change it", async () => {
    const { quotation: v1 } = await quoted(PRIYA);
    expect((await call(quotesApi.PATCH, { id: v1.id, action: "revise" }, KABIR)).status).toBe(404);
  });
});

describe("changing a quotation they already accepted", () => {
  async function booked() {
    const { lead, quotation } = await quoted();
    await answer(quotation.token, "approved");
    const booking = db.bookings[0];
    return { lead, v1: quotation, bookingId: booking.id };
  }
  async function change(from, price) {
    const { quotation: draft } = await call(quotesApi.PATCH, { id: from.id, action: "revise" }, PRIYA);
    return (await call(quotesApi.PATCH, { id: draft.id, action: "send", draft: priced(price) }, PRIYA)).quotation;
  }

  it("leaves the booking and the won lead alone until they approve, then keeps what they paid", async () => {
    const { lead, v1, bookingId } = await booked();
    await recordPayment({ bookingId, amount: 15000, method: "UPI", actor: PRIYA });
    const v2 = await change(v1, 30000);
    expect(row("leads", lead.id).status).toBe("won");
    expect(row("bookings", bookingId)).toMatchObject({ total: v1.total, collected: 15000, status: "part-paid" });

    await answer(v2.token, "approved");
    expect(db.bookings).toHaveLength(1);
    expect(row("bookings", bookingId)).toMatchObject({ total: v2.total, collected: 15000, status: "part-paid", quotationId: v2.id });
    // One agreed price per trip, or reports add both.
    expect(db.quotations.filter((q) => q.status === "approved").map((q) => q.version)).toEqual([2]);
  });

  it("turning the change down leaves them booked at the old price", async () => {
    const { lead, v1, bookingId } = await booked();
    const v2 = await change(v1, 30000);
    await answer(v2.token, "rejected", "Too much, keep the first one");
    expect(row("leads", lead.id).status).toBe("won");
    expect(row("bookings", bookingId).total).toBe(v1.total);
  });

  it("a paid booking owes again when the price goes up, and says so when too much is paid", async () => {
    const { v1, bookingId } = await booked();
    await recordPayment({ bookingId, amount: v1.total, method: "UPI", actor: PRIYA });
    expect(row("bookings", bookingId).status).toBe("paid");
    const v2 = await change(v1, 30000);
    await answer(v2.token, "approved");
    expect(row("bookings", bookingId).status).toBe("part-paid");
    const v3 = await change(v2, 10000);
    await answer(v3.token, "approved");
    expect(row("bookings", bookingId).status).toBe("paid");
    expect(row("bookings", bookingId).notes.some((n) => /more than the new total/.test(n.body))).toBe(true);
  });

  it("tells operations when they already have the trip, and accounts when it is billed", async () => {
    const { v1, bookingId } = await booked();
    await recordPayment({ bookingId, amount: 15000, method: "UPI", actor: PRIYA });
    row("bookings", bookingId).handedToOpsAt = new Date().toISOString();
    db.invoices = [{ id: "inv1", bookingId, number: "YG/26-27/0001", total: v1.total }];
    const v2 = await change(v1, 30000);
    await answer(v2.token, "approved");
    expect(emitted.map((e) => e.type)).toEqual(expect.arrayContaining(["booking.plan_changed", "booking.changed_after_invoice"]));
  });
});

describe("the trip after the sale", () => {
  async function sold() {
    const { quotation } = await quoted();
    await answer(quotation.token, "approved");
    const { id } = db.bookings[0];
    await recordPayment({ bookingId: id, amount: 15000, method: "UPI", actor: PRIYA });
    return id;
  }

  it("arrives with its travel date", async () => {
    const id = await sold();
    expect(row("bookings", id)).toMatchObject({ departureStart: "2027-06-15", departureLabel: "15 Jun 2027" });
  });

  it("sales or operations can change the date, and the next version keeps it", async () => {
    const id = await sold();
    expect((await call(tripApi.PATCH, { id, departureStart: "2027-06-20" }, ARUN)).booking).toMatchObject({ departureStart: "2027-06-20", departureLabel: "20 Jun 2027" });
    const { quotation: v2 } = await call(quotesApi.PATCH, { id: row("bookings", id).quotationId, action: "revise" }, PRIYA);
    expect(v2.startDate).toBe("2027-06-20");
    expect((await call(tripApi.PATCH, { id, departureStart: "2027-06-21" }, MEERA)).status).toBe(403);
    expect((await call(tripApi.PATCH, { id, departureStart: "2027-06-21" }, KABIR)).status).toBe(404);
  });

  it("a group date is not changed on the booking", async () => {
    db.bookings = [{ id: "b1", departureId: "d1", status: "paid", departureStart: "2027-01-02", notes: [] }];
    expect((await call(tripApi.PATCH, { id: "b1", departureStart: "2027-06-21" }, ARUN)).status).toBe(409);
  });

  it("operations lists what was sold in one tap, once, and closes the trip", async () => {
    const id = await sold();
    const first = await call(opsApi.POST, { bookingId: id, fromQuotation: true }, ARUN);
    expect(first.services.map((s) => [s.kind, s.title, s.cost])).toEqual([["hotel", "Hotels, 8 nights", 0], ["cab", "Tempo traveller", 0]]);
    expect((await call(opsApi.POST, { bookingId: id, fromQuotation: true }, ARUN)).status).toBe(409);
    expect((await call(opsApi.POST, { bookingId: id, fromQuotation: true }, PRIYA)).status).toBe(403);

    expect((await call(tripApi.PATCH, { id, status: "in-progress" }, ARUN)).booking.status).toBe("in-progress");
    expect((await call(tripApi.PATCH, { id, status: "completed" }, ARUN)).booking.status).toBe("completed");
  });

  it("nobody can start a trip that was never confirmed", async () => {
    const { quotation } = await quoted();
    await answer(quotation.token, "approved");
    expect((await call(tripApi.PATCH, { id: db.bookings[0].id, status: "in-progress" }, ARUN)).status).toBe(409);
  });
});

describe("a published trip fills the quotation", async () => {
  const trips = await import("@/app/api/admin/quotations/trips/route");
  const get = async (query, as = PRIYA) => {
    me = as;
    const res = await trips.GET(new Request(`http://localhost/x?${query}`));
    return { status: res.status, ...(await res.json()) };
  };
  const planOf = (trip) => ({ title: trip.title, from: { kind: trip.kind, slug: trip.slug, title: trip.title }, days: trip.days });

  it("is found by place, and only by people who quote", async () => {
    expect((await get("q=Gulmarg")).trips.map((t) => t.slug)).toContain("kashmir-valley-escape");
    expect((await get("q=Iceland")).trips).toEqual([]);
    expect((await get("q=Gulmarg", ARUN)).status).toBe(403);
    expect((await get("kind=group&slug=no-such-trip")).status).toBe(404);
  });

  it("changes for one customer, keeps the photos, and stays as sent", async () => {
    const { trip } = await get("kind=group&slug=kashmir-valley-escape");
    const { quotation } = await quoted();
    const days = trip.days.map((d, i) => (i ? d : { ...d, title: "Late arrival in Srinagar" }));
    const draft = { ...DRAFT, itinerary: { ...planOf(trip), days }, content: { heroImageId: trip.cover.id, tripPhotos: [], dayPhotos: true, planKept: true } };
    const { quotation: v2 } = await call(quotesApi.PATCH, { id: quotation.id, action: "revise" }, PRIYA);
    const sent = await call(quotesApi.PATCH, { id: v2.id, action: "send", draft }, PRIYA);
    expect(sent.message).toBeUndefined();
    const kept = row("quotations", v2.id);
    expect(kept.itinerary.days).toHaveLength(7);
    expect(kept.itinerary.days[0].title).toBe("Late arrival in Srinagar");
    expect(kept.itinerary.from.slug).toBe("kashmir-valley-escape");
    expect(kept.content).toMatchObject({ heroImageId: "kashmir-valley-escape", dayPhotos: true, planKept: true });
    expect((await get("kind=group&slug=kashmir-valley-escape")).trip.days[0].title).not.toBe("Late arrival in Srinagar");
  });

  it("writes borrowed days onto the quotation when it is sent", async () => {
    db.leads = [{ id: "l_goa", name: "Test Rao", phone: "9811100000", email: "rao@example.test", destination: "Goa Beach Weekend", ownerId: PRIYA.id, status: "new", notes: [] }];
    const { quotation } = await call(quotesApi.POST, { leadId: "l_goa", draft: { ...DRAFT, destination: "Goa Beach Weekend" } }, PRIYA);
    expect(quotation.itinerary).toBeNull();
    await call(quotesApi.PATCH, { id: quotation.id, action: "send" }, PRIYA);
    expect(row("quotations", quotation.id).itinerary.days).toHaveLength(4);
    expect(row("quotations", quotation.id).content).toMatchObject({ planKept: true, heroImageId: "goa-beach-weekend" });
  });

  it("an emptied plan stays empty", async () => {
    db.leads = [{ id: "l_goa", name: "Test Rao", phone: "9811100000", email: "rao@example.test", destination: "Goa Beach Weekend", ownerId: PRIYA.id, status: "new", notes: [] }];
    const { quotation } = await call(quotesApi.POST, { leadId: "l_goa", draft: { ...DRAFT, itinerary: { days: [] }, content: { planKept: true } } }, PRIYA);
    await call(quotesApi.PATCH, { id: quotation.id, action: "send" }, PRIYA);
    expect(row("quotations", quotation.id).itinerary.days).toEqual([]);
  });
});
