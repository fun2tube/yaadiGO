// Guides written on 25 Dec 2026 for the four places people ask about most.
//
// House rules for this file:
//   - Trip prices are never typed in. {{price:slug}} and "::trips" read the live
//     catalogue, so a guide cannot quote an old price.
//   - Every road, permit, weather or health fact carries a [n] that points to a
//     page in `sources`, opened on the date given there.
//   - No traveller stories, reviews or booking counts. We have none to quote.
import { textToBody } from "@/lib/blog/shared";

const READ = "25 Dec 2026";
const S = {
  hpRoads: { label: "Lahaul and Spiti district: how to reach", url: "https://hplahaulspiti.nic.in/how-to-reach/" },
  kunzum2026: { label: "Kunzum Pass route opens after six months, May 2026", url: "https://newswav.com/article/himachal-kunzum-pass-route-to-spiti-opens-after-6-month-closure-A2605_7EKLFx" },
  kunzumClosed: { label: "The Tribune: Gramphu-Kaza highway closed for winter, Nov 2024", url: "https://www.tribuneindia.com/news/himachal/gramphu-kaza-highway-officially-closed-for-traffic-via-kunzum-pass/amp" },
  chandratal: { label: "The Tribune: Chandratal reopens, 30 May 2026", url: "https://www.tribuneindia.com/news/himachal/chandertal-lake-reopens-for-tourists-after-winter-closure/" },
  spitiTourism: { label: "Incredible India: Spiti Valley", url: "https://www.incredibleindia.gov.in/en/himachal-pradesh/spiti-valley" },
  cdc: { label: "CDC Yellow Book: high-altitude travel and altitude illness", url: "https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/high-altitude-travel-and-altitude-illness.html" },
  leh48: { label: "Leh district: 48 hours of acclimatisation", url: "https://leh.nic.in/48-hours-acclimatization-for-tourists-arriving-in-leh/" },
  lehHealth: { label: "Leh permit portal: health advisory", url: "https://www.lahdclehpermit.in/healthadvisory" },
  lehPortal: { label: "Leh permit and fee portal", url: "https://www.lahdclehpermit.in/" },
  lehFees: { label: "Discover With Dheeraj: Ladakh fees, updated 22 Nov 2026", url: "https://discoverwithdheeraj.com/how-to-get-ladakh-inner-line-permits-online/" },
  lehTaxi: { label: "Discover With Dheeraj: Leh taxi union rates", url: "https://discoverwithdheeraj.com/leh-ladakh-taxi-rates/" },
  lehBus: { label: "The Tribune: HRTC Delhi-Leh bus, May 2026", url: "https://www.tribuneindia.com/news/himachal/hrtc-to-resume-delhi-leh-bus-service-via-keylong-on-may-26/" },
  lehClimate: { label: "Climates to Travel: Leh", url: "https://climatestotravel.com/climate/india/leh" },
  manaliLeh2026: { label: "Manali-Leh highway reopens, 12 May 2026", url: "https://newswav.com/article/bro-reopens-manali-leh-national-highway-after-42-day-clear-up-A2605_mRSsjM" },
  zojila: { label: "Greater Kashmir: Zojila stays open in winter, Jan 2026", url: "https://www.greaterkashmir.com/kashmir/zojila-pass-defies-winter-closure-this-season" },
  manaliClimate: { label: "Climates to Travel: Manali", url: "https://climatestotravel.com/climate/india/manali" },
  rohtang: { label: "Rohtang permit portal: fees and daily limits", url: "https://rohtangpermits.hp.gov.in/Home/InformatoryScreen" },
  atalSnow: { label: "ThePrint: vehicles stuck in snow near Atal Tunnel, 5 Dec 2026", url: "https://theprint.in/india/over-200-vehicles-stuck-in-snow-near-atal-tunnel-rescued-stranded-tourists-narrate-plight/3118776/" },
  indiahikes: { label: "Indiahikes: Kedarkantha winter trek guide", url: "https://indiahikes.com/ultimate-guide-kedarkantha-winter-trek" },
  emergency: { label: "Incredible India: emergency numbers", url: "https://incredibleindia.gov.in/en/emergency" },
};
const from = (...keys) => keys.map((k) => ({ ...S[k], read: READ }));

const guide = ({ text, ...post }) => ({ date: "2026-12-25", category: "guides", ...post, body: textToBody(text) });

