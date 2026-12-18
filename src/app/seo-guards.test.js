import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * SEO guard rails that must hold for every page, present and future.
 *
 * 1. Private surfaces (admin, partner app, quote links, print views, media)
 *    are never indexable. A new page under one of them passes only if its own
 *    file or a layout above it declares `index: false`. That is checked from
 *    the source, so it costs nothing and cannot be fooled by a stubbed import.
 * 2. The sitemap never advertises a private URL.
 * 3. Structured data cannot break out of its <script> tag, whatever staff type.
 */

const APP = dirname(fileURLToPath(import.meta.url));
const PRIVATE_ROOTS = ["admin", "partner", "q", "pdf", "media", "trip", "my-trips", "trek-declaration"];

function pagesUnder(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...pagesUnder(path));
    else if (name === "page.js") found.push(path);
  }
  return found;
}

const NOINDEX = /robots\s*:\s*\{[^}]*index\s*:\s*false/;

function declaresNoindex(page) {
  if (NOINDEX.test(readFileSync(page, "utf8"))) return true;
  // Walk up to src/app, checking each layout on the way.
  for (let dir = dirname(page); dir.startsWith(APP) && dir !== APP; dir = dirname(dir)) {
    const layout = join(dir, "layout.js");
    if (existsSync(layout) && NOINDEX.test(readFileSync(layout, "utf8"))) return true;
  }
  return false;
}

describe("private pages", () => {
  const pages = PRIVATE_ROOTS.flatMap((root) => pagesUnder(join(APP, root)));

  it("finds the pages it guards", () => {
    expect(pages.length).toBeGreaterThan(30);
  });

  it.each(pages.map((p) => [relative(APP, p), p]))("%s is noindex", (_name, page) => {
    expect(declaresNoindex(page)).toBe(true);
  });
});

vi.mock("@/lib/cms/catalogue", () => ({
  getTrips: async () => [{ slug: "spiti-winter" }],
  getDestinations: async () => [{ slug: "kashmir" }],
}));
vi.mock("@/lib/posts", () => ({ posts: [{ slug: "first-trip", date: "2026-12-01" }] }));

describe("sitemap", () => {
  it("lists public pages only", async () => {
    const { default: sitemap } = await import("./sitemap.js");
    const urls = (await sitemap()).map((e) => new URL(e.url).pathname);
    expect(urls).toContain("/group-tours/spiti-winter");
    for (const url of urls) {
      expect(PRIVATE_ROOTS.some((root) => url === `/${root}` || url.startsWith(`/${root}/`))).toBe(false);
    }
  });

  it("has no duplicate URLs", async () => {
    const { default: sitemap } = await import("./sitemap.js");
    const urls = (await sitemap()).map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

describe("structured data", () => {
  it("cannot close its script tag", async () => {
    const { serialiseJsonLd } = await import("@/components/json-ld");
    const out = serialiseJsonLd({ name: "Spiti </script><img src=x onerror=alert(1)> & more\u2028" });
    expect(out).not.toMatch(/[<>&\u2028]/);
    expect(JSON.parse(out).name).toBe("Spiti </script><img src=x onerror=alert(1)> & more\u2028");
  });
});

describe("every public page has its own share card", () => {
  // Next.js does not merge `openGraph` from the root layout field by field: a
  // page without its own is shared with the HOME page's title and URL.
  const ROOT_HOME = join(APP, "page.js");
  const declaresNoindex = (path) => {
    for (let dir = dirname(path); dir.startsWith(APP); dir = dirname(dir)) {
      for (const file of ["page.js", "layout.js"]) {
        const p = join(dir, file);
        if ((p === path || file === "layout.js") && existsSync(p) && NOINDEX.test(readFileSync(p, "utf8"))) return true;
      }
      if (dir === APP) break;
    }
    return false;
  };

  it("declares openGraph (or builds it in generateMetadata) on every indexable page", () => {
    const missing = pagesUnder(APP)
      .filter((p) => p !== ROOT_HOME)
      .filter((p) => !PRIVATE_ROOTS.includes(relative(APP, p).split(/[\\/]/)[0]))
      .filter((p) => !declaresNoindex(p))
      .filter((p) => {
        const src = readFileSync(p, "utf8");
        if (/permanentRedirect\(|redirect\(/.test(src) && !/export (const metadata|async function generateMetadata)/.test(src)) return false;
        return !/withShareCard\(|openGraph\s*:/.test(src);
      })
      .map((p) => relative(APP, p));
    expect(missing).toEqual([]);
  });
});

