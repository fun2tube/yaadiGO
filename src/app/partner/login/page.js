import InstallApp from "@/components/install-app";
import { redirect } from "next/navigation";
import AuthShell from "@/components/partner/auth-shell";
import SignInForm from "@/components/partner/sign-in-form";
import { currentAgent } from "@/lib/partners/session";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function PartnerLogin() {
  if (await currentAgent()) redirect("/partner");
  return (
    <AuthShell eyebrow="Partner sign in" title="Your trips, seats and payouts in one place." lead="Sign in to see the trips YaadiGo has given you and what needs you next.">
      <SignInForm />
      <div className="mt-6 flex justify-center">
        <InstallApp label="Install partner app" />
      </div>
    </AuthShell>
  );
}
