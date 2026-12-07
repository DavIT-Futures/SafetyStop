#!/usr/bin/env python3
"""
Builds src/data/diveSites.json: dive sites of the whole world from
OpenStreetMap (© OpenStreetMap contributors, ODbL), with the country of each
site from Natural Earth (public domain).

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
NATURAL_EARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"

QUERY = """
[out:json][timeout:900];
(
  nwr["sport"="scuba_diving"];
  nwr["scuba_diving:divespot"="yes"];
  nwr["sport"="free_diving"]["natural"];
  nwr["natural"="reef"]["name"];
  nwr["historic"="wreck"]["name"];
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


def pick_name(tags):
    for key in ("name:en", "int_name", "name", "name:pl"):
        value = (tags.get(key) or "").strip()
        if value:
            return value
    return None


def site_type(tags):
    t = (tags.get("scuba_diving:type") or "").lower()
    if tags.get("historic") == "wreck" or "wreck" in t or "wreck" in tags:
        return "w"
    if tags.get("natural") == "reef" or "reef" in t:
        return "r"
    if tags.get("natural") == "cave_entrance" or "cave" in t:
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


def build(osm, countries_geojson):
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

    sites.sort(key=lambda s: (s[4], s[1].lower()))
    used = {s[4] for s in sites if s[4]}
    log(f"sites: {len(sites)} (tagged as dive sites: {sum(s[7] for s in sites)}), skipped: {skipped}, countries: {len(used)}")
    return {
        "v": 2,
        "generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "source": "© OpenStreetMap contributors (ODbL), kraje: Natural Earth",
        "fields": ["id", "name", "lat", "lon", "country", "type", "maxDepth", "diveSite"],
        "countries": {cc: names[cc] for cc in sorted(used)},
        "sites": sites,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--overpass", help="Overpass JSON file (default: fetch)")
    ap.add_argument("--countries", help="Natural Earth admin-0 GeoJSON (default: fetch)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--min", type=int, default=0, help="fail if fewer sites")
    args = ap.parse_args()

    osm = json.load(open(args.overpass)) if args.overpass else fetch_overpass()
    log(f"OSM elements: {len(osm.get('elements', []))}")
    ne = json.load(open(args.countries)) if args.countries else fetch_json(NATURAL_EARTH)
    result = build(osm, ne)
    if len(result["sites"]) < args.min:
        raise SystemExit(f"Only {len(result['sites'])} sites, expected at least {args.min}")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    log(f"wrote {args.out}")


if __name__ == "__main__":
    main()
