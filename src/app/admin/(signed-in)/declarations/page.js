import { redirect } from "next/navigation";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { listDeclarations } from "@/lib/declarations";
import { CONDITIONS } from "@/lib/declarations/shared";

export const metadata = { title: "Medical declarations" };
export const dynamic = "force-dynamic";

const LABEL = Object.fromEntries(CONDITIONS.map((c) => [c.id, c.label]));
const when = (iso) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** Signed trek declarations, grouped by departure, for the trek leader's brief. */
export default async function DeclarationsPage() {
  const user = await currentUser();
  if (!userCan(user, "bookings.read")) redirect("/admin");
  const rows = await listDeclarations();
  const byDate = new Map();
  for (const r of rows) byDate.set(`${r.departureDate} · ${r.tripTitle}`, [...(byDate.get(`${r.departureDate} · ${r.tripTitle}`) ?? []), r]);
  const groups = [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a));

  return (
    <div className="mx-auto max-w-[960px]">
      <header className="mb-6">
        <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Medical declarations</h1>
        <p className="mt-1 max-w-[70ch] text-[13.5px] text-paper-text-muted">
          Signed online by each traveller from the link sent after booking (/trek-declaration/kedarkantha-trek). Health answers are
          private: share them only with the trek leader for that departure.
        </p>
      </header>
      {!groups.length && <p className="text-[14px] text-paper-text-muted">No declarations signed yet.</p>}
      {groups.map(([key, list]) => (
        <section key={key} className="mb-8">
          <h2 className="mb-2 text-[15px] font-bold text-paper-text">
            {key} <span className="font-normal text-paper-text-muted">({list.length})</span>
          </h2>
          <div className="overflow-x-auto rounded-xl border border-paper-line">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-paper-line/40 text-paper-text-muted">
                <tr>
                  <th className="px-3 py-2">Ref</th>
                  <th className="px-3 py-2">Traveller</th>
                  <th className="px-3 py-2">Emergency contact</th>
                  <th className="px-3 py-2">Said yes to</th>
                  <th className="px-3 py-2">Signed</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => {
                  const yes = Object.entries(r.conditions ?? {}).filter(([, v]) => v).map(([k]) => LABEL[k] ?? k);
                  return (
                    <tr key={r.ref} className="border-t border-paper-line align-top">
                      <td className="px-3 py-2 font-mono">{r.ref}{r.bookingRef ? <div className="text-paper-text-muted">{r.bookingRef}</div> : null}</td>
                      <td className="px-3 py-2">
                        <strong>{r.name}</strong>, {r.age}
                        <div className="text-paper-text-muted">{r.phone}</div>
                        {r.guardianName && <div className="text-paper-text-muted">Guardian: {r.guardianName}</div>}
                      </td>
                      <td className="px-3 py-2">{r.emergencyName}<div className="text-paper-text-muted">{r.emergencyPhone}</div></td>
                      <td className="px-3 py-2">
                        {yes.length ? <span className="font-semibold text-[#b42318]">{yes.join("; ")}</span> : "Nothing"}
                        {r.details && <div className="mt-1 text-paper-text-muted">{r.details}</div>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{when(r.signedAt)}<div className="text-paper-text-muted">as “{r.signature}”</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
