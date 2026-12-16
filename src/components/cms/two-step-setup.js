"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const field =
  "w-full rounded-xl border border-paper-line-strong bg-card px-4 py-3 text-[15px] text-paper-text outline-none focus:border-accent";
const primary = "rounded-xl bg-accent px-5 py-3 text-[14.5px] font-bold text-white disabled:opacity-50";

async function call(method, body) {
  const response = await fetch("/api/admin/mfa", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const data = await response?.json().catch(() => ({}));
  return response?.ok ? { data } : { error: data?.message ?? "Couldn't reach the server." };
}

export default function TwoStepSetup({ enabled, recoveryLeft, required }) {
  const router = useRouter();
  const [setup, setSetup] = useState(null); // { secret, uri }
  const [codes, setCodes] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(method, body, then) {
    setBusy(true);
    setError(null);
    const result = await call(method, body);
    setBusy(false);
    if (result.error) return setError(result.error);
    then(result.data);
  }

  if (codes) {
    return (
      <section className="mt-6 rounded-2xl border border-good/40 bg-good/10 p-4">
        <p className="text-[14px] font-bold text-paper-text">Two-step sign-in is on.</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-paper-text-muted">
          Save these recovery codes somewhere safe. Each one works once if you lose your phone. They won’t be shown again.
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-[15px] text-paper-text">
          {codes.map((c) => (
            <li key={c} className="rounded-lg bg-card px-3 py-2 text-center">{c}</li>
          ))}
        </ul>
        <button type="button" className={`${primary} mt-4 w-full`} onClick={() => { router.push("/admin"); router.refresh(); }}>
          I’ve saved them
        </button>
      </section>
    );
  }

  if (enabled) {
    return (
      <section className="mt-6 rounded-2xl border border-paper-line bg-card p-4">
        <p className="text-[14px] font-bold text-paper-text">On for your account.</p>
        <p className="mt-1 text-[13px] text-paper-text-muted">
          {recoveryLeft} recovery code{recoveryLeft === 1 ? "" : "s"} left.
        </p>
        {!required && (
          <form
            className="mt-4 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run("DELETE", { code }, () => router.refresh());
            }}
          >
            <label className="text-[12.5px] font-semibold text-paper-text-muted" htmlFor="off-code">
              To turn it off, enter a current code
            </label>
            <input id="off-code" value={code} onChange={(e) => setCode(e.target.value)} className={field} autoComplete="one-time-code" />
            <button type="submit" disabled={busy || code.trim().length < 6} className="rounded-xl border border-danger/50 px-5 py-3 text-[14px] font-bold text-danger disabled:opacity-50">
              Turn off
            </button>
          </form>
        )}
        {error && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-danger">{error}</p>}
      </section>
    );
  }

  if (!setup) {
    return (
      <section className="mt-6">
        <button type="button" disabled={busy} className={`${primary} w-full`} onClick={() => run("POST", { action: "start" }, setSetup)}>
          Set it up
        </button>
        {error && <p role="alert" className="mt-2 text-[12.5px] font-semibold text-danger">{error}</p>}
      </section>
    );
  }

  return (
    <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-paper-line bg-card p-4">
      <p className="text-[13.5px] leading-relaxed text-paper-text">
        1. Open an authenticator app (Google Authenticator, Microsoft Authenticator or 1Password).
      </p>
      <a href={setup.uri} className="rounded-xl border border-accent px-4 py-2.5 text-center text-[14px] font-bold text-accent-deep">
        Add to the app on this phone
      </a>
      <p className="text-[13px] text-paper-text-muted">Or type this key into the app:</p>
      <p className="select-all rounded-lg bg-paper px-3 py-2 text-center font-mono text-[15px] tracking-wider text-paper-text">{setup.secret}</p>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run("POST", { action: "confirm", code }, (data) => setCodes(data.recoveryCodes));
        }}
      >
        <label className="text-[13.5px] text-paper-text" htmlFor="setup-code">2. Enter the 6-digit code it shows</label>
        <input id="setup-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} className={`${field} text-center font-mono tracking-[0.3em]`} />
        <button type="submit" disabled={busy || code.trim().length < 6} className={primary}>Turn on</button>
      </form>
      {error && <p role="alert" className="text-[12.5px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
