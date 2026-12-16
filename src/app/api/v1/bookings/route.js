import { v1Bookings, v1 } from "@/lib/partners/api-v1";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return v1(request, (agent) => v1Bookings(agent));
}
