import {
  pgTable,
  text,
  timestamp,
  bigint,
  integer,
  boolean,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
  check,
  date,
  type AnyPgColumn,
  customType,
} from "drizzle-orm/pg-core";
import { sql, relations } from "drizzle-orm";

/**
 * The database.
 *
 * REVISED 2026-09-29. The first version of this file was written before the
 * CRM modules existed, and then the modules were built differently. Every
 * table had drifted — `stage` vs `status`, money named three ways, `invoices`
 * missing entirely. An adapter papering over that would have baked the drift
 * in permanently, so the schema was rewritten against what the code actually
 * stores. Cheap to do with no production data; expensive later.
 *
 * Three rules survive from the original, because each one earns its place:
 *
 *   MONEY IS INTEGER PAISE. Never a float, never a JS number in the database.
 *   `0.1 + 0.2 !== 0.3`, and a desk that rounds wrong on a ₹2,40,000 booking
 *   has an argument with a customer it cannot win.
 *
 *   THE DATABASE ENFORCES THE INVARIANTS. Seats cannot go negative because of
 *   a CHECK constraint, not because the application remembered to look. The
 *   application will eventually forget; Postgres will not.
 *
 *   EVERY ROW KNOWS ITS CHAIN. leadId / quotationId / bookingId are threaded
 *   through so a report can answer "revenue from AI-planner enquiries" with
 *   one filter instead of reassembling relationships at read time.
 *
 * One rule is NEW, and it is why the column names below match the modules:
 *
 *   THE SCHEMA FOLLOWS THE CODE. Renaming a field at the storage boundary
 *   means a mapping layer, and a mapping layer is where fields get silently
 *   dropped — exactly how `unitCost` vanished and every quotation reported
 *   100% margin.
 */

// ---------------------------------------------------------------------------
// Enums — mirrored in lib/crm/schema.js, which the UI reads
// ---------------------------------------------------------------------------

// `accounts` was missing: the app offers an Accounts role (lib/crm/schema.js),
// and inviting one would have been refused by Postgres (found 2026-10-14).
export const roleEnum = pgEnum("role", ["admin", "manager", "sales", "ops", "accounts", "marketing", "bd"]);

export const userStatusEnum = pgEnum("user_status", [
  "invited",
  "pending",
  "active",
  "suspended",
]);

export const leadStageEnum = pgEnum("lead_stage", [
  "new",
  "contacted",
  "qualified",
  "quoted",
  "negotiating",
  "won",
  "lost",
]);

export const quoteStatusEnum = pgEnum("quote_status", [
  "draft",
  "sent",
  "approved",
  "rejected",
  "expired",
  "superseded",
]);

/**
 * Seven stages, not five.
 *
 * The old `BOOKING_STATUSES` list in lib/cms/bookings.js has five and the API
 * validates against it, while `recordPayment` sets `part-paid` — a value that
 * list would reject. That is backlog #7 and this enum is the correct list;
 * the JS constant is what has to move.
 */
export const bookingStageEnum = pgEnum("booking_stage", [
  "requested",
  "confirmed",
  "part-paid",
  "paid",
  "in-progress",
  "completed",
  "cancelled",
]);

export const serviceKindEnum = pgEnum("service_kind", [
  "flight",
  "hotel",
  "cab",
  "train",
  "activity",
  "guide",
  "permit",
  "other",
]);

export const serviceStatusEnum = pgEnum("service_status", [
  "todo",
  "requested",
  "confirmed",
  "cancelled",
]);

export const paymentKindEnum = pgEnum("payment_kind", [
  "advance",
  "instalment",
  "balance",
  "refund",
]);

export const outboxStatusEnum = pgEnum("outbox_status", [
  "pending",
  "queued",
  "sent",
  "failed",
]);

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/**
 * A customer: one person (or company), however many times they enquire.
 *
 * Found by phone first, then email, both normalised into keys that are
 * UNIQUE, so two enquiries from "+91 98765 43210" and "09876543210" can
 * never become two customers, even if they arrive in the same second.
 * The keys are what dedupe; `phone` and `email` keep what the person typed.
 */
export const customers = pgTable(
  "customers",
  {
    id: id(),
    name: text("name").notNull(),
    phone: text("phone"),
    // Last ten digits (lib/crm/contact-keys.js).
    phoneKey: text("phone_key"),
    email: text("email"),
    // Lower-cased and trimmed.
    emailKey: text("email_key"),
    company: text("company"),
    city: text("city"),
    // Where we first heard from them: the first lead's source.
    firstSource: text("first_source"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    tags: jsonb("tags").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    notes: text("notes"),
    // DPDP Act: promotional messages need recorded consent, with its date.
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("customers_phone_key_unique").on(t.phoneKey),
    uniqueIndex("customers_email_key_unique").on(t.emailKey),
    index("customers_name_idx").on(t.name),
    // Without a phone or an email there is nothing to recognise them by
    // next time, and the record would be a duplicate waiting to happen.
    check("customers_reachable", sql`${t.phoneKey} is not null or ${t.emailKey} is not null`),
    check("customers_consent_dated", sql`not ${t.marketingConsent} or ${t.consentAt} is not null`),
  ]
);

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name"),
    role: roleEnum("role").notNull().default("sales"),
    status: userStatusEnum("status").notNull().default("invited"),

    // Per user, seeded from the role. Stored rather than derived so changing a
    // preset later cannot silently widen access for people already approved.
    permissions: jsonb("permissions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    passwordHash: text("password_hash"),
    googleId: text("google_id"),

    // Bearer credentials, stored as SHA-256 digests. A leaked backup or a
    // careless log of a user row must not hand out account takeovers.
    inviteTokenHash: text("invite_token_hash"),
    inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }),
    resetTokenHash: text("reset_token_hash"),
    resetExpiresAt: timestamp("reset_expires_at", { withTimezone: true }),

    monthlyTargetPaise: bigint("monthly_target_paise", { mode: "bigint" }),

    // Two-step sign-in (lib/cms/mfa.js). The authenticator secret is sealed
    // with YAADIGO_SECRETS_KEY; recovery codes are SHA-256 digests, used once.
    mfaSecretEnc: text("mfa_secret_enc"),
    mfaPendingEnc: text("mfa_pending_enc"),
    mfaEnabledAt: timestamp("mfa_enabled_at", { withTimezone: true }),
    mfaLastStep: bigint("mfa_last_step", { mode: "number" }),
    mfaRecovery: jsonb("mfa_recovery").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    // Denormalised names, on purpose: "invited by Priya" must still read
    // correctly after Priya's account is deleted.
    invitedById: text("invited_by_id"),
    invitedByName: text("invited_by_name"),
    approvedById: text("approved_by_id"),
    approvedByName: text("approved_by_name"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Case-insensitive: nobody should register Priya@ alongside priya@ and
    // quietly become a second account for the same person.
    uniqueIndex("users_email_unique").on(sql`lower(${t.email})`),
    uniqueIndex("users_google_unique").on(t.googleId).where(sql`${t.googleId} is not null`),
    index("users_status_idx").on(t.status),
  ]
);

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------

