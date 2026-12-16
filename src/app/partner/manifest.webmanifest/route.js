import { partnerManifest, manifestResponse } from "@/lib/pwa/manifests";

export const dynamic = "force-static";

export function GET() {
  return manifestResponse(partnerManifest());
}
