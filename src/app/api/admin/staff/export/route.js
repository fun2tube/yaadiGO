import { authorise } from "@/lib/cms/auth";
import { resolvePeriod, istDateKey } from "@/lib/crm/periods";
import { buildStaffReport, buildMonthSheet, buildActivity } from "@/lib/crm/staff-report";
import { monthRange, STATUS_LETTER, PLACE_LABELS, mapLink } from "@/lib/crm/staff-shared";
import { buildXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

const time = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "";
const mode = (m) => (m === "home" ? "WFH" : m === "office" ? "Office" : "");

/** The Staff page as an Excel file: the report, the attendance sheet and the activity log. */
export async function GET(request) {
  const { denied } = await authorise("team.read");
  if (denied) return denied;
  const q = new URL(request.url).searchParams;
  const period = resolvePeriod(q.get("period") ?? "month", { from: q.get("from"), to: q.get("to") });
  const month = monthRange(q.get("month")) ?? { since: period.since, until: period.until };

  const [report, sheet, activity] = await Promise.all([
    buildStaffReport({ period }),
    buildMonthSheet(month),
    buildActivity({ period, userId: q.get("person") || undefined, limit: 5000 }),
  ]);

  const staffRows = [
    [
      "Name", "Role", "Leads assigned", "Leads contacted", "Converted", "First reply (median min)", "Quotes sent", "Bookings",
      "Sales booked (INR)", "Collected (INR)", "Target (INR)", "Target %", "Follow-ups due", "Follow-ups done", "Follow-ups missed",
      "CRM actions", "Days present", "Office days", "WFH days", "Late", "Half days", "Absent", "Hours", "App hours", "Average check-in",
      "Incentive (INR)",
    ],
    ...report.rows.map((r) => [
      r.name, r.role, r.assigned, r.contacted, r.converted, r.firstReplyMinutes, r.quotesSent, r.bookings, r.bookedValue, r.collected,
      r.target, r.targetPercent, r.followUps.due, r.followUps.done, r.followUps.missed, r.actions, r.attendance.present,
      r.attendance.office, r.attendance.home, r.attendance.late, r.attendance.half, r.attendance.absent, r.attendance.hours, r.appHours,
      r.attendance.averageCheckIn ?? "", r.incentive.amount,
    ]),
  ];

  const sheetRows = [
    ["Name", ...sheet.keys.map((k) => k.slice(8)), "Present", "Office", "WFH", "Late", "Half", "Absent", "Hours"],
    ...sheet.people.map((p) => [
      p.name,
      ...p.days.map((d) => {
        const letter = STATUS_LETTER[d.status] ?? "";
        return letter && d.record ? `${letter}${d.mode === "home" ? " (WFH)" : ""}` : letter;
      }),
      p.summary.present, p.summary.office, p.summary.home, p.summary.late, p.summary.half, p.summary.absent, p.summary.hours,
    ]),
  ];

  const dayRows = [
    ["Date", "Name", "Mode", "Check-in", "Check-out", "Hours", "Where (check-in)", "Distance from office (m)", "Check-in map", "Check-out map", "App minutes"],
    ...sheet.people.flatMap((p) =>
      p.days
        .filter((d) => d.record?.checkInAt)
        .map((d) => [
          d.date, p.name, mode(d.record.mode), time(d.record.checkInAt), time(d.record.checkOutAt), d.hours,
          PLACE_LABELS[d.record.place] ?? "",
          d.record.meters ?? "", mapLink(d.record.inLocation) ?? "", mapLink(d.record.outLocation) ?? "", d.record.appMinutes ?? 0,
        ])
    ),
  ];

  const activityRows = [
    ["When", "Who", "What", "Detail", "Amount (INR)"],
    ...activity.map((a) => [
      new Date(a.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }),
      a.who, a.what, a.detail ?? "", a.amount ?? "",
    ]),
  ];

  const body = buildXlsx([
    { name: "Staff report", rows: staffRows },
    { name: "Attendance sheet", rows: sheetRows },
    { name: "Daily check-ins", rows: dayRows },
    { name: "Activity", rows: activityRows },
  ]);
  const name = `yaadigo-staff-${istDateKey(period.since)}-to-${istDateKey(new Date(period.until.getTime() - 1))}.xlsx`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
