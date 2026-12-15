import Link from "next/link";
import { redirect } from "next/navigation";
import ReviewActions from "@/components/partner/admin/review-actions";
import { CheckIcon } from "@/components/icons";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { reviewQueue } from "@/lib/partners/offers";
import { changeRows, reviewChecks, travellerLine } from "@/lib/partners/review-view";
import { ago } from "@/lib/admin/lead-score";

export const metadata = { title: "Departures to approve" };
export const dynamic = "force-dynamic";

const renderedAt = () => Date.now();

/**
 * Departures and price changes agents have sent in, oldest first.
 *
 * Each one shows what is live now against what the agent asks for, with the
 * changed lines marked, a few checks worked out for the reviewer, and the
 * line a traveller would read. Approve puts it live; Send back returns it to
 * the agent with a reason.
 */
export default async function ReviewPage() {
  const user = await currentUser();
  if (!userCan(user, "partners.read")) redirect("/admin");
  const canDecide = userCan(user, "partners.write");
  const now = renderedAt();
  const queue = await reviewQueue().catch(() => []);

  return (
    <div className="mx-auto max-w-[980px]">
      <header className="mb-6">
        <Link href="/admin/partners" className="text-[12px] font-medium text-paper-text-faint hover:text-accent">
          Partners
        </Link>
        <h1 className="mt-1 font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Departures to approve</h1>
        <p className="mt-1 text-[13.5px] text-paper-text-muted">
          {queue.length === 0
            ? "Nothing waiting. New dates and price changes from agents land here."
            : `${queue.length} waiting, oldest first. Seats and group sizes go live without review; dates, prices and policies wait for you.`}
        </p>
      </header>

      {queue.length === 0 ? (
        <p className="flex items-center gap-2 border-t border-paper-line py-4 text-[13.5px] text-paper-text-muted">
          <CheckIcon size={14} className="text-good" /> All clear.
        </p>
      ) : (
        <ul className="divide-y divide-paper-line border-y border-paper-line">
          {queue.map((change) => {
            const all = changeRows(change);
            // On a change, show what moved (and the dates, for bearings); the rest is one tap away.
            const rows = change.kind === "add" ? all : all.filter((r) => r.changed || r.label === "Dates");
            const same = change.kind === "add" ? [] : all.filter((r) => !r.changed && r.label !== "Dates");
            const checks = reviewChecks(change, { now });
            const isNew = change.kind === "add";
            const waited = ago(now - new Date(change.createdAt).getTime());
            return (
              <li key={change.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-paper-text-faint">
                      {isNew ? "New date" : "Change"} · sent {waited} ago
                    </p>
                    <h2 className="mt-0.5 truncate text-[15px] font-semibold text-paper-text">
                      {change.tripTitle ?? change.tripSlug}
                    </h2>
                    <p className="text-[12.5px] text-paper-text-muted">
                      {change.businessName}
                      {change.contactName ? ` · ${change.contactName}` : ""}
                    </p>
                  </div>
                  {canDecide && <ReviewActions changeId={change.id} label={change.tripTitle ?? "this departure"} />}
                </div>

                <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-8">
                  <table className="w-full text-[12.5px]">
                    {!isNew && (
                      <thead>
                        <tr className="text-left text-[11px] text-paper-text-faint">
                          <th className="w-[34%] pb-1 font-medium" />
                          <th className="pb-1 font-medium">Now</th>
                          <th className="pb-1 font-medium">Asked for</th>
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.label} className="border-t border-paper-line/70">
                          <td className="py-1.5 pr-3 text-paper-text-faint">{row.label}</td>
                          {!isNew && <td className="py-1.5 pr-3 text-paper-text-muted">{row.now}</td>}
                          <td className={`py-1.5 ${!isNew && row.changed ? "font-semibold text-accent-deep" : "text-paper-text"}`}>
                            {!isNew && row.changed && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-lime align-middle" aria-label="changed" />}
                            {row.proposed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {same.length > 0 && (
                      <tbody>
                        <tr className="border-t border-paper-line/70">
                          <td colSpan={3} className="py-1.5 text-[11.5px] text-paper-text-faint">
                            Unchanged: {same.map((r) => `${r.label} ${r.proposed}`).join(" · ")}
                          </td>
                        </tr>
                      </tbody>
                    )}
                  </table>

                  <div className="flex flex-col gap-3">
                    {checks.length > 0 && (
                      <ul className="flex flex-col gap-1.5">
                        {checks.map((c) => (
                          <li key={c.text} className="flex gap-2 text-[12.5px] leading-snug text-paper-text-muted">
                            <span className={`mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full ${c.tone === "warn" ? "bg-lime" : "bg-good"}`} aria-hidden="true" />
                            {c.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="rounded-lg bg-accent-soft/60 px-3 py-2.5">
                      <p className="text-[11px] font-medium text-accent-deep/70">Travellers will read</p>
                      <p className="mt-0.5 text-[12.5px] leading-snug text-accent-deep">{travellerLine(change.proposed)}</p>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
