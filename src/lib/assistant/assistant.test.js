import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const db = {};
let nextId = 0;
vi.mock("@/lib/cms/records", () => ({
  listRecords: vi.fn(async (c) => db[c] ?? []),
  getRecord: vi.fn(async (c, id) => (db[c] ?? []).find((r) => r.id === id) ?? null),
  createRecord: vi.fn(async (c, data) => {
    const row = { id: `${c}_${(nextId += 1)}`, createdAt: new Date().toISOString(), ...data };
    (db[c] ??= []).push(row);
    return row;
  }),
  updateRecord: vi.fn(async (c, id, patch) => Object.assign((db[c] ?? []).find((r) => r.id === id), patch)),
  removeRecord: vi.fn(async (c, id) => { db[c] = db[c].filter((r) => r.id !== id); return true; }),
  upsertBy: vi.fn(async () => null),
  storageIsDurable: () => true,
}));
vi.mock("@/lib/crm/events", () => ({ emit: vi.fn(async () => {}), timelineFor: vi.fn(async () => []), listEvents: vi.fn(async () => []) }));

const { permissionsForRole } = await import("@/lib/crm/schema");
const { buildTools } = await import("@/lib/assistant/tools");
const { applyCallUpdate } = await import("@/lib/assistant/apply");
const { CallUpdateSchema, describeUpdate, updateProblem } = await import("@/lib/assistant/shared");
const { createAnthropic } = await import("@/lib/ai/providers/anthropic");
const { setUpPractice, removePractice } = await import("@/lib/cms/practice");
const { verifyPassword } = await import("@/lib/cms/users");
const { captureLead } = await import("@/lib/crm/leads");
const { saveNewLead } = await import("@/lib/assistant/new-lead");
const { NewLeadSchema } = await import("@/lib/assistant/shared");
const { tripFromQuotation } = await import("@/lib/cms/trip-from-quotation");

const person = (id, role) => ({ id, name: id, email: `${id}@yaadigo.in`, role, status: "active", permissions: permissionsForRole(role) });
const priya = person("priya", "sales");
const owner = person("owner", "admin");
const accounts = person("meera", "accounts");
const tool = (user, name, options) => buildTools(user, options).find((t) => t.name === name);
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  db.users = [priya, owner, accounts, person("arjun", "sales")];
  db.leads = [
    { id: "mine", name: "Rahul", phone: "9811100001", email: "rahul@example.com", status: "new", ownerId: "priya", followUpAt: new Date().toISOString(), notes: [], brief: { hotelCategory: "3-star" } },
    { id: "theirs", name: "Kavya", phone: "9811100002", status: "new", ownerId: "arjun", notes: [] },
  ];
});

describe("what each person's assistant can see", () => {
  it("offers only the tools their account allows", () => {
    const names = (u) => buildTools(u).map((t) => t.name);
    expect(names(priya)).not.toContain("team_results");
    expect(names(priya)).not.toContain("business_report");
    expect(names(owner)).toEqual(expect.arrayContaining(["team_results", "business_report", "website_traffic"]));
    expect(names(accounts)).not.toContain("find_leads");
    expect(names(accounts)).not.toContain("propose_call_update");
    expect(buildTools({ ...owner, status: "suspended" })).toEqual([]);
  });

  it("keeps a colleague's leads out of every lookup, and lets the owner see all", async () => {
    expect((await tool(priya, "find_leads").run({})).leads.map((l) => l.leadId)).toEqual(["mine"]);
    expect((await tool(priya, "read_lead").run({ leadId: "theirs" })).error).toBeTruthy();
    expect((await tool(owner, "find_leads").run({})).found).toBe(2);
    expect((await tool(priya, "work_today").run({})).counts.open).toBe(1);
  });

  it("never sends a phone number or email to the AI", async () => {
    for (const name of ["work_today", "find_leads", "read_lead"]) {
      const out = JSON.stringify(await tool(owner, name).run({ leadId: "mine" }));
      expect(out).not.toMatch(/98111|@example/);
    }
  });

  it("runs the reports without a database", async () => {
    for (const name of ["my_results", "team_results", "business_report", "website_traffic", "desk_jobs"]) {
      expect(await tool(owner, name).run({ period: "month" })).toBeTruthy();
    }
    expect(JSON.stringify(await tool(priya, "my_results").run({ period: "month" }))).not.toContain("arjun");
  });
});

