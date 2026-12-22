import Link from "next/link";
import { ArrowIcon, ChevronIcon } from "@/components/icons";
import { Avatar, Badge, ButtonLink, Card, EmptyState, ProgressRing, SectionTitle, Stat, Steps } from "@/components/pulse/ui";
import { agentActivityLog, assignmentsForAgent, formatCommission, formatPercent, kycProgress, listDocuments } from "@/lib/partners/agents";
import { currentAgent } from "@/lib/partners/session";
import { AGENT_NEWS, shortDate, statusMeta } from "@/lib/partners/view";

export const metadata = { title: "Home" };

function firstName(name) {
  return String(name ?? "").trim().split(/\s+/)[0] || "there";
}

/** The one thing to do next, in the hero. */
function nextMove(agent, kyc, pending, live) {
  if (agent.status === "suspended") {
    return {
      tone: "danger",
      title: "Your account is paused",
      body: agent.statusNote ?? "Talk to the YaadiGo team to sort it out.",
    };
  }
  if (agent.status === "applied" && kyc.uploaded < kyc.required) {
    return {
      title: "Upload your papers",
      body: [
        `${kyc.required - kyc.uploaded} of ${kyc.required} still to go.`,
        Object.values(kyc.byKind).includes("rejected") ? "One needs a new copy." : null,
        "We check them before you get a trip.",
      ]
        .filter(Boolean)
        .join(" "),
      cta: { href: "/partner/papers", label: "Upload papers" },
    };
  }
  if (agent.status === "applied" && Object.values(kyc.byKind).includes("rejected")) {
    return {
      title: "One paper needs a new copy",
      body: "We couldn't accept a document. See why, then upload a clearer one.",
      cta: { href: "/partner/papers", label: "Fix it" },
    };
  }
  if (agent.status === "applied") {
    return { title: "We're checking your papers", body: "You'll see the result right here, and we'll call you if we need anything." };
  }
  if (pending.length > 0) {
    return {
      title: pending.length === 1 ? "A trip is waiting for you" : `${pending.length} trips are waiting for you`,
      body: "Read the trip agreement and accept it to go live.",
      cta: { href: `/partner/trips/${pending[0].id}`, label: "Review and accept" },
    };
  }
  if (live.length > 0) {
    return { title: `You're running ${live.length} YaadiGo ${live.length === 1 ? "trip" : "trips"}`, body: "Dates, seats and prices open here next." };
  }
  return { title: "You're approved", body: "We'll match you to a trip in your region and it will appear here." };
}

