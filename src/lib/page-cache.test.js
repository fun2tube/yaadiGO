import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cacheKey, createPageCache } from "../../scripts/page-cache.mjs";

const req = (url, headers = {}, method = "GET") => ({ url, method, headers: { host: "yaadigo.com", ...headers } });

describe("cacheKey", () => {
  it("shares public pages and ignores ad-click tags", () => {
    expect(cacheKey(req("/group-tours?utm_source=ig&fbclid=abc"))).toBe(cacheKey(req("/group-tours")));
    expect(cacheKey(req("/group-tours?month=jan&utm_source=ig"))).not.toBe(cacheKey(req("/group-tours")));
  });
  it("never shares staff, private or non-GET requests", () => {
    expect(cacheKey(req("/", { cookie: "a=1; yaadigo_admin=xyz" }))).toBeNull();
    for (const p of ["/admin", "/admin/leads", "/api/x", "/partner", "/team/x", "/q/tok", "/trip/tok", "/my-trips", "/plan", "/pdf/quotation/1"]) {
      expect(cacheKey(req(p))).toBeNull();
    }
    expect(cacheKey(req("/", {}, "POST"))).toBeNull();
  });
  it("keeps page and navigation data apart", () => {
    expect(cacheKey(req("/", { rsc: "1" }))).not.toBe(cacheKey(req("/")));
  });
});

describe("page cache against a fake Next", () => {
  let upstream, front, port, renders, t;
  beforeAll(async () => {
    renders = 0;
    t = 0;
    upstream = http.createServer((rq, rs) => {
      renders += 1;
      if (rq.url.startsWith("/cookie")) rs.setHeader("set-cookie", "s=1");
      if (rq.url.startsWith("/missing")) { rs.writeHead(404); return rs.end("no"); }
      if (rq.method === "POST") { let b = ""; rq.on("data", (c) => (b += c)); return rq.on("end", () => rs.end(`posted ${b}`)); }
      rs.setHeader("cache-control", "private, no-store");
      rs.end(`page ${rq.url} #${renders}`);
    });
    await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
    const cache = createPageCache({ upstreamPort: upstream.address().port, now: () => t });
    front = http.createServer((a, b) => cache.handle(a, b));
    await new Promise((r) => front.listen(0, "127.0.0.1", r));
    port = front.address().port;
  });
  afterAll(() => { front.close(); upstream.close(); });

  const get = (path, opts = {}) =>
    new Promise((resolve) => {
      const r = http.request({ port, path, method: opts.method ?? "GET", headers: opts.headers ?? {} }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode, body, state: res.headers["x-page-cache"] }));
      });
      r.end(opts.body);
    });

  it("renders once, then serves the stored copy, then refreshes in the background", async () => {
    const a = await get("/");
    const b = await get("/?utm_source=x");
    expect(a.state).toBe("MISS");
    expect(b.state).toBe("HIT");
    expect(b.body).toBe(a.body);
    const before = renders;
    t += 15_000;
    const c = await get("/");
    expect(c.state).toBe("STALE");
    await new Promise((r) => setTimeout(r, 50));
    expect(renders).toBe(before + 1);
    expect((await get("/")).state).toBe("HIT");
  });

  it("renders once for many visitors arriving together", async () => {
    const before = renders;
    const all = await Promise.all(Array.from({ length: 20 }, () => get("/group-tours")));
    expect(new Set(all.map((x) => x.body)).size).toBe(1);
    expect(renders - before).toBe(1);
  });

  it("does not store errors or responses that set cookies, and passes staff and posts through", async () => {
    await get("/missing");
    expect((await get("/missing")).state).toBe("MISS");
    await get("/cookie");
    expect((await get("/cookie")).state).toBe("MISS");
    const staff = await get("/", { headers: { cookie: "yaadigo_admin=1" } });
    expect(staff.state).toBeUndefined();
    const post = await get("/api/x", { method: "POST", body: "hello" });
    expect(post.body).toBe("posted hello");
  });
});