export const leads = pgTable(
  "leads",
  {
    id: id(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    company: text("company"),
    role: text("role"),

    destination: text("destination"),
    dates: text("dates"),
    groupSize: integer("group_size"),
    budget: text("budget"),

    /**
     * The structured brief — see lib/crm/brief.js.
     *
     * `dates`, `groupSize` and `budget` above are kept and still populated by
     * the public forms: they hold what the customer actually typed ("mid-June,
     * flexible", "around 40-50k"), which is worth preserving verbatim. The
     * columns below are what the salesperson confirms, and they are what the
     * system can act on.
     *
     * The scalars are real columns rather than keys inside `brief` because
     * each one has to be queried: a departure date drives the T-21 and T-7
     * reminders, head counts drive pricing, and a budget amount is what makes
     * the pipeline sortable by size. Anything nested — rooms, stays, legs —
     * lives in the jsonb, where nothing needs to filter on it.
     */
    departureDate: date("departure_date"),
    // "Mid-June, flexible" is the most common answer there is, and a bare date
    // cannot hold it. Storing the date anyway is what makes reminders possible;
    // the flag is what stops us treating a guess as a commitment.
    departureFlexible: boolean("departure_flexible").notNull().default(false),
    returnDate: date("return_date"),

    adults: integer("adults"),
    // [{ age }] per child, never a count: two children aged 4 and 11 do not
    // price the same and a count cannot tell them apart.
    children: jsonb("children").$type<{ age: number }[]>().notNull().default(sql`'[]'::jsonb`),
    infants: integer("infants").notNull().default(0),

    budgetAmountPaise: bigint("budget_amount_paise", { mode: "bigint" }),
    budgetPerPerson: boolean("budget_per_person").notNull().default(true),

    brief: jsonb("brief"),
    /** The customized trip an enquiry was sent from: its own agent gets first look. */
    packageSlug: text("package_slug"),
    /** Every call logged: { outcome, at, byId, byName, note }. The lead score counts the missed ones. */
    calls: jsonb("calls").$type<{ outcome: string; at: string; byId: string | null; byName: string | null; note: string | null }[]>().notNull().default(sql`'[]'::jsonb`),
    interests: jsonb("interests").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    message: text("message"),
    monthlyTrips: integer("monthly_trips"),

    // The itinerary the AI planner produced, kept verbatim so the desk quotes
    // exactly what the customer saw.
    itinerary: jsonb("itinerary"),

    source: text("source").notNull().default("unknown"),
    // A person's check that the enquiry is real before it can be sold to
    // agents: { status, method, byName, at, note, history[] }. See
    // lib/crm/lead-verify.js.
    verification: jsonb("verification"),
    // The website visit the enquiry came from (lib/analytics), which is what
    // ties a booking's money back to the channel that brought the customer.
    // Null for leads from the phone, walk-ins and anything before tracking.
    visitId: text("visit_id").references((): AnyPgColumn => visits.id, { onDelete: "set null" }),
    // The person behind the enquiry (lib/crm/customers.js). A repeat customer
    // is one customer with many leads, which is what makes "how many come
    // back" and "what is a customer worth" answerable.
    customerId: text("customer_id").references((): AnyPgColumn => customers.id, { onDelete: "set null" }),
    status: leadStageEnum("status").notNull().default("new"),
    lostReason: text("lost_reason"),

    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),

    /**
     * When this lead is next due.
     *
     * The field the entire sales workspace hangs on — "who do I ring today"
     * was unanswerable without it. Indexed because every screen filters on it.
     */
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    // The follow-up time somebody was already told about, so it rings once.
    followUpToldFor: text("follow_up_told_for"),

    // Notes are jsonb rather than a child table: they are append-only, always
    // read with the lead, and never queried across leads. A join per row on
    // every list render buys nothing.
    notes: jsonb("notes").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),

    valuePaise: bigint("value_paise", { mode: "bigint" }),
    bookingId: text("booking_id"),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index("leads_status_idx").on(t.status),
    index("leads_owner_idx").on(t.ownerId),
    index("leads_received_idx").on(t.receivedAt),
    index("leads_followup_idx").on(t.followUpAt),
    // The T-21 / T-7 reminder sweep filters on this; without the index it is
    // a full scan every run.
    index("leads_departure_idx").on(t.departureDate),
    index("leads_customer_idx").on(t.customerId),
    // A lost lead must say why, or "why do we lose deals" — the question this
    // data exists to answer — is unanswerable.
    check("leads_lost_needs_reason", sql`${t.status} <> 'lost' or ${t.lostReason} is not null`),
  ]
);

// ---------------------------------------------------------------------------
// Catalogue — fixed departures carry inventory, destinations do not
// ---------------------------------------------------------------------------

