import path from "node:path";
import { fileURLToPath } from "node:url";
import { OLD_PAGES } from "./src/lib/site/old-pages.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  turbopack: {
    // Pin the project root. Without this, Turbopack walks up looking for a
    // lockfile and can land on a stray package-lock.json in the home
    // directory, pulling everything above this folder into the build.
    root: __dirname,
  },
  // Prerendering reads the catalogue, navigation and overrides from Postgres.
  // With the database in ap-southeast-2 each query is 0.8–4 s from here, and
  // seven build workers × a pool of ten opened ~70 connections at once on the
  // Supabase pooler: pages queued past the 60 s limit and the build failed
  // (2026-10-11, review 2026-10-11-full-check). Fewer workers, more time.
  // Revisit once the database moves to Mumbai (backlog #35).
  staticPageGenerationTimeout: 180,
  // Next 16 only serves qualities listed here. Trip photos ask for 78
  // (components/img.js); without it every one logged a warning and was served
  // at 75 (review 2026-10-14-full-function-test, F20).
  images: {
    qualities: [75, 78],
    // Holidays Planners' trip photos live on the travel backend's uploads.
    remotePatterns: [{ protocol: "https", hostname: "be.yaadigo.com", pathname: "/uploads/**" }],
  },
  // Addresses of the earlier Wix site that Google and old links still use.
  // Its trip pages (/tour-package/…) are matched in app/tour-package/[slug].
  async redirects() {
    return Object.entries(OLD_PAGES).map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  // Static files cache in the visitor's browser. Font names carry a version
  // (-v5), so they never change in place. Photos and brand marks can be
  // replaced under the same name, so they keep a month and refresh quietly.
  async headers() {
    return [
      // Basic hardening on every response. No Content-Security-Policy yet:
      // GTM, GA4, Pixel, Clarity and Razorpay load scripts from many hosts,
      // and a wrong policy silently breaks tracking or checkout.
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Location is used by staff check-in on this site only.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(self \"https://api.razorpay.com\")" },
        ],
      },
      // The staff assistant takes spoken notes, so the admin alone may ask for
      // the microphone. A later match replaces the header above.
      {
        source: "/admin/:path*",
        headers: [
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self), payment=(self \"https://api.razorpay.com\")" },
        ],
      },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/media/:path+", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }] },
    ];
  },
  experimental: {
    cpus: 2,
    staticGenerationMaxConcurrency: 2,
  },
  // The PDF endpoints launch Chromium from @sparticuz/chromium, which reads
  // its compressed binary from bin/ at runtime — a path the tracer cannot
  // see, so on Vercel the function would ship without a browser. Only these
  // three routes carry it (~70MB); nothing else pays for it.
  // See docs/design/pdf-downloads.md.
  outputFileTracingIncludes: {
    "/api/plan/pdf": ["./node_modules/@sparticuz/chromium/bin/**/*"],
    "/api/q/*/pdf": ["./node_modules/@sparticuz/chromium/bin/**/*"],
    "/api/admin/quotations/*/pdf": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
};

export default nextConfig;
