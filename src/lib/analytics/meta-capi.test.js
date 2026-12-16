import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms/site-settings", () => ({
  getSiteSettings: async () => ({ seo: { metaPixelId: "123456789012" } }),
  metaCapiToken: async () => "tokentokentokentokentoken",
}));

const { hashedUser, sendMetaEvent } = await import("./meta-capi");

describe("Meta Conversions API", () => {
  it("hashes an Indian 10-digit phone with 91 and lower-cases email", () => {
    const a = hashedUser({ phone: "98765 43210", email: " Riya@Example.com " });
    const b = hashedUser({ phone: "919876543210", email: "riya@example.com" });
    expect(a).toEqual(b);
    expect(a.ph[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("sends nothing off the live site", async () => {
    const fetcher = vi.fn();
    const r = await sendMetaEvent({ eventName: "Lead", eventId: "x" }, { env: { NODE_ENV: "development" }, fetcher });
    expect(r.skipped).toBe("not live");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends a hashed event on the live site", async () => {
    const fetcher = vi.fn(async () => ({ ok: true }));
    const r = await sendMetaEvent({ eventName: "Purchase", eventId: "booking-1", phone: "9876543210", value: 2000 }, { env: { NODE_ENV: "production" }, fetcher });
    expect(r.ok).toBe(true);
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.data[0]).toMatchObject({ event_name: "Purchase", event_id: "booking-1", custom_data: { value: 2000, currency: "INR" } });
    expect(JSON.stringify(body)).not.toContain("9876543210");
  });
});
