import { redirect } from "next/navigation";
import AuthShell from "@/components/partner/auth-shell";
import JoinForm from "@/components/partner/join-form";
import { currentAgent } from "@/lib/partners/session";

export const metadata = { title: "Become a partner" };
export const dynamic = "force-dynamic";

export default async function PartnerJoin() {
  if (await currentAgent()) redirect("/partner");
  return (
    <AuthShell
      eyebrow="Become a YaadiGo partner"
      title="Fill your departures. Keep running great trips."
      lead="YaadiGo markets and sells seats on fixed departures. You run the trip on the ground and get paid before you leave."
      points={["No listing fee", "15 to 20% commission", "Balance paid before departure", "One agent per trip"]}
    >
      <JoinForm />
    </AuthShell>
  );
}