export const guides = [
  guide({
    slug: "spiti-trip-cost-from-delhi",
    title: "What does a Spiti trip cost from Delhi?",
    seoTitle: "Spiti Trip Cost from Delhi: Real Package Prices",
    excerpt: "Live prices for our Spiti trips from Delhi, Shimla and Manali, what they leave out, and how to pay less without cutting nights.",
    tags: ["Spiti", "Cost", "Delhi"],
    about: ["spiti"],
    trips: ["spiti-valley-circuit", "budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price"],
    sources: from("hpRoads", "spitiTourism"),
    text: `
A seven-day Spiti trip from Delhi starts at {{price:budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price}} per person with us, on a shared basis, with travel, stays, breakfast and dinner. The nine-day group circuit starts at {{price:spiti-valley-circuit}} from Shimla. Lunches, entry tickets and your own spending come on top.

## Every Spiti trip we sell, with today's price

::trips budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price, spiti-valley-tour-package-from-delhi, wintry-wilderness-escape-in-the-snow-clad-spiti-valley, spiti-valley-himalayan-backpacking-expedition, spiti-valley-winter-expedition-ultimate-snow-adventure-trip, manali-to-spiti-5-day-himalayan-adventure, spiti-valley-circuit-adventure-with-manali, spiti-valley-circuit

These are starting prices per person. For the private trips, your final quote moves with the dates, the hotels and how many of you share the car.

## Why the same valley has such different prices

- Where the trip starts. A trip from Delhi carries two long road days in its price. A trip from Manali or Shimla looks cheaper or shorter, but you still pay to reach there.
- How many days you get. Shimla to Kaza alone is 412 km and about 20 hours of driving, without the night halt. [1] A five-day trip spends most of its time on the road.
- Summer or winter. Winter trips need vehicles fit for snow and come back the same way they went in, because the Manali side is shut.
- How many share. A car costs the same for three people as for six.

## What you will pay on top

- Lunch every day, tea and snacks
- Entry fees at monasteries, unless your trip lists them as included
- Travel insurance
- Extra nights if a road closes. No trip price covers this, so keep some money and a spare day.
- GST where the trip page says it is extra

Indian citizens need no permit to enter Spiti. Foreign visitors coming through Kinnaur need an Inner Line Permit, which is issued at Reckong Peo. [2]

## Three ways to spend less

- Go with three friends or more. One car split four ways is the largest saving on this route.
- Take homestays instead of hotels in Kaza and the high villages.
- Choose the Shimla side both ways if you do not mind missing Chandratal. It cuts the roughest stretch.

> Do not save money by cutting a day. The valley is high and the drives are long, and a rushed Spiti trip is mostly a car seat.
`,
    faqs: [
      { q: "What is the cheapest Spiti package from Delhi?", a: "On YaadiGo it is the seven-day budget trip, from {{price:budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price}} per person with travel, shared stays, breakfast and dinner. The five-day trip from Delhi starts at {{price:spiti-valley-tour-package-from-delhi}}." },
      { q: "How much cash should I carry in Spiti?", a: "Enough for lunches, entry tickets and at least one extra night. Do not count on finding a working ATM or a phone signal for UPI in the villages." },
      { q: "Is Spiti cheaper from Manali or from Shimla?", a: "Our five-day trip from Manali starts at {{price:manali-to-spiti-5-day-himalayan-adventure}} and the winter trip from Shimla at {{price:spiti-valley-winter-expedition-ultimate-snow-adventure-trip}}. Add your travel to the starting town before you compare." },
    ],
  }),

  guide({
    slug: "best-time-to-visit-spiti",
    title: "Best time to visit Spiti, month by month",
    excerpt: "Which months open the full circuit and Chandratal, when Spiti turns white, and the weeks when the plan can go wrong.",
    tags: ["Spiti", "Best time", "Chandratal"],
    about: ["spiti"],
    trips: ["spiti-valley-circuit", "wintry-wilderness-escape-in-the-snow-clad-spiti-valley"],
    sources: from("hpRoads", "kunzum2026", "chandratal", "kunzumClosed", "spitiTourism"),
    text: `
Go between mid-June and September if you want the full loop with Chandratal. Go between December and February if you want snow and can handle deep cold. The road from Shimla stays open for most of the year; the road from Manali does not.

## Two roads decide everything

Spiti has two ways in. The Shimla road comes through Kinnaur, and the district calls it almost an all-weather road up to Kaza. The Manali road crosses Kunzum Pass and is closed for more than nine months of the year, roughly from October or November until June or July. [1]

So the month you choose is really a choice of road.

## Month by month

- January and February: snow, frozen streams and few visitors. The valley can fall to minus 20 °C. [5] You come in and go out through Shimla.
- March and April: still cold, with the first villages waking up. Kunzum is shut.
- May: the Manali side may start to open. In 2026 the Kunzum route opened around 20 May, at first only for light 4x4 vehicles. [2]
- June: the circuit opens up. In 2026 the district reopened the Chandratal road to all vehicles at the end of May. [3]
- July and August: the warmest months. Spiti itself stays dry, but monsoon rain falls on the Manali and Kinnaur side, and that is where roads get blocked.
- September: clear days, cold nights and fewer cars.
- October: beautiful and risky. The Chandratal road generally works from June to October, and a heavy snowfall can end the season in a day. [3]
- November and December: Kunzum closes. In 2024 the district shut it on 23 November. [4]

## Which month suits which traveller

- First visit, full circuit: late June or September.
- Chandratal is your main reason: July to September.
- Snow and no crowds: January or February, with an operator who runs winter trips.
- Photography: September, for clear light.

> Nobody can promise an opening date. The passes open when the snow is cleared, so a trip in late May or early June needs a plan that still works if Kunzum is shut.

## Trips for each season

::trips spiti-valley-circuit, spiti-valley-circuit-adventure-with-manali, budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price, wintry-wilderness-escape-in-the-snow-clad-spiti-valley, spiti-valley-winter-expedition-ultimate-snow-adventure-trip
`,
    faqs: [
      { q: "Is Spiti open in winter?", a: "Yes, from the Shimla side. The district describes that road as almost all-weather up to Kaza. The Manali side over Kunzum Pass is closed, so Chandratal is out of reach and you return the way you came." },
      { q: "When does Chandratal open?", a: "Usually in June, and it stays reachable until about October. In 2026 the district reopened the road at the end of May. The date depends on snow clearing and changes every year." },
      { q: "Is July a bad time for Spiti because of the monsoon?", a: "Spiti is dry, but the roads that lead to it are not. Rain in Manali and Kinnaur can cause landslides, so keep a spare day at the end of the trip." },
    ],
  }),

  guide({
    slug: "solo-trip-to-spiti-safety",
    title: "Going to Spiti alone: roads, altitude and staying safe",
    excerpt: "How to go solo without being on your own: ways in, how high you sleep, the warning signs of altitude sickness and who to call.",
    tags: ["Spiti", "Solo travel", "Safety"],
    about: ["spiti"],
    trips: ["spiti-valley-circuit", "budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price", "spiti-valley-himalayan-backpacking-expedition"],
    sources: from("hpRoads", "cdc", "chandratal", "emergency", "spitiTourism"),
    text: `
You can go to Spiti alone, and it is easier if you do not drive alone. Join a group trip or take the state buses, come in from the Shimla side, and give your body time to adjust. The two things that hurt people here are height and road closures, and both are easy to plan for.

## Three ways to do it solo

- Join a fixed group. You get company, a driver who knows the road and a shared room price. This is the simplest first trip.
- Go by bus and stay in homestays. State buses and private taxis run on both the Shimla and Manali routes. [5] The buses are slow, so keep at least ten days.
- Hire a car and driver. It gives you freedom, but one person pays for the whole car.

## Climb slowly

Kaza is at around 3,600 to 3,800 m and Chandratal is at about 4,300 m. [3] The CDC's advice for travellers is simple. Above 3,000 m, do not raise the height you sleep at by more than 500 m a night, and add a rest day for every extra 1,000 m. [2]

The Shimla road helps with this, because you can sleep at Narkanda or Rampur, then Kalpa, then Nako or Tabo, before Kaza. Coming from Manali, you jump much higher on the first day. The Shimla road is also the one the district calls almost all-weather. [1]

## Know the warning signs

- A headache with nausea, tiredness or dizziness is mild altitude sickness. Stop, rest and do not go higher.
- Confusion, stumbling, or breathlessness while you are sitting still is an emergency. Go down at once and get medical help. [2]
- For the first 48 hours, skip alcohol and hard walking. [2]

Tell someone in the vehicle as soon as you feel unwell. When you travel alone, nobody else will notice first.

## Small habits that matter when you are alone

- Send your day's route to someone at home before you leave Kalpa. Signal is weak after that.
- Reach your stay before dark. Mountain roads have no lights.
- Carry cash, a power bank, a torch and a copy of your ID.
- Book the first and last night before you leave home, and leave the middle open.
- Save these numbers: 112 for any emergency, 1363 for the tourist helpline and 1091 for women in distress. [4]

> If you have a heart or lung condition, or you are pregnant, ask your doctor before you book. The nearest large hospital is a long drive from the valley.

## Trips to start from

::trips spiti-valley-circuit, budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price, spiti-valley-himalayan-backpacking-expedition, wintry-wilderness-escape-in-the-snow-clad-spiti-valley
`,
    faqs: [
      { q: "Is Spiti safe for a solo woman traveller?", a: "It can be, with the usual care. Join a group or a known driver for the road days, reach your stay before dark and share your route with someone at home. The women's helpline is 1091 and the all-India emergency number is 112." },
      { q: "Can I go to Spiti without a car?", a: "Yes. State buses and private taxis run from both Shimla and Manali when the roads are open. They are slow and few, so keep at least ten days." },
      { q: "Do I need a permit for Spiti?", a: "Not if you are an Indian citizen. Foreign visitors who come through Kinnaur need an Inner Line Permit from Reckong Peo." },
    ],
  }),

  guide({
    slug: "ladakh-trip-cost",
    title: "What does a Ladakh trip cost, and what is not in the price?",
    excerpt: "Our live Ladakh prices from Leh and Manali, plus the flights, fees and taxi rates that packages leave out.",
    tags: ["Ladakh", "Cost", "Leh"],
    about: ["ladakh"],
    trips: ["ladakh-high-passes", "ladakh-getaway-with-nubra-valley-and-pangong-lake"],
    sources: from("lehFees", "lehPortal", "lehTaxi", "lehBus"),
    text: `
A seven-day Ladakh trip with Nubra and Pangong starts at {{price:ladakh-getaway-with-nubra-valley-and-pangong-lake}} per person with us, from Leh to Leh. A four-day break around Leh starts at {{price:leh-ladakh-adventure-tour-explore-khardung-la-pass-and-monasteries}}. Your flight to Leh is separate, and it is often the largest single cost.

## Our Ladakh trips and today's prices

::trips leh-ladakh-adventure-tour-explore-khardung-la-pass-and-monasteries, leh-ladakh-essential-experience, ladakh-getaway-with-nubra-valley-and-pangong-lake, ladakh-valley-of-flowers-expedition-nubra-and-scenic-highlands-escape, high-altitude-lakes-of-ladakh-majestic-pangong-tso-moriri-and-nubra, ladakh-high-passes, ladakh-to-kashmir-explorers-journey-mountains-lakes-and-meadows, ladakh-overland-safari-epic-road-adventure-through-mountains-and

## What the price leaves out

- The flight. Leh fares swing a lot with the season. Book this first and fix the trip around it.
- Lunches, snacks and shopping.
- Travel insurance that covers high altitude.
- Camel rides, rafting and other activities.

## The government fees

Indian visitors pay an environment fee and a small wildlife fee before going to Nubra, Pangong and the other protected areas. A travel site that tracks these fees lists ₹400 per person once, plus ₹20 per person per day, as of November 2026. [1] Pay only on the official Leh portal and keep the receipt for the checkposts. [2]

Our trips list permits as included. If you travel on your own, add this yourself.

## If you plan it yourself

Leh's taxi union sets the rates for sightseeing cars. The current card puts a two-day Nubra trip in an Innova at ₹11,807 and a one-day Pangong trip at ₹10,470 for the whole car. [3] Split four ways that is fair. Alone, it costs more than joining a group.

The cheapest way up is the state bus. In 2026 the Delhi to Leh bus cost ₹1,839 and took about 31 hours, on the days the highway was open. [4]

## Where to save and where not to

- Save by going in May or September, when hotels are easier to find.
- Save by sharing a car. It is the biggest part of the cost on the ground.
- Do not save by skipping the two easy days at the start. If you fall ill on day three, the money for the rest of the trip is gone.
`,
    faqs: [
      { q: "How much does a 7-day Ladakh trip cost per person?", a: "On YaadiGo a seven-day trip with Nubra and Pangong starts at {{price:ladakh-getaway-with-nubra-valley-and-pangong-lake}} per person from Leh. The fixed-date group trip starts at {{price:ladakh-high-passes}}. Flights to Leh are extra." },
      { q: "Is the Inner Line Permit included?", a: "Our Ladakh trips list permits as included. Indian visitors who go on their own pay the environment and wildlife fees on the Leh portal and carry the receipt." },
      { q: "Is it cheaper to drive to Ladakh or fly?", a: "The bus is far cheaper than a flight, but it takes about 31 hours from Delhi and runs only while the highway is open. Flying saves you more than a day each way." },
    ],
  }),

  guide({
    slug: "best-time-to-visit-ladakh",
    title: "Best time to visit Ladakh, with real temperatures",
    excerpt: "Leh's average temperatures for every month, when the two highways open, and which month suits lakes, snow or a quiet trip.",
    tags: ["Ladakh", "Best time", "Leh"],
    about: ["ladakh"],
    trips: ["ladakh-high-passes", "chadar-frozen-river-trek-ice-trail-adventure-on-zanskar"],
    sources: from("lehClimate", "manaliLeh2026", "zojila"),
    text: `
June to September is the best time for a first Ladakh trip: Leh reaches 22 to 26 °C in the day, and both highways are normally open. September is the quietest of the four. January and February are for the frozen river, not for sightseeing.

## Leh's temperatures through the year

These are average night and day temperatures in Leh. [1] Pangong and Tso Moriri are higher and colder.

- January: minus 11 to minus 1 °C
- February: minus 10 to 3 °C
- March: minus 3 to 10 °C
- April: 0 to 13 °C
- May: 4 to 18 °C
- June: 8 to 22 °C
- July: 12 to 26 °C
- August: 12 to 26 °C
- September: 8 to 22 °C
- October: 0 to 14 °C
- November: minus 6 to 7 °C
- December: minus 10 to 2 °C

Leh gets only about 105 mm of rain in a whole year. [1] Rain is rarely the problem in Ladakh. Rain on the Manali side of the highway is.

## When the roads open

- Manali to Leh, 427 km: reopened on 12 May in 2026, after 42 days of snow clearing. [2]
- Srinagar to Leh over Zojila: for years this pass closed in December and January. It stayed open through the winter of 2025-26, but police control the traffic and storms still stop it. [3]
- Flights to Leh run all year.

## Pick your month

- May: cold nights, fewer people and snow beside the road. Fly in, because the Manali road may still be shut.
- June: long days and snow walls near the passes. It is also when crowds and prices climb.
- July and August: the warmest months and the best for families. Leave spare time if you come by road through Manali.
- September: clear skies, golden fields and space at Pangong. Nights turn cold after the middle of the month.
- October: empty and beautiful, but camps begin to close.
- January and February: the Chadar trek, if the ice holds.

> For most people we suggest the first three weeks of September. You keep the open roads and lose the crowd.

## Trips by season

::trips ladakh-high-passes, ladakh-getaway-with-nubra-valley-and-pangong-lake, high-altitude-lakes-of-ladakh-majestic-pangong-tso-moriri-and-nubra, ladakh-overland-safari-epic-road-adventure-through-mountains-and, chadar-frozen-river-trek-ice-trail-adventure-on-zanskar
`,
    faqs: [
      { q: "Which month is best for Ladakh?", a: "September for most people. Leh averages 8 to 22 °C, the roads are normally open and the summer crowd has gone. Choose July or August if you travel with children who feel the cold." },
      { q: "Can I visit Ladakh in December?", a: "You can fly to Leh, but expect nights around minus 10 °C and many hotels and camps to be shut. The high passes to Nubra and Pangong can close after snowfall." },
      { q: "When does the Manali to Leh road open?", a: "It opens once the snow is cleared, usually in May. In 2026 it reopened on 12 May. Check the status in the week you travel." },
    ],
  }),

  guide({
    slug: "ladakh-altitude-first-48-hours",
    title: "Your first 48 hours in Leh: altitude, permits and going solo",
    excerpt: "Leh asks every visitor to rest for 48 hours before going higher. What to do with those two days, and what to watch for.",
    tags: ["Ladakh", "Altitude", "Safety", "Solo travel"],
    about: ["ladakh"],
    trips: ["ladakh-high-passes", "leh-ladakh-essential-experience"],
    sources: from("leh48", "lehHealth", "cdc", "lehPortal", "lehFees", "emergency"),
    text: `
Leh is at 3,500 m, and the district asks every visitor to spend at least 48 hours there before going to higher places such as Khardung La or Pangong. [1] Use the first day to rest, the second for a short outing in town, and go higher only if you feel well.

## Day one: do very little

- Go from the airport to your hotel and lie down.
- Drink 2 to 3 litres of water through the day and eat light. [2]
- No alcohol, no cigarettes and no sleeping pills. [2]
- Skip the walk up to Shanti Stupa. It will be there tomorrow.

The Leh health advisory suggests 24 to 36 hours of complete rest and no hard effort for the first two days. [2]

## Day two: a gentle outing

Visit Leh Palace by car, walk the main market, or drive to Thiksey and Shey. All of them are close to Leh's own height. If you slept badly or have a headache, take another slow day.

## When to worry

Mild altitude sickness feels like a hangover: a headache with nausea, tiredness or dizziness. It usually starts 2 to 12 hours after you arrive and settles in a day or two if you stay where you are. [3]

- Never go up to sleep higher while you still feel unwell.
- Breathlessness at rest, a wet cough, confusion or stumbling means danger. Get to a doctor and go down. [3]
- Leh's district health advisory lists the casualty ward at SNM Hospital. Ask your hotel to call it for you. [2]

> The advisory also mentions Diamox. Talk to your own doctor before you take it, above all if you are pregnant, have a kidney problem or are allergic to sulfa drugs.

## Then climb in steps

The CDC's rule is to sleep no more than 500 m higher each night once you are above 3,000 m. [3] Nubra is lower than Leh, so a night there after your two rest days is a kind next step. Pangong is about 850 m higher than Leh. Go there after Nubra, not before.

## Permits, in two lines

Indian visitors pay the environment and wildlife fees online on the Leh portal and carry the receipt. [4] [5] Foreign visitors need a permit for Nubra, Pangong and Tso Moriri, and citizens of a few countries must apply to the ministry in Delhi first. [4]

## If you are travelling alone

- Tell the hotel desk on arrival that you are alone and have just flown in.
- Join a shared trip for Nubra and Pangong instead of hiring a bike on day three.
- Keep 112, the tourist helpline 1363 and the women's helpline 1091 in your phone. [6] Prepaid SIM cards from other states may not work in Ladakh, so ask your operator before you fly.

## Trips with slow first days

::trips ladakh-high-passes, leh-ladakh-essential-experience, ladakh-getaway-with-nubra-valley-and-pangong-lake
`,
    faqs: [
      { q: "Is the 48-hour rest in Leh compulsory?", a: "The district says visitors have to acclimatise for at least 48 hours before travelling to higher areas. Plan your trip so that Nubra or Pangong comes on day three at the earliest." },
      { q: "Can I go to Pangong on the second day?", a: "You should not. It is about 850 m higher than Leh, and the district asks for 48 hours in Leh first." },
      { q: "Is Ladakh safe for solo travellers?", a: "Yes, if you respect the height and the distances. Rest for two days, share a vehicle for the long drives and tell your hotel where you are going." },
    ],
  }),

  guide({
    slug: "kedarkantha-trek-cost",
    title: "Kedarkantha trek cost: what you pay for and what you carry",
    excerpt: "The price of our five-day trek from Dehradun, gear rental rates, and the extras you should budget for before you book.",
    tags: ["Kedarkantha", "Trek", "Cost"],
    about: ["kedarkantha"],
    trips: ["kedarkantha-trek", "chopta-tungnath-from-delhi"],
    sources: from("indiahikes"),
    text: `
Our Kedarkantha trek costs {{price:kedarkantha-trek}} per person for five days, from Dehradun and back. That covers the road to Sankri, the guest house, tents, sleeping bags, microspikes, the guide and all trek meals. You need ₹1,500 per person to hold a place.

::trips kedarkantha-trek

## What the price covers

- The drive from Dehradun to Sankri and back, about 10 hours each way
- One night in a Sankri guest house and three nights in tents, two or three to a tent
- All meals on the trek, with tea and a snack morning and evening
- Guide, first-aid kit, tolls and forest fees
- Tents, sleeping bags, ropes, gaiters and microspikes

## What you pay for yourself

- Getting to Dehradun and home again
- Food on the two road days
- A porter or mule, if you do not want to carry your bag
- Personal things: medicines, snacks, batteries

## Gear you can rent instead of buying

- Trekking poles: ₹200
- Head torch: ₹150
- Poncho: ₹200
- Jacket: ₹400
- Trekking shoes: ₹400

Ask for these when you book, so that your size is kept. If you own only one good thing, let it be the shoes. New shoes need two or three weeks of walking before a trek.

## Comparing two quotes

Trek prices look very different until you ask the same questions. Does the price start in Dehradun or in Sankri? Are microspikes and sleeping bags included? How many people share a tent? How large is the group? Ours is never above 30.

Check the route too. One large trek company has moved its winter Kedarkantha away from the Sankri trail to a quieter side. [1] We walk the classic Sankri route, which is easier to reach and busier in late December.

> If someone quotes far less than the others, ask what the guide is paid for and who cooks. Those are the two places where a cheap trek saves money.
`,
    faqs: [
      { q: "How much does the Kedarkantha trek cost?", a: "With YaadiGo it is {{price:kedarkantha-trek}} per person for five days from Dehradun, with stays, trek meals, guide and snow gear. Travel to Dehradun is extra." },
      { q: "Is trekking gear included?", a: "Tents, sleeping bags, ropes, gaiters and microspikes are. Shoes, a jacket, a poncho, poles and a head torch are yours to bring or rent." },
      { q: "How much advance do I pay?", a: "₹1,500 per person. The trip page shows the dates that are open and what comes back if you cancel." },
    ],
  }),

  guide({
    slug: "kedarkantha-best-month-first-trek",
    title: "Kedarkantha as a first trek: best month, difficulty and going alone",
    excerpt: "When the snow is good, how hard summit morning is, how cold the camps get, and what a first-timer should do before going.",
    tags: ["Kedarkantha", "Trek", "Best time", "Solo travel"],
    about: ["kedarkantha"],
    trips: ["kedarkantha-trek", "chopta-tungnath-from-delhi", "mystic-trails-kasol-and-kheerganga-trek"],
    sources: from("indiahikes", "emergency"),
    text: `
Kedarkantha is a good first Himalayan trek if you can walk for five hours and climb stairs without stopping often. Go from late December to February for deep snow, or in March and April for snow with warmer days. The one hard part is the summit morning.

## Choosing your month

- Mid-December to January: fresh snow and full campsites. Days are about 13 to 18 °C in the sun and nights can fall to minus 7 °C or lower. [1]
- February: the snow is at its deepest and the holiday crowd has left.
- March and April: snow stays up to about the third week of April, with days near 16 to 20 °C. [1]
- May and June: green meadows, flowers and an easier path. Little or no snow.

Snow depends on the year. Early December can be bare, so do not book the first week if snow is the whole point.

## How hard is it?

The route is about 20 km over four walking days, and the top is at 3,810 m (12,500 ft). Indiahikes rates it easy in summer and moderate in winter. [1]

- Day one of walking is 5 km uphill through forest.
- Day two is about four hours to base camp.
- Summit day starts in the dark. It is steep and icy, and you walk on microspikes. After the top you go all the way down to Hargaon.
- The last day is downhill, and it is the one your knees will remember.

## Get ready in four weeks

- Week one: walk 4 km a day, five days a week.
- Week two: jog or walk fast for 30 minutes a day.
- Week three: add stairs, 20 minutes with a loaded bag.
- Week four: one long walk of 10 to 12 km in your trek shoes, then rest for two days before you travel.

## Going alone

You will not be alone on the trail, but you should not walk it without a guide in snow. Join a fixed group. Ask when you book how tents are shared, if that matters to you.

There is almost no phone signal after Sankri. [1] Tell your family the day you will be back in range. The national emergency number is 112. [2]

## Easy to forget

- A second pair of dry socks for each night
- Sunglasses, because snow glare hurts
- A cover for your bag
- Enough of your own medicines, in your day bag
- A power bank kept inside the sleeping bag, because batteries drain in the cold

> Height matters here too. If you have a headache with nausea at base camp, tell the guide and skip the summit. The mountain is open next year as well.

## Treks and hill walks to compare

::trips kedarkantha-trek, chopta-tungnath-from-delhi, mystic-trails-kasol-and-kheerganga-trek
`,
    faqs: [
      { q: "Is Kedarkantha suitable for beginners?", a: "Yes, if you are reasonably fit and train for three to four weeks. The path is clear and the days are short. The steep summit climb in the dark is the hardest part." },
      { q: "Which month has the most snow at Kedarkantha?", a: "January and February usually have the deepest snow. It normally lasts from mid-December to about the third week of April." },
      { q: "How cold does Kedarkantha get?", a: "Winter nights can fall to about minus 7 °C at the camps and lower near the top. Days in the sun are about 13 to 18 °C." },
    ],
  }),

  guide({
    slug: "manali-trip-cost-from-delhi",
    title: "Manali trip cost from Delhi: weekend, five days or a honeymoon",
    excerpt: "Today's prices for our Manali trips by length, the Rohtang permit charges, and the extras to plan for at Solang.",
    tags: ["Manali", "Cost", "Delhi"],
    about: ["manali", "kasol"],
    trips: ["manali-sissu-kasol-from-delhi", "manali-kasol-from-delhi"],
    sources: from("rohtang"),
    text: `
A Manali weekend from Delhi starts at {{price:manali-sissu-kasol-from-delhi}} per person by bus, with two hotel nights and four meals. A four-day Manali and Kasol trip starts at {{price:manali-kasol-from-delhi}}. A private five-day trip on your own dates starts at {{price:magical-manali-and-kasol-escapade}}.

## Weekend group trips from Delhi

These leave every Friday night, and you can go alone or with friends.

::trips manali-sissu-kasol-from-delhi, manali-kasol-from-delhi

## Private trips on your own dates

::trips snowy-roads-and-mountain-views-manali-sissu-getaway, feel-the-snow-manali-and-solang-valley-mountain-escape, magical-manali-and-kasol-escapade, manali-escape-snow-peaks-valleys-and-adventure, majestic-himalayas-shimla-and-manali-escape, manali-honeymoon-tour-package-budget-romantic-escape

## What costs extra in Manali

- Rohtang Pass. A car or jeep pays ₹500 for the day's permit and ₹50 congestion charge. Only 800 petrol and 400 diesel vehicles are let up in a day, and permits open two days ahead. [1] The taxi itself is a separate charge.
- Snow and air sports at Solang: paragliding, zorbing, ropeway, skiing. Agree the price and the minutes before you start.
- Snow clothes and boots, rented on the road up.
- Lunches. Most packages cover breakfast and dinner only.
- A 4x4 or snow chains, if snow closes the road to ordinary cars.

Sissu, on the far side of the Atal Tunnel, needs no Rohtang permit. If you want snow without the paperwork, it is the simpler day out.

## How to keep the bill down

- Share the room. On our weekend trips, four to a room is the lowest price and two to a room costs the most.
- Avoid 20 December to 5 January and the long weekends of May and June. Hotels charge the most then.
- Travel overnight both ways. You save a hotel night and a day's leave.
- Pick one valley. Manali with Kasol in three nights is comfortable. Adding Shimla needs at least five.

> A very cheap package often means a hotel far from town. Ask for the hotel's name and check the distance to Mall Road before you pay.
`,
    faqs: [
      { q: "What is the cost of a 3-day Manali trip from Delhi?", a: "Our three-day group trip with Sissu and Kasol starts at {{price:manali-sissu-kasol-from-delhi}} per person, including the bus, two hotel nights and four meals." },
      { q: "How much is the Rohtang Pass permit?", a: "₹500 for a car or jeep for one day, plus a ₹50 congestion charge. You apply on the state's Rohtang permit site, up to two days ahead." },
      { q: "Is two nights enough for Manali?", a: "For a weekend, yes: one day in town and one for Solang and Sissu. Take four nights if you want Kasol or Rohtang without rushing." },
    ],
  }),

  guide({
    slug: "best-time-to-visit-manali",
    title: "Best time to visit Manali: snow, sun or a quiet week",
    excerpt: "Average temperatures and rain for each month, when snow is likely, and how to avoid getting stuck near the Atal Tunnel.",
    tags: ["Manali", "Best time", "Snow", "Solo travel"],
    about: ["manali"],
    trips: ["manali-kasol-from-delhi", "manali-escape-snow-peaks-valleys-and-adventure"],
    sources: from("manaliClimate", "atalSnow", "rohtang", "emergency"),
    text: `
Come in January or February for snow in town, in April, May or early June for sunny days, and in October for clear skies and few people. Think twice about July and August, when Manali gets its heaviest rain.

## Month by month in numbers

Average night and day temperatures, with the usual rain for the month. [1]

- January: minus 1 to 11 °C, 84 mm
- February: 0 to 12 °C, 110 mm
- March: 3 to 17 °C, 157 mm
- April: 6 to 21 °C, 85 mm
- May: 9 to 25 °C, 74 mm
- June: 13 to 26 °C, 74 mm
- July: 16 to 26 °C, 190 mm
- August: 16 to 25 °C, 192 mm
- September: 12 to 24 °C, 113 mm
- October: 6 to 22 °C, 36 mm
- November: 3 to 17 °C, 28 mm
- December: 0 to 14 °C, 55 mm

## If you want snow

Snow in Manali generally falls from December to early March. [1] It can be missing in town at Christmas and lying thick a week later. Solang and Sissu are higher, so your chance is better there.

Snow also closes roads. On 5 December 2026 more than 200 vehicles were stuck near the Atal Tunnel after a snowfall, and people waited for hours without food or toilets until they were guided down. [2]

- Look at the weather warning on the morning you go up.
- Leave Sissu by early afternoon.
- Keep water, snacks and a blanket in the car, and fill the tank in Manali.
- If the police say turn back, turn back.

## If you want sun

April to mid-June is the easiest time for families. Days are warm, orchards are green and the rivers run high. It is also when north India's schools are shut, so book the hotel early. The Rohtang road opens once the snow is cleared, and only a fixed number of cars may go up each day. [3]

## If you want quiet

October and November have the least rain of the year. The mornings are cold, the peaks are clear and hotels are easier to find. The second half of September is close behind.

## Is Manali fine for a solo trip?

Yes. It is a busy town with buses, cafes and hostels, and you will find people to share a taxi with. Stay in Old Manali or near Mall Road, book your return bus ahead, and avoid riverside walks after dark. The tourist helpline is 1363, the women's helpline is 1091 and the emergency number is 112. [4]

## Trips for each season

::trips manali-kasol-from-delhi, manali-sissu-kasol-from-delhi, new-year-special-adventure-trip-to-manali, manali-escape-snow-peaks-valleys-and-adventure, feel-the-snow-manali-and-solang-valley-mountain-escape
`,
    faqs: [
      { q: "In which month does it snow in Manali?", a: "Mostly from December to early March. January and February give you the best chance of snow in the town itself. Solang and Sissu are higher and hold it longer." },
      { q: "Is Manali worth visiting in July?", a: "Only if you like rain and have flexible dates. July and August each get about 190 mm, and heavy rain can cause landslides on the highway." },
      { q: "How cold is Manali in December?", a: "The average is 0 °C at night and 14 °C in the day. It feels colder in the wind at Solang and Sissu, so bring a proper jacket and gloves." },
    ],
  }),
];
