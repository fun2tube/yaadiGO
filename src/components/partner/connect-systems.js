"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

async function send(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "That didn't go through. Try again.");
  return data;
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "never");

/**
 * Profile: ask for a TechYaadi website and CRM, and connect any CRM with an
 * API key (it reads) and a webhook (YaadiGo tells it as things happen).
 */
export default function ConnectSystems({ interestedAt, approved, keys, webhook, webhooksOn }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [shown, setShown] = useState(null); // { label, value } seen once
  const [url, setUrl] = useState(webhook?.url ?? "");

  async function act(key, path, method, body, reveal) {
    setBusy(key);
    setError(null);
    try {
      const data = await send(path, method, body);
      if (reveal) {
        const value = reveal(data);
        if (value) setShown(value);
      }
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const copy = (text) => navigator.clipboard?.writeText(text).catch(() => {});

  return (
    <section className="mt-3 rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-graphite-faint">Your website and CRM</p>
      <p className="mt-1.5 text-[14px] leading-relaxed">
        TechYaadi builds your own trip website and a CRM where your YaadiGo bookings, leads and payouts show up by themselves.
      </p>
      <button
        type="button"
        disabled={busy === "interest"}
        onClick={() => act("interest", "/api/partner/techyaadi", "PATCH", { interested: !interestedAt })}
        className={`tap mt-3 h-10 w-full rounded-2xl text-[14px] font-semibold ${interestedAt ? "bg-white ring-1 ring-haze" : "bg-lime text-night"}`}
      >
        {interestedAt ? `Asked on ${day(interestedAt)} · tap to undo` : "I'm interested, call me"}
      </button>

      {approved ? (
        <div className="mt-5 border-t border-haze pt-4">
          <p className="text-[13px] font-semibold">Connect a CRM</p>
          <p className="mt-0.5 text-[12.5px] text-graphite-mute">For TechYaadi or your own developer. Keys and secrets show once, so copy them straight away.</p>

          {shown ? (
            <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-lime">
              <p className="text-[12px] text-graphite-mute">{shown.label}</p>
              <p className="mt-1 break-all font-mono text-[12.5px]">{shown.value}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => copy(shown.value)} className="tap h-8 rounded-xl bg-lime px-3 text-[12.5px] font-semibold text-night">
                  Copy
                </button>
                <button type="button" onClick={() => setShown(null)} className="tap h-8 rounded-xl px-3 text-[12.5px] ring-1 ring-haze">
                  I&apos;ve saved it
                </button>
              </div>
            </div>
          ) : null}

          <ul className="mt-3 space-y-1.5">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate">
                  {k.label} · <span className="font-mono">{k.prefix}…</span>
                  <span className="text-graphite-mute"> · used {day(k.lastUsedAt)}</span>
                </span>
                <button
                  type="button"
                  disabled={busy === k.id}
                  onClick={() => act(k.id, `/api/partner/api-keys/${k.id}`, "DELETE")}
                  className="tap shrink-0 text-[12.5px] font-semibold text-flare"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy === "key"}
            onClick={() => act("key", "/api/partner/api-keys", "POST", { label: "TechYaadi CRM" }, (d) => ({ label: "Your API key", value: d.key }))}
            className="tap mt-2 h-9 rounded-xl px-3 text-[13px] font-semibold ring-1 ring-haze"
          >
            New API key
          </button>

          <div className="mt-4">
            <label htmlFor="hook" className="text-[12.5px] text-graphite-mute">
              Webhook address (we post each booking, payout and lead here)
            </label>
            <input
              id="hook"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://crm.example.com/yaadigo"
              className="mt-1 h-10 w-full rounded-xl bg-white px-3 text-[13.5px] ring-1 ring-haze"
            />
            {webhook ? (
              <p className="mt-1 text-[12px] text-graphite-mute">
                Last delivered {day(webhook.lastDeliveredAt)}
                {webhook.lastError ? ` · last problem: ${webhook.lastError}` : ""}
              </p>
            ) : null}
            {!webhooksOn ? <p className="mt-1 text-[12px] text-graphite-mute">Webhooks switch on soon. API keys already work.</p> : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!webhooksOn || busy === "hook" || !url.trim()}
                onClick={() => act("hook", "/api/partner/webhook", "PUT", { url }, (d) => d.secret && { label: "Your signing secret", value: d.secret })}
                className="tap h-9 rounded-xl bg-lime px-3 text-[13px] font-semibold text-night disabled:opacity-50"
              >
                {webhook ? "Save address" : "Connect"}
              </button>
              {webhook ? (
                <>
                  <button
                    type="button"
                    disabled={busy === "rotate"}
                    onClick={() => act("rotate", "/api/partner/webhook", "PUT", { url, rotate: true }, (d) => d.secret && { label: "Your new signing secret", value: d.secret })}
                    className="tap h-9 rounded-xl px-3 text-[13px] ring-1 ring-haze"
                  >
                    New secret
                  </button>
                  <button
                    type="button"
                    disabled={busy === "unhook"}
                    onClick={() => act("unhook", "/api/partner/webhook", "DELETE")}
                    className="tap h-9 rounded-xl px-3 text-[13px] font-semibold text-flare"
                  >
                    Disconnect
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-[12.5px] text-flare">{error}</p> : null}
    </section>
  );
}
