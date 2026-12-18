# Vendor: Kisse Kahani

YaadiGo's first vendor. Their brochures are branded **Kisse Kahaniyan**.
This folder holds their trips as structured data, as extracted from the
brochures (the files keep `"status": "draft"` as a record of that step).

Since Dec 18, 2026 they are live: `src/lib/vendors/kisse-kahani.js` turns each
file into a site trip at `/group-tours/<slug>-from-delhi`, and the after-deploy
maintenance run (`importVendorTrips`) publishes any that are missing and adds a
batch on every Friday for the next 12 weeks (20 places each, bookings close 2
days before). Once a trip exists, edit it in the admin; the files here are not
read again for it. Booking amount = YaadiGo's 15% fee on the dearest sharing
price, rounded up to the next ₹100.

## Commercial terms

| Term | Value |
| --- | --- |
| Vendor | Kisse Kahani |
| YaadiGo earnings | Fixed **15% per booking** |
| Departures | **Every Friday, for all trips** |

The Friday departure rule comes from the YaadiGo–vendor agreement; the vendor
PDFs themselves do not give dates. Each trip's Day 0 is an overnight bus out of
Delhi (09:00 PM on the five trips that state a time), so a Friday departure
reaches Delhi again on the Monday or Tuesday morning, depending on trip length.

Prices in the trip files are the vendor's per-person prices exactly as printed
in their PDFs, before 5% GST. Nothing was estimated or rounded. How the 15%
applies to those prices (on top, or out of them) is not decided here.

## Layout

```
content/vendors/kisse-kahani/
  README.md                 this file
  media-manifest.json       every image and video received: which trip it went to, sizes, and why some were left out
  trips/<slug>.json         one file per trip
public/media/vendors/kisse-kahani/<slug>/<slug>-NN.webp
                            web copies; -01 is the cover
```

Each trip file has: `name`, `destination`, `duration`, `departures`, `pickup`,
`drop`, `itinerary` (day by day), `inclusions`, `exclusions`,
`pricePerPerson` (quad / triple / double sharing), `media`, and `missing`,
which lists what the PDF does not say and must be confirmed with the vendor
before the trip goes live.

## Trips

| Slug | Trip | Duration | Pickup | Quad / Triple / Double (INR + 5% GST) |
| --- | --- | --- | --- | --- |
| `chopta-tungnath` | Chopta Tungnath | 2N / 3D | Akshardham Metro, 9 PM | 5,999 / 6,499 / 6,999 |
| `chakrata` | Chakrata | 1N / 2D | Akshardham Metro, 9 PM | 4,999 / 5,499 / 5,999 |
| `jibhi-tirthan` | Jibhi Tirthan | 2N / 3D | Akshardham Metro, 9 PM | 5,999 / 6,499 / 6,999 |
| `manali-kasol` | Manali Kasol | 3N / 4D | Akshardham Metro, 9 PM | 6,999 / 7,499 / 7,999 |
| `manali-sissu-kasol` | Manali Sissu & Kasol | 2N / 3D | Majnu Ka Tilla (time not stated) | 6,000 / 6,499 / 6,999 |
| `udaipur-mount-abu` | Udaipur & Mount Abu | 2N / 3D | Not stated, 9 PM | 7,499 / 7,999 / 8,499 |

## Open questions for the vendor

- **Durations:** the files `CHOPTA TUNGNATH 3N-4D.pdf` and `Manali 4N-5D.pdf`
  are named one night longer than their brochures say (2N / 3D and 3N / 4D).
  The data follows the brochures.
- **Manali Sissu & Kasol:** quad price is printed as 6,000 (every other tier
  ends in 499 / 999); departure time is not given.
- **Udaipur:** no pickup point, and transport is not in the inclusions.
- **All trips:** cancellation / refund schedule, advance amount, hotel names,
  group size, age limits, child pricing and exact Delhi drop points.
- **Terms:** the brochures' terms name "Parvat Yatra" (another operator) and
  set jurisdiction in Himachal, even for the Uttarakhand and Rajasthan trips.
  They look copied from another company's template; YaadiGo's own terms should
  be used on the site.

## Media

- Source images were WhatsApp exports, 1280 px on the long side at most. They
  were **not** upscaled to 1600 px, so the WebP copies are at native size
  (quality 72, metadata stripped). Ask the vendor for the original camera files
  if 1600 px heroes are needed.
- 14 of 28 photos were placed on a trip by the banner or landmark in the
  picture; the rest are listed in `media-manifest.json` with the reason. Two
  Jibhi photos show a school trip with minors and were deliberately left out.
- The 11 videos are **not** committed (large, and none can be tied to a trip
  with certainty). They are listed with size, resolution and duration in
  `media-manifest.json` and stay in the vendor's shared folder.
- Do not reuse artwork from inside the PDFs: at least one (Jibhi, Day 3)
  carries another company's watermark, and the Delhi landmark shots are stock.
