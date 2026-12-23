"use client";

import { useEffect, useRef } from "react";

/**
 * A "thank you" that replaces a long form. The form's height goes with it, so
 * on a phone the page jumped and the person was left looking at the footer,
 * not knowing it was sent (full test, 2026-12-23). This brings it into view
 * and lets a screen reader say it.
 */
export default function InView({ children, className = "", ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" className={`outline-none ${className}`} {...rest}>
      {children}
    </div>
  );
}
