import TrainingLibrary from "@/components/training/training-library";
import TrainingLinksForm from "@/components/training/training-links-form";
import { currentUser } from "@/lib/cms/auth";
import { userCan } from "@/lib/crm/schema";
import { getTrainingLinks } from "@/lib/training";
import { TRAINING_VIDEOS, trainingForStaff } from "@/lib/training-shared";

export const metadata = { title: "Training" };
export const dynamic = "force-dynamic";

/** Training videos for the signed-in team member, and the ones they share. */
export default async function TrainingPage() {
  const user = await currentUser();
  const links = await getTrainingLinks();
  const isAdmin = userCan(user, "*") || user?.role === "admin";
  const { mine, share } = trainingForStaff(isAdmin ? "admin" : user?.role, links);

  return (
    <div className="mx-auto max-w-[860px] space-y-8">
      <header>
        <h1 className="font-display text-[22px] font-bold text-paper-text lg:text-[26px]">Training</h1>
        <p className="mt-1 max-w-[64ch] text-[13.5px] text-paper-text-muted">
          Short Hinglish videos on how YaadiGo works. Watch yours, and send the right one to a traveller, a company or a partner from here.
        </p>
      </header>
      <TrainingLibrary
        sections={[
          { title: isAdmin ? "Team videos" : "For you", videos: mine },
          { title: "Share with travellers, companies and partners", note: "Copy the link or send it on WhatsApp.", videos: share },
        ]}
      />
      {userCan(user, "team.write") ? <TrainingLinksForm videos={TRAINING_VIDEOS} initial={links} /> : null}
    </div>
  );
}