export const departures = pgTable(
  "departures",
  {
    id: id(),
    tripSlug: text("trip_slug").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    pricePaise: bigint("price_paise", { mode: "bigint" }).notNull(),

    seatsTotal: integer("seats_total").notNull(),
    // Decremented inside the same transaction that confirms a booking, under
    // a guarded UPDATE — never read-modify-written in JavaScript.
    seatsLeft: integer("seats_left").notNull(),

    published: boolean("published").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("departures_trip_start_unique").on(t.tripSlug, t.startDate),
    index("departures_trip_idx").on(t.tripSlug),
    // The two invariants that stop a batch being oversold.
    check("departures_seats_not_negative", sql`${t.seatsLeft} >= 0`),
    check("departures_seats_within_total", sql`${t.seatsLeft} <= ${t.seatsTotal}`),
    check("departures_ends_after_start", sql`${t.endDate} > ${t.startDate}`),
  ]
);

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export const quotations = pgTable(
  "quotations",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    status: quoteStatusEnum("status").notNull().default("draft"),

    title: text("title").notNull(),
    destination: text("destination"),
    durationDays: integer("duration_days"),
    startDate: text("start_date"),
    summary: text("summary"),
    itinerary: jsonb("itinerary"),
    inclusions: jsonb("inclusions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    exclusions: jsonb("exclusions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    terms: text("terms"),

    travellers: integer("travellers").notNull().default(1),

    /**
     * Lines as jsonb rather than a child table.
     *
     * A deliberate reversal of the first schema. They are always read with the
     * quotation, never queried across quotations, and a sent quotation is
     * immutable — so the row IS the snapshot. The CHECK constraints the child
     * table carried (quantity >= 1, price >= 0) are enforced in
     * priceQuotation(), which is also where they have to be anyway, because
     * the totals are derived there.
     */
    lines: jsonb("lines").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),

    // All derived from the lines and recomputed on every write. Stored because
    // a sent quotation must be reproducible exactly as the customer saw it.
    subtotalPaise: bigint("subtotal_paise", { mode: "bigint" }).notNull().default(sql`0`),
    costPaise: bigint("cost_paise", { mode: "bigint" }).notNull().default(sql`0`),
    discountPaise: bigint("discount_paise", { mode: "bigint" }).notNull().default(sql`0`),
    taxPercent: integer("tax_percent").notNull().default(5),
    taxPaise: bigint("tax_paise", { mode: "bigint" }).notNull().default(sql`0`),
    totalPaise: bigint("total_paise", { mode: "bigint" }).notNull().default(sql`0`),
    perPersonPaise: bigint("per_person_paise", { mode: "bigint" }).notNull().default(sql`0`),

    // Nullable on purpose: with no cost data the margin is UNKNOWN, not 100%.
    // A margin nobody entered would tell a salesperson to discount freely.
    grossMarginPaise: bigint("gross_margin_paise", { mode: "bigint" }),
    marginPercent: integer("margin_percent"),

    /**
     * The quotation this one replaced.
     *
     * `reviseQuotation` has always set this and it has always been thrown away,
     * because there was no column to put it in — so the revision chain was
     * lost and nothing could answer "what did v1 say that v3 does not". The
     * same silent-drop that cost us `unitCost` and `itinerary`.
     *
     * `set null` rather than cascade: deleting an old version must not delete
     * the revision that superseded it, which is the live one.
     */
    /**
     * How the quotation is PRESENTED — template, hero image, hotel and flight
     * blocks, packing list, galleries, declaration.
     *
     * `setPresentation` has always written this and it has always been thrown
     * away, because there was no column: a salesperson chose the Detailed
     * template, pressed save, and the customer received the Modern one. The
     * fourth silent drop in this table after `unitCost`, `itinerary` and
     * `revisionOf` — the pattern is writing a field the schema never declared.
     *
     * jsonb rather than columns because it is presentation, not data: it is
     * never queried across quotations and its shape changes whenever a
     * template gains a block.
     */
    content: jsonb("content"),

    revisionOf: text("revision_of").references((): AnyPgColumn => quotations.id, {
      onDelete: "set null",
    }),

    ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
    createdById: text("created_by_id"),
    createdByName: text("created_by_name"),

    // The customer's link. Unguessable, and the only authorisation on the
    // public quotation view.
    token: text("token").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    validUntil: text("valid_until"),
    currency: text("currency").notNull().default("INR"),
    /**
     * Reminders already sent to the customer, oldest first: [{ step, at }].
     * Before Dec 21 this column did not exist, the repository dropped the
     * field on every write, and the hourly job re-sent reminder 1 each hour.
     */
    reminders: jsonb("reminders").$type<{ step: number; at: string }[]>().notNull().default(sql`'[]'::jsonb`),
    coldFlaggedAt: timestamp("cold_flagged_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("quotations_token_unique").on(t.token),
    uniqueIndex("quotations_lead_version_unique").on(t.leadId, t.version),
    index("quotations_status_idx").on(t.status),
    index("quotations_owner_idx").on(t.ownerId),
    check("quotations_total_non_negative", sql`${t.totalPaise} >= 0`),
    check("quotations_travellers_positive", sql`${t.travellers} >= 1`),
  ]
);

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    reference: text("reference").notNull(),

    // Two doors into the same pipeline: a fixed departure reserved on the
    // website, and a customised quotation the customer approved.
    source: text("source").notNull(),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    quotationId: text("quotation_id").references(() => quotations.id, { onDelete: "set null" }),
    departureId: text("departure_id").references(() => departures.id, { onDelete: "restrict" }),
    tripSlug: text("trip_slug"),

    status: bookingStageEnum("status").notNull().default("requested"),

    name: text("name"),
    phone: text("phone"),
    email: text("email"),

    tripTitle: text("trip_title").notNull(),
    travellers: integer("travellers").notNull().default(1),
    departureLabel: text("departure_label"),
    departureStart: text("departure_start"),

    totalPaise: bigint("total_paise", { mode: "bigint" }).notNull().default(sql`0`),
    perPersonPaise: bigint("per_person_paise", { mode: "bigint" }).notNull().default(sql`0`),
    advancePaise: bigint("advance_paise", { mode: "bigint" }).notNull().default(sql`0`),
    balancePaise: bigint("balance_paise", { mode: "bigint" }).notNull().default(sql`0`),
    // Running total, maintained inside the payment write so the board never
    // has to sum a child table to draw a row.
    collectedPaise: bigint("collected_paise", { mode: "bigint" }).notNull().default(sql`0`),

    salesOwnerId: text("sales_owner_id").references(() => users.id, { onDelete: "set null" }),
    opsOwnerId: text("ops_owner_id").references(() => users.id, { onDelete: "set null" }),
    handedToOpsAt: timestamp("handed_to_ops_at", { withTimezone: true }),

    // What operations builds the real service list from.
    itinerary: jsonb("itinerary"),
    inclusions: jsonb("inclusions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    exclusions: jsonb("exclusions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    notes: jsonb("notes").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),

    // Who cancelled, when, and what YaadiGo may keep (lib/crm/cancel-shared.js).
    cancellation: jsonb("cancellation").$type<Record<string, unknown> | null>(),

    // Set when someone books and pays on the website: a customer, no lead.
    customerId: text("customer_id").references((): AnyPgColumn => customers.id, { onDelete: "set null" }),

    // Razorpay links and QRs sent for this booking, and payments that failed:
    // so the desk resends one instead of making a second.
    paymentLinks: jsonb("payment_links").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    paymentQrs: jsonb("payment_qrs").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    paymentAttempts: jsonb("payment_attempts").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),

    seatsHeld: integer("seats_held").notNull().default(0),
    seatsLeftAtRequest: integer("seats_left_at_request"),
    sharing: text("sharing"),
    pickup: text("pickup"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("bookings_reference_unique").on(t.reference),
    index("bookings_status_idx").on(t.status),
    index("bookings_lead_idx").on(t.leadId),
    index("bookings_sales_owner_idx").on(t.salesOwnerId),
    index("bookings_ops_owner_idx").on(t.opsOwnerId),
    check("bookings_collected_non_negative", sql`${t.collectedPaise} >= 0`),
    // A booking must come from somewhere. An orphan belongs to no pipeline and
    // appears in no report.
    check("bookings_has_origin", sql`${t.leadId} is not null or ${t.departureId} is not null`),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    // Denormalised so the lead's ledger does not join through bookings.
    leadId: text("lead_id"),

    kind: paymentKindEnum("kind").notNull().default("instalment"),
    // Refunds are stored NEGATIVE, so the ledger sums to the truth without the
    // reader having to know which rows to subtract.
    amountPaise: bigint("amount_paise", { mode: "bigint" }).notNull(),
    method: text("method").notNull(),
    reference: text("reference"),
    note: text("note"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),

    recordedById: text("recorded_by_id"),
    recordedByName: text("recorded_by_name"),
    ...timestamps,
  },
  (t) => [
    index("payments_booking_idx").on(t.bookingId, t.receivedAt),
    index("payments_lead_idx").on(t.leadId),
    // A Razorpay payment or refund id can be recorded once. Re-delivered webhooks that
    // race each other are refused here, not only by the check in the route.
    uniqueIndex("payments_gateway_ref_unique")
      .on(t.reference)
      .where(sql`${t.reference} like 'pay\\_%' or ${t.reference} like 'rfnd\\_%'`),
    check(
      "payments_refunds_negative",
      sql`(${t.kind} = 'refund' and ${t.amountPaise} < 0) or (${t.kind} <> 'refund' and ${t.amountPaise} > 0)`
    ),
  ]
);

/**
 * Tax invoices.
 *
 * Missing entirely from the first schema — built after it and never added.
 * Everything below `number` is a SNAPSHOT: seller, customer and lines are
 * copied at issue, because a booking edited next month must not silently
 * change an invoice already with the customer.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    number: text("number").notNull(),
    financialYear: text("financial_year").notNull(),
    sequence: integer("sequence").notNull(),

    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    leadId: text("lead_id"),
    quotationId: text("quotation_id"),

    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    issuedById: text("issued_by_id"),
    issuedByName: text("issued_by_name"),

    seller: jsonb("seller").notNull(),
    customer: jsonb("customer").notNull(),
    placeOfSupply: text("place_of_supply"),
    // Added 2026-10-14 (review F3): the state code decides CGST/SGST vs IGST,
    // and a tax invoice states the SAC and the split.
    placeOfSupplyCode: text("place_of_supply_code"),
    sac: text("sac"),
    taxSplit: jsonb("tax_split"),

    title: text("title").notNull(),
    travellers: integer("travellers"),
    travelDates: text("travel_dates"),
    lines: jsonb("lines").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),

    subtotalPaise: bigint("subtotal_paise", { mode: "bigint" }).notNull().default(sql`0`),
    discountPaise: bigint("discount_paise", { mode: "bigint" }).notNull().default(sql`0`),
    taxPercent: integer("tax_percent").notNull().default(5),
    taxPaise: bigint("tax_paise", { mode: "bigint" }).notNull().default(sql`0`),
    totalPaise: bigint("total_paise", { mode: "bigint" }).notNull().default(sql`0`),
    currency: text("currency").notNull().default("INR"),
    ...timestamps,
  },
  (t) => [
    // Gapless and unique per financial year — a duplicate or a gap in an
    // invoice sequence is a compliance question nobody wants to answer.
    uniqueIndex("invoices_number_unique").on(t.number),
    uniqueIndex("invoices_fy_sequence_unique").on(t.financialYear, t.sequence),
    // One invoice per booking. The idempotency in issueInvoice() is the first
    // line of defence; this is the one that cannot be forgotten.
    uniqueIndex("invoices_booking_unique").on(t.bookingId),
    index("invoices_issued_idx").on(t.issuedAt),
  ]
);

/**
 * Credit notes — how an issued invoice is corrected.
 *
 * An invoice is immutable; a mistake or a refund is reversed by a credit note
 * with its own gapless sequence per financial year (`YG/CN/26-27/0001`). The
 * amount is positive and is what is credited; the application refuses more
 * than the invoice still has un-credited.
 */
