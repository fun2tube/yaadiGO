"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImageField } from "@/components/cms/media-picker";
import { getImage } from "@/lib/media";
import { SOCIAL_NETWORKS } from "@/lib/site-settings-shared";

const field =
  "h-9 w-full rounded-lg border border-paper-line bg-card px-2.5 text-[13px] text-paper-text focus:border-accent focus:outline-none disabled:opacity-70";
const lbl = "mb-1 block text-[11.5px] font-semibold text-paper-text-faint";

function Section({ title, hint, children }) {
  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4 sm:p-5">
      <h2 className="text-[14.5px] font-bold text-paper-text">{title}</h2>
      {hint && <p className="mt-0.5 text-[12.5px] text-paper-text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Input({ label, value, onChange, ...rest }) {
  return (
    <label className="block">
      <span className={lbl}>{label}</span>
      <input className={field} autoComplete="off" data-lpignore="true" value={value ?? ""} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

/** A write-only key: shows whether one is saved, takes a new one, or clears it. */
function SecretInput({ name, label, s, putSecret, clearSecret }) {
  const saved = s.secretsSet?.[name] && !(s.clearSecrets ?? []).includes(name);
  return (
    <label className="block">
      <span className={lbl}>
        {label} {saved ? <span className="font-semibold text-accent-deep">· saved</span> : (s.clearSecrets ?? []).includes(name) ? "· clears on save" : ""}
      </span>
      <div className="flex gap-2">
        <input
          type="password"
          // "new-password" is the one value Chrome respects: it stops the
          // browser pasting the admin's own login into these key fields.
          autoComplete="new-password"
          data-lpignore="true"
          className={field}
          placeholder={saved ? "Saved. Type to replace it." : ""}
          value={s.secrets?.[name] ?? ""}
          onChange={(e) => putSecret(name, e.target.value)}
        />
        {saved && (
          <button type="button" onClick={() => clearSecret(name)} className="shrink-0 text-[12px] font-semibold text-paper-text-faint hover:text-danger">
            Clear
          </button>
        )}
      </div>
    </label>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-paper-text">
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#0b6b25]" />
      {label}
    </label>
  );
}

const BUSINESS = [
  ["phone", "Phone (shown)", "+91 73737 34778"],
  ["phone2", "Second phone (shown)", "+91 73737 34779"],
  ["whatsapp", "WhatsApp (digits with 91)", "917373734778"],
  ["email", "Email", "info@yaadigo.in"],
  ["corporateEmail", "Corporate email", ""],
  ["street", "Street", ""],
  ["locality", "Area / city", ""],
  ["region", "State", ""],
  ["postalCode", "PIN code", ""],
  ["hours", "Office hours", "Mon to Sat, 10 am to 7 pm"],
  ["cin", "CIN", ""],
  ["gstin", "GSTIN", ""],
];

/** One form, saved together, so a half-saved page can't happen. */
export default function SiteSettingsForm({ initial, trips, canWrite }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const put = (section, key) => (value) => {
    setMsg(null);
    setS((prev) => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  };
  const setRow = (list, i, patch) => {
    setMsg(null);
    setS((prev) => ({ ...prev, [list]: prev[list].map((row, j) => (j === i ? { ...row, ...patch } : row)) }));
  };
  const putSecret = (field, value) => {
    setMsg(null);
    setS((prev) => ({ ...prev, secrets: { ...prev.secrets, [field]: value } }));
  };
  const clearSecret = (field) => {
    setMsg(null);
    setS((prev) => ({ ...prev, clearSecrets: [...new Set([...(prev.clearSecrets ?? []), field])], secrets: { ...prev.secrets, [field]: "" } }));
  };
  const addRow = (list, row) => setS((prev) => ({ ...prev, [list]: [...prev[list], row] }));
  const dropRow = (list, i) => setS((prev) => ({ ...prev, [list]: prev[list].filter((_, j) => j !== i) }));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/site-settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(s) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setS((prev) => ({ ...prev, ...data.settings, secrets: {}, clearSecrets: [] }));
      setMsg({ ok: true, text: "Saved. The site shows it now." });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={!canWrite || busy} className="space-y-4">
        <Section title="Business details" hint="Shown in the footer, on Contact and About, on invoices and in Google's business card.">
          <div className="grid gap-3 sm:grid-cols-2">
            {BUSINESS.map(([key, label, ph]) => (
              <Input key={key} label={label} placeholder={ph} value={s.business[key]} onChange={put("business", key)} />
            ))}
          </div>
        </Section>

        <Section title="Social profiles" hint="Shown in the header and footer, and told to Google as YaadiGo's profiles. Paste the full link.">
          <div className="grid gap-3 sm:grid-cols-2">
            {SOCIAL_NETWORKS.map((n) => (
              <Input key={n.key} label={n.label} placeholder={`https://www.${n.key === "x" ? "x" : n.key}.com/…`} value={s.social[n.key]} onChange={put("social", n.key)} />
            ))}
          </div>
        </Section>

        <Section title="Google, Bing and Meta" hint="Codes from Search Console and Bing Webmaster Tools, and the default line Google shows under the site's name.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Google Search Console code" value={s.seo.googleVerification} onChange={put("seo", "googleVerification")} />
            <Input label="Bing verification code" value={s.seo.bingVerification} onChange={put("seo", "bingVerification")} />
          </div>
          <label className="mt-3 block">
            <span className={lbl}>Default search description ({(s.seo.defaultDescription ?? "").length}/170)</span>
            <textarea rows={2} className={`${field} h-auto py-2`} value={s.seo.defaultDescription ?? ""} onChange={(e) => put("seo", "defaultDescription")(e.target.value)} />
          </label>
        </Section>

        <Section
          title="Payments: Razorpay"
          hint="Booking amounts are paid into YaadiGo's Razorpay account; agents are settled by hand under Partners → Money. Use test keys (rzp_test_…) for one test booking first, then live keys. In Razorpay → Webhooks, add https://yaadigo.com/api/webhooks/razorpay with the same webhook secret and these events: payment_link.paid, payment_link.expired, payment.captured, payment.failed, refund.processed, qr_code.credited and qr_code.closed. QR payments need QR codes switched on in your Razorpay account."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <SecretInput name="razorpayKeyId" label="Key id" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <SecretInput name="razorpayKeySecret" label="Key secret" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <SecretInput name="razorpayWebhookSecret" label="Webhook secret" s={s} putSecret={putSecret} clearSecret={clearSecret} />
          </div>
          <p className="mt-2 text-[12px] text-paper-text-faint">Stored encrypted, never shown again, and only an admin can change them.</p>
        </Section>

        <Section
          title="Tracking: Google, Meta, Clarity"
          hint="Tags load only after a visitor accepts cookies, and not for signed-in staff. With a Tag Manager ID, only Tag Manager loads and every site event goes to it; set up Analytics, Pixel and Clarity inside it. Without one, the three below load directly."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Google Tag Manager ID" placeholder="GTM-…" value={s.seo.gtmId} onChange={put("seo", "gtmId")} />
            <Input label="Google Analytics 4 ID" placeholder="G-…" value={s.seo.ga4Id} onChange={put("seo", "ga4Id")} />
            <Input label="Meta Pixel ID" value={s.seo.metaPixelId} onChange={put("seo", "metaPixelId")} />
            <Input label="Microsoft Clarity project ID" value={s.seo.clarityId} onChange={put("seo", "clarityId")} />
          </div>
          <p className={`${lbl} mt-4`}>Server-side conversions (sent only from the live site)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <SecretInput name="metaCapiToken" label="Meta Conversions API token" s={s} putSecret={putSecret} clearSecret={clearSecret} />
          </div>
          <p className={`${lbl} mt-4`}>Google Ads offline conversions (checked leads and paid bookings from ad clicks)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Google Ads customer ID" placeholder="123-456-7890" value={s.seo.googleAdsCustomerId} onChange={put("seo", "googleAdsCustomerId")} />
            <Input label="Manager account ID (if any)" placeholder="123-456-7890" value={s.seo.googleAdsLoginCustomerId} onChange={put("seo", "googleAdsLoginCustomerId")} />
            <Input label="Conversion action ID: checked lead" value={s.seo.googleAdsLeadActionId} onChange={put("seo", "googleAdsLeadActionId")} />
            <Input label="Conversion action ID: paid booking" value={s.seo.googleAdsPurchaseActionId} onChange={put("seo", "googleAdsPurchaseActionId")} />
            <SecretInput name="googleAdsDeveloperToken" label="Developer token" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <SecretInput name="googleAdsClientId" label="OAuth client ID" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <SecretInput name="googleAdsClientSecret" label="OAuth client secret" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <SecretInput name="googleAdsRefreshToken" label="OAuth refresh token" s={s} putSecret={putSecret} clearSecret={clearSecret} />
            <Input label="Google Ads API version" value={s.seo.googleAdsApiVersion} onChange={put("seo", "googleAdsApiVersion")} />
          </div>
          <p className="mt-2 text-[12px] text-paper-text-faint">Keys are stored encrypted, never shown again, and only an admin can change them.</p>
        </Section>

        <Section title="Reels" hint="Instagram reel or YouTube links. Without a trip they show on the home page; with one, on that trip's page. Nothing loads until a visitor taps play.">
          <div className="space-y-2">
            {s.reels.map((r, i) => (
              <div key={i} className="grid gap-2 rounded-xl bg-paper-dim p-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <input className={field} placeholder="https://www.instagram.com/reel/…" value={r.url} onChange={(e) => setRow("reels", i, { url: e.target.value })} />
                <input className={field} placeholder="Title" value={r.title} onChange={(e) => setRow("reels", i, { title: e.target.value })} />
                <select className={field} value={r.trip} onChange={(e) => setRow("reels", i, { trip: e.target.value })}>
                  <option value="">Home page</option>
                  {trips.map((t) => (
                    <option key={t.slug} value={t.slug}>{t.title}</option>
                  ))}
                </select>
                <button type="button" onClick={() => dropRow("reels", i)} className="text-[12px] font-semibold text-paper-text-faint hover:text-danger">
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => addRow("reels", { url: "", title: "", trip: "" })} className="mt-2 text-[12.5px] font-bold text-accent-deep">
            + Add a reel
          </button>
        </Section>

        <Section title="Live bookings ticker" hint="A line at the top of the site with recent real bookings, like 'Someone from Pune booked Kasol, 2 hours ago'. It only uses confirmed bookings and stays hidden until there are enough of them.">
          <div className="space-y-3">
            <Toggle label="Show the ticker" checked={s.ticker.on} onChange={put("ticker", "on")} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Show only with at least this many bookings" type="number" min={1} value={s.ticker.minBookings} onChange={put("ticker", "minBookings")} />
              <Input label="Count bookings from the last (days)" type="number" min={1} value={s.ticker.windowDays} onChange={put("ticker", "windowDays")} />
            </div>
            <Toggle label="Show travellers' first names (only if your booking terms say so)" checked={s.ticker.showFirstNames} onChange={put("ticker", "showFirstNames")} />
          </div>
        </Section>

        <Section title="Nudges" hint="Small, once per visit, never covering the page on a phone.">
          <div className="space-y-3">
            <Toggle label="Leaving-the-page note (slides up when someone is about to leave)" checked={s.nudges.exit.on} onChange={(on) => setS((p) => ({ ...p, nudges: { ...p.nudges, exit: { ...p.nudges.exit, on } } }))} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Its line" value={s.nudges.exit.line} onChange={(line) => setS((p) => ({ ...p, nudges: { ...p.nudges, exit: { ...p.nudges.exit, line } } }))} />
              <Input label="Offer code to show (optional, from Offers)" value={s.nudges.exit.code} onChange={(code) => setS((p) => ({ ...p, nudges: { ...p.nudges, exit: { ...p.nudges.exit, code } } }))} />
            </div>
            <Toggle label="Seats-left note in the corner (from real seat counts)" checked={s.nudges.seats.on} onChange={(on) => setS((p) => ({ ...p, nudges: { ...p.nudges, seats: { ...p.nudges.seats, on } } }))} />
            <Input label="Only when this many seats or fewer are left" type="number" min={1} value={s.nudges.seats.maxSeats} onChange={(maxSeats) => setS((p) => ({ ...p, nudges: { ...p.nudges, seats: { ...p.nudges.seats, maxSeats } } }))} />
          </div>
        </Section>

        <Section title="Recognised by" hint="Logos YaadiGo actually holds: an Udyam (MSME) certificate, a Ministry of Tourism approval or a signed partner agreement. Each one stays hidden until it has its image and proof and you switch it on.">
          <div className="space-y-3">
            {s.logos.map((l, i) => (
              <div key={i} className="space-y-2 rounded-xl bg-paper-dim p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className={field} placeholder="Name, e.g. Udyam registered (MSME)" value={l.name} onChange={(e) => setRow("logos", i, { name: e.target.value })} />
                  <input className={field} placeholder="Proof, e.g. Udyam certificate number" value={l.proof} onChange={(e) => setRow("logos", i, { proof: e.target.value })} />
                  <input className={field} placeholder="Link to check it (optional, https)" value={l.link} onChange={(e) => setRow("logos", i, { link: e.target.value })} />
                </div>
                <ImageField
                  label="Logo"
                  value={l.image ? { url: l.image, alt: l.name } : null}
                  onChange={(v) => setRow("logos", i, { image: v?.url || (v?.id ? getImage(v.id)?.src : "") || "" })}
                />
                <div className="flex items-center justify-between">
                  <Toggle label="Show on the site" checked={l.on} onChange={(on) => setRow("logos", i, { on })} />
                  <button type="button" onClick={() => dropRow("logos", i)} className="text-[12px] font-semibold text-paper-text-faint hover:text-danger">
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => addRow("logos", { name: "", image: "", proof: "", link: "", on: false })} className="mt-2 text-[12.5px] font-bold text-accent-deep">
            + Add a logo
          </button>
        </Section>
      </fieldset>

      {canWrite ? (
        <div className="sticky bottom-3 mt-4 flex items-center gap-3 rounded-2xl border border-paper-line bg-card/95 p-3 backdrop-blur">
          <button type="submit" disabled={busy} className="tap inline-flex h-9 items-center rounded-full bg-accent px-5 text-[13px] font-semibold text-white disabled:opacity-60">
            {busy ? "Saving…" : "Save settings"}
          </button>
          {msg && <span className={`text-[12.5px] font-semibold ${msg.ok ? "text-accent-deep" : "text-danger"}`}>{msg.text}</span>}
        </div>
      ) : (
        <p className="mt-4 text-[12.5px] text-paper-text-faint">You can read these settings but not change them.</p>
      )}
    </form>
  );
}
