import Link from "next/link";
import { redirect } from "next/navigation";
import TripSlot from "@/components/partner/admin/trip-slot";
import { ChevronIcon } from "@/components/icons";
import { Card, EmptyState } from "@/components/pulse/ui";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { assignmentBoard, listAgents } from "@/lib/partners/agents";

export const metadata = { title: "Trip assignments" };
export const dynamic = "force-dynamic";

/**
 * Who runs each fixed-departure trip. One main agent sells and runs it, a
 * backup steps in. Trips without a main agent can't be sold, so they lead.
 */
export default async function AssignPage() {
  const user = await currentUser();
  if (!userCan(user, "partners.read")) redirect("/admin");
  const canWrite = userCan(user, "partners.write");

  const [board, approved] = await Promise.all([assignmentBoard(), listAgents({ status: "approved" })]);
  const choices = approved.map((a) => ({ id: a.id, name: a.businessName, city: a.city, commissionBps: a.commissionBps }));
  const open = board.filter((t) => !t.main).length;

  return (
    <>
      <Link href="/admin/partners" className="tap inline-flex items-center gap-1 text-[13px] font-semibold text-graphite-mute">
        <ChevronIcon size={15} className="rotate-180" />
        Partners
      </Link>
      <header className="mb-5 mt-2">
        <h1 className="font-grotesk text-[28px] font-extrabold tracking-tight text-graphite">Trip assignments</h1>
        <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-graphite-mute">
          {open
            ? `${open} of ${board.length} fixed-departure ${board.length === 1 ? "trip has" : "trips have"} no main agent yet.`
            : "Every fixed-departure trip has a main agent."}{" "}
          A trip goes live for an agent once they accept the agreement.
        </p>
      </header>

      {board.length === 0 ? (
        <EmptyState title="No fixed-departure trips">Trips marked as group departures appear here.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {board.map((trip) => (
            <Card key={trip.slug} className={`p-4 ${trip.main ? "" : "ring-2 ring-sun/40"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-grotesk text-[16.5px] font-bold text-graphite">{trip.title}</p>
                  <p className="text-[12.5px] text-graphite-mute">
                    {[
                      trip.destination,
                      trip.region && !trip.destination?.includes(trip.region) ? trip.region : null,
                      trip.status === "draft" ? "draft" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <div className="mt-3 space-y-2">
                <TripSlot tripSlug={trip.slug} role="main" holder={trip.main} agents={choices} canWrite={canWrite} />
                <TripSlot tripSlug={trip.slug} role="backup" holder={trip.backup} agents={choices} canWrite={canWrite} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
