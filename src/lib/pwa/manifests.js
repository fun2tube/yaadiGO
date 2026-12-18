// Web app manifests. Three installable apps share one service worker:
// the traveller site, the partner app for agents, and the staff admin.
// Each has its own id and scope, so a phone can hold them as separate icons.

const ICONS = [
  { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  // Android crops home-screen icons to a circle or squircle; these keep the
  // logo inside the safe zone on a sand background.
  { src: "/brand/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

const SAND = "#f7f5ef";
const GREEN = "#06290f";

export function siteManifest({ name, shortName }) {
  return {
    id: "/",
    name,
    short_name: shortName,
    description: "Fixed-departure group tours, customized private trips, and a corporate travel desk.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: SAND,
    theme_color: SAND,
    lang: "en-IN",
    categories: ["travel", "lifestyle"],
    icons: ICONS,
    shortcuts: [
      { name: "Group trips", url: "/group-tours", icons: [ICONS[0]] },
      { name: "My trips", url: "/my-trips", icons: [ICONS[0]] },
      { name: "Plan a trip", url: "/plan", icons: [ICONS[0]] },
    ],
  };
}

export function partnerManifest() {
  return {
    id: "/partner",
    name: "YaadiGo Partner",
    short_name: "YG Partner",
    description: "Your YaadiGo trips, seats, bookings, leads and payouts.",
    start_url: "/partner",
    scope: "/partner",
    display: "standalone",
    background_color: SAND,
    theme_color: GREEN,
    lang: "en-IN",
    icons: ICONS,
    shortcuts: [
      { name: "Leads", url: "/partner/leads", icons: [ICONS[0]] },
      { name: "Money", url: "/partner/money", icons: [ICONS[0]] },
    ],
  };
}

export function adminManifest() {
  return {
    id: "/admin",
    name: "YaadiGo Admin",
    short_name: "YG Admin",
    description: "YaadiGo staff app: leads, bookings, trips and alerts.",
    start_url: "/admin",
    scope: "/admin",
    display: "standalone",
    background_color: SAND,
    theme_color: SAND,
    lang: "en-IN",
    icons: ICONS,
    shortcuts: [
      { name: "Leads", url: "/admin/leads", icons: [ICONS[0]] },
      { name: "Bookings", url: "/admin/bookings", icons: [ICONS[0]] },
    ],
  };
}

export function manifestResponse(body) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  });
}
