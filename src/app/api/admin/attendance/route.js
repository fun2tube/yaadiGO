import { authorise } from "@/lib/cms/auth";
import { checkIn, checkOut, ping, todayFor, getStaffRules, getLocationConsent, setLocationConsent } from "@/lib/crm/attendance";

export const dynamic = "force-dynamic";

/** The signed-in person's day: checked in or not, how, and whether the office pin is set. */
export async function GET() {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const [record, rules, consentAt] = await Promise.all([todayFor(user.id), getStaffRules(), getLocationConsent(user.id)]);
  return Response.json({ record, officePinSet: rules.office.lat !== null, workStart: rules.workStart, locationConsent: Boolean(consentAt) });
}

/** { action: "in" | "out" | "ping" | "consent", mode?: "office" | "home", location?: { lat, lng, accuracy }, agree?: boolean } */
export async function POST(request) {
  const { user, denied } = await authorise();
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const location = body.location && typeof body.location === "object" ? body.location : null;
  let result;
  if (body.action === "in") result = await checkIn(user, { mode: body.mode, location });
  else if (body.action === "out") result = await checkOut(user, { location });
  else if (body.action === "ping") result = await ping(user);
  else if (body.action === "consent") return Response.json({ ok: true, locationConsent: Boolean(await setLocationConsent(user, body.agree === true)) });
  else return Response.json({ message: "Unknown action." }, { status: 400 });
  if (result.error) return Response.json({ message: result.error, record: result.record ?? null }, { status: 409 });
  return Response.json({ ok: true, record: result.record });
}
