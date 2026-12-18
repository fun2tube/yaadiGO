import json, re, sys, urllib.parse
SRC, OUT = sys.argv[1], sys.argv[2]
SKIP = {110, 150, 125, 127, 202}   # copies, junk duplicates, unfinished trip
rows = [json.loads(l) for l in open(SRC)]

def clean(s):
    s = str(s or "").replace("\u00a0", " ")
    s = re.sub(r"\s\?\s", " to ", s)
    s = s.replace("(operated by Thrillophilia) ", "").replace(" (operated by Thrillophilia)", "")
    return re.sub(r"\s+", " ", s).strip()

def cut(s, n):
    s = clean(s)
    if len(s) <= n: return s
    part = s[:n]
    i = max(part.rfind(". "), part.rfind("! "), part.rfind("? "))
    return part[: i + 1] if i > n * 0.5 else part[: n - 1].rsplit(" ", 1)[0] + "…"

def lines(s, n=20, mx=400):
    out = [cut(x, mx) for x in re.split(r";\s*|\n+", str(s or "")) if clean(x)]
    return [x.rstrip(".") + "." if not x.endswith(("…", ".", "!", "?")) else x for x in out][:n]

STATE = {"Uttrakhand": "Uttarakhand", "Manali": "Himachal Pradesh", "Spiti Valley": "Himachal Pradesh"}
def state_of(r):
    d = clean(r["destination"]); t = r["title"].lower()
    if r["id"] in (257, 103): return "Dubai"
    if r["id"] == 217: return "Kerala"
    if d in ("International", "India") and "dalhousie" in t: return "Himachal Pradesh"
    return STATE.get(d, d)

THEME = {"Himachal Pradesh": "Mountains", "Kashmir": "Mountains", "Ladakh": "Mountains", "Uttarakhand": "Mountains",
         "Rajasthan": "Culture", "Goa": "Beach", "Kerala": "Nature", "Dubai": "City"}
def theme_of(r, st):
    t = r["title"].lower()
    if "trek" in t or "chadar" in t: return "Trekking"
    if "honeymoon" in t or "romantic" in t or "romance" in t: return "Honeymoon"
    if "corbett" in t or "national park" in t: return "Wildlife"
    if "spiritual" in t or "haridwar" in t: return "Pilgrimage"
    if "backpack" in t: return "Backpacking"
    return THEME.get(st, "Mountains")

def ideal(r):
    t = r["title"].lower(); out = []
    if re.search("honeymoon|romantic|romance", t): out += ["Honeymoon", "Couples"]
    if "family" in t: out += ["Family", "Kids"]
    if "girls" in t: out += ["Girls trip", "Friends"]
    if re.search("backpack|budget|trek|adventure|expedition|odyssey|safari|wildlife", t): out += ["Friends"]
    if re.search("weekend|short break|quick|3d/2n|3 days", t): out += ["Weekend"]
    if not out: out = ["Couples", "Family", "Friends"]
    return list(dict.fromkeys(out))[:4]

def price(r):
    p = json.loads(r["pricing"]) if isinstance(r["pricing"], str) else r["pricing"]
    if p.get("customized"):
        c = p["customized"]; v = c.get("final_price") or c.get("base_price") or 0
        return int(v) if v and v > 0 else 0
    vals = [c.get("final_price") or 0 for d in (p.get("fixed_departure") or []) for c in d.get("costingPackages") or []]
    vals = [v for v in vals if v > 0]
    return int(min(vals)) if vals else 0

def slugify(s):
    s = clean(s).lower().replace("&", " and ")
    s = re.sub(r"\(?\b\d+\s*(n|d|nights?|days?)\b\s*(/|&|and)?\s*", " ", s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    s = re.sub(r"-+", "-", s)
    return s if len(s) <= 70 else s[:70].rsplit("-", 1)[0]

def day_title(t, n):
    t = clean(t)
    t = re.sub(r"^day\s*\d+\s*[:\-–—.]*\s*", "", t, flags=re.I)
    return (t or f"Day {n}")[:120]

def img(url):
    if not url or "be.yaadigo.com/uploads/" not in url: return None
    u = urllib.parse.urlsplit(url.strip())
    return urllib.parse.urlunsplit((u.scheme, u.netloc, urllib.parse.quote(urllib.parse.unquote(u.path)), "", ""))

trips, media, used = [], [], set()
for r in rows:
    if r["id"] in SKIP: continue
    st = state_of(r); nights = int(r["nights"] or 0)
    title = clean(r["title"])[:120]
    slug = slugify(title)
    while slug in used: slug += "-hp"
    used.add(slug)
    days = [{"day": i + 1, "title": day_title(d.get("title"), i + 1), "detail": cut(d.get("detail") or d.get("title") or "", 1200) or day_title(d.get("title"), i+1)}
            for i, d in enumerate(r.get("days_") or [])][:40]
    faqs = json.loads(r["faqs"]) if isinstance(r["faqs"], str) and r["faqs"] else (r["faqs"] or [])
    faq = [{"q": cut(f.get("question"), 240), "a": cut(f.get("answer"), 1200)} for f in faqs if clean(f.get("question")) and clean(f.get("answer"))][:20]
    places = []
    for x in re.split(r"\s+to\s+|[–,&/·]|\band\b", clean(r["pickup"]) + "," + clean(r["drop"])):
        x = x.strip()
        if x and x not in places and len(x) > 1: places.append(x)
    cover = img(r["heroImage"])
    image_id = f"hp-{r['id']}" if cover else None
    if cover:
        media.append({"id": image_id, "src": cover, "alt": f"{title}, photo from the trip partner", "title": title[:80], "state": st})
    fp = price(r)
    region = "International" if st == "Dubai" else "India"
    content = {
        "title": title, "destination": st, "region": region, "theme": theme_of(r, st),
        "duration": f"{nights}N / {nights + 1}D" if nights else f"{len(days)}D",
        "summary": cut(r["overview"], 400), "coverImageId": image_id,
        "highlights": lines(r["highlights"]), "days": days,
        "inclusions": lines(r["inclusions"], 40), "exclusions": lines(r["exclusions"], 40),
        "faq": faq,
        "knowBefore": [
            "Our trip partner Holidays Planners plans and runs this trip.",
            "The price is per person and a starting point. Your quote depends on dates, hotels and group size.",
            f"Starts from {clean(r['pickup'])} and ends in {clean(r['drop'])}." if clean(r["pickup"]) else None,
        ],
        "fromPrice": fp, "bestTime": "", "idealFor": ideal(r), "places": places[:40],
    }
    content["knowBefore"] = [k for k in content["knowBefore"] if k]
    trips.append({"slug": slug, "sourceId": r["id"], "publish": bool(fp and days and content["inclusions"]), "content": content})

json.dump({"vendor": {"id": "holidays-planners", "name": "Holidays Planners"}, "trips": trips},
          open(OUT + "/trips.json", "w"), ensure_ascii=False, indent=1)
json.dump([{k: m[k] for k in ("id", "src", "alt", "title")} | {"tags": ["holidays-planners", m["state"].lower().replace(" ", "-"), "trip-photo"]} for m in media],
          open(OUT + "/media.json", "w"), ensure_ascii=False, indent=0)
print(len(trips), "trips;", sum(t["publish"] for t in trips), "publish;", len(media), "images")
for t in trips:
    if not t["publish"]: print("draft:", t["slug"])
