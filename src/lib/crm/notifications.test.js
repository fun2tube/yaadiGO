import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * Team email alerts.
 *
 * The bell only reaches someone signed in to the admin, so a new enquiry must
 * also land in the team's inbox. These tests pin who gets that email and that
 * routine events stay in-app.
 */

vi.mock("server-only", () => ({}));

const store = { outbox: [], notifications: [] };
const sent = [];
const handlers = new Map();

vi.mock("@/lib/cms/records", () => ({
  createRecord: vi.fn(async (collection, record) => {
    const row = { id: `${collection}-${store[collection].length + 1}`, ...record };
    store[collection].push(row);
    return row;
  }),
  updateRecord: vi.fn(async (collection, id, patch) => {
    const row = store[collection].find((r) => r.id === id);
    Object.assign(row, patch);
    return row;
  }),
  listRecords: vi.fn(async (collection) => store[collection]),
}));

vi.mock("@/lib/cms/users", () => ({
  listUsers: vi.fn(async () => [
    { id: "u-admin", role: "admin", email: "Desk@Example.com" },
    { id: "u-sales", role: "sales", email: "sales@example.com" },
  ]),
}));

vi.mock("@/lib/crm/events", () => ({
  on: (type, handler) => handlers.set(type, handler),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (mail) => {
        sent.push(mail);
        return { accepted: [mail.to], rejected: [] };
      },
    }),
  },
}));

process.env.SMTP_URL = "smtps://user:pass@smtp.example.com:465";

const { register } = await import("@/lib/crm/notifications");
register();

beforeEach(() => {
  store.outbox.length = 0;
  store.notifications.length = 0;
  sent.length = 0;
});

describe("team email alerts", () => {
  it("emails every staff member in the audience about a new enquiry, and the customer", async () => {
    await handlers.get("lead.created")({
      type: "lead.created",
      leadId: "lead-1",
      payload: {
        customerName: "Asha",
        customerPhone: "+91 90000 00000",
        customerEmail: "asha@example.com",
        summary: "Manali · 4 travellers",
        customerMessage: "Thanks, we have your enquiry.",
      },
    });

    const to = sent.map((m) => m.to).sort();
    expect(to).toEqual(["asha@example.com", "desk@example.com", "sales@example.com"]);

    const team = sent.find((m) => m.to === "desk@example.com");
    expect(team.subject).toBe("New enquiry — Asha");
    expect(team.text).toContain("Manali · 4 travellers");
    expect(team.text).toContain("+91 90000 00000");
    expect(team.text).toContain("/admin/leads/lead-1");

    const email = store.outbox.filter((row) => row.channel === "email");
    expect(email).toHaveLength(3);
    expect(email.every((row) => row.status === "sent")).toBe(true);
  });

  it("keeps routine events in the bell only", async () => {
    await handlers.get("lead.stage")({
      type: "lead.stage",
      leadId: "lead-1",
      ownerId: "u-sales",
      payload: {},
    });
    expect(sent).toHaveLength(0);
    expect(store.notifications.length).toBeGreaterThan(0);
  });
});
