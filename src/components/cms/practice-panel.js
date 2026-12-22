"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Try the CRM as a salesperson, without touching real customers. */
export default function PracticePanel({ active }) {
  const [login, setLogin] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const router = useRouter();

  async function run(method) {
    setBusy(true);
    setMessage(null);
    setLogin(null);
    try {
      const response = await fetch("/api/admin/team/practice", { method });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setMessage(data.message ?? "That didn't work. Try again.");
      else if (method === "POST") setLogin(data);
      else setMessage(data.kept ? "Practice account is off. Some practice leads are in use and were kept." : "Practice account is off and its leads are gone.");
      router.refresh();
    } catch {
      setMessage("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-4 rounded-2xl border border-paper-line bg-card px-4 py-3.5">
      <h2 className="text-[13.5px] font-bold text-paper-text">Practice salesperson</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-paper-text-muted">
        A test login with three made-up leads. Real enquiries never go to it.
      </p>
      {login && (
        <div className="mt-3 rounded-xl bg-accent-soft px-3.5 py-3 text-[13px] text-paper-text" role="status">
          <p>Email: <strong className="select-all break-all">{login.email}</strong></p>
          <p className="mt-1">Password: <strong className="select-all break-all">{login.password}</strong></p>
          <p className="mt-1.5 text-[12px] text-paper-text-muted">
            Copy the password now; it isn&apos;t shown again. Sign in from a private window to stay signed in here.
          </p>
        </div>
      )}
      {message && <p className="mt-2 text-[12.5px] text-paper-text" role="status">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => run("POST")} className="h-9 rounded-lg bg-accent px-3.5 text-[12.5px] font-semibold text-white disabled:opacity-40">
          {active ? "Reset leads and password" : "Create practice login"}
        </button>
        {active && (
          <button type="button" disabled={busy} onClick={() => run("DELETE")} className="h-9 rounded-lg border border-paper-line-strong px-3.5 text-[12.5px] font-semibold text-paper-text-muted disabled:opacity-40">
            Turn off
          </button>
        )}
      </div>
    </section>
  );
}
