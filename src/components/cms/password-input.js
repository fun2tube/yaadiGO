"use client";

import { useState } from "react";

/**
 * A password box with an eye button that shows or hides what was typed.
 * The button keeps focus in the box (so the phone keyboard stays open) and
 * says what it will do, for screen readers too. Pass the same props as an
 * <input>; `type` is managed here.
 */
export default function PasswordInput({ className = "", disabled, ...props }) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Hide password" : "Show password";
  return (
    <div className="relative">
      <input
        {...props}
        disabled={disabled}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${className} pr-12`}
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
        aria-label={label}
        title={label}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-paper-text-muted transition-colors hover:text-accent-deep focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent disabled:opacity-50"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {visible ? (
            <>
              <path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.4 17.4 0 0 1-2.9 3.9" />
              <path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6" />
              <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
              <path d="m3 3 18 18" />
            </>
          ) : (
            <>
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}
