import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cms/records", () => ({ listRecords: vi.fn(async () => []), upsertBy: vi.fn() }));
vi.mock("@/lib/partners/agents", () => ({ agentActivityLog: vi.fn(async () => []) }));

describe("partner bell", () => {
  it("shows news only, links each to its tab and counts unread after the last look", async () => {
    const { inboxItems } = await import("./inbox");
    const activity = [
      { id: "3", type: "lead.offered", note: "Manali enquiry", at: "2026-12-18T10:00:00Z" },
      { id: "2", type: "document.uploaded", note: "pan", at: "2026-12-18T09:00:00Z" },
      { id: "1", type: "payout.recorded", note: "₹5,000", at: "2026-12-17T09:00:00Z" },
    ];
    const items = inboxItems(activity, { seenAt: "2026-12-18T00:00:00Z", readIds: [] });
    expect(items.map((i) => i.id)).toEqual(["3", "1"]);
    expect(items[0]).toMatchObject({ title: "A new lead for you", href: "/partner/leads", read: false });
    expect(items[1]).toMatchObject({ href: "/partner/money", read: true });
    expect(inboxItems(activity, { readIds: ["3"] })[0].read).toBe(true);
  });
});
