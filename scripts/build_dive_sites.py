#!/usr/bin/env python3
"""
Builds src/data/diveSites.json: dive sites of the whole world.

Sources (all open data):
- OpenStreetMap (© OpenStreetMap contributors, ODbL): sites tagged as dive
  sites, plus named reefs and wrecks as candidates
- GeoNames (CC BY 4.0): named reefs and wrecks as candidates
- Wikidata (CC0): dive sites, shipwrecks, reefs, cenotes and blue holes with
  coordinates (ids "q…")
- scripts/extra_sites.json: hand-checked sites missing from both, with aliases
- Natural Earth (public domain): country of each site

Usage:
  build_dive_sites.py --out src/data/diveSites.json            # fetch everything
  build_dive_sites.py --overpass osm.json --countries ne.geojson --out x.json
"""
import argparse
import datetime
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
GEONAMES = "https://download.geonames.org/export/dump/allCountries.zip"
# Reefs, coral reefs, submerged reefs, wrecks.
GEONAMES_CODES = {"RF", "RFC", "RFSU", "RFX", "WRCK"}
NATURAL_EARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"

QUERY = """
[out:json][timeout:900];
(
  nwr["sport"="scuba_diving"];
  nwr["scuba_diving:divespot"="yes"];
  nwr["sport"="free_diving"]["natural"];
  nwr["natural"="reef"]["name"];
  nwr["historic"="wreck"]["name"];
  nwr["seamark:type"="wreck"]["name"];
  nwr["natural"~"^(sinkhole|cave_entrance|spring)$"]["name"~"cenote|blue hole|blauloch|dive|diving|scuba",i];
);
out center tags;
"""

# Places tagged sport=scuba_diving that are businesses or buildings, not dive sites.
NOT_A_SITE_KEYS = {"shop", "amenity", "office", "craft", "club", "building", "healthcare", "company", "landuse"}
NOT_A_SITE_VALUES = {
    ("leisure", "sports_centre"),
    ("leisure", "fitness_centre"),
    ("leisure", "swimming_pool"),
    ("tourism", "hotel"),
    ("tourism", "guest_house"),
    ("tourism", "hostel"),
    ("tourism", "camp_site"),
    ("tourism", "information"),
}
SHOP_WORDS = re.compile(r"\b(dive (center|centre|shop|school|club)|diving (center|centre|school|club)|tauchschule|tauchbasis|scuba (school|shop))\b", re.I)


def log(*args):
    print(*args, file=sys.stderr, flush=True)


def fetch_overpass():
    data = urllib.parse.urlencode({"data": QUERY}).encode()
    last = None
    for attempt in range(3):
        for url in OVERPASS_URLS:
            try:
                log(f"Overpass: {url} (attempt {attempt + 1})")
                req = urllib.request.Request(url, data=data, headers={"User-Agent": "SafetyStop dive log (github.com/DavIT-Futures/SafetyStop)"})
                with urllib.request.urlopen(req, timeout=1200) as r:
                    return json.load(r)
            except Exception as e:  # noqa: BLE001
                last = e
                log(f"  failed: {e}")
                time.sleep(20)
    raise SystemExit(f"Overpass failed: {last}")


WIKIDATA = "https://query.wikidata.org/sparql"
# Wikidata classes by English label (labels are stabler than remembering ids);
# value 1 = a dive site for sure, 0 = a candidate (a reef or wreck may be too deep or on land).
WIKIDATA_CLASSES = {
    "dive site": 1,
    "shipwreck": 0,
    "wreck": 0,
    "coral reef": 0,
    "reef": 0,
    "artificial reef": 0,
    "underwater cave": 1,
    "cenote": 0,
    "blue hole": 1,
}
# One query for all classes: the public endpoint may rate-limit to 1 request a minute.
WIKIDATA_QUERY = """
SELECT ?i ?clsName ?label ?coord ?cc ?links WHERE {
  VALUES ?clsName { %s }
  ?cls rdfs:label ?clsName .
  ?i wdt:P31 ?cls ; wdt:P625 ?coord ; wikibase:sitelinks ?links .
  OPTIONAL { ?i wdt:P17 ?country . ?country wdt:P297 ?cc . }
  ?i rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}
"""


