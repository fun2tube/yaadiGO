import Link from "next/link";

/**
 * Pulse building blocks, shared by the partner app and the marketplace
 * screens in the admin. Server-safe: no hooks, no browser APIs.
 */

const join = (...parts) => parts.filter(Boolean).join(" ");

const BUTTON = {
  primary: "bg-night text-night-text hover:bg-night-raised",
  lime: "bg-lime text-night hover:brightness-95",
  quiet: "bg-mist-card text-graphite ring-1 ring-haze-strong hover:bg-mist",
  danger: "bg-flare-soft text-flare hover:bg-flare hover:text-white",
};

export function buttonClass(variant = "primary", size = "md", className = "") {
  const sizes = {
    sm: "h-9 rounded-xl px-3.5 text-[13px]",
    md: "h-12 rounded-2xl px-5 text-[15px]",
  };
  return join(
    "tap inline-flex select-none items-center justify-center gap-2 font-semibold disabled:pointer-events-none disabled:opacity-50",
    sizes[size],
    BUTTON[variant],
    className
  );
}

export function ButtonLink({ href, variant, size, className, children, ...rest }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

export function Card({ className = "", children, as: Tag = "section", ...rest }) {
  return (
    <Tag className={join("rounded-3xl bg-mist-card p-5 ring-1 ring-haze", className)} {...rest}>
      {children}
    </Tag>
  );
}

const TONES = {
  good: "bg-lime-soft text-lime-ink",
  warn: "bg-sun-soft text-sun",
  danger: "bg-flare-soft text-flare",
  info: "bg-iris-soft text-iris",
  muted: "bg-mist text-graphite-mute",
  night: "bg-night text-lime",
};

export function Badge({ tone = "muted", className = "", children }) {
  return (
    <span
      className={join(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold",
        TONES[tone] ?? TONES.muted,
        className
      )}
    >
      {children}
    </span>
  );
}

export function SectionTitle({ children, action }) {
  return (
    <div className="mb-3 mt-7 flex items-end justify-between gap-3 first:mt-0">
      <h2 className="font-grotesk text-[19px] font-bold text-graphite">{children}</h2>
      {action}
    </div>
  );
}

export function Stat({ label, value, hint, tone = "light" }) {
  const dark = tone === "dark";
  return (
    <div className={join("rounded-3xl p-4", dark ? "bg-night text-night-text" : "bg-mist-card ring-1 ring-haze")}>
      <p className={join("text-[12px] font-medium", dark ? "text-night-mute" : "text-graphite-mute")}>{label}</p>
      <p className={join("mt-1 font-grotesk text-[28px] font-bold tabular-nums leading-none", dark && "text-lime")}>
        {value}
      </p>
      {hint ? <p className={join("mt-1.5 text-[12px]", dark ? "text-night-mute" : "text-graphite-faint")}>{hint}</p> : null}
    </div>
  );
}

/** A ring that fills as steps complete. `value` and `max` are counts. */
export function ProgressRing({ value, max, size = 64, stroke = 7, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-night-raised" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          className="text-lime transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-grotesk text-[15px] font-bold tabular-nums text-night-text">
        {label ?? `${value}/${max}`}
      </span>
    </div>
  );
}

/** A vertical checklist: done, current, next. */
export function Steps({ items }) {
  return (
    <ol className="relative space-y-1">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          <li key={item.title} className="relative flex gap-3.5 pb-4">
            {!last ? (
              <span
                aria-hidden="true"
                className={join("absolute left-[13px] top-8 h-[calc(100%-26px)] w-0.5 rounded-full", item.state === "done" ? "bg-lime" : "bg-haze-strong")}
              />
            ) : null}
            <span
              className={join(
                "relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold",
                item.state === "done" && "bg-lime text-night",
                item.state === "current" && "bg-night text-lime ring-4 ring-lime-soft",
                item.state === "next" && "bg-mist text-graphite-faint ring-1 ring-haze-strong"
              )}
            >
              {item.state === "done" ? "✓" : i + 1}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={join("text-[14.5px] font-semibold", item.state === "next" ? "text-graphite-faint" : "text-graphite")}>
                {item.title}
              </p>
              {item.detail ? <p className="mt-0.5 text-[13px] leading-snug text-graphite-mute">{item.detail}</p> : null}
              {item.action ? <div className="mt-2.5">{item.action}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="rounded-3xl border border-dashed border-haze-strong px-5 py-8 text-center">
      <p className="font-grotesk text-[17px] font-bold text-graphite">{title}</p>
      {children ? <p className="mx-auto mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-graphite-mute">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export const inputClass =
  "block h-12 w-full rounded-2xl bg-mist px-4 text-[15px] text-graphite ring-1 ring-transparent transition placeholder:text-graphite-faint focus:bg-mist-card focus:outline-none focus:ring-2 focus:ring-iris";

export function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-graphite">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-[12.5px] font-medium text-flare">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[12.5px] text-graphite-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export function initials(name) {
  return String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export function Avatar({ name, size = 40, className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={join("grid shrink-0 place-items-center rounded-2xl bg-iris font-grotesk font-bold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </span>
  );
}
