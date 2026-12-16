/**
 * The tax lines on an agent payout, kept as data so the rates are settings,
 * not code.
 *
 * What is known (Pankaj, 2026-12-15): YaadiGo's commission is a service that
 * carries GST, invoiced to the agent; trips YaadiGo runs itself carry GST at
 * a different rate. What is NOT settled: whether YaadiGo, as the marketplace,
 * must collect GST TCS on what it pays agents. That is for his CA. So:
 *
 *   - every rate comes in as an argument, read from settings (taxRatesFrom);
 *   - a missing commission-GST rate stops a payout rather than guessing 0;
 *   - a missing TCS rate means "not collected", and the line is left out;
 *   - each line keeps the rate it was worked out at, so a payout made before
 *     a rate change can be explained after it.
 *
 * Money is integer paise throughout, like every table in the repo.
 */

/** Basis points of an amount in paise, rounded half up to the paisa. */
export function share(paise, bps) {
  return Math.floor((paise * bps + 5000) / 10000);
}

const asBps = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : NaN;
};

/**
 * Rates from a settings object or the environment. A value that is set but
 * not a whole number of basis points is an error, not a silent zero.
 */
export function taxRatesFrom(source = {}) {
  const rates = {
    commissionGstBps: asBps(source.YAADIGO_COMMISSION_GST_BPS),
    gstTcsBps: asBps(source.YAADIGO_GST_TCS_BPS),
  };
  for (const [key, value] of Object.entries(rates)) {
    if (Number.isNaN(value)) throw new Error(`${key} must be whole basis points between 0 and 10000.`);
  }
  return rates;
}

/**
 * @param tripValuePaise  what travellers paid through YaadiGo for this agent's seats
 * @param commissionBps   the assignment's commission (1500–2000)
 * @param rates           { commissionGstBps, gstTcsBps } from taxRatesFrom
 * @param gstStatus       the agent's: registered | below_threshold | unknown
 * @returns {{ lines, payoutPaise, missing }}  `missing` names anything that
 *          has to be settled before this payout can be made
 */
export function payoutBreakdown({ tripValuePaise, commissionBps, commissionPaise = null, rates = {}, gstStatus }) {
  const missing = [];
  if (gstStatus !== "registered" && gstStatus !== "below_threshold") missing.push("agentGst");
  if (rates.commissionGstBps === null || rates.commissionGstBps === undefined) missing.push("commissionGstRate");

  // A fixed fee per booking comes in as `commissionPaise`; otherwise the fee
  // is the trip's percentage of the trip value.
  const fixed = commissionPaise != null;
  const commission = fixed ? commissionPaise : share(tripValuePaise, commissionBps);
  const lines = [
    { kind: "trip_value", label: "Paid by travellers", paise: tripValuePaise },
    { kind: "commission", label: "YaadiGo commission", paise: -commission, rateBps: fixed ? null : commissionBps },
  ];

  if (rates.commissionGstBps != null) {
    lines.push({
      kind: "commission_gst",
      label: "GST on commission",
      paise: -share(commission, rates.commissionGstBps),
      rateBps: rates.commissionGstBps,
    });
  }

  // Only a registered supplier sells through a marketplace with TCS taken;
  // whether and at what rate is for the CA, so no rate means no line.
  if (rates.gstTcsBps != null && rates.gstTcsBps > 0 && gstStatus === "registered") {
    lines.push({
      kind: "gst_tcs",
      label: "GST TCS",
      paise: -share(tripValuePaise, rates.gstTcsBps),
      rateBps: rates.gstTcsBps,
    });
  }

  return { lines, payoutPaise: lines.reduce((sum, line) => sum + line.paise, 0), missing };
}

/** The commission invoice YaadiGo raises on the agent: its two lines. */
export function commissionInvoiceLines(breakdown) {
  return breakdown.lines
    .filter((line) => line.kind === "commission" || line.kind === "commission_gst")
    .map((line) => ({ ...line, paise: -line.paise }));
}