UNNAMED = re.compile(r"\b(unnamed|unknown|unidentified|no name)\b|^wreck$|^IMO \d+$", re.I)


def fetch_wikidata():
    """Items of the classes above: (qid, name, lat, lon, cc, kind, diveSite)."""
    query = WIKIDATA_QUERY % " ".join(f'"{c}"@en' for c in WIKIDATA_CLASSES)
    data = None
    for attempt in range(4):
        try:
            body = urllib.parse.urlencode({"query": query, "format": "json"}).encode()
            req = urllib.request.Request(WIKIDATA, data=body, headers={"User-Agent": "SafetyStop dive log dataset builder (github.com/DavIT-Futures/SafetyStop)", "Accept": "application/sparql-results+json"})
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
            break
        except Exception as e:  # noqa: BLE001
            log(f"  Wikidata failed: {e}")
            time.sleep(70)
    if data is None:
        log("Wikidata: skipped")
        return []
    best = {}
    for b in data["results"]["bindings"]:
        qid = b["i"]["value"].rsplit("/", 1)[-1]
        m = re.match(r"Point\(([-\d.eE]+) ([-\d.eE]+)\)", b["coord"]["value"])
        if not m:
            continue
        label = b["clsName"]["value"]
        dive = WIKIDATA_CLASSES.get(label, 0)
        name = re.sub(r"\s+-\s+(Canmore|Coflein)\b.*$", "", b["label"]["value"]).strip()
        # Only notable items (with a Wikipedia article) unless tagged as a dive site: Wikidata also
        # holds tens of thousands of historic wreck records (Canmore, Coflein) that are not dive sites.
        if (dive == 0 and int(b["links"]["value"]) == 0) or not name or UNNAMED.search(name):
            continue
        kind = "w" if "wreck" in label else "c" if "cave" in label or "cenote" in label or "hole" in label else "r" if "reef" in label else ""
        lang = b["label"].get("xml:lang")
        prev = best.get(qid)
        # Prefer the English name, and "dive site" over the other classes.
        if prev and (prev[6] > dive or (prev[6] == dive and prev[7] == "en")):
            continue
        best[qid] = (qid, name, float(m.group(2)), float(m.group(1)), (b.get("cc") or {}).get("value", ""), kind if not prev or not prev[5] else prev[5], dive, lang)
    counts = {}
    for v in best.values():
        counts[v[5] or "?"] = counts.get(v[5] or "?", 0) + 1
    log(f"Wikidata items: {len(best)} {counts}")
    return [v[:7] for v in best.values()]


def fetch_json(url):
    with urllib.request.urlopen(url, timeout=300) as r:
        return json.load(r)


def is_explicit(tags):
    """Tagged as a dive site (as opposed to a named reef or wreck that may be one)."""
    return tags.get("sport") in ("scuba_diving", "free_diving") or tags.get("scuba_diving:divespot") == "yes"


def is_dive_site(tags):
    if tags.get("scuba_diving:divespot") == "yes":
        return True
    if any(k in tags for k in NOT_A_SITE_KEYS):
        return False
    if any(tags.get(k) == v for k, v in NOT_A_SITE_VALUES):
        return False
    name = tags.get("name:en") or tags.get("name") or ""
    if SHOP_WORDS.search(name):
        return False
    return True


# Names that say nothing ("Wreck", "Obstruction"): typical of nautical chart data.
GENERIC_NAMES = re.compile(r"^(wreck|wrecks|wrak|wrack|epave|épave|relitto|pecio|obstruction|foul|foul ground|unknown|reef|rock|rocks|wk|pa|ed|\d+)$", re.I)


def pick_name(tags):
    for key in ("name:en", "int_name", "name", "name:pl"):
        value = (tags.get(key) or "").strip()
        if value and not GENERIC_NAMES.match(value):
            return value
    return None


def site_type(tags):
    t = (tags.get("scuba_diving:type") or "").lower()
    if tags.get("historic") == "wreck" or tags.get("seamark:type") == "wreck" or "wreck" in t or "wreck" in tags:
        return "w"
    if tags.get("natural") == "reef" or "reef" in t:
        return "r"
    if tags.get("natural") in ("cave_entrance", "sinkhole") or "cave" in t or "cenote" in t:
        return "c"
    if "shore" in t or tags.get("scuba_diving:entry") == "shore":
        return "s"
    return ""


