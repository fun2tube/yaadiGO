"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, Field, inputClass } from "@/components/pulse/ui";
import { checkGstin } from "@/lib/partners/agents-shared";

const EMPTY = {
  businessName: "",
  contactName: "",
  email: "",
  phone: "",
  city: "",
  regions: "",
  yearsInBusiness: "",
  website: "",
  about: "",
  gstin: "",
  gstBelowThreshold: false,
  password: "",
};

const STAGES = [{ title: "Your business" }, { title: "You" }];

/**
 * Two short stages instead of one long form, so it fits a phone screen
 * without endless scrolling. The server checks everything again.
 */
export default function JoinForm() {
  const [form, setForm] = useState(EMPTY);
  const [stage, setStage] = useState(0);
  const router = useRouter();
  const { run, error, setError, pending } = useAction();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function next(event) {
    event.preventDefault();
    if (form.businessName.trim().length < 2) {
      setError("What is your company called?");
      return;
    }
    // Checked here too, so a typo is caught on the step where it was typed.
    if (form.gstin.trim()) {
      const { problem } = checkGstin(form.gstin);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setError(null);
    setStage(1);
  }

  function submit(event) {
    event.preventDefault();
    const years = form.yearsInBusiness.trim();
    run("/api/partner/apply", {
      body: {
        ...form,
        regions: form.regions
          .split(",")
          .map((r) => r.trim())
          .filter(Boolean),
        yearsInBusiness: years === "" ? null : Number(years),
      },
      then: () => router.replace("/partner/papers"),
    });
  }

  return (
    <form onSubmit={stage === 0 ? next : submit} className="space-y-4" noValidate>
      <div className="flex items-center gap-2" aria-label={`Step ${stage + 1} of ${STAGES.length}`}>
        {STAGES.map((s, i) => (
          <span key={s.title} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= stage ? "bg-iris" : "bg-haze-strong"}`} />
        ))}
      </div>
      <h2 className="font-grotesk text-[24px] font-extrabold">{STAGES[stage].title}</h2>

      {stage === 0 ? (
        <div key="business" className="rise-in space-y-4">
          <Field label="Company name" htmlFor="j-business">
            <input id="j-business" value={form.businessName} onChange={set("businessName")} className={inputClass} autoComplete="organization" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City" htmlFor="j-city">
              <input id="j-city" value={form.city} onChange={set("city")} className={inputClass} autoComplete="address-level2" />
            </Field>
            <Field label="Years running" htmlFor="j-years">
              <input id="j-years" value={form.yearsInBusiness} onChange={set("yearsInBusiness")} className={inputClass} inputMode="numeric" pattern="[0-9]*" />
            </Field>
          </div>
          <Field label="Regions you run trips in" htmlFor="j-regions" hint="Separate with commas, like Uttarakhand, Himachal">
            <input id="j-regions" value={form.regions} onChange={set("regions")} className={inputClass} />
          </Field>
          <Field label="Website or Instagram" htmlFor="j-web">
            <input id="j-web" value={form.website} onChange={set("website")} className={inputClass} inputMode="url" />
          </Field>
          <Field label="GSTIN" htmlFor="j-gstin" hint="Optional now. We need it, or the box below, before your first payout">
            <input
              id="j-gstin"
              value={form.gstin}
              onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase(), gstBelowThreshold: false }))}
              className={`${inputClass} font-mono tracking-wide`}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={20}
              placeholder="05ABCDE1234F1Z6"
            />
          </Field>
          {!form.gstin.trim() && (
            <label className="tap flex items-start gap-3 rounded-2xl bg-mist-card p-3.5 text-[13.5px] leading-snug ring-1 ring-haze">
              <input
                type="checkbox"
                checked={form.gstBelowThreshold}
                onChange={(e) => setForm((f) => ({ ...f, gstBelowThreshold: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-iris"
              />
              <span>We aren&apos;t GST registered. Our turnover is under the threshold.</span>
            </label>
          )}
          <Field label="Tell us about your trips" htmlFor="j-about" hint="Group size, the trips you're known for, anything we should know">
            <textarea id="j-about" value={form.about} onChange={set("about")} rows={3} className={`${inputClass} h-auto py-3`} maxLength={1500} />
          </Field>
        </div>
      ) : (
        <div key="you" className="rise-in space-y-4">
          <Field label="Your name" htmlFor="j-name">
            <input id="j-name" value={form.contactName} onChange={set("contactName")} className={inputClass} autoComplete="name" required />
          </Field>
          <Field label="Mobile" htmlFor="j-phone">
            <input id="j-phone" value={form.phone} onChange={set("phone")} className={inputClass} type="tel" inputMode="tel" autoComplete="tel" required />
          </Field>
          <Field label="Email" htmlFor="j-email">
            <input id="j-email" value={form.email} onChange={set("email")} className={inputClass} type="email" inputMode="email" autoComplete="email" required />
          </Field>
          <Field label="Password" htmlFor="j-password" hint="At least 10 characters, with a letter and a number">
            <input id="j-password" value={form.password} onChange={set("password")} className={inputClass} type="password" autoComplete="new-password" required />
          </Field>
        </div>
      )}

      {error ? (
        <p role="alert" className="rounded-2xl bg-flare-soft px-4 py-3 text-[13.5px] font-medium text-flare">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2.5 pt-1">
        {stage === 1 ? (
          <button type="button" onClick={() => setStage(0)} className={buttonClass("quiet", "md")}>
            Back
          </button>
        ) : null}
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "flex-1")}>
          {stage === 0 ? "Next" : pending ? "Sending…" : "Send application"}
        </button>
      </div>

      <p className="pt-2 text-center text-[14px] text-graphite-mute">
        Already a partner?{" "}
        <Link href="/partner/login" className="font-semibold text-iris">
          Sign in
        </Link>
      </p>
    </form>
  );
}
