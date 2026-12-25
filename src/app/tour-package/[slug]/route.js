import { permanentRedirect } from "next/navigation";
import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { oldAddressTarget } from "@/lib/site/old-addresses";

export const dynamic = "force-dynamic";

/**
 * Trip pages of the earlier Wix site (yaadigo.com/tour-package/…). Google still
 * lists some of them. Each one goes to the closest trip we sell to the same
 * place, or to the list when there is none. Logged in seo-reports/redirects.md.
 */
export async function GET(_request, { params }) {
  const { slug } = await params;
  const [group, customised] = await Promise.all([getTrips(), getDestinations()]);
  permanentRedirect(oldAddressTarget(slug, { group, customised }));
}
