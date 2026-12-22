"use client";

export const ASSISTANT_EVENT = "yaadigo:assistant";

/** Opens the assistant from anywhere in the admin, with an optional question to send or a mic to start. */
export default function AssistantButton({ ask = null, listen = false, onOpen, className, children }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        onOpen?.();
        window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT, { detail: { ask, listen } }));
      }}
    >
      {children}
    </button>
  );
}