export const creditNotes = pgTable(
  "credit_notes",
  {
    id: id(),
    number: text("number").notNull(),
    financialYear: text("financial_year").notNull(),
    sequence: integer("sequence").notNull(),

    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    invoiceNumber: text("invoice_number").notNull(),
    bookingId: text("booking_id"),

    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    issuedById: text("issued_by_id"),
    issuedByName: text("issued_by_name"),
    reason: text("reason").notNull(),

    taxPercent: integer("tax_percent").notNull().default(5),
    taxablePaise: bigint("taxable_paise", { mode: "bigint" }).notNull().default(sql`0`),
    taxPaise: bigint("tax_paise", { mode: "bigint" }).notNull().default(sql`0`),
    totalPaise: bigint("total_paise", { mode: "bigint" }).notNull().default(sql`0`),
    taxSplit: jsonb("tax_split"),
    currency: text("currency").notNull().default("INR"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("credit_notes_number_unique").on(t.number),
    uniqueIndex("credit_notes_fy_sequence_unique").on(t.financialYear, t.sequence),
    index("credit_notes_invoice_idx").on(t.invoiceId),
    check("credit_notes_total_positive", sql`${t.totalPaise} > 0`),
  ]
);

export const bookingServices = pgTable(
  "booking_services",
  {
    id: id(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),

    kind: serviceKindEnum("kind").notNull(),
    status: serviceStatusEnum("status").notNull().default("todo"),

    title: text("title").notNull(),
    supplier: text("supplier"),
    reference: text("reference"),

    startsAt: text("starts_at"),
    endsAt: text("ends_at"),

    costPaise: bigint("cost_paise", { mode: "bigint" }).notNull().default(sql`0`),
    assignedToId: text("assigned_to_id"),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    index("booking_services_booking_idx").on(t.bookingId, t.startsAt),
    index("booking_services_status_idx").on(t.status),
  ]
);

// ---------------------------------------------------------------------------
// The spine
// ---------------------------------------------------------------------------

/**
 * Append-only. Nothing updates or deletes a row here.
 *
 * Written in the SAME TRANSACTION as the state change it describes, which is
 * what makes reports reconcile: a booking cannot exist without its
 * booking.created event, and an event cannot survive a rolled-back booking.
 */
export const events = pgTable(
  "events",
  {
    id: id(),
    type: text("type").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),

    actorId: text("actor_id"),
    actorName: text("actor_name"),

    // The chain, denormalised so reporting never joins to find it.
    leadId: text("lead_id"),
    quotationId: text("quotation_id"),
    bookingId: text("booking_id"),

    // Ownership AT THE TIME. Ownership changes; history should not.
    ownerId: text("owner_id"),

    amountPaise: bigint("amount_paise", { mode: "bigint" }),
    currency: text("currency").notNull().default("INR"),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [
    index("events_at_idx").on(t.at),
    index("events_type_at_idx").on(t.type, t.at),
    index("events_lead_idx").on(t.leadId),
    index("events_booking_idx").on(t.bookingId),
    index("events_owner_at_idx").on(t.ownerId, t.at),
  ]
);

/**
 * Transactional outbox.
 *
 * A side effect — an email, a WhatsApp message — is queued in the same
 * transaction as the change that caused it, and dispatched afterwards by a
 * worker. Without this, a crash between "payment saved" and "customer told"
 * loses the message silently.
 */
export const outbox = pgTable(
  "outbox",
  {
    id: id(),
    channel: text("channel").notNull(),
    to: text("to").notNull(),
    subject: text("subject"),
    body: text("body").notNull(),
    event: text("event"),

    status: outboxStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    reason: text("reason"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),

    leadId: text("lead_id"),
    bookingId: text("booking_id"),
    /** Structured email (heading, details, button) for the branded HTML version. */
    details: jsonb("details"),
    ...timestamps,
  },
  (t) => [
    index("outbox_status_idx").on(t.status, t.nextAttemptAt),
    index("outbox_created_idx").on(t.createdAt),
  ]
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    read: boolean("read").notNull().default(false),
    leadId: text("lead_id"),
    bookingId: text("booking_id"),
    ...timestamps,
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.read, t.createdAt)]
);

// ---------------------------------------------------------------------------
// Trips (docs/design/ai-cofounder.md §6a, phase 1d)
// ---------------------------------------------------------------------------

/**
 * Every trip on the site and in the sales library, group and customized.
 *
 * The itinerary is ONE validated jsonb (`live`, and `draft` while edits are
 * pending), shaped by TripContentSchema in lib/trip-model.js, because nothing
 * queries across days and the editor and the agent change it as a whole.
 * What IS queried is lifted out by Postgres into generated columns, so
 * "Kerala trips under ₹40,000 that are live" is one indexed query and can
 * never disagree with the content it came from.
 *
 * Moved here from `documents` (and from code, for the 34 original trips) on
 * 2026-11-03. The lifecycle (draft → publish → versions → archive) is
 * unchanged: lib/cms/trips.js.
 */
