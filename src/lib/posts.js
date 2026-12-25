// Posts are authored newest-last here and sorted for display by
// sortedPosts(); `date` is an ISO date and feeds the Article schema.
//
// WHAT BELONGS HERE — decision queries, not destination guides.
//
// "Top 10 Places in Kerala" is written by everyone and ranks for nobody. The
// queries with actual buying intent behind them are comparisons and timing
// questions — "Ladakh in June or September", "Andaman or Maldives" — because
// somebody asking those has already decided to go and is choosing between two
// things we sell. They are also close to uncontested.
//
// Every post therefore has to do three things:
//   1. Commit to a recommendation. A page that lists both sides and shrugs is
//      the reason the reader is on their fifth tab.
//   2. Carry the failure case. A recommendation without its downside is an ad.
//      That is what the `note` block is for.
//   3. Answer the spoken form of the question in `faqs`, which emits FAQPage
//      schema — the markup that decides whether an assistant can quote us when
//      somebody asks this out loud.
//
// The text is written like the admin editor's: "## " heading, "- " bullet,
// "> " note, "::trips slug, slug" for a live price list (lib/blog/shared.js).
//
// Reworded on 25 Dec 2026: earlier versions spoke of past departures and of
// questions travellers had asked, which nothing on record backed up. Write only
// what a source, or the trip record itself, can show.
import { textToBody } from "@/lib/blog/shared";

const post = ({ text, ...rest }) => ({ updatedAt: "2026-12-25", ...rest, body: textToBody(text) });

