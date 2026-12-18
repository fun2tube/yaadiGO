import { getTrips } from "@/lib/cms/catalogue";
import { SITE_URL, SITE_NAME, ORG_LEGAL_NAME } from "@/lib/site";

// Same cadence as /llms.txt: what the website lists, at most an hour old.
export const revalidate = 3600;

/**
 * /llms-full.txt: every group trip in full, as plain text, for assistants.
 *
 * /llms.txt is the map (one line per trip). This is the detail an assistant
 * needs to answer "how much is the Kedarkantha trek, when does it leave and
 * what's included" without guessing: open dates and prices, pickup, the day
 * plan, inclusions and exclusions, and the trip's own FAQ.
 *
 * Built from the same catalogue the pages render, so it never says anything
 * the trip page does not. Customised trips stay in /llms.txt only: they have
 * no fixed dates or price, and there are too many to be useful in full here.
 */

const rupees = (n) => `INR ${Number(n).toLocaleString("en-IN")}`;
const iso = (d) => String(d ?? "").slice(0, 10);
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function tripSection(t) {
  const out = [];
  const url = `${SITE_URL}/group-tours/${t.slug}`;
  out.push(`## ${t.title}`, "");
  out.push(`- Page: ${url}`);
  if (t.destination) out.push(`- Where: ${t.destination}`);
  out.push(`- Duration: ${t.duration}`);
  if (t.price) out.push(`- Price: from ${rupees(t.price)} per person`);
  for (const s of t.sharing ?? []) {
    if (s.delta) out.push(`  - ${s.label ?? s.id}: ${rupees(t.price + s.delta)} per person${s.detail ? ` (${clean(s.detail)})` : ""}`);
  }
  if (t.advanceAmount) out.push(`- Advance to book: ${rupees(t.advanceAmount)} per person`);
  const open = (t.departures ?? []).filter((d) => d.bookable ?? d.seatsLeft > 0).slice(0, 6);
  if (open.length) {
    out.push(`- Open departures: ${open.map((d) => `${iso(d.start)} (${rupees(d.price)})`).join(", ")}`);
  } else {
    out.push(`- Next departure: ${t.nextDeparture}`);
  }
  for (const p of t.pickups ?? []) {
    out.push(`- Pickup: ${p.city ?? p.label ?? p.id}${p.detail ? `, ${clean(p.detail)}` : ""}${p.delta ? ` (${p.delta > 0 ? "+" : "-"}${rupees(Math.abs(p.delta))})` : ""}`);
  }
  if (t.groupSize) out.push(`- Group size: ${t.groupSize}`);
  if (t.ageGroup) out.push(`- Age group: ${t.ageGroup}`);
  out.push("", clean(t.heroNote), "");

  if (t.highlights?.length) {
    out.push("### Highlights", "", ...t.highlights.map((h) => `- ${clean(h)}`), "");
  }
  if (t.itinerary?.length) {
    out.push("### Day by day", "");
    for (const d of t.itinerary) out.push(`- Day ${d.day}: ${clean(d.title)}${d.detail ? `. ${clean(d.detail)}` : ""}`);
    out.push("");
  }
  if (t.inclusions?.length) out.push("### Included", "", ...t.inclusions.map((x) => `- ${clean(x)}`), "");
  if (t.exclusions?.length) out.push("### Not included", "", ...t.exclusions.map((x) => `- ${clean(x)}`), "");
  if (t.knowBefore?.length) out.push("### Know before you go", "", ...t.knowBefore.map((x) => `- ${clean(x)}`), "");
  if (t.faq?.length) {
    out.push("### Questions", "");
    for (const f of t.faq) out.push(`Q: ${clean(f.q)}`, `A: ${clean(f.a)}`, "");
  }
  return out;
}

export async function GET() {
  const trips = await getTrips();
  const lines = [
    `# ${SITE_NAME}: group trips in full`,
    "",
    `> Every fixed-departure group trip ${ORG_LEGAL_NAME} lists on ${SITE_URL}, with its open dates, prices per person in INR, pickup, day plan, inclusions and FAQ. Generated from the live catalogue; the trip page is the source to cite. Summary map: ${SITE_URL}/llms.txt`,
    "",
  ];
  for (const t of trips) lines.push(...tripSection(t));
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
