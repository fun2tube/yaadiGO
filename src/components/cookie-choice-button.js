"use client";

import { resetCookieChoice } from "@/components/tracking-tags";

/** Lets a visitor answer the cookie banner again. */
export default function CookieChoiceButton() {
  return (
    <button
      type="button"
      onClick={resetCookieChoice}
      className="mt-10 rounded-full bg-[#00390a] px-5 py-2.5 text-[14px] font-bold text-white active:scale-95"
    >
      Change my cookie choice
    </button>
  );
}
