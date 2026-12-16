#!/usr/bin/env node
/**
 * Local-only sample data: `npm run db:seed-sample`.
 *
 * Fills an empty local database with two approved partner agents (with
 * logins), trip assignments, departures, leads, bookings and one lead for
 * sale, so every screen has something on it. All names, phones and emails
 * are made up. It refuses to run against anything but a local database.
 */

import { readFileSync, existsSync } from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";

function loadEnvLocal() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("base64");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${salt}$${derived.toString("base64")}`;
}

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const id = () => crypto.randomUUID();
const firstWord = (name) => name.split(" ")[0].toLowerCase();
const AGENT_PASSWORD = "partner-demo-123";

async function main() {
  loadEnvLocal();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "[::1]", ""].includes(host)) {
    throw new Error(`Refusing to seed ${host}: sample data is for a local database only.`);
  }
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [{ n }] = await sql`select count(*)::int as n from agents where email like '%@example.test'`;
    if (n > 0) {
      console.log("Sample data is already there. Nothing to do.");
      return;
    }
    const hash = hashPassword(AGENT_PASSWORD);
    const agents = [
      { id: id(), business: "Peak Trails Holidays", contact: "Ravi Thakur", email: "peak@example.test", city: "Manali", regions: ["Himachal", "Ladakh"] },
      { id: id(), business: "Coastline Journeys", contact: "Meera Nair", email: "coast@example.test", city: "Kochi", regions: ["Kerala", "Goa"] },
    ];
    await sql.begin(async (tx) => {
      for (const a of agents) {
        await tx`insert into agents (id, business_name, contact_name, email, phone, city, regions, gst_status, status, commission_bps, password_hash, approved_at, approved_by_name)
          values (${a.id}, ${a.business}, ${a.contact}, ${a.email}, '9000000000', ${a.city}, ${tx.json(a.regions)}, 'unknown', 'approved', 1500, ${hash}, now(), 'Sample seed')`;
        await tx`insert into agent_wallet (id, agent_id, credits, kind, note, recorded_by_name)
          values (${id()}, ${a.id}, 20, 'bonus', 'Sample credits', 'Sample seed')`;
      }
      const assign = [
        [agents[0].id, "himachal-monsoon-trail"],
        [agents[0].id, "ladakh-high-passes"],
        [agents[1].id, "kerala-backwaters-trail"],
        [agents[1].id, "goa-beach-weekend"],
      ];
      for (const [agentId, slug] of assign) {
        await tx`insert into trip_agents (id, trip_slug, agent_id, role, status, commission_bps, agreement_version, agreement_accepted_at, agreement_accepted_by_name, assigned_by_name, starts_on)
          values (${id()}, ${slug}, ${agentId}, 'main', 'active', 1500, 'v1', now(), 'Sample seed', 'Sample seed', ${day(0)})`;
      }
      const deps = [];
      for (const [slug, offset, price, seats, left] of [
        ["himachal-monsoon-trail", 20, 1499900, 20, 12],
        ["ladakh-high-passes", 35, 2899900, 16, 3],
        ["kerala-backwaters-trail", 25, 1899900, 18, 18],
        ["goa-beach-weekend", 12, 999900, 24, 9],
      ]) {
        const d = { id: id(), slug, start: day(offset), price };
        deps.push(d);
        await tx`insert into departures (id, trip_slug, start_date, end_date, price_paise, seats_total, seats_left, published)
          values (${d.id}, ${slug}, ${d.start}, ${day(offset + 5)}, ${price}, ${seats}, ${left}, true)`;
      }
      const leads = [
        { name: "Aarav Sharma", destination: "Spiti", message: "Group of 6 friends, want a custom 7-day road trip in June.", status: "new" },
        { name: "Isha Verma", destination: "Kerala", message: "Honeymoon, 5 nights, houseboat one night.", status: "contacted" },
        { name: "Kabir Singh", destination: "Ladakh", message: "Bike trip for 4, need rental bikes.", status: "qualified" },
      ];
      const leadIds = [];
      for (const l of leads) {
        const lid = id();
        leadIds.push(lid);
        await tx`insert into leads (id, name, phone, email, destination, message, source, status)
          values (${lid}, ${l.name}, '9111111111', ${firstWord(l.name) + "@example.test"}, ${l.destination}, ${l.message}, 'website', ${l.status})`;
      }
      await tx`insert into lead_listings (id, lead_id, status, price_credits, max_buyers, first_name, destination, request, listed_by_name)
        values (${id()}, ${leadIds[0]}, 'listed', 5, 3, 'Aarav', 'Spiti', 'Group of 6, custom 7-day road trip in June.', 'Sample seed')`;
      const bookings = [
        { dep: deps[0], title: "Himachal Monsoon Trail", name: "Priya Patel", travellers: 2, status: "confirmed", paid: 400000 },
        { dep: deps[3], title: "Goa Beach Weekend", name: "Rohan Das", travellers: 3, status: "requested", paid: 0 },
      ];
      let ref = 1;
      for (const b of bookings) {
        const total = b.dep.price * b.travellers;
        await tx`insert into bookings (id, reference, source, departure_id, trip_slug, status, name, phone, email, trip_title, travellers, departure_start, total_paise, per_person_paise, advance_paise, balance_paise, collected_paise)
          values (${id()}, ${"YG-SAMPLE-" + ref++}, 'website', ${b.dep.id}, ${b.dep.slug}, ${b.status}, ${b.name}, '9222222222', ${firstWord(b.name) + "@example.test"}, ${b.title}, ${b.travellers}, ${b.dep.start}, ${total}, ${b.dep.price}, ${b.paid}, ${total - b.paid}, ${b.paid})`;
      }
    });
    console.log("Sample data added.");
    console.log(`Partner logins: peak@example.test and coast@example.test, password ${AGENT_PASSWORD}`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