export const trips = pgTable(
  "trips",
  {
    id: id(),
    slug: text("slug").notNull(),
    kind: text("kind").notNull(), // group | customized
    status: text("status").notNull().default("draft"), // draft | internal | published | archived
    live: jsonb("live"),
    draft: jsonb("draft"),
    version: integer("version").notNull().default(0),
    // manual | code | duplicate | quotation | planner
    source: text("source").notNull().default("manual"),
    sourceRef: text("source_ref"),
    redirectTo: text("redirect_to"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedByName: text("published_by_name"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdByName: text("created_by_name"),
    updatedById: text("updated_by_id"),
    updatedByName: text("updated_by_name"),

    // Read from what is live, by Postgres. Never written by the app.
    title: text("title").generatedAlwaysAs(sql`(live ->> 'title')`),
    destination: text("destination").generatedAlwaysAs(sql`(live ->> 'destination')`),
    region: text("region").generatedAlwaysAs(sql`(live ->> 'region')`),
    theme: text("theme").generatedAlwaysAs(sql`(live ->> 'theme')`),
    // "6N / 7D" → 6. Null for a range like "5–7 days".
    nights: integer("nights").generatedAlwaysAs(sql`(nullif(substring(live ->> 'duration' from '(\\d+)\\s*N'), '')::integer)`),
    // Customized trips only; group prices live on their departures.
    fromPricePaise: bigint("from_price_paise", { mode: "bigint" }).generatedAlwaysAs(
      sql`(nullif((live ->> 'fromPrice'), '')::bigint * 100)`
    ),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("trips_slug_unique").on(t.slug),
    index("trips_status_idx").on(t.kind, t.status),
    index("trips_destination_idx").on(t.destination),
    check("trips_kind", sql`${t.kind} in ('group', 'customized')`),
    check("trips_status", sql`${t.status} in ('draft', 'internal', 'published', 'archived')`),
    check("trips_version_not_negative", sql`${t.version} >= 0`),
    // On the site or in the library means there is something to show.
    check("trips_live_when_visible", sql`${t.status} not in ('internal', 'published') or ${t.live} is not null`),
  ]
);

/** One immutable snapshot per publish, so a booking can show what it was sold on. */
export const tripVersions = pgTable(
  "trip_versions",
  {
    id: id(),
    // `${slug}@${version}`
    key: text("key").notNull(),
    tripSlug: text("trip_slug").notNull(),
    kind: text("kind").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    content: jsonb("content").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedByName: text("published_by_name"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("trip_versions_key_unique").on(t.key),
    index("trip_versions_trip_idx").on(t.tripSlug, t.version),
  ]
);

// ---------------------------------------------------------------------------
// Hotels and their rate cards (docs/design/ai-cofounder.md §2, phase 1c)
// ---------------------------------------------------------------------------

/**
 * A property we book: the supplier, its contact, its standard. Rates hang off
 * it by room type, meal plan and season, so a quotation can price a stay
 * from what was actually agreed with the hotel instead of from memory.
 */
export const hotels = pgTable(
  "hotels",
  {
    id: id(),
    name: text("name").notNull(),
    // The place it is in, as the trips name it ("Kashmir", "Spiti"). A link to
    // a destinations table comes when destinations move out of code (1d).
    destination: text("destination").notNull(),
    city: text("city"),
    // hotel | resort | homestay | houseboat | camp | villa | guesthouse
    category: text("category").notNull().default("hotel"),
    stars: integer("stars"),
    address: text("address"),
    contactPerson: text("contact_person"),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    notes: text("notes"),
    // A media library id, for quotations that show the property.
    imageId: text("image_id"),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("hotels_destination_idx").on(t.destination),
    // One record per property: "Hotel Deyzor" in Kaza entered twice would
    // split its rates across two rows.
    uniqueIndex("hotels_name_place_unique").on(sql`lower(${t.name})`, sql`lower(coalesce(${t.city}, ${t.destination}))`),
    check("hotels_stars_range", sql`${t.stars} is null or ${t.stars} between 1 and 5`),
  ]
);

/**
 * One price: a room type, a meal plan, a date range, what we pay and what we
 * sell at, per room per night. Overlapping ranges for the same room and plan
 * are refused in lib/cms/hotels.js, because two prices for one night would
 * make a quotation depend on which row was read first.
 */
export const hotelRates = pgTable(
  "hotel_rates",
  {
    id: id(),
    hotelId: text("hotel_id")
      .notNull()
      .references(() => hotels.id, { onDelete: "cascade" }),
    roomType: text("room_type").notNull(),
    // EP room only · CP breakfast · MAP breakfast + one meal · AP all meals
    mealPlan: text("meal_plan").notNull(),
    season: text("season"),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to").notNull(),
    costPaise: bigint("cost_paise", { mode: "bigint" }).notNull(),
    sellPaise: bigint("sell_paise", { mode: "bigint" }).notNull(),
    extraBedCostPaise: bigint("extra_bed_cost_paise", { mode: "bigint" }),
    extraBedSellPaise: bigint("extra_bed_sell_paise", { mode: "bigint" }),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [
    index("hotel_rates_hotel_idx").on(t.hotelId, t.validFrom),
    check("hotel_rates_meal_plan", sql`${t.mealPlan} in ('EP', 'CP', 'MAP', 'AP')`),
    check("hotel_rates_dates", sql`${t.validTo} >= ${t.validFrom}`),
    check("hotel_rates_cost_not_negative", sql`${t.costPaise} >= 0`),
    // Selling a room below what it costs us is a mistake, never a strategy
    // worth allowing silently. A real loss-leader goes in as a discount on
    // the quotation, where it shows.
    check("hotel_rates_sell_covers_cost", sql`${t.sellPaise} >= ${t.costPaise}`),
    check(
      "hotel_rates_extra_bed",
      sql`${t.extraBedCostPaise} is null or ${t.extraBedSellPaise} is null or ${t.extraBedSellPaise} >= ${t.extraBedCostPaise}`
    ),
  ]
);

// ---------------------------------------------------------------------------
// Visitor analytics — first-party and anonymous (docs/design/ai-cofounder.md)
// ---------------------------------------------------------------------------

/**
 * One visit: a browser's run of pages with no gap longer than 30 minutes.
 *
 * Anonymous by construction. The ids are random values the browser made up;
 * no name, phone, email or IP address is ever stored here. The IP is used
 * only for rate limiting and is never written. Channel and source are
 * classified once, on arrival (lib/analytics/classify.js), so every report
 * groups the same way.
 */
export const visits = pgTable(
  "visits",
  {
    // Made by the browser (crypto.randomUUID) so the pageview beacon can name
    // its visit without a round trip.
    id: text("id").primaryKey(),
    visitorId: text("visitor_id").notNull(),
    newVisitor: boolean("new_visitor").notNull().default(true),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),

    landingPath: text("landing_path").notNull(),
    referrerHost: text("referrer_host"),
    // organic | ai | social | paid | email | referral | direct
    channel: text("channel").notNull(),
    // google, chatgpt, instagram, a newsletter name… what the channel was.
    source: text("source").notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    // Ad click ids from the landing URL (gclid, gbraid, wbraid, fbclid…),
    // kept so a lead or booking from this visit can be reported back to the
    // ad platform that paid for the click.
    clickIds: jsonb("click_ids").$type<Record<string, string>>(),
    // The visitor said "Sure" to the cookie banner on this visit. Leads and
    // bookings are reported to the ad platforms only when this is true.
    adConsent: boolean("ad_consent").notNull().default(false),

    device: text("device").notNull(), // mobile | tablet | desktop
    browser: text("browser"),
    os: text("os"),
    // A country proxy that needs no IP lookup: Asia/Kolkata, Asia/Dubai…
    timezone: text("timezone"),
    language: text("language"),

    pageviews: integer("pageviews").notNull().default(0),
  },
  (t) => [
    index("visits_started_idx").on(t.startedAt),
    index("visits_channel_idx").on(t.channel, t.startedAt),
    index("visits_visitor_idx").on(t.visitorId),
    check("visits_pageviews_not_negative", sql`${t.pageviews} >= 0`),
  ]
);

/** One page seen within a visit, with how long and how far down. */
export const pageviews = pgTable(
  "pageviews",
  {
    // Browser-made too: the leave beacon updates this row by id.
    id: text("id").primaryKey(),
    visitId: text("visit_id")
      .notNull()
      .references(() => visits.id, { onDelete: "cascade" }),
    // Normalised: no query string, and share tokens replaced (/q/:token), so
    // a pageview can never leak a link that opens a customer's quotation.
    path: text("path").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    // Time the tab was visible, and the deepest scroll (0-100). Null until the
    // visitor leaves the page, and stays null if the browser never says so.
    durationMs: integer("duration_ms"),
    maxScroll: integer("max_scroll"),
  },
  (t) => [
    index("pageviews_visit_idx").on(t.visitId),
    index("pageviews_path_idx").on(t.path, t.at),
    index("pageviews_at_idx").on(t.at),
    check("pageviews_scroll_range", sql`${t.maxScroll} is null or ${t.maxScroll} between 0 and 100`),
    check("pageviews_duration_not_negative", sql`${t.durationMs} is null or ${t.durationMs} >= 0`),
  ]
);

/**
 * Things a visitor did: whatsapp_clicked, call_clicked, enquiry_submitted,
 * planner_used… The funnel the agent reads. Business events (a lead created,
 * a payment) stay in `events`; these are the website's.
 */
export const siteEvents = pgTable(
  "site_events",
  {
    id: id(),
    visitId: text("visit_id").references(() => visits.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    path: text("path"),
    props: jsonb("props").notNull().default(sql`'{}'::jsonb`),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("site_events_name_idx").on(t.name, t.at),
    index("site_events_visit_idx").on(t.visitId),
  ]
);

/** Site content overrides — the inline CMS. */
export const contentOverrides = pgTable("content_overrides", {
  key: text("key").primaryKey(),
  text: text("text"),
  style: jsonb("style"),
  image: text("image"),
  hidden: boolean("hidden").notNull().default(false),
  updatedById: text("updated_by_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});


/**
 * Document-shaped collections.
 *
 * Some things the admin saves are not rows with columns — a built page's block
 * tree, a menu, a trip override, a chat interest. They were living in
 * `content/*.json`, which is fine on a laptop and **ephemeral on a serverless
 * deploy**: every trip price the admin published was lost on the next deploy.
 * The same data-loss class that moved the CRM onto Postgres in the first place.
 *
 * One table rather than five, because the shape is identical and the
 * alternative is a migration every time a new editable thing appears.
 *
 * The payload is jsonb, so it is queryable if it ever needs to be, and the
 * (collection, key) pair is unique so an upsert has something to target.
 */
export const documents = pgTable(
  "documents",
  {
    id: id(),
    collection: text("collection").notNull(),
    // The natural key within the collection — a slug, a page path, a
    // conversation id. Null for rows that have no natural key of their own.
    key: text("key"),
    data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("documents_collection_key_unique").on(t.collection, t.key),
    index("documents_collection_idx").on(t.collection),
  ]
);

/** Trip and destination overrides from the admin catalogue editor. */
export const catalogueOverrides = pgTable(
  "catalogue_overrides",
  {
    id: id(),
    kind: text("kind").notNull(), // "trip" | "destination"
    slug: text("slug").notNull(),
    data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [uniqueIndex("catalogue_overrides_kind_slug_unique").on(t.kind, t.slug)]
);

// ---------------------------------------------------------------------------
// Partner agents (marketplace phase 1, step 1: agents and trip assignment)
// ---------------------------------------------------------------------------

/** Raw bytes. KYC papers live in Postgres so they are private and backed up with everything else. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/**
 * A travel company that runs YaadiGo trips on the ground.
 *
 * Not a staff `users` row on purpose: agents are outside the company, sign in
 * at /partner with their own cookie, and must never appear on the Team screen
 * or be one permission tick away from the CRM.
 *
 * Lifecycle: applied -> approved (papers checked) -> suspended | removed.
 */
export const agents = pgTable(
  "agents",
  {
    id: id(),
    businessName: text("business_name").notNull(),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    city: text("city"),
    // Where they run trips, as they describe it ("Uttarakhand", "Spiti").
    regions: jsonb("regions").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    yearsInBusiness: integer("years_in_business"),
    website: text("website"),
    about: text("about"),
    // GST: a GSTIN, or their word that they are under the threshold. Either
    // is needed before the first payout (agents-shared gstReadyForPayout).
    gstin: text("gstin"),
    gstStatus: text("gst_status").notNull().default("unknown"),

    status: text("status").notNull().default("applied"),
    statusNote: text("status_note"),
    // Their usual rate; each trip assignment carries its own copy.
    commissionBps: integer("commission_bps").notNull().default(1500),

    passwordHash: text("password_hash"),
    resetTokenHash: text("reset_token_hash"),
    resetExpiresAt: timestamp("reset_expires_at", { withTimezone: true }),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),

    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedByName: text("approved_by_name"),
    // When the agent said they want a TechYaadi website and CRM. Null = not asked.
    techyaadiInterestAt: timestamp("techyaadi_interest_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("agents_email_unique").on(sql`lower(${t.email})`),
    index("agents_status_idx").on(t.status),
    check("agents_status", sql`${t.status} in ('applied', 'approved', 'suspended', 'removed')`),
    check("agents_commission_range", sql`${t.commissionBps} between 1500 and 2000`),
    uniqueIndex("agents_gstin_unique").on(t.gstin).where(sql`${t.gstin} is not null`),
    check("agents_gst_status", sql`${t.gstStatus} in ('registered', 'below_threshold', 'unknown')`),
    // A GSTIN is exactly what "registered" means; the two cannot drift apart.
    check("agents_gstin_matches_status", sql`(${t.gstStatus} = 'registered') = (${t.gstin} is not null)`),
  ]
);

/**
 * One KYC paper. The bytes sit in `data`; lists select every column but that.
 * A paper is checked by staff (verified / rejected with a reason) and can
 * carry an expiry date, so a lapsed registration shows up before a trip runs.
 */
export const agentDocuments = pgTable(
  "agent_documents",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    expiresOn: date("expires_on"),
    status: text("status").notNull().default("pending"),
    reviewNote: text("review_note"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("agent_documents_agent_idx").on(t.agentId, t.kind),
    check("agent_documents_status", sql`${t.status} in ('pending', 'verified', 'rejected')`),
    check("agent_documents_size", sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= 5242880`),
  ]
);

/**
 * Who runs a trip. One main agent and at most one backup per trip at a time,
 * enforced by Postgres. Rows are never deleted: ending an assignment stamps
 * `ended_at`, so the history of who ran a trip survives a hand-over.
 *
 * An assignment starts `pending` and becomes `active` only when the agent
 * accepts the trip agreement in their dashboard.
 */
export const tripAgents = pgTable(
  "trip_agents",
  {
    id: id(),
    tripSlug: text("trip_slug").notNull(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "restrict" }),
    role: text("role").notNull(), // main | backup
    status: text("status").notNull().default("pending"), // pending | active | ended
    commissionBps: integer("commission_bps").notNull(),
    // Set when YaadiGo and the agent agree a fixed fee per booking for this
    // trip instead of a percentage (rupees). Null means commissionBps applies.
    commissionFixed: integer("commission_fixed"),
    startsOn: date("starts_on"),
    endsOn: date("ends_on"),
    note: text("note"),

    agreementVersion: text("agreement_version").notNull(),
    agreementAcceptedAt: timestamp("agreement_accepted_at", { withTimezone: true }),
    agreementAcceptedByName: text("agreement_accepted_by_name"),
    agreementAcceptedIp: text("agreement_accepted_ip"),

    assignedByName: text("assigned_by_name"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedByName: text("ended_by_name"),
    endedReason: text("ended_reason"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("trip_agents_one_live_per_role")
      .on(t.tripSlug, t.role)
      .where(sql`${t.endedAt} is null`),
    // The backup cannot be the main agent: a backup who is also the main
    // covers nothing.
    uniqueIndex("trip_agents_one_live_seat_per_agent")
      .on(t.tripSlug, t.agentId)
      .where(sql`${t.endedAt} is null`),
    index("trip_agents_agent_idx").on(t.agentId, t.status),
    check("trip_agents_role", sql`${t.role} in ('main', 'backup')`),
    check("trip_agents_status", sql`${t.status} in ('pending', 'active', 'ended')`),
    check("trip_agents_commission_range", sql`${t.commissionBps} between 1500 and 2000`),
    check("trip_agents_ended_consistent", sql`(${t.status} = 'ended') = (${t.endedAt} is not null)`),
    check(
      "trip_agents_active_has_agreement",
      sql`${t.status} <> 'active' or ${t.agreementAcceptedAt} is not null`
    ),
    check("trip_agents_dates", sql`${t.endsOn} is null or ${t.startsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
  ]
);

/** What happened to an agent, in order: applied, paper checked, approved, assigned... */
export const agentActivity = pgTable(
  "agent_activity",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    tripSlug: text("trip_slug"),
    type: text("type").notNull(),
    actorName: text("actor_name"),
    note: text("note"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agent_activity_agent_idx").on(t.agentId, t.at)]
);

/**
 * A partner agent's new departure, or a change to one, waiting for YaadiGo.
 *
 * Dates, sharing prices, the booking amount and the policy change what a
 * traveller pays or agrees to, so staff see them before they go live. Seats
 * and the run rules skip this queue. The departure itself stays in the trip's
 * document (lib/cms/seats.js); this row is the proposal and its outcome, kept
 * after review as the record of who changed what.
 */
export const departureChanges = pgTable(
  "departure_changes",
  {
    id: id(),
    tripSlug: text("trip_slug").notNull(),
    // Null for a new departure until it is approved and given its id.
    departureId: text("departure_id"),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(), // add | edit
    status: text("status").notNull().default("pending"), // pending | approved | returned | withdrawn
    proposed: jsonb("proposed").notNull(),
    // What was live when the change was proposed, for the side-by-side view.
    previous: jsonb("previous"),
    commissionBps: integer("commission_bps").notNull(),
    commissionFixed: integer("commission_fixed"),
    note: text("note"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("departure_changes_status_idx").on(t.status, t.createdAt),
    index("departure_changes_trip_idx").on(t.tripSlug),
    // One open change per departure, and one open new date per trip and
    // start day: two drafts of the same thing would be reviewed twice.
    uniqueIndex("departure_changes_one_pending_edit")
      .on(t.tripSlug, t.departureId)
      .where(sql`${t.status} = 'pending' and ${t.departureId} is not null`),
    uniqueIndex("departure_changes_one_pending_add")
      .on(t.tripSlug, sql`(${t.proposed} ->> 'start')`)
      .where(sql`${t.status} = 'pending' and ${t.kind} = 'add'`),
    check("departure_changes_kind", sql`${t.kind} in ('add', 'edit')`),
    check("departure_changes_status", sql`${t.status} in ('pending', 'approved', 'returned', 'withdrawn')`),
    check("departure_changes_edit_has_departure", sql`${t.kind} <> 'edit' or ${t.departureId} is not null`),
    check("departure_changes_approved_has_departure", sql`${t.status} <> 'approved' or ${t.departureId} is not null`),
    // Sent back means told why.
    check("departure_changes_returned_has_note", sql`${t.status} <> 'returned' or ${t.note} is not null`),
    check("departure_changes_reviewed", sql`${t.status} not in ('approved', 'returned') or ${t.reviewedAt} is not null`),
  ]
);

/**
 * Money YaadiGo has sent to an agent for one departure (lib/marketplace).
 *
 * What is OWED is derived from bookings and payments, like seats; this table
 * is only what was actually transferred, with the bank's reference, so the
 * statement can show paid against owed. A transfer is made in the bank, by a
 * person, and recorded here afterwards: nothing in the app moves money.
 * A mistaken entry is reversed by a negative one, never edited away.
 */
export const agentPayouts = pgTable(
  "agent_payouts",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "restrict" }),
    tripSlug: text("trip_slug").notNull(),
    departureId: text("departure_id").notNull(),
    tranche: text("tranche").notNull(), // before | after
    amountPaise: bigint("amount_paise", { mode: "bigint" }).notNull(),
    reference: text("reference").notNull(),
    paidOn: date("paid_on").notNull(),
    note: text("note"),
    recordedByName: text("recorded_by_name").notNull(),
    ...timestamps,
  },
  (t) => [
    index("agent_payouts_agent_idx").on(t.agentId, t.paidOn),
    index("agent_payouts_departure_idx").on(t.tripSlug, t.departureId),
    check("agent_payouts_tranche", sql`${t.tranche} in ('before', 'after')`),
    check("agent_payouts_not_zero", sql`${t.amountPaise} <> 0`),
    // A reversal says why.
    check("agent_payouts_reversal_has_note", sql`${t.amountPaise} > 0 or ${t.note} is not null`),
  ]
);

// ---------------------------------------------------------------------------
// Custom-trip leads sold to agents (marketplace phase 1, step 7)
// ---------------------------------------------------------------------------

/**
 * Keys an agent's own systems (the TechYaadi CRM, or their own) use to read
 * their YaadiGo bookings, leads and payouts. Only a SHA-256 of the key is
 * kept; the key itself is shown once, when it is made.
 */
export const agentApiKeys = pgTable(
  "agent_api_keys",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("agent_api_keys_hash_unique").on(t.keyHash), index("agent_api_keys_agent_idx").on(t.agentId)]
);

/**
 * Where YaadiGo sends an agent's events (a booking, a payout, a lead), signed
 * with HMAC-SHA256. One address per agent. The signing secret is stored
 * encrypted with YAADIGO_SECRETS_KEY, because signing needs it back.
 */
export const agentWebhooks = pgTable(
  "agent_webhooks",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    secretEnc: text("secret_enc").notNull(),
    status: text("status").notNull().default("active"), // active | paused
    lastDeliveredAt: timestamp("last_delivered_at", { withTimezone: true }),
    lastError: text("last_error"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("agent_webhooks_agent_unique").on(t.agentId),
    check("agent_webhooks_status", sql`${t.status} in ('active', 'paused')`),
  ]
);

/**
 * An enquiry YaadiGo chose to sell rather than run itself. What agents see
 * before buying is `request`, written for them with no contact details; the
 * lead's name, phone and email unlock only on purchase.
 */
export const leadListings = pgTable(
  "lead_listings",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("listed"), // listed | withdrawn
    priceCredits: integer("price_credits").notNull(),
    maxBuyers: integer("max_buyers").notNull(),
    firstName: text("first_name").notNull(),
    destination: text("destination").notNull(),
    request: text("request").notNull(),
    // What agents filter the market by. Set from the lead when listed and
    // checked by staff; any may be empty.
    travelMonth: text("travel_month"), // YYYY-MM
    groupSize: integer("group_size"),
    budgetBand: text("budget_band"), // lib/planner BUDGET_BANDS values
    tripType: text("trip_type"), // family | couple | friends | solo | corporate | other
    source: text("source"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    // The agent tied up for this destination sees it alone until then.
    firstLookAgentId: text("first_look_agent_id").references(() => agents.id, { onDelete: "set null" }),
    firstLookUntil: timestamp("first_look_until", { withTimezone: true }),
    listedByName: text("listed_by_name").notNull(),
    ...timestamps,
  },
  (t) => [
    // One live listing per lead; a withdrawn one can be listed again.
    uniqueIndex("lead_listings_one_live").on(t.leadId).where(sql`${t.status} = 'listed'`),
    index("lead_listings_status_idx").on(t.status, t.createdAt),
    check("lead_listings_status", sql`${t.status} in ('listed', 'withdrawn')`),
    check("lead_listings_price", sql`${t.priceCredits} > 0`),
    check("lead_listings_buyers", sql`${t.maxBuyers} between 1 and 10`),
  ]
);

export const leadPurchases = pgTable(
  "lead_purchases",
  {
    id: id(),
    listingId: text("listing_id")
      .notNull()
      .references(() => leadListings.id, { onDelete: "restrict" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "restrict" }),
    priceCredits: integer("price_credits").notNull(),
    // Where the agent has got to with the traveller.
    progress: text("progress").notNull().default("new"), // new | contacted | quoted | won | lost
    // A bad lead reported in time is credited back; the reason stays.
    creditReason: text("credit_reason"),
    creditedAt: timestamp("credited_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("lead_purchases_once").on(t.listingId, t.agentId),
    index("lead_purchases_agent_idx").on(t.agentId, t.createdAt),
    check("lead_purchases_progress", sql`${t.progress} in ('new', 'contacted', 'quoted', 'won', 'lost')`),
  ]
);

/**
 * An agent's lead credits, as entries. The balance is their sum, so it can
 * never drift from what happened. Credits come in packs (50, 100 or 200
 * leads); `value_paise` carries what they are worth to the books.
 */
export const agentWallet = pgTable(
  "agent_wallet",
  {
    id: id(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "restrict" }),
    credits: integer("credits").notNull(),
    kind: text("kind").notNull(), // topup | bonus | purchase | creditback | adjustment
    purchaseId: text("purchase_id").references(() => leadPurchases.id, { onDelete: "restrict" }),
    paidPaise: bigint("paid_paise", { mode: "bigint" }),
    // What these credits are worth to the books, signed like `credits`. A
    // pack is worth what was paid for it, a bonus nothing, and a spent credit
    // the average of what the agent holds. Null on older rows: ₹1 a credit.
    valuePaise: bigint("value_paise", { mode: "bigint" }),
    reference: text("reference"),
    note: text("note"),
    recordedByName: text("recorded_by_name"),
    ...timestamps,
  },
  (t) => [
    index("agent_wallet_agent_idx").on(t.agentId, t.createdAt),
    check("agent_wallet_kind", sql`${t.kind} in ('topup', 'bonus', 'purchase', 'creditback', 'adjustment')`),
    check("agent_wallet_not_zero", sql`${t.credits} <> 0`),
    check("agent_wallet_sign", sql`(${t.kind} = 'purchase') = (${t.credits} < 0) or ${t.kind} = 'adjustment'`),
    check("agent_wallet_purchase_link", sql`${t.kind} not in ('purchase', 'creditback') or ${t.purchaseId} is not null`),
    check(
      "agent_wallet_value_sign",
      sql`${t.valuePaise} is null or ${t.valuePaise} = 0 or (${t.valuePaise} > 0) = (${t.credits} > 0)`
    ),
  ]
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export const usersRelations = relations(users, ({ many }) => ({
  ownedLeads: many(leads),
  notifications: many(notifications),
}));

export const leadsRelations = relations(leads, ({ one, many }) => ({
  owner: one(users, { fields: [leads.ownerId], references: [users.id] }),
  quotations: many(quotations),
  bookings: many(bookings),
}));

export const quotationsRelations = relations(quotations, ({ one }) => ({
  lead: one(leads, { fields: [quotations.leadId], references: [leads.id] }),
  owner: one(users, { fields: [quotations.ownerId], references: [users.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  lead: one(leads, { fields: [bookings.leadId], references: [leads.id] }),
  quotation: one(quotations, { fields: [bookings.quotationId], references: [quotations.id] }),
  departure: one(departures, { fields: [bookings.departureId], references: [departures.id] }),
  salesOwner: one(users, { fields: [bookings.salesOwnerId], references: [users.id] }),
  opsOwner: one(users, { fields: [bookings.opsOwnerId], references: [users.id] }),
  payments: many(payments),
  services: many(bookingServices),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  booking: one(bookings, { fields: [payments.bookingId], references: [bookings.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  booking: one(bookings, { fields: [invoices.bookingId], references: [bookings.id] }),
}));

export const bookingServicesRelations = relations(bookingServices, ({ one }) => ({
  booking: one(bookings, { fields: [bookingServices.bookingId], references: [bookings.id] }),
}));

/**
 * Seats kept off sale for a while: a salesperson's hold for a lead (48 hours)
 * or an online checkout waiting for payment (minutes). A real table since
 * 2026-12-15; it used to be a document collection. Written only under the
 * trip's lock (lib/cms/seats.js). Expiry needs no job: a hold past
 * `expires_at` stops counting.
 */
export const seatHolds = pgTable(
  "seat_holds",
  {
    id: id(),
    ref: text("ref").notNull(),
    kind: text("kind").notNull().default("sales"), // sales | checkout
    // The secret in a traveller's ticket link (checkout holds only).
    token: text("token"),
    tripSlug: text("trip_slug").notNull(),
    departureId: text("departure_id").notNull(),
    seats: integer("seats").notNull(),
    status: text("status").notNull().default("active"), // active | released | converted
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    name: text("name").notNull().default(""),
    phone: text("phone").notNull().default(""),
    note: text("note"),
    leadId: text("lead_id"),
    bookingId: text("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    // Checkout holds snapshot the trip's agent and YaadiGo's fee.
    agentId: text("agent_id"),
    commissionBps: integer("commission_bps"),
    commissionFixed: integer("commission_fixed"),
    payInFull: boolean("pay_in_full").notNull().default(false),
    // The offer this checkout was priced with, and when YaadiGo's part of it
    // was put on the booking. Without these the discount shown was never given.
    couponCode: text("coupon_code"),
    discountPaise: bigint("discount_paise", { mode: "bigint" }).notNull().default(sql`0`),
    offerRecordedAt: timestamp("offer_recorded_at", { withTimezone: true }),
    payUrl: text("pay_url"),
    paymentLinkId: text("payment_link_id"),
    heldById: text("held_by_id"),
    heldByName: text("held_by_name"),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releasedByName: text("released_by_name"),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    // Paid after the hold had run out, and seats were still free.
    late: boolean("late").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("seat_holds_ref_unique").on(t.ref),
    uniqueIndex("seat_holds_token_unique").on(t.token),
    index("seat_holds_trip_idx").on(t.tripSlug, t.status),
    index("seat_holds_booking_idx").on(t.bookingId),
    check("seat_holds_seats_positive", sql`${t.seats} > 0`),
    check("seat_holds_kind", sql`${t.kind} in ('sales', 'checkout')`),
    check("seat_holds_status", sql`${t.status} in ('active', 'released', 'converted')`),
  ]
);

/**
 * The money journal: every rupee that moves, as balanced lines that can only
 * be added, never changed. Each posting is a set of lines sharing
 * `posting_key` whose amounts sum to zero (a deferred trigger checks this at
 * commit). Positive is a debit, negative a credit: a payment is +X on
 * gateway and -X on traveller_held (held for the traveller).
 *
 * Payments and agent payouts post themselves through database triggers
 * (drizzle/0017), so no code path can record money and forget the journal.
 * A mistake is fixed with a reversing posting, never an edit.
 */
export const LEDGER_ACCOUNTS = [
  "gateway", // money sitting with Razorpay
  "bank", // YaadiGo's bank account
  "cash", // cash in hand
  "traveller_held", // travellers' money YaadiGo holds until it is earned or paid on
  "agent_payable", // owed to agents
  "agent_receivable", // owed by agents
  "platform_fee", // YaadiGo's earnings
  "lead_wallet", // agents' prepaid lead money
  "gst_payable", // GST charged on YaadiGo's commission, owed to the government
  "tcs_payable", // GST TCS kept from agents, owed to the government
] as const;

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    postingKey: text("posting_key").notNull(),
    line: integer("line").notNull(),
    kind: text("kind").notNull(), // payment | payment_removed | payout | adjustment | reversal | ...
    account: text("account").notNull(),
    amountPaise: bigint("amount_paise", { mode: "bigint" }).notNull(),
    bookingId: text("booking_id"),
    paymentId: text("payment_id"),
    payoutId: text("payout_id"),
    agentId: text("agent_id"),
    tripSlug: text("trip_slug"),
    departureId: text("departure_id"),
    reversalOf: text("reversal_of"),
    memo: text("memo"),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ledger_entries_posting_line").on(t.postingKey, t.line),
    index("ledger_entries_account_idx").on(t.account, t.createdAt),
    index("ledger_entries_booking_idx").on(t.bookingId),
    index("ledger_entries_agent_idx").on(t.agentId, t.departureId),
    check("ledger_entries_not_zero", sql`${t.amountPaise} <> 0`),
    check(
      "ledger_entries_account",
      sql`${t.account} in ('gateway', 'bank', 'cash', 'traveller_held', 'agent_payable', 'agent_receivable', 'platform_fee', 'lead_wallet', 'gst_payable', 'tcs_payable')`
    ),
  ]
);


// ---------------------------------------------------------------------------
// Audit log — who did what to accounts, access and money. Append-only: a
// trigger (migration 0022) refuses updates and deletes, so nobody, staff or
// code, can tidy away an entry.
// ---------------------------------------------------------------------------

export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    action: text("action").notNull(),
    // Who: a staff user, or nobody yet (a failed sign-in names only the email typed).
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    // What it touched: a kind ("user", "agent", "payout") and its id.
    targetType: text("target_type"),
    targetId: text("target_id"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    ip: text("ip"),
  },
  (t) => [
    index("audit_log_at_idx").on(t.at),
    index("audit_log_actor_idx").on(t.actorId, t.at),
    index("audit_log_target_idx").on(t.targetType, t.targetId),
  ]
);
