"use client";

import { startTransition, useActionState, useState } from "react";
import { signDeclaration } from "@/app/actions/declaration";
import { CONDITIONS, CONFIRMATIONS } from "@/lib/declarations/shared";

const input =
  "mt-1 w-full rounded-xl border border-paper-line bg-white px-3 py-2.5 text-[15px] text-paper-text outline-none focus:border-[#00390a]";
const label = "block text-[13.5px] font-semibold text-paper-text";

function Error({ id, errors }) {
  if (!errors?.[id]) return null;
  return (
    <p id={`${id}-error`} className="mt-1 text-[12.5px] font-semibold text-[#b42318]">
      {errors[id]}
    </p>
  );
}

function Field({ id, title, errors, ...props }) {
  return (
    <div>
      <label htmlFor={id} className={label}>
        {title}
      </label>
      <input
        id={id}
        name={id}
        className={input}
        aria-invalid={errors?.[id] ? "true" : undefined}
        aria-describedby={errors?.[id] ? `${id}-error` : undefined}
        {...props}
      />
      <Error id={id} errors={errors} />
    </div>
  );
}

export default function DeclarationForm({ trip, prefill = {} }) {
  const [state, action, pending] = useActionState(signDeclaration, null);
  const [age, setAge] = useState("");
  const errors = state?.errors;
  const values = state?.values ?? {};
  const val = (k, fallback = "") => values[k] ?? fallback;

  if (state?.ok) {
    return (
      <div className="rounded-3xl border border-paper-line bg-white p-6 text-center" role="status">
        <h2 className="font-display text-[24px] font-extrabold text-[#00390a]">Declaration signed</h2>
        {state.ref ? (
          <p className="mt-2 text-[15px] text-paper-text">
            Thank you{state.name ? `, ${state.name}` : ""}. Your reference is <strong>{state.ref}</strong>. Your trek leader will
            see it before the {state.departureDate} departure.
          </p>
        ) : (
          <p className="mt-2 text-[15px] text-paper-text">Thank you.</p>
        )}
      </div>
    );
  }

  const minor = Number(age) > 0 && Number(age) < 18;

  return (
    <form
      // React clears the form's fields once a server action returns, so a
      // traveller who missed one answer lost them all (seen in the browser,
      // Dec 18, 2026). Each failed attempt remounts the form, keyed by the
      // attempt, with the answers the server handed back as its defaults.
      key={state?.attempt ?? "first"}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="flex flex-col gap-8"
      noValidate
    >
      <input type="hidden" name="trip" value={trip.slug} />
      {/* Hidden from people; bots fill it. */}
      <div aria-hidden="true" className="hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {errors?.form && (
        <p role="alert" className="rounded-xl bg-[#fde8e7] px-4 py-3 text-[14px] font-semibold text-[#b42318]">
          {errors.form}
        </p>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-display text-[19px] font-extrabold text-[#00390a]">About you</legend>
        <Field id="name" title="Full name (as on your ID)" errors={errors} autoComplete="name" required defaultValue={val("name")} />
        <Field
          id="age"
          title="Age"
          errors={errors}
          type="number"
          inputMode="numeric"
          min={trip.minAge}
          max={100}
          required
          value={age}
          onChange={(e) => setAge(e.target.value)}
        />
        <Field id="phone" title="Phone" errors={errors} type="tel" autoComplete="tel" required defaultValue={val("phone")} />
        <Field id="email" title="Email (optional)" errors={errors} type="email" autoComplete="email" defaultValue={val("email")} />
        <Field id="emergencyName" title="Emergency contact name" errors={errors} required defaultValue={val("emergencyName")} />
        <Field id="emergencyPhone" title="Emergency contact phone" errors={errors} type="tel" required defaultValue={val("emergencyPhone")} />
        <Field id="bookingRef" title="Booking reference (if you have it)" errors={errors} defaultValue={val("bookingRef", prefill.ref ?? "")} />
        <Field id="departureDate" title="Departure date" errors={errors} type="date" required defaultValue={val("departureDate", prefill.date ?? "")} />
      </fieldset>

      <fieldset>
        <legend className="font-display text-[19px] font-extrabold text-[#00390a]">Your health</legend>
        <p className="mt-1 text-[13.5px] text-paper-text-muted">
          Do you have, or have you had, any of these? Answering yes does not stop you joining: it tells your trek leader how to look
          after you.
        </p>
        <ul className="mt-3 divide-y divide-paper-line rounded-2xl border border-paper-line bg-white">
          {CONDITIONS.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span id={`c_${c.id}-label`} className="text-[14.5px] text-paper-text">
                {c.label}
              </span>
              <span role="radiogroup" aria-labelledby={`c_${c.id}-label`} className="flex gap-4 text-[14px]">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name={`c_${c.id}`} value="no" required defaultChecked={values[`c_${c.id}`] === "no"} /> No
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name={`c_${c.id}`} value="yes" defaultChecked={values[`c_${c.id}`] === "yes"} /> Yes
                </label>
              </span>
              <span className="w-full">
                <Error id={`c_${c.id}`} errors={errors} />
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <label htmlFor="details" className={label}>
            If you answered yes: details, and any medicine you will carry
          </label>
          <textarea id="details" name="details" rows={3} className={input} defaultValue={val("details")} />
          <Error id="details" errors={errors} />
        </div>
      </fieldset>

      {minor && (
        <fieldset>
          <legend className="font-display text-[19px] font-extrabold text-[#00390a]">Parent or guardian</legend>
          <p className="mt-1 text-[13.5px] text-paper-text-muted">Travellers under 18 come with a parent or guardian, who signs below.</p>
          <div className="mt-3">
            <Field id="guardianName" title="Parent or guardian's full name" errors={errors} required defaultValue={val("guardianName")} />
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="font-display text-[19px] font-extrabold text-[#00390a]">I confirm</legend>
        <ul className="mt-3 flex flex-col gap-3">
          {CONFIRMATIONS.map((c) => (
            <li key={c.id}>
              <label className="flex items-start gap-3 text-[14.5px] text-paper-text">
                <input type="checkbox" name={`k_${c.id}`} className="mt-1 h-4 w-4 shrink-0" required defaultChecked={values[`k_${c.id}`] === "on"} />
                <span>{c.label}</span>
              </label>
              <Error id={`k_${c.id}`} errors={errors} />
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset>
        <legend className="font-display text-[19px] font-extrabold text-[#00390a]">Sign</legend>
        <div className="mt-3">
          <Field
            id="signature"
            title={minor ? "Parent or guardian: type your full name to sign" : "Type your full name to sign"}
            errors={errors}
            required
            autoComplete="off"
            defaultValue={val("signature")}
          />
        </div>
        <p className="mt-2 text-[12.5px] text-paper-text-muted">
          Typing your name and pressing Sign is your signature. We record the date and time. Your answers are seen only by the YaadiGo
          trip team.
        </p>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-[#00390a] px-6 py-3.5 text-[15px] font-extrabold text-white disabled:opacity-60"
      >
        {pending ? "Signing…" : "Sign the declaration"}
      </button>
    </form>
  );
}