describe("a call update", () => {
  const update = () => ({
    leadId: "mine", outcome: "connected", note: "Family of four wants Manali.", followUpAt: `${inDays(2)}T16:00`,
    adults: 2, childAges: [7, 10], budgetAmount: 50000, budgetPerPerson: false, mealPlan: "MAP",
  });

  it("is only shown when proposed, never saved", async () => {
    const onProposal = vi.fn();
    const out = await tool(priya, "propose_call_update", { onProposal, currentLeadId: "mine" }).run({ ...update(), leadId: undefined });
    expect(out.saved).toBe(false);
    expect(onProposal.mock.calls[0][0]).toMatchObject({ customer: "Rahul", update: { leadId: "mine" } });
    expect(db.leads[0].status).toBe("new");
    expect(db.leads[0].notes).toEqual([]);
  });

  it("saves the call, the India-time follow-up, the facts and the stage together", async () => {
    const { lead } = await applyCallUpdate(CallUpdateSchema.parse(update()), { actor: priya });
    expect(lead.status).toBe("contacted");
    expect(lead.followUpAt).toBe(`${inDays(2)}T10:30:00.000Z`);
    expect(lead.calls).toHaveLength(1);
    expect(lead.children).toEqual([{ age: 7 }, { age: 10 }]);
    expect(lead.budgetPerPerson).toBe(false);
    // What was already known survives.
    expect(lead.brief).toMatchObject({ hotelCategory: "3-star", mealPlan: "MAP" });
  });

  it("refuses a colleague's lead and writes nothing", async () => {
    const result = await applyCallUpdate({ ...update(), leadId: "theirs" }, { actor: priya });
    expect(result.status).toBe(403);
    expect(db.leads[1].calls).toBeUndefined();
  });

  it("asks rather than guesses", () => {
    expect(updateProblem({ ...update(), stage: "lost" })).toMatch(/lost/);
    expect(updateProblem({ ...update(), budgetPerPerson: undefined })).toMatch(/per person/);
    expect(updateProblem({ ...update(), followUpAt: "2020-01-01T10:00" })).toMatch(/passed/);
    expect(updateProblem({ ...update(), outcome: "callback", followUpAt: undefined })).toBeTruthy();
    expect(CallUpdateSchema.safeParse({ ...update(), followUpAt: "2027-02-30T10:00" }).success).toBe(false);
    expect(CallUpdateSchema.safeParse({ ...update(), stage: "won" }).success).toBe(false);
  });

  it("says when the next call is the default, not something the customer agreed", () => {
    const rows = describeUpdate({ ...update(), followUpAt: undefined });
    expect(rows.find((r) => r.label === "Next call").value).toContain("no date was given");
  });
});

describe("the Claude adapter", () => {
  const reply = (body) => ({ ok: true, json: async () => body });
  const run = async (provider, tools) => {
    const out = [];
    for await (const e of provider.streamWithTools({ system: "s", messages: [{ role: "user", content: "hi" }], tools, maxOutputTokens: 100 })) out.push(e);
    return out;
  };

  it("runs a tool, returns its result and finishes with the answer", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "add", input: { n: 2 } }] }))
      .mockResolvedValueOnce(reply({ stop_reason: "end_turn", content: [{ type: "text", text: "Three." }] }));
    const add = { name: "add", description: "d", inputSchema: z.object({ n: z.number() }), run: async ({ n }) => ({ total: n + 1 }) };
    const out = await run(createAnthropic({ apiKey: "k", model: "m", fetchImpl }), [add]);
    expect(out.at(-1)).toEqual({ type: "text", text: "Three." });
    const second = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(second.messages.at(-1).content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1", content: '{"total":3}' });
  });

  it("reports an API refusal in a form the route can explain", async () => {
    const provider = createAnthropic({ apiKey: "k", model: "m", fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ error: { message: "invalid x-api-key" } }) }) });
    const error = await run(provider, []).catch((e) => e);
    expect(provider.describeApiError(error)).toMatchObject({ status: 401, text: "invalid x-api-key" });
  });

  it("accepts every assistant tool's schema", async () => {
    const fetchImpl = vi.fn(async () => reply({ stop_reason: "end_turn", content: [] }));
    await run(createAnthropic({ apiKey: "k", model: "m", fetchImpl }), buildTools(owner));
    for (const t of JSON.parse(fetchImpl.mock.calls[0][1].body).tools) expect(t.input_schema.type).toBe("object");
  });
});

describe("the practice salesperson", () => {
  it("can sign in, has its own leads, never gets a real one, and cleans up", async () => {
    db.users = [owner];
    const { user, password } = await setUpPractice({ actor: owner });
    expect(await verifyPassword(password, db.users[1].passwordHash)).toBe(true);
    expect(user.passwordHash).toBeUndefined();
    expect(db.leads.filter((l) => l.ownerId === user.id)).toHaveLength(3);

    const real = await captureLead({ name: "Real person", phone: "9811109999", source: "contact" });
    expect(real.ownerId).toBe(owner.id);

    await setUpPractice({ actor: owner });
    expect(db.leads.filter((l) => l.source === "practice")).toHaveLength(3);

    await removePractice();
    expect(db.leads.some((l) => l.source === "practice")).toBe(false);
    expect(db.leads).toHaveLength(3);
    expect(db.users[1].status).toBe("suspended");
  });
});

