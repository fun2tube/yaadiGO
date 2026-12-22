import TrainingLibrary from "@/components/training/training-library";
import { getTrainingLinks } from "@/lib/training";
import { trainingForPartner } from "@/lib/training-shared";

export const metadata = { title: "Training" };
export const dynamic = "force-dynamic";

/** How the Partner app works, and the booking video to send your customers. */
export default async function PartnerTrainingPage() {
  const { mine, share } = trainingForPartner(await getTrainingLinks());
  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-grotesk text-[26px] font-extrabold">Training</h1>
        <p className="mt-1 text-[14px] text-graphite-mute">Short Hinglish videos on using YaadiGo. Send the booking video to your customers.</p>
      </header>
      <TrainingLibrary
        sections={[
          { title: "For you", videos: mine },
          { title: "Send to your customers", note: "Copy the link or send it on WhatsApp.", videos: share },
        ]}
      />
    </div>
  );
}
