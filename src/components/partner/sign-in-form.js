"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, Field, inputClass } from "@/components/pulse/ui";

export default function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const router = useRouter();
  const { run, error, pending } = useAction();

  function submit(event) {
    event.preventDefault();
    run("/api/partner/login", { body: { email, password }, then: () => router.replace("/partner") });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <h2 className="font-grotesk text-[24px] font-extrabold">Welcome back</h2>
      <Field label="Email" htmlFor="login-email">
        <input
          id="login-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
          required
        />
      </Field>
      <Field label="Password" htmlFor="login-password">
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
          required
        />
      </Field>
      {error ? (
        <p role="alert" className="rounded-2xl bg-flare-soft px-4 py-3 text-[13.5px] font-medium text-flare">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending || !email || !password} className={buttonClass("primary", "md", "w-full")}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="pt-2 text-center text-[14px] text-graphite-mute">
        New to YaadiGo?{" "}
        <Link href="/partner/join" className="font-semibold text-iris">
          Become a partner
        </Link>
      </p>
    </form>
  );
}
