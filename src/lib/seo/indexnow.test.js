import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { SITE_URL } from "@/lib/site";
import { changesSince, publicPages } from "@/lib/seo/indexnow-shared";

vi.mock("server-only", () => ({}));
let pages = [];
let rows = [];
vi.mock("@/app/sitemap", () => ({ default: async () => pages }));
vi.mock("@/lib/cms/site-settings", () => ({ SITE_SETTINGS: "siteSettings" }));
vi.mock("@/lib/cms/records", () => ({
  listRecords: async () => rows,
  upsertBy: async (_c, key, value, patch) => {
    rows = [...rows.filter((r) => r[key] !== value), { [key]: value, ...patch }];
  },
}));
const { announceChanges, INDEXNOW_KEY } = await import("@/lib/seo/indexnow");

const page = (path, day = "2026-12-25") => ({ url: `${SITE_URL}${path}`, lastModified: new Date(day) });
const answer = (status) => vi.fn(async () => ({ status }));
const listIn = (send) => JSON.parse(send.mock.calls[0][1].body).urlList;

describe("which pages may be announced", () => {
  it("never a private address, even if the sitemap held one", () => {
    const secret = ["/admin", "/admin/leads", "/partner", "/partner/login", "/team", "/q/abc", "/trip/abc", "/my-trips", "/saved", "/pdf/x", "/api/x", "/media", "/group-tours/a?x=1", "/blog/a/b"];
    expect(publicPages(secret.map((p) => page(p)))).toEqual({});
    expect(publicPages([{ url: "https://example.com/blog/a", lastModified: new Date() }])).toEqual({});
  });

  it("keeps the public ones", () => {
    const open = ["/", "/group-tours", "/group-tours/a-1", "/customized-tours/b", "/blog/c", "/refunds"];
    expect(Object.keys(publicPages(open.map((p) => page(p))))).toEqual(open);
  });

  it("new, changed and gone pages only", () => {
    expect(changesSince({ "/a": "1", "/blog/x": "1", "/blog/y": "1" }, { "/a": "1", "/blog/x": "2", "/blog/z": "1" }).paths).toEqual(["/blog/x", "/blog/z", "/blog/y"]);
  });

  it("says nothing when half the site seems to vanish", () => {
    expect(changesSince({ "/blog/x": "1", "/blog/y": "1", "/blog/z": "1" }, { "/blog/x": "1" }).paths).toEqual([]);
  });
});

describe("announceChanges", () => {
  beforeEach(() => {
    rows = [];
    pages = [page("/"), page("/blog/a"), page("/admin")];
  });

  it("is off unless the live server turns it on", async () => {
    const send = answer(200);
    expect(await announceChanges({ send })).toEqual({ skipped: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends everything once, then only what changed", async () => {
    const first = answer(202);
    expect(await announceChanges({ send: first, enabled: true })).toEqual({ sent: 2, status: 202 });
    expect(listIn(first)).toEqual([`${SITE_URL}/`, `${SITE_URL}/blog/a`]);

    const quiet = answer(200);
    expect(await announceChanges({ send: quiet, enabled: true })).toEqual({ sent: 0 });
    expect(quiet).not.toHaveBeenCalled();

    pages = [page("/"), page("/blog/a", "2026-12-26")];
    const second = answer(200);
    await announceChanges({ send: second, enabled: true });
    expect(listIn(second)).toEqual([`${SITE_URL}/blog/a`]);
  });

  it("tries again after a refusal", async () => {
    expect(await announceChanges({ send: answer(403), enabled: true })).toEqual({ sent: 0, failed: 403, waiting: 2 });
    expect((await announceChanges({ send: answer(200), enabled: true })).sent).toBe(2);
  });

  it("the key file holds the key", () => {
    expect(readFileSync(`public/${INDEXNOW_KEY}.txt`, "utf8")).toBe(INDEXNOW_KEY);
  });
});
