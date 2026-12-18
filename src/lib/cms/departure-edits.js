/**
 * Apply a trip editor's changes to a trip's departures.
 *
 * Since phase 2 the editor sets a batch's SIZE (`capacity`), never its seats
 * left — those are derived from bookings and holds (lib/inventory.js). That
 * removes the old failure outright (#130: a stale "seats left" written back
 * over a booking), because there is no seat count to write.
 *
 * What still needs guarding:
 *   - a batch cannot shrink below the travellers already booked or held on it
 *   - a batch with anyone booked or held on it cannot be deleted
 *   - closed / cancelled are set by their own actions, not by this save, so a
 *     stale editor cannot quietly reopen a batch the desk just closed
 *
 * A batch a partner agent runs (marketplace) also carries its sharing prices,
 * booking amount, policy and places for YaadiGo. Those change only through
 * the partner review queue (lib/partners/offers.js), so this save keeps them
 * as they are, and keeps the batch's from-price equal to its cheapest
 * sharing price whatever the editor sent.
 *
 * Pure — the caller runs it inside the trip's lock with live states.
 *
 * @param {Array} live    departures as stored now (capacity explicit)
 * @param {Array} edits   departures from the editor
 * @param {Array} states  departureState() of each live batch
 * @returns {{ departures: Array } | { error: string }}
 */
export function mergeDepartureEdits(live, edits, states = []) {
  const byId = new Map(live.map((d) => [d.id, d]));
  const stateOf = new Map(states.map((s) => [s.id, s]));
  const editedIds = new Set(edits.map((d) => d.id));
  const committed = (id) =>
    (stateOf.get(id)?.booked ?? 0) + (stateOf.get(id)?.held ?? 0) + (stateOf.get(id)?.blocked ?? 0);
  const taken = (id) => (stateOf.get(id)?.blocked ? "booked, held or sold offline" : "booked or held");

  for (const gone of live) {
    if (editedIds.has(gone.id)) continue;
    const people = committed(gone.id);
    if (people > 0) {
      return {
        error: `${people} traveller${people === 1 ? " is" : "s are"} ${taken(gone.id)} on the ${gone.start} batch. Move or cancel them before removing it.`,
      };
    }
  }

  // One batch per start date per trip — the `departures` table enforces it,
  // and two identical dates are always a typing mistake.
  const starts = new Set();
  for (const edit of edits) {
    if (edit.end <= edit.start) return { error: `The ${edit.start} batch ends before it starts.` };
    if (starts.has(edit.start)) return { error: `Two batches start on ${edit.start}. Change one of them.` };
    starts.add(edit.start);
  }

  const departures = [];
  for (const edit of edits) {
    const current = byId.get(edit.id);
    const people = current ? committed(edit.id) : 0;

    if (edit.capacity < people) {
      return {
        error: `${people} seat${people === 1 ? " is" : "s are"} already ${taken(edit.id)} on the ${edit.start} batch — it cannot be smaller than that.`,
      };
    }

    const market = current ? marketFields(current) : {};
    departures.push({
      id: edit.id,
      start: edit.start,
      end: edit.end,
      price: market.prices ? Math.min(...Object.values(market.prices)) : edit.price,
      ...market,
      capacity: edit.capacity,
      minToRun: edit.minToRun ?? current?.minToRun ?? 0,
      ...(edit.cutoffDays != null ? { cutoffDays: edit.cutoffDays } : current?.cutoffDays != null ? { cutoffDays: current.cutoffDays } : {}),
      // Who leads this batch, when it isn't the trip's usual captain.
      captainName: String(edit.captainName ?? current?.captainName ?? "").trim().slice(0, 60),
      captainAbout: String(edit.captainAbout ?? current?.captainAbout ?? "").trim().slice(0, 200),
      // Owned by the board's Close / Cancel actions, never by this save.
      ...(current?.closed ? { closed: true } : {}),
      ...(current?.cancelled ? { cancelled: true } : {}),
    });
  }

  return { departures };
}

const MARKET_FIELDS = ["agentId", "prices", "bookingAmount", "policy", "yaadigoSeats", "blocked"];

function marketFields(departure) {
  return Object.fromEntries(MARKET_FIELDS.filter((f) => departure[f] != null).map((f) => [f, departure[f]]));
}
