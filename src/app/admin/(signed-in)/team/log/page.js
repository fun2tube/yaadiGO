import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { listAudit, AUDIT_LABELS } from "@/lib/cms/audit";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function detailLine(row) {
  const d = row.detail ?? {};
  const bits = [];
  if (d.method) bits.push(d.method);
  if (d.email) bits.push(d.email);
  if (d.name) bits.push(d.name);
  if (d.role) bits.push(d.role);
  if (d.change) bits.push(d.change);
  if (d.amount != null) bits.push(`₹${Number(d.amount).toLocaleString("en-IN")}`);
  if (d.paid != null) bits.push(`₹${Number(d.paid).toLocaleString("en-IN")} paid`);
  if (d.reason) bits.push(d.reason);
  return bits.join(" · ");
}

export default async function AuditLogPage({ searchParams }) {
  const user = await currentUser();
  if (!userCan(user, "team.read")) redirect("/admin");
  const params = await searchParams;
  const rows = await listAudit({ limit: 200, action: params?.action || undefined, before: params?.before || undefined });
  const last = rows.at(-1);

  return (
    <>
      <header className="mb-5">
        <Link href="/admin/team" className="text-[13px] font-semibold text-accent-deep">← Team</Link>
        <h1 className="mt-2 font-display text-[26px] font-bold tracking-tight text-paper-text">Audit log</h1>
        <p className="mt-1 text-[13.5px] leading-relaxed text-paper-text-muted">
          Sign-ins, access changes and money actions, newest first. Entries can’t be edited or deleted.
        </p>
      </header>

      <form className="mb-4 flex gap-2">
        <select name="action" defaultValue={params?.action ?? ""} className="min-w-0 flex-1 rounded-xl border border-paper-line-strong bg-card px-3 py-2.5 text-[13.5px] text-paper-text">
          <option value="">Everything</option>
          {Object.entries(AUDIT_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <button type="submit" className="rounded-xl bg-accent px-4 py-2.5 text-[13.5px] font-bold text-white">Show</button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-paper-line bg-card px-4 py-6 text-center text-[13.5px] text-paper-text-muted">Nothing recorded yet.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-paper-line rounded-2xl border border-paper-line bg-card">
          {rows.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[14px] font-semibold text-paper-text">{AUDIT_LABELS[row.action] ?? row.action}</p>
                <time className="shrink-0 font-mono text-[11px] text-paper-text-faint">{when.format(new Date(row.at))}</time>
              </div>
              <p className="mt-0.5 text-[12.5px] text-paper-text-muted">
                {row.actorName ?? "Someone not signed in"}
                {detailLine(row) ? ` · ${detailLine(row)}` : ""}
                {row.ip ? ` · ${row.ip}` : ""}
              </p>
            </li>
          ))}
        </ol>
      )}

      {rows.length === 200 && last && (
        <Link
          href={`/admin/team/log?${new URLSearchParams({ ...(params?.action ? { action: params.action } : {}), before: new Date(last.at).toISOString() })}`}
          className="mt-4 block text-center text-[13px] font-bold text-accent-deep"
        >
          Older entries →
        </Link>
      )}
    </>
  );
}