export const posts = [
  post({
    slug: "gst-input-tax-credit-corporate-travel",
    date: "2026-09-08",
    category: "corporate",
    title: "How to stop losing GST input tax credit on business travel",
    excerpt: "Two places where the credit usually slips away in travel invoices, and what a finance team can check this quarter.",
    text: `
"GST included" on an invoice does not mean your company gets the credit. The invoice has to carry the right company name and GSTIN, and it has to show up in GSTR-2B. If either is wrong, the credit is stuck.

## Two leaks to check first

- Hotel bills made out to the traveller. If the invoice carries the guest's name and not the company's GSTIN, there is nothing to claim.
- Flights booked on a personal account. The fare is a company expense, but the invoice belongs to the person who booked.

Both are easy to fix before the booking and hard to fix after the trip, when the vendor has already filed the return.

## A quick check for this quarter

- Pick 20 travel invoices at random and look for your GSTIN on each one.
- Match them with GSTR-2B and list the ones that are missing.
- Ask the vendor for a corrected invoice now, not at year end.
- Move bookings to one company account, so that the details are right from the start.

> This is general information. Your tax adviser should confirm what you can claim, because the answer depends on the expense and on your registration.
`,
  }),
  post({
    slug: "kashmir-vs-himachal-october",
    date: "2026-09-16",
    title: "Kashmir or Himachal in October: which one should you book?",
    excerpt: "Weather, colours and what can go wrong in each place, so that you can pick before the good rooms are gone.",
    tags: ["Kashmir", "Himachal", "October"],
    about: ["kashmir", "manali", "shimla"],
    trips: ["kashmir-valley-escape", "manali-kasol-from-delhi", "majestic-himalayas-shimla-and-manali-escape", "kashmir-family-week"],
    sources: [{ label: "Climates to Travel: Manali", url: "https://climatestotravel.com/climate/india/manali", read: "25 Dec 2026" }],
    text: `
If you cannot change your plan once you are there, book Himachal. If you want golden chinar trees and do not mind a backup plan, book Kashmir in the first half of the month.

## Himachal in October

The monsoon is over and the first snow is still weeks away. Manali gets about 36 mm of rain in the whole month, against 190 mm in July, and the days reach about 22 °C. [1] Roads are at their most reliable and the peaks are clear.

What you will not get is snow in town. For that, come after December.

## Kashmir in October

The valley turns yellow and red, and the summer crowd has left. Mornings on Dal Lake are cold and still. Late in the month the nights get close to freezing.

The weak point is Gulmarg. The second phase of the Gondola depends on wind and weather and can stop on short notice.

## How to choose

- Fixed dates and older parents: Himachal.
- Photographs and autumn colour: Kashmir, before 20 October.
- Less than five days: Himachal, by overnight bus from Delhi.
- A honeymoon with a houseboat night: Kashmir.

> Keep one free day in Kashmir. If the Gondola is shut on Tuesday, you want to be able to go on Wednesday.
`,
    faqs: [
      { q: "Does it snow in Manali in October?", a: "Not usually in town. Snow in Manali generally falls from December to early March. The high passes can get an early fall in late October." },
      { q: "Is October good for Kashmir?", a: "Yes. The first half of October has autumn colours, clear days and fewer visitors. Nights are cold, so carry a warm jacket." },
    ],
  }),
  post({
    slug: "planning-company-offsite-checklist",
    date: "2026-08-27",
    category: "corporate",
    title: "A company offsite checklist that saves three weeks of emails",
    excerpt: "The four answers that let someone quote your offsite the same day, and the date trap that sinks the first choice.",
    text: `
An offsite gets stuck when the brief is open. "Something fun for 30 people, flexible budget" makes every quote start from zero. Four clear answers fix most of it.

## Settle these four first

- How many people, within five.
- The budget per person, with a top limit.
- One theme: rest and bonding, adventure, or a working offsite with sessions.
- Two or three weekends that work, not one.

With these, a fixed price can come back quickly, because nobody has to guess.

## The date trap

Teams often lock a weekend first and look for a place after. Good venues for 30 or more people fill up early, so the first choice is gone. Check what is free, then announce the date.

## A simple order of work

- Week 1: four answers and a shortlist of two places.
- Week 2: a quote with inclusions in writing, and one decision maker.
- Week 3: advance paid, names and food choices collected.
- Last week: room list, travel times and one contact number for everyone.

> Ask what happens to the price if five people drop out. That is the question that causes trouble later.
`,
  }),
  post({
    slug: "ladakh-june-or-september",
    date: "2026-09-20",
    title: "Ladakh in June or September: the real difference",
    excerpt: "Snow walls and long days, or open roads and quiet lakes. Both work, but they are not the same trip.",
    tags: ["Ladakh", "June", "September"],
    about: ["ladakh"],
    trips: ["ladakh-high-passes", "ladakh-getaway-with-nubra-valley-and-pangong-lake"],
    sources: [
      { label: "Climates to Travel: Leh", url: "https://climatestotravel.com/climate/india/leh", read: "25 Dec 2026" },
      { label: "Manali-Leh highway reopens, 12 May 2026", url: "https://newswav.com/article/bro-reopens-manali-leh-national-highway-after-42-day-clear-up-A2605_mRSsjM", read: "25 Dec 2026" },
      { label: "Leh district: 48 hours of acclimatisation", url: "https://leh.nic.in/48-hours-acclimatization-for-tourists-arriving-in-leh/", read: "25 Dec 2026" },
    ],
    text: `
Choose September unless you want snow on the passes. The two months have almost the same temperature in Leh, about 8 to 22 °C. [1] What changes is the road, the crowd and the light.

## June: snow walls and long days

The high passes have only just opened, so the road can still run between banks of snow. Evenings are long. Nubra and Pangong are busy, though, and the better guest houses go early.

Meltwater is the catch. Streams cross the Manali road and rise through the day, so drivers start early. The opening date also moves: in 2026 the highway reopened on 12 May after 42 days of clearing. [2]

## September: clear skies and space

The crowd thins from the first week. Barley fields turn gold and the lakes are quiet. Nights get cold fast, most of all at Pangong, and some camps begin to close at the end of the month.

## Which one is yours

- Travelling with small children or older parents: June, for the milder nights.
- Taking photographs: September.
- Riding up from Manali: late June or early September.
- Want to see snow: early June.

## True for both months

- Fly in if you can, and rest for 48 hours in Leh before you go higher. The district asks every visitor to do this. [3]
- Keep one spare day. A closed pass should not break the trip.
- Book the night at Pangong first. Rooms there run out before anywhere else.

> Pack for four seasons in either month. The sun at 3,500 m burns, and the same evening can need a down jacket.
`,
    faqs: [
      { q: "Is Ladakh better in June or September?", a: "September for most people: open roads, fewer visitors and clear skies. Pick June if you want snow beside the road or if cold nights are hard for someone in your group." },
      { q: "How cold is Ladakh in September?", a: "Leh averages about 8 °C at night and 22 °C in the day. Pangong is about 850 m higher and can drop close to freezing." },
      { q: "When do the Ladakh passes open?", a: "Usually in May, once the snow is cleared. The Manali to Leh highway reopened on 12 May in 2026. The date moves every year." },
      { q: "Do I need to worry about altitude sickness in Ladakh?", a: "Take it seriously. Leh is at 3,500 m. Rest for two days, drink water, avoid alcohol and do not sleep higher while you have a headache." },
    ],
  }),
  post({
    slug: "andaman-or-maldives-honeymoon",
    date: "2026-09-23",
    title: "Andaman or Maldives for a honeymoon: where the money goes",
    excerpt: "One is a resort you hardly leave. The other is a set of islands you explore. Here is what each one costs with us.",
    tags: ["Honeymoon", "Andaman", "Maldives"],
    about: ["andaman", "maldives"],
    trips: ["andaman-honeymoon-escape", "maldives-overwater", "andaman-island-hopper"],
    text: `
Pick the Maldives if you want one beautiful room and no plans. Pick the Andamans if you want beaches, diving and something new each day. Our Andaman honeymoon starts at {{price:andaman-honeymoon-escape}} per person and our Maldives one at {{price:maldives-overwater}}.

## The Maldives is one island at a time

You land in Malé, take a speedboat or a seaplane, and stay put. One resort, one beach, a few restaurants. That is the charm. It also means that every meal and every trip is bought from the same place, so check the meal plan before you book.

## The Andamans are three islands in one trip

Port Blair, Havelock and Neil feel different from each other. You can dive for the first time at Havelock, watch the sunset at Radhanagar beach and spend an evening at the Cellular Jail. It is India, so there is no visa and no currency to change.

> Ferries are the weak point. They stop in rough seas. Leave a free day before your flight home.

## Where the money goes

- Maldives: the private villa and the boat or seaplane that takes you there.
- Andamans: flights, ferries and activities. Hotels are comfortable, not grand.

## Choose like this

- Three or four nights and you are tired after the wedding: Maldives.
- Six nights and you get bored on day two of a beach: Andamans.
- A strict budget: Andamans. A cheap Maldives trip loses the villa, and the villa is the reason to go.

## Compare the trips

::trips andaman-honeymoon-escape, maldives-overwater, andaman-island-hopper
`,
    faqs: [
      { q: "Is Andaman cheaper than Maldives?", a: "Yes. With us an Andaman honeymoon starts at {{price:andaman-honeymoon-escape}} per person and a Maldives one at {{price:maldives-overwater}}." },
      { q: "Which is better for a honeymoon, Andaman or Maldives?", a: "The Maldives if you want privacy and rest in one place. The Andamans if you want beaches with diving, islands and history." },
      { q: "Do Indians need a visa for the Maldives?", a: "The Maldives has offered a visa on arrival to Indian passport holders. Rules change, so check before you book. The Andamans need no visa for Indians." },
    ],
  }),
  post({
    slug: "kerala-honeymoon-backwaters-or-hills",
    date: "2026-09-26",
    title: "Kerala honeymoon: backwaters or hills, and in which order?",
    excerpt: "Do both, but start in the hills and keep the houseboat to one night. A plan for six days that is not rushed.",
    tags: ["Honeymoon", "Kerala", "Munnar", "Alleppey"],
    about: ["kerala"],
    trips: ["kerala-honeymoon-trail", "kerala-honeymoon-special-backwaters-hills-and-romantic-escapes", "kerala-backwaters-trail"],
    sources: [{ label: "Onmanorama: Eravikulam park reopens, 30 Mar 2026", url: "https://www.onmanorama.com/travel/kerala/2026/03/30/munnar-eravikulam-national-park-reopening-date.amp.html", read: "25 Dec 2026" }],
    text: `
Do both, hills first. Give Munnar two nights, the houseboat one night, and end by the sea or the backwaters. The common mistake is the reverse: too much boat and one hurried night in the hills.

## Why one night on the houseboat is enough

The first evening is lovely. The boat ties up at sunset, dinner is cooked on board and the water is still. By the next afternoon it is a small room passing the same palm trees. Take the one night, and choose a private boat.

## Why the hills need two nights

The road to Munnar climbs for hours through bends. If you arrive in the evening and leave the next day, you have only seen the car. Two nights give you one full day among the tea estates.

If you want to see the Nilgiri tahr at Eravikulam National Park, check the dates. The park shut for the calving season in February and March 2026 and reopened on 1 April. [1]

> If either of you gets car sick, drive up in the morning, sit in front and plan nothing for that evening.

## A six-day plan

- Days 1 and 2: Munnar.
- Day 3: Thekkady, or a slow morning in Munnar if you want to skip a stop.
- Day 4: houseboat in Alleppey.
- Days 5 and 6: Marari or Kovalam beach.

October to March is the dry, comfortable season. June to August is very wet, greener and cheaper.

## Compare the trips

::trips kerala-honeymoon-trail, kerala-honeymoon-special-backwaters-hills-and-romantic-escapes, kerala-backwaters-trail
`,
    faqs: [
      { q: "How many nights should I spend on a Kerala houseboat?", a: "One. The evening and the early morning are the best part, and a second night mostly repeats them." },
      { q: "What is the best time to visit Kerala for a honeymoon?", a: "October to March, when it is dry and not too hot. June to August is very wet but green, and hotel rates are lower." },
      { q: "Should I visit Munnar or Alleppey first?", a: "Munnar first. You finish the winding hill road while you are fresh, and the trip ends slowly on the water." },
    ],
  }),
  post({
    slug: "spiti-or-ladakh-first-time",
    date: "2026-09-28",
    title: "Spiti or Ladakh for your first high Himalayan trip?",
    excerpt: "They look alike in photographs and feel very different on the road. One of them forgives a beginner.",
    tags: ["Spiti", "Ladakh"],
    about: ["spiti", "ladakh"],
    trips: ["ladakh-high-passes", "spiti-valley-circuit", "ladakh-getaway-with-nubra-valley-and-pangong-lake", "budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price"],
    sources: [
      { label: "Lahaul and Spiti district: how to reach", url: "https://hplahaulspiti.nic.in/how-to-reach/", read: "25 Dec 2026" },
      { label: "Leh district: 48 hours of acclimatisation", url: "https://leh.nic.in/48-hours-acclimatization-for-tourists-arriving-in-leh/", read: "25 Dec 2026" },
      { label: "The Tribune: Chandratal reopens, 30 May 2026", url: "https://www.tribuneindia.com/news/himachal/chandertal-lake-reopens-for-tourists-after-winter-closure/", read: "25 Dec 2026" },
    ],
    text: `
Go to Ladakh first. You can fly to Leh, rest for two days in a town with hospitals and hotels, and then go higher. Spiti has no airport, so every trip begins with long days on the road.

## Why Ladakh is easier to start with

Leh sits at 3,500 m, and the district asks visitors to rest there for 48 hours before going up to places like Pangong. [2] You learn how your body feels at height while help is close by.

## What Spiti asks of you

Shimla to Kaza is 412 km and about 20 hours of driving, not counting the night halt. [1] Stays are mostly homestays and small hotels, and the phone signal comes and goes.

In return you get villages like Langza and Kibber with few other visitors, and a valley that feels far away because it is.

> Coming in from Manali is quicker but steeper. For a first trip to Spiti, enter through Shimla and Kinnaur, so that you climb a little each day.

## Side by side

- Getting there: Leh has flights all year. Kaza is reached only by road.
- Season: Ladakh is easiest from June to September. The Spiti loop with Chandratal works from about June to October, and the Shimla road stays open for most of the year. [1] [3]
- Days needed: seven for Ladakh. Seven is the least for Spiti from Delhi, and nine lets you breathe.
- Comfort: more hotel choice in Ladakh, more home cooking in Spiti.

## Compare the trips

::trips ladakh-getaway-with-nubra-valley-and-pangong-lake, ladakh-high-passes, budget-spiti-backpacking-trip-epic-himalayan-adventure-at-best-price, spiti-valley-circuit
`,
    faqs: [
      { q: "Is Spiti or Ladakh better for a first Himalayan trip?", a: "Ladakh. You can fly to Leh and rest for two days before going higher. Spiti can be reached only by road, with long driving days." },
      { q: "How many days do I need for Spiti?", a: "Seven from Delhi at the least. Nine days let you do the full loop from Shimla to Manali with Chandratal and still rest." },
      { q: "Which is harder, Spiti or Ladakh?", a: "Spiti. The drives are longer, stays are simpler and the phone signal is weaker." },
    ],
  }),
  post({
    slug: "vietnam-or-thailand-first-trip-abroad",
    date: "2026-09-29",
    title: "Vietnam or Thailand for your first trip abroad?",
    excerpt: "Both are close and good value. The number of days you have decides which one is better.",
    tags: ["Vietnam", "Thailand", "First trip abroad"],
    about: ["vietnam", "thailand"],
    trips: ["thailand-islands-and-city", "vietnam-north-to-south"],
    text: `
With a week or less, go to Thailand. With eight days or more, go to Vietnam. Our Thailand group trip is seven days from {{price:thailand-islands-and-city}}, and our Vietnam one is nine days from {{price:vietnam-north-to-south}}.

## Thailand is the easier first step

Many Indian cities have direct flights. English works in the tourist areas and Indian food is easy to find. Bangkok and one island make a full week with very little planning.

## Vietnam gives more to those with more days

Hanoi and Ha Long in the north, Hoi An in the middle and Ho Chi Minh City in the south feel like three countries. The catch is distance. To see all of it you need flights inside the country, and that eats time in a short trip.

> Visa rules for both countries have changed more than once for Indian passport holders. Check the embassy's site before you pay for anything.

## Choose like this

- Five to seven days: Thailand.
- Eight days or more: Vietnam.
- With parents or small children: Thailand, for the short transfers and the food.
- Beaches first: Thailand. Food, old towns and history first: Vietnam.

## Compare the trips

::trips thailand-islands-and-city, vietnam-north-to-south
`,
    faqs: [
      { q: "Is Vietnam or Thailand better for a first trip abroad from India?", a: "Thailand for a week or less, because flights are direct and little planning is needed. Vietnam for eight days or more." },
      { q: "Is Vietnam cheaper than Thailand?", a: "Food, stays and local travel often cost less in Vietnam. The flights between its north and south take back part of the saving." },
      { q: "How many days do you need for Vietnam?", a: "Eight at the least, and nine or ten to see both the north and the south without rushing." },
    ],
  }),
];

export function getPostBySlug(slug) {
  return posts.find((p) => p.slug === slug);
}

/** Posts newest first — what every listing should render. */
export function sortedPosts() {
  return [...posts].sort((a, b) => b.date.localeCompare(a.date));
}

/** "16 September 2026" — the form used across the blog. */
export function formatPostDate(date) {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
