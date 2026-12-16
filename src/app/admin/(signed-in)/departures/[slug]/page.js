import { redirect } from "next/navigation";

/**
 * A trip's departures live on the departures board, one row per batch; a
 * single batch is /admin/departures/[slug]/[id]. This address had no page,
 * so a link that stopped at the trip showed the 404. Send it to the board.
 */
export default async function TripDepartures() {
  redirect("/admin/departures");
}
