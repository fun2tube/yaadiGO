import { redirect } from "next/navigation";
import ReviewQueue from "@/components/reviews/review-queue";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { listReviews } from "@/lib/reviews";

export const metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

/** Travellers' reviews, waiting to be read. Only approved ones reach the site. */
export default async function ReviewsPage() {
  const user = await currentUser();
  if (!userCan(user, "content.read") && !userCan(user, "content.write")) redirect("/admin");
  const reviews = await listReviews();
  return (
    <div className="mx-auto max-w-[860px]">
      <header className="mb-6">
        <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Reviews</h1>
        <p className="mt-1 max-w-[64ch] text-[13.5px] text-paper-text-muted">
          Written by travellers from their own ticket after the trip. Nothing shows on the site until it&apos;s approved here.
        </p>
      </header>
      <ReviewQueue initial={JSON.parse(JSON.stringify(reviews))} canWrite={userCan(user, "content.write")} />
    </div>
  );
}
