import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronIcon } from "@/components/icons";
import { Avatar, Badge, ButtonLink, EmptyState } from "@/components/pulse/ui";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { AGENT_STATUSES, formatPercent, listAgents } from "@/lib/partners/agents";
import { pendingReviewCount } from "@/lib/partners/offers";
import { statusMeta } from "@/lib/partners/view";

export const metadata = { title: "Partners" };
export const dynamic = "force-dynamic";

/**
 * The partner agents who run YaadiGo's fixed departures: who has applied,
 * whose papers are waiting, and who runs what. Applications needing a
 * decision come first in the default view.
 */
export default async function PartnersPage({ searchParams }) {
  const user = await currentUser();
  if (!userCan(user, "partners.read")) redirect("/admin");

  const params = (await searchParams) ?? {};
  const filter = AGENT_STATUSES.some((s) => s.value === params.status) ? params.status : null;
  const [everyone, toApprove] = await Promise.all([listAgents(), pendingReviewCount().catch(() => 0)]);
  const agents = filter ? everyone.filter((a) => a.status === filter) : everyone.filter((a) => a.status !== "removed");
  const counts = Object.fromEntries(AGENT_STATUSES.map((s) => [s.value, everyone.filter((a) => a.status === s.value).length]));
  const toCheck = everyone.filter((a) => a.status === "applied" && a.kyc.waiting > 0).length;

  const ordered = [...agents].sort((a, b) => Number(b.kyc.waiting > 0) - Number(a.kyc.waiting > 0));

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-grotesk text-[28px] font-extrabold tracking-tight text-graphite">Partners</h1>
          <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-graphite-mute">
            Agents who run YaadiGo trips on the ground.
            {toCheck ? ` ${toCheck} ${toCheck === 1 ? "application has" : "applications have"} papers to check.` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/partners/review"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-paper-line px-3.5 text-[12.5px] font-semibold text-accent hover:border-accent"
          >
            Departures to approve
            {toApprove ? <span className="rounded-full bg-lime px-1.5 text-[11px] text-accent-deep">{toApprove}</span> : null}
          </Link>
          <Link
            href="/admin/partners/money"
            className="inline-flex h-9 items-center rounded-full border border-paper-line px-3.5 text-[12.5px] font-semibold text-accent hover:border-accent"
          >
            Money
          </Link>
          <Link
            href="/admin/partners/lead-settings"
            className="inline-flex h-9 items-center rounded-full border border-paper-line px-3.5 text-[12.5px] font-semibold text-accent hover:border-accent"
          >
            Lead settings
          </Link>
          <ButtonLink href="/admin/partners/assign" variant="primary" size="sm">
            Trip assignments
          </ButtonLink>
        </div>
      </header>

      <nav aria-label="Filter partners" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        <FilterChip href="/admin/partners" on={!filter}>
          Active <span className="opacity-60">{everyone.length - counts.removed}</span>
        </FilterChip>
        {AGENT_STATUSES.map((s) => (
          <FilterChip key={s.value} href={`/admin/partners?status=${s.value}`} on={filter === s.value}>
            {s.label} <span className="opacity-60">{counts[s.value]}</span>
          </FilterChip>
        ))}
      </nav>

      {ordered.length === 0 ? (
        <EmptyState title={filter ? `No ${statusMeta(filter).label.toLowerCase()} partners` : "No partners yet"}>
          Agents apply at yaadigo.com/partner/join. Their applications land here.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {ordered.map((agent) => (
            <li key={agent.id}>
              <Link
                href={`/admin/partners/${agent.id}`}
                className="tap flex items-center gap-3 rounded-3xl bg-mist-card p-3.5 ring-1 ring-haze hover:ring-haze-strong sm:p-4"
              >
                <Avatar name={agent.businessName} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-graphite">{agent.businessName}</p>
                  <div className="mt-1 flex min-w-0 items-center gap-2">
                    <Badge tone={statusMeta(agent.status).tone}>{statusMeta(agent.status).label}</Badge>
                    <p className="truncate text-[12.5px] text-graphite-mute">
                      {[agent.contactName, agent.city].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="hidden shrink-0 text-right sm:block">
                  <p className="text-[13px] font-semibold text-graphite">
                    Papers {agent.kyc.verified}/{agent.kyc.required}
                  </p>
                  <p className="text-[12px] text-graphite-faint">
                    {agent.kyc.waiting ? `${agent.kyc.waiting} to check` : `${agent.trips.main + agent.trips.backup} trips · ${formatPercent(agent.commissionBps)}`}
                  </p>
                </div>
                {agent.kyc.waiting ? <span aria-label="Papers to check" className="size-2.5 shrink-0 rounded-full bg-flare sm:hidden" /> : null}
                <ChevronIcon size={16} className="shrink-0 text-graphite-faint" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FilterChip({ href, on, children }) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`tap shrink-0 rounded-full px-3.5 py-2 text-[13px] font-semibold ${
        on ? "bg-night text-lime" : "bg-mist-card text-graphite-mute ring-1 ring-haze"
      }`}
    >
      {children}
    </Link>
  );
}
