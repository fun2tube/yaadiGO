import { getDb } from "@/db";
import { visitJourney } from "@/db/analytics";
import { eventLabel } from "@/lib/analytics/funnel";

const CHANNEL = { organic: "Google or Bing search", ai: "AI search", social: "Social", paid: "Paid ad", email: "Email", referral: "Another site", direct: "Typed or bookmarked" };
const CLICK = { gclid: "Google Ads", gbraid: "Google Ads (app)", wbraid: "Google Ads (web-to-app)", fbclid: "Meta ad", msclkid: "Bing Ads", ttclid: "TikTok ad", li_fat_id: "LinkedIn ad" };

const ist = (at) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const secs = (ms) => (ms ? (ms < 60000 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60000)} min`) : "");

/**
 * Where this lead came from and what they looked at first, from the site's
 * own anonymous visit log. Nothing here is sent anywhere.
 */
export default async function LeadJourney({ visitId }) {
  const db = getDb();
  if (!db || !visitId) return null;
  const journey = await visitJourney(db, visitId).catch(() => null);
  if (!journey) return null;
  const { visit, pages, events } = journey;
  const clicks = Object.keys(visit.clickIds ?? {}).map((k) => CLICK[k] ?? k);
  const facts = [
    ["Came from", `${CHANNEL[visit.channel] ?? visit.channel}${visit.source && visit.source !== visit.channel ? ` · ${visit.source}` : ""}`],
    visit.utmCampaign ? ["Campaign", [visit.utmCampaign, visit.utmContent, visit.utmTerm].filter(Boolean).join(" · ")] : null,
    clicks.length ? ["Ad click", clicks.join(", ")] : null,
    ["Landed on", visit.landingPath],
    ["Device", [visit.device, visit.os, visit.browser].filter(Boolean).join(" · ")],
    ["First seen", ist(visit.startedAt)],
  ].filter(Boolean);
  const steps = [
    ...pages.map((p) => ({ at: p.at, text: p.path, note: secs(p.durationMs) })),
    ...events.map((e) => ({ at: e.at, text: eventLabel(e.name), note: "", event: true })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));

  return (
    <section className="rounded-2xl border border-paper-line bg-white p-4">
      <h2 className="text-[13px] font-bold text-paper-text">How they found us</h2>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-[12.5px] sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="shrink-0 text-paper-text-faint">{k}</dt>
            <dd className="min-w-0 truncate font-medium text-paper-text">{v}</dd>
          </div>
        ))}
      </dl>
      {steps.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[12px] font-semibold text-accent-deep">What they looked at ({steps.length})</summary>
          <ol className="mt-2 space-y-1 font-mono text-[11.5px] text-paper-text-muted">
            {steps.map((step, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-24 shrink-0 text-paper-text-faint">{ist(step.at)}</span>
                <span className={`min-w-0 truncate ${step.event ? "font-semibold text-paper-text" : ""}`}>{step.text}</span>
                {step.note && <span className="text-paper-text-faint">{step.note}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