def parse_depth(tags):
    for key in ("scuba_diving:maxdepth", "maxdepth", "depth", "scuba_diving:depth"):
        value = tags.get(key)
        if not value:
            continue
        m = re.search(r"\d+(\.\d+)?", value)
        if m:
            d = float(m.group())
            if "ft" in value.lower():
                d *= 0.3048
            if 0 < d < 400:
                return round(d)
    return None


def fetch_geonames(path=None):
    """Named reefs and wrecks from the GeoNames dump: (id, name, lat, lon, cc, code)."""
    import io
    import zipfile

    if path is None:
        log("GeoNames: downloading allCountries.zip")
        path = "/tmp/allCountries.zip"
        urllib.request.urlretrieve(GEONAMES, path)
    out = []
    with zipfile.ZipFile(path) as z:
        with z.open("allCountries.txt") as f:
            for raw in io.TextIOWrapper(f, encoding="utf-8"):
                cols = raw.rstrip("\n").split("\t")
                if len(cols) < 9 or cols[7] not in GEONAMES_CODES:
                    continue
                name = cols[1] or cols[2]
                if not name:
                    continue
                out.append((cols[0], name, float(cols[4]), float(cols[5]), cols[8], cols[7]))
    log(f"GeoNames reefs/wrecks: {len(out)}")
    return out


