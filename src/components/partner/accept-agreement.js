"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, Field, inputClass } from "@/components/pulse/ui";

/** Typing your name is the signature-free acceptance the agreement records. */
export default function AcceptAgreement({ assignmentId, defaultName }) {
  const [name, setName] = useState(defaultName ?? "");
  const [agreed, setAgreed] = useState(false);
  const { run, error, pending } = useAction();

  function submit(event) {
    event.preventDefault();
    run(`/api/partner/assignments/${assignmentId}/accept`, { body: { name } });
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4 border-t border-haze pt-5">
      <Field label="Your full name" htmlFor="accept-name" hint="Recorded with the date as your acceptance.">
        <input
          id="accept-name"
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
          minLength={2}
        />
      </Field>
      <label className="flex cursor-pointer items-start gap-3 text-[14px] leading-snug">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-[var(--color-iris)]"
        />
        I have read these terms and accept them for my company.
      </label>
      {error ? <p className="text-[13px] font-medium text-flare">{error}</p> : null}
      <button type="submit" disabled={!agreed || name.trim().length < 2 || pending} className={buttonClass("primary", "md", "w-full")}>
        {pending ? "Saving…" : "Accept and go live"}
      </button>
    </form>
  );
}
