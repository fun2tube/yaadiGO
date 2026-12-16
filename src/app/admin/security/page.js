import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser, mustSetUpMfa } from "@/lib/cms/auth";
import { mfaRequired } from "@/lib/cms/totp-shared";
import AdminFont from "@/components/cms/admin-font";
import TwoStepSetup from "@/components/cms/two-step-setup";

export const metadata = {
  title: "Sign-in security · YaadiGo Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// Outside the (signed-in) shell on purpose: when two-step sign-in is required,
// the shell sends people here, and this page must not send them back.
export default async function SecurityPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const mustSetUp = mustSetUpMfa(user);

  return (
    <main data-surface="admin" className="flex min-h-dvh justify-center bg-paper px-5 py-10">
      <AdminFont />
      <div className="w-full max-w-md">
        {!mustSetUp && (
          <Link href="/admin" className="text-[13px] font-semibold text-accent-deep">
            ← Back to admin
          </Link>
        )}
        <h1 className="mt-3 font-display text-[26px] font-bold tracking-tight text-paper-text">Two-step sign-in</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-paper-text-muted">
          {mustSetUp
            ? "Your workspace asks every team member to turn this on before using the admin. It takes a minute."
            : "After your password, YaadiGo asks for a code from an app on your phone, so a stolen password alone can't open your account."}
        </p>
        <TwoStepSetup enabled={user.mfaEnabled} recoveryLeft={user.recoveryLeft} required={mfaRequired()} />
      </div>
    </main>
  );
}
