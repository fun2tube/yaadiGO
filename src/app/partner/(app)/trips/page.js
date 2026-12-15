import Link from "next/link";
import { ChevronIcon } from "@/components/icons";
import { Badge, EmptyState } from "@/components/pulse/ui";
import { assignmentsForAgent, formatPercent } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { shortDate } from "@/lib/partners/view";

export const metadata = { title: "Trips" };

function TripRow({ assignment: a }) {
  const ended = Boolean(a.endedAt);
  return (
    <li>
      <Link href={`/partner/trips/${a.id}`} className="tap flex items-center gap-3 rounded-3xl bg-mist-card p-4 ring-1 ring-haze hover:ring-haze-strong">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {ended ? (
              <Badge>Ended</Badge>
            ) : (
              <Badge tone={a.status === "active" ? "good" : "warn"}>{a.status === "active" ? "Live" : "To accept"}</Badge>
            )}
            <Badge tone="info">{a.role === "main" ? "Main agent" : "Backup"}</Badge>
          </div>
          <p className="mt-2 truncate font-grotesk text-[16.5px] font-bold">{a.tripTitle ?? a.tripSlug}</p>
          <p className="mt-0.5 text-[13px] text-graphite-mute">
            {ended ? `Ended ${shortDate(a.endedAt)}` : `${a.tripDestination ?? ""} · ${formatPercent(a.commissionBps)} commission`}
          </p>
        </div>
        <ChevronIcon size={18} className="shrink-0 text-graphite-faint" />
      </Link>
    </li>
  );
}

export default async function PartnerTrips() {
  const agent = await currentAgent();
  const all = await assignmentsForAgent(agent.id, { includeEnded: true });
  const live = all.filter((a) => !a.endedAt);
  const past = all.filter((a) => a.endedAt);

  return (
    <>
      <h1 className="font-grotesk text-[28px] font-extrabold leading-tight">Trips</h1>
      <p className="mt-1 text-[14px] text-graphite-mute">The YaadiGo trips you run. One agent runs each trip, with a backup.</p>

      <div className="mt-5">
        {live.length === 0 ? (
          <EmptyState title="No trips yet">When YaadiGo picks you for a trip, it lands here for you to accept.</EmptyState>
        ) : (
          <ul className="space-y-2.5">
            {live.map((a) => (
              <TripRow key={a.id} assignment={a} />
            ))}
          </ul>
        )}
      </div>

      {past.length ? (
        <>
          <h2 className="mb-3 mt-8 font-grotesk text-[17px] font-bold text-graphite-mute">Earlier</h2>
          <ul className="space-y-2.5 opacity-80">
            {past.map((a) => (
              <TripRow key={a.id} assignment={a} />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