describe("opening screens", () => {
  it("offers only screens in that person's own menu", async () => {
    const pages = (u) => tool(u, "open_page").inputSchema.shape.page.options;
    expect(pages(priya)).toEqual(expect.arrayContaining(["home", "leads", "quotations", "trips"]));
    expect(pages(priya)).not.toContain("team");
    expect(pages(priya)).not.toContain("new-blog-post");
    expect(pages(accounts)).not.toContain("leads");
    expect(pages(owner)).toEqual(expect.arrayContaining(["team", "new-blog-post"]));
  });

  it("opens one lead, and never a colleague's", async () => {
    const onOpen = vi.fn();
    await tool(priya, "open_page", { onOpen }).run({ page: "leads", id: "mine", say: "ok" });
    expect(onOpen).toHaveBeenCalledWith({ href: "/admin/leads/mine", label: "Rahul" });
    expect((await tool(priya, "open_page", { onOpen }).run({ page: "leads", id: "theirs", say: "ok" })).error).toBeTruthy();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("adding a lead by voice", () => {
  const dictated = { name: "Suresh", phone: "98 7654 3210", destination: "Manali", groupSize: 4, source: "phone" };

  it("saves nothing until approved, then keeps it with the person who brought it", async () => {
    const onProposal = vi.fn();
    await tool(priya, "propose_new_lead", { onProposal }).run({ ...dictated, say: "ok" });
    expect(onProposal.mock.calls[0][0]).toMatchObject({ kind: "lead", customer: "Suresh" });
    expect(db.leads).toHaveLength(2);
    expect((await saveNewLead(NewLeadSchema.parse(dictated), { actor: priya })).ownerId).toBe("priya");
    // The same number again joins the lead already there.
    await saveNewLead(NewLeadSchema.parse(dictated), { actor: priya });
    expect(db.leads).toHaveLength(3);
  });

  it("needs a whole phone number", () => {
    expect(NewLeadSchema.safeParse({ ...dictated, phone: "98765" }).success).toBe(false);
  });
});

describe("a quotation and its trip", () => {
  const quotation = {
    id: "q1", leadId: "mine", ownerId: "priya", status: "draft", version: 1, title: "Rahul's Manali escape", destination: "Manali",
    durationDays: 5, total: 105000, perPerson: 26250, cost: 80000, lines: [{ label: "Hotel", unitCost: 9000 }],
    summary: "Rahul and family get four easy nights. Old Manali, Solang and a slow last day.",
    itinerary: { days: [{ day: 1, title: "Arrive", morning: "Meet Rahul at the bus stand. Drive to the hotel.", afternoon: "Rest.", evening: "Mall Road. Call 98111 00001 if late." }] },
    inclusions: ["Breakfast", "Pickup for Mr. Rahul"], exclusions: ["Flights"],
  };
  beforeEach(() => { db.quotations = [structuredClone(quotation), { ...structuredClone(quotation), id: "q2", ownerId: "arjun", leadId: "theirs" }]; });

  it("hands the builder what was asked, or asks where to", async () => {
    const onOpen = vi.fn();
    const draft = tool(priya, "draft_quotation", { onOpen });
    expect((await draft.run({ leadId: "mine", instruction: "4 nights 5 days", say: "ok" })).error).toMatch(/Where/);
    await draft.run({ leadId: "mine", instruction: "4 nights 5 days", destination: "Manali", say: "ok" });
    expect(onOpen.mock.calls[0][0]).toMatchObject({ quote: { leadId: "mine", ask: { instruction: "4 nights 5 days", destination: "Manali" } } });
    expect(onOpen.mock.calls[0][0].href).not.toContain("nights");
  });

  it("finds only their own quotations", async () => {
    expect((await tool(priya, "find_quotations").run({ search: "manali" })).quotations.map((q) => q.quotationId)).toEqual(["q1"]);
    expect((await tool(owner, "find_quotations").run({})).found).toBe(2);
  });

  it("makes one draft trip with no trace of the customer or our costs", async () => {
    const { trip } = await tripFromQuotation("q1", priya);
    expect(trip).toMatchObject({ status: "draft", live: null, kind: "customized", source: "quotation" });
    const text = JSON.stringify(trip.draft);
    expect(text).not.toMatch(/rahul|98111|9000|80000/i);
    expect(trip.draft).toMatchObject({ title: "Manali, 5 days", duration: "4N / 5D", fromPrice: 26250, inclusions: ["Breakfast"] });
    expect(trip.draft.days[0].detail).toBe("Drive to the hotel. Rest. Mall Road.");
    expect((await tripFromQuotation("q1", priya)).already).toBe(true);
    expect(db.trips).toHaveLength(1);
  });

  it("refuses a colleague's quotation and people who don't quote", async () => {
    expect((await tripFromQuotation("q2", priya)).error).toBeTruthy();
    expect((await tripFromQuotation("q1", accounts)).error).toBeTruthy();
    expect(db.trips ?? []).toHaveLength(0);
  });
});
