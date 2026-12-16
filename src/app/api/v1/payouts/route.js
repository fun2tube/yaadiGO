import { v1Payouts, v1 } from "@/lib/partners/api-v1";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return v1(request, (agent) => v1Payouts(agent));
}