export default async function PartnerHome() {
  const agent = await currentAgent();
  const [docs, assignments, activity] = await Promise.all([
    listDocuments(agent.id),
    assignmentsForAgent(agent.id),
    agentActivityLog(agent.id, { limit: 40 }),
  ]);
  const news = activity.filter((a) => AGENT_NEWS[a.type]).slice(0, 5);
  const kyc = kycProgress(docs);
  const pending = assignments.filter((a) => a.status === "pending");
  const live = assignments.filter((a) => a.status === "active");
  const move = nextMove(agent, kyc, pending, live);
  const status = statusMeta(agent.status);

  const approved = agent.status === "approved" || agent.status === "suspended";
  const steps = [
    { title: "Apply", detail: agent.businessName, state: "done" },
    {
      title: "Upload your papers",
      detail: `${kyc.uploaded} of ${kyc.required} uploaded`,
      state: kyc.uploaded >= kyc.required ? "done" : "current",
    },
    {
      title: "YaadiGo checks them",
      detail: approved ? "All checked" : `${kyc.verified} of ${kyc.required} checked`,
      state: approved ? "done" : kyc.uploaded >= kyc.required ? "current" : "next",
    },
    {
      title: "Accept your first trip",
      detail: live.length ? `${live.length} live` : pending.length ? "Waiting for you" : "We assign it once you're approved",
      state: live.length ? "done" : approved && pending.length ? "current" : "next",
    },
    {
      title: "Add dates, seats and prices",
      detail: "Opens when your first trip is live",
      state: live.length ? "current" : "next",
    },
  ];
  const done = steps.filter((s) => s.state === "done").length;

  return (
    <>
      <header className="flex items-center gap-3">
        <Avatar name={agent.contactName} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-graphite-mute">Hi {firstName(agent.contactName)}</p>
          <p className="truncate font-grotesk text-[18px] font-bold">{agent.businessName}</p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </header>

      <section
        className={`mt-5 overflow-hidden rounded-[28px] p-5 sm:p-6 ${
          move.tone === "danger" ? "bg-flare text-white" : "bg-night text-night-text"
        }`}
      >
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className={`text-[12px] font-semibold uppercase tracking-[0.12em] ${move.tone === "danger" ? "text-white/80" : "text-lime"}`}>
              Next up
            </p>
            <h1 className="mt-2 font-grotesk text-[27px] font-extrabold leading-[1.08] sm:text-[32px]">{move.title}</h1>
            <p className={`mt-2 text-[14px] leading-relaxed ${move.tone === "danger" ? "text-white/90" : "text-night-mute"}`}>{move.body}</p>
          </div>
          {move.tone !== "danger" ? <ProgressRing value={done} max={steps.length} /> : null}
        </div>
        {move.cta ? (
          <ButtonLink href={move.cta.href} variant="lime" className="mt-5 w-full sm:w-auto">
            {move.cta.label}
            <ArrowIcon size={16} />
          </ButtonLink>
        ) : null}
      </section>

      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="Live trips" value={live.length} />
        <Stat label="Your rate" value={formatPercent(agent.commissionBps)} hint="commission" />
        <Stat label="Papers" value={`${kyc.verified}/${kyc.required}`} hint="checked" />
      </div>

      <Link
        href="/partner/training"
        className="tap mt-3 flex items-center gap-3 rounded-3xl bg-mist-card p-4 ring-1 ring-haze hover:ring-haze-strong"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-lime text-night">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold">Training videos</span>
          <span className="block text-[13px] text-graphite-mute">How the Partner app works, and a booking video for your customers.</span>
        </span>
        <ChevronIcon size={16} className="text-graphite-faint" />
      </Link>

      <SectionTitle
        action={
          assignments.length ? (
            <Link href="/partner/trips" className="text-[13px] font-semibold text-iris">
              See all
            </Link>
          ) : null
        }
      >
        Your trips
      </SectionTitle>
      {assignments.length === 0 ? (
        <EmptyState title="No trips yet">
          {approved
            ? "YaadiGo picks the agent for each trip. When we choose you, the trip shows up here to accept."
            : "Trips are given once your papers are checked."}
        </EmptyState>
      ) : (
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0">
          {assignments.slice(0, 6).map((a) => (
            <Link
              key={a.id}
              href={`/partner/trips/${a.id}`}
              className="tap w-[78%] shrink-0 snap-start rounded-3xl bg-mist-card p-4 ring-1 ring-haze hover:ring-haze-strong sm:w-auto"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone={a.status === "active" ? "good" : "warn"}>{a.status === "active" ? "Live" : "To accept"}</Badge>
                <span className="text-[12px] font-semibold text-graphite-faint">{a.role === "main" ? "Main agent" : "Backup"}</span>
              </div>
              <p className="mt-3 line-clamp-2 font-grotesk text-[17px] font-bold leading-snug">{a.tripTitle ?? a.tripSlug}</p>
              <p className="mt-1 text-[13px] text-graphite-mute">{a.tripDestination}</p>
              <div className="mt-3 flex items-center justify-between text-[13px]">
                <span className="text-graphite-mute">
                  Commission <span className="font-semibold text-graphite">{formatCommission(a)}</span>
                </span>
                <ChevronIcon size={16} className="text-graphite-faint" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {news.length > 0 && (
        <>
          <SectionTitle>Latest</SectionTitle>
          <ul className="divide-y divide-haze overflow-hidden rounded-3xl bg-mist-card ring-1 ring-haze">
            {news.map((n) => (
              <li key={n.id} className="flex gap-3 px-4 py-3">
                <span
                  aria-hidden="true"
                  className={`mt-[7px] size-2 shrink-0 rounded-full ${
                    AGENT_NEWS[n.type].tone === "warn" ? "bg-flare" : AGENT_NEWS[n.type].tone === "good" ? "bg-good" : "bg-iris"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-2 text-[14px] font-semibold">
                    {AGENT_NEWS[n.type].title}
                    <span className="shrink-0 text-[12px] font-normal text-graphite-faint">{shortDate(n.at)}</span>
                  </p>
                  {n.note ? (
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-graphite-mute">
                      {n.type.startsWith("assigned.") ? `Commission ${n.note}` : n.note}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <SectionTitle>Your path to live trips</SectionTitle>
      <Card>
        <Steps items={steps} />
      </Card>
    </>
  );
}
