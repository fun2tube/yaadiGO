import { z } from "zod";
import { authorise } from "@/lib/cms/auth";
import { PartnerError } from "@/lib/partners/agents";
import { readJson, respond } from "@/lib/partners/http";
import { listLead, listingForLead, withdrawListing } from "@/lib/marketplace/lead-sales";

export const dynamic = "force-dynamic";

const Body = z.object({
  firstName: z.string().max(60).optional(),
  destination: z.string().max(120),
  request: z.string().max(1500),
  priceCredits: z.number().int().optional(),
  maxBuyers: z.number().int().optional(),
  travelMonth: z.string().max(7).nullable().optional(),
  groupSize: z.union([z.number(), z.string()]).nullable().optional(),
  budgetBand: z.string().max(20).nullable().optional(),
  tripType: z.string().max(20).nullable().optional(),
  firstLookAgentId: z.string().nullable().optional(),
});

/** Put an enquiry on sale to agents. */
export async function POST(request, { params }) {
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const { id } = await params;
    const parsed = Body.safeParse(await readJson(request));
    if (!parsed.success) throw new PartnerError("Fill in the destination, the text agents read and the price.");
    const listing = await listLead(id, parsed.data, { by: user.name ?? user.email });
    return { listing };
  });
}

/** Take it off sale. Agents who bought it keep it. */
export async function DELETE(_request, { params }) {
  return respond(async () => {
    const { user, denied } = await authorise("partners.write");
    if (denied) return denied;
    const { id } = await params;
    const current = await listingForLead(id);
    if (!current || current.listing.status !== "listed") throw new PartnerError("This enquiry isn't on sale.", 404);
    return { listing: await withdrawListing(current.listing.id, { by: user.name ?? user.email }) };
  });
}
