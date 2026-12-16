"use client";

import { useRouter } from "next/navigation";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass } from "@/components/pulse/ui";

export default function SignOutButton() {
  const router = useRouter();
  const { run, pending } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run("/api/partner/logout", { then: () => router.replace("/partner/login") })}
      className={buttonClass("quiet", "md", "mt-5 w-full")}
    >
      Sign out
    </button>
  );
}
