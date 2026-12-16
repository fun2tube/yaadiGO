import { v1Me, v1 } from "@/lib/partners/api-v1";

export const dynamic = "force-dynamic";

export async function GET(request) {
  return v1(request, (agent) => v1Me(agent));
}
