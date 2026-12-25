import Link from "next/link";
import { TONE_CLASSES, money } from "@/lib/crm/schema";
import { versionList } from "@/lib/crm/quote-versions";

const day = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/**
 * Every version this customer has been quoted, newest first, with what
 * changed in the price and which one they have now. Tap one to read it.
 */
export default function QuoteVersions({ quotations, currentId = null }) {
  const versions = versionList(quotations);
  if (versions.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2">
      {versions.map((v, i) => {
        const older = versions.slice(i + 1).find((o) => o.sentAt);
        const change = older && v.total !== older.total ? v.total - older.total : 0;
        const here = v.id === currentId;
        const body = (
          <>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <strong className="text-[14px] text-paper-text">v{v.version}</strong>
                <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${TONE_CLASSES[v.state.tone]}`}>{v.state.label}</span>
                {here && <span className="text-[11.5px] font-semibold text-paper-text-faint">open now</span>}
              </span>
              <span className="mt-0.5 block truncate text-[12.5px] text-paper-text-muted">
                {[v.sentAt ? `Sent ${day(v.sentAt)}` : v.createdAt ? `Made ${day(v.createdAt)}` : null, v.byName].filter(Boolean).join(" · ")}
              </span>
              {v.asked && <span className="mt-1 block text-[12.5px] leading-snug text-paper-text">“{v.asked}”</span>}
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[14px] font-semibold text-paper-text">{money(v.total)}</span>
              {change !== 0 && (
                <span className="block text-[11.5px] text-paper-text-faint">
                  {money(Math.abs(change))} {change > 0 ? "more" : "less"} than v{older.version}
                </span>
              )}
            </span>
          </>
        );
        const cls = "flex min-h-12 items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5";
        return (
          <li key={v.id}>
            {here ? (
              <div className={`${cls} border-accent/50 bg-accent/5`} aria-current="page">{body}</div>
            ) : (
              <Link href={`/admin/quotations/${v.id}`} className={`${cls} border-paper-line bg-card hover:border-accent`}>{body}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
