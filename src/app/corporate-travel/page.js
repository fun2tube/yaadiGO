import { permanentRedirect } from "next/navigation";

// The old corporate travel page. Its content now lives on /corporate, so old
// links and search results land there.
export default function CorporateTravel() {
  permanentRedirect("/corporate");
}