def build(osm, countries_geojson, geonames=(), extra=(), wikidata=()):
    from shapely.geometry import Point, shape
    from shapely.strtree import STRtree

    polys, codes, names = [], [], {}
    for f in countries_geojson["features"]:
        p = f["properties"]
        cc = p.get("ISO_A2_EH") or p.get("ISO_A2")
        if not cc or cc == "-99":
            continue
        polys.append(shape(f["geometry"]))
        codes.append(cc)
        names[cc] = p.get("NAME_PL") or p.get("NAME")
    tree = STRtree(polys)

    def country(lat, lon):
        pt = Point(lon, lat)
        for i in tree.query(pt, predicate="intersects"):
            return codes[int(i)]
        # Offshore: nearest country within ~150 km.
        i = tree.nearest(pt)
        if i is not None and polys[int(i)].distance(pt) < 1.4:
            return codes[int(i)]
        return ""

    seen = []
    sites = []
    skipped = {"no_name": 0, "not_site": 0, "dupe": 0}
    grid = {}
    for el in osm.get("elements", []):
        tags = el.get("tags") or {}
        lat = el.get("lat") or (el.get("center") or {}).get("lat")
        lon = el.get("lon") or (el.get("center") or {}).get("lon")
        if lat is None or lon is None:
            continue
        if not is_dive_site(tags):
            skipped["not_site"] += 1
            continue
        name = pick_name(tags)
        if not name:
            skipped["no_name"] += 1
            continue
        key = (round(lat, 2), round(lon, 2))
        dupe = False
        for dk in [(key[0] + a, key[1] + b) for a in (-0.01, 0, 0.01) for b in (-0.01, 0, 0.01)]:
            for other in grid.get((round(dk[0], 2), round(dk[1], 2)), []):
                if other[0].lower() == name.lower() and abs(other[1] - lat) < 0.002 and abs(other[2] - lon) < 0.002:
                    dupe = True
        if dupe:
            skipped["dupe"] += 1
            continue
        grid.setdefault(key, []).append((name, lat, lon))
        cc = country(lat, lon)
        sites.append([f"{el['type'][0]}{el['id']}", name, round(lat, 5), round(lon, 5), cc, site_type(tags), parse_depth(tags), 1 if is_explicit(tags) else 0])

    def norm(n):
        return re.sub(r"[^a-z0-9]+", " ", n.lower()).strip()

    def near_same(name, lat, lon, km):
        n = norm(name)
        deg = km / 111.0
        for dk in [(round(lat, 1) + a, round(lon, 1) + b) for a in (-0.1, 0, 0.1) for b in (-0.1, 0, 0.1)]:
            for other in byname.get((round(dk[0], 1), round(dk[1], 1)), []):
                if other[0] == n and abs(other[1] - lat) < deg and abs(other[2] - lon) < deg:
                    return True
        return False

    byname = {}
    for s_ in sites:
        byname.setdefault((round(s_[2], 1), round(s_[3], 1)), []).append((norm(s_[1]), s_[2], s_[3]))

    added_gn = 0
    for gid, name, lat, lon, cc, code in geonames:
        if near_same(name, lat, lon, 3):
            skipped["dupe"] += 1
            continue
        cc = cc or country(lat, lon)
        sites.append([f"g{gid}", name, round(lat, 5), round(lon, 5), cc, "w" if code == "WRCK" else "r", None, 0])
        byname.setdefault((round(lat, 1), round(lon, 1)), []).append((norm(name), lat, lon))
        added_gn += 1
    log(f"added from GeoNames: {added_gn}")

    osm_qids = {(el.get("tags") or {}).get("wikidata") for el in osm.get("elements", [])}
    added_wd = 0
    for qid, name, lat, lon, cc, kind, dive in wikidata:
        if qid in osm_qids or re.fullmatch(r"Q\d+", name) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            skipped["dupe"] += 1
            continue
        if near_same(name, lat, lon, 3):
            skipped["dupe"] += 1
            continue
        cc = cc if cc and cc in names else country(lat, lon)
        sites.append([f"q{qid[1:]}", name, round(lat, 5), round(lon, 5), cc, kind, None, dive])
        byname.setdefault((round(lat, 1), round(lon, 1)), []).append((norm(name), lat, lon))
        added_wd += 1
    log(f"added from Wikidata: {added_wd}")

    for i, e in enumerate(extra):
        sites.append([f"x{i + 1}", e["name"], round(e["lat"], 5), round(e["lon"], 5), e.get("country") or country(e["lat"], e["lon"]),
                      e.get("type", ""), e.get("maxDepth"), 1, "|".join(e.get("aliases", []))])
    log(f"added hand-checked: {len(extra)}")

    for s_ in sites:
        while len(s_) < 9:
            s_.append(0 if len(s_) == 7 else "")
        if s_[4] and s_[4] not in names:
            names[s_[4]] = s_[4]

    sites.sort(key=lambda s: (s[4], s[1].lower()))
    used = {s[4] for s in sites if s[4]}
    log(f"sites: {len(sites)} (tagged as dive sites: {sum(s[7] for s in sites)}), skipped: {skipped}, countries: {len(used)}")
    return {
        "v": 3,
        "generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "source": "© OpenStreetMap contributors (ODbL), GeoNames (CC BY 4.0), Wikidata (CC0), kraje: Natural Earth",
        "fields": ["id", "name", "lat", "lon", "country", "type", "maxDepth", "diveSite", "aliases"],
        "countries": {cc: names[cc] for cc in sorted(used)},
        "sites": sites,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--overpass", help="Overpass JSON file (default: fetch)")
    ap.add_argument("--countries", help="Natural Earth admin-0 GeoJSON (default: fetch)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--geonames", help="GeoNames allCountries.zip (default: download; 'none' to skip)")
    ap.add_argument("--wikidata", help="'none' to skip Wikidata")
    ap.add_argument("--extra", default="scripts/extra_sites.json", help="hand-checked sites")
    ap.add_argument("--min", type=int, default=0, help="fail if fewer sites")
    args = ap.parse_args()

    osm = json.load(open(args.overpass)) if args.overpass else fetch_overpass()
    log(f"OSM elements: {len(osm.get('elements', []))}")
    ne = json.load(open(args.countries)) if args.countries else fetch_json(NATURAL_EARTH)
    geonames = [] if args.geonames == "none" else fetch_geonames(args.geonames)
    extra = json.load(open(args.extra)) if args.extra and args.extra != "none" else []
    wikidata = [] if args.wikidata == "none" else fetch_wikidata()
    result = build(osm, ne, geonames, extra, wikidata)
    if len(result["sites"]) < args.min:
        raise SystemExit(f"Only {len(result['sites'])} sites, expected at least {args.min}")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    log(f"wrote {args.out}")


if __name__ == "__main__":
    main()
