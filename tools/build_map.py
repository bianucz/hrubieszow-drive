#!/usr/bin/env python3
"""Build the compact map dataset for Hrubieszów Drive from OpenStreetMap.

Usage:
    python3 tools/build_map.py          # fetches Overpass, writes data/map-data.js

Map data © OpenStreetMap contributors, ODbL 1.0.
"""
from __future__ import annotations

import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "map-data.js"
CACHE = ROOT / "tools" / ".cache"

# Playable area — central Hrubieszów.
LAT_MIN, LON_MIN, LAT_MAX, LON_MAX = 50.790, 23.860, 50.822, 23.925
CENTER_LAT, CENTER_LON = 50.806, 23.8925
M_PER_DEG_LAT = 111_320.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(CENTER_LAT))
SCALE = 10  # stored coordinates are decimetres

# Slightly wider road query so roads run past the playable edge.
ROAD_BBOX = (50.787, 23.855, 50.825, 23.930)
LAND_BBOX = (LAT_MIN, LON_MIN, LAT_MAX, LON_MAX)


def overpass(query: str, cache_name: str) -> dict:
    CACHE.mkdir(parents=True, exist_ok=True)
    cached = CACHE / cache_name
    if cached.exists():
        return json.loads(cached.read_text())
    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ]
    for url in endpoints:
        data = urllib.parse.urlencode({"data": query}).encode()
        req = urllib.request.Request(
            url,
            data=data,
            headers={"User-Agent": "HrubieszowDriveGame/1.0 (openstreetmap map build)"},
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                payload = json.loads(resp.read().decode())
            cached.write_text(json.dumps(payload, ensure_ascii=False))
            return payload
        except Exception as exc:  # try next mirror
            print(f"  overpass failed ({url}): {exc}", file=sys.stderr)
            time.sleep(1)
    raise SystemExit("Could not fetch data from Overpass.")


def fetch_all() -> tuple[dict, dict]:
    b = ROAD_BBOX
    roads_q = f"""[out:json][timeout:60];
way["highway"~"^(trunk|primary|secondary|tertiary|residential|unclassified|living_street)$"]({b[0]},{b[1]},{b[2]},{b[3]});
out body geom;"""
    b = LAND_BBOX
    land_q = f"""[out:json][timeout:60];
(
  way["building"]({b[0]},{b[1]},{b[2]},{b[3]});
  way["leisure"]({b[0]},{b[1]},{b[2]},{b[3]});
  way["landuse"]({b[0]},{b[1]},{b[2]},{b[3]});
  way["natural"~"^(water|wood|grassland|scrub)$"]({b[0]},{b[1]},{b[2]},{b[3]});
  way["waterway"]({b[0]},{b[1]},{b[2]},{b[3]});
  way["railway"~"^(rail|disused|abandoned)$"]({b[0]},{b[1]},{b[2]},{b[3]});
);
out geom;"""
    return overpass(roads_q, "roads.json"), overpass(land_q, "land.json")


def project(lat: float, lon: float) -> tuple[float, float]:
    return (
        (lon - CENTER_LON) * M_PER_DEG_LON,
        -(lat - CENTER_LAT) * M_PER_DEG_LAT,
    )


def unproject(x: float, y: float) -> tuple[float, float]:
    return (CENTER_LAT - y / M_PER_DEG_LAT, CENTER_LON + x / M_PER_DEG_LON)


def dm(x: float, y: float) -> tuple[int, int]:
    return (round(x * SCALE), round(y * SCALE))


def geo_to_dm(geom: list[dict]) -> list[int]:
    flat: list[int] = []
    for p in geom:
        x, y = project(p["lat"], p["lon"])
        ix, iy = dm(x, y)
        if flat and flat[-2] == ix and flat[-1] == iy:
            continue
        flat.extend((ix, iy))
    return flat


def in_bbox(lat: float, lon: float, b: tuple[float, float, float, float]) -> bool:
    return b[0] <= lat <= b[2] and b[1] <= lon <= b[3]


def poly_area_m2(flat: list[int]) -> float:
    pts = [(flat[i] / SCALE, flat[i + 1] / SCALE) for i in range(0, len(flat), 2)]
    if len(pts) < 3:
        return 0.0
    a = 0.0
    for i, (x1, y1) in enumerate(pts):
        x2, y2 = pts[(i + 1) % len(pts)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2.0


def rdp(points: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    denom = math.hypot(dx, dy)
    best, idx = -1.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        if denom == 0:
            d = math.hypot(px - x1, py - y1)
        else:
            d = abs(dy * (px - x1) - dx * (py - y1)) / denom
        if d > best:
            best, idx = d, i
    if best > eps:
        left = rdp(points[: idx + 1], eps)
        right = rdp(points[idx:], eps)
        return left[:-1] + right
    return [points[0], points[-1]]


def simplify_flat(flat: list[int], eps_m: float) -> list[int]:
    pts = [(flat[i] / SCALE, flat[i + 1] / SCALE) for i in range(0, len(flat), 2)]
    if len(pts) <= 4:
        return flat
    closed = pts[0] == pts[-1]
    ring = pts[:-1] if closed else pts
    if len(ring) < 3:
        return flat
    # Keep the polygon valid: simplify the ring as two open chains.
    mid = len(ring) // 2
    a = rdp(ring[: mid + 1], eps_m)
    b = rdp(ring[mid:] + [ring[0]], eps_m)
    out = a[:-1] + b[:-1]
    if closed:
        out.append(out[0])
    flat_out: list[int] = []
    for x, y in out:
        ix, iy = dm(x, y)
        if flat_out and flat_out[-2] == ix and flat_out[-1] == iy:
            continue
        flat_out.extend((ix, iy))
    return flat_out


ROAD_CLASS = {
    "trunk": 0,
    "primary": 0,
    "secondary": 1,
    "tertiary": 2,
    "residential": 3,
    "unclassified": 3,
    "living_street": 4,
}

AREA_KIND = {
    # landuse
    "forest": "forest",
    "grass": "green",
    "meadow": "green",
    "village_green": "green",
    "orchard": "allotment",
    "allotments": "allotment",
    "farmland": "farmland",
    "farmyard": "farmland",
    "industrial": "urban",
    "retail": "urban",
    "commercial": "urban",
    "construction": "urban",
    "railway": "urban",
    "brownfield": "urban",
    "cemetery": "cemetery",
    "residential": "residential",
    "education": "civic",
    "religious": "civic",
}

CURATED_PLACES = [
    ("Kaufland", "shop", 50.79501, 23.89146),
    ("Biedronka", "shop", 50.80341, 23.90097),
    ("Lidl", "shop", 50.79565, 23.90171),
    ("Aldi", "shop", 50.79825, 23.90491),
    ("RTV Euro AGD", "shop", 50.79764, 23.90595),
    ("Poczta Polska", "post", 50.80251, 23.89161),
    ("Urząd Miasta", "civic", 50.80480, 23.88631),
    ("Muzeum Staszica", "museum", 50.80417, 23.88755),
    ("Kościół św. Mikołaja", "church", 50.80444, 23.88989),
    ("Park Solidarności", "park", 50.80531, 23.88753),
    ("Małpi Gaj", "park", 50.80848, 23.88288),
    ("Dom Kultury", "culture", 50.80406, 23.88851),
    ("Biblioteka Miejska", "library", 50.80423, 23.88715),
    ("Kasieńka", "food", 50.80330, 23.89150),
    ("Browar Sulewski", "food", 50.81475, 23.88479),
    ("Pałac Kiesewetterów", "landmark", 50.80444, 23.88466),
    ("Wieża Kolejowa", "landmark", 50.81350, 23.88063),
    ("Orlen", "fuel", 50.80835, 23.91362),
    ("Szamanko", "food", 50.80331, 23.89054),
    ("Gniecki", "hotel", 50.79850, 23.90342),
    ("Kebab Point", "food", 50.80265, 23.89621),
    ("Żabka", "shop", 50.80147, 23.89631),
    ("PSB Mrówka", "shop", 50.79424, 23.90280),
    ("Piekarnia Gietka", "food", 50.79507, 23.90169),
    ("Sąd Rejonowy", "civic", 50.80551, 23.88591),
    ("Kościół MB Nieustającej Pomocy", "church", 50.81488, 23.88701),
    ("Rossmann", "shop", 50.80497, 23.89046),
    ("Shalom", "food", 50.80537, 23.88961),
]

# Named buildings rendered as map labels: drop clutter/utility objects, shorten
# official OSM names, and classify the rest by kind.
BUILDING_SKIP = {
    "Portiernia",
    "Plebania",
    "Stacja Transformatorowa",
    "Warsztat",
    "Myjna samochodowa samoobsługowa",
    "Auto serwis",
    "Stacja Kontroli Pojazdów",
    "Autobłysk",
    "Związek Nauczyciestwa Polskiego",
    "CECH",
    "Hrubieszów Miasto HM",
    "Lucyna",
    "Hurtownia motoryzacyjna Gordon",
    "Dworek \"Du Chateau\"",
    "Powiatowy Inspektorat Nadzoru Budowlanego",
    "PGKiM Sp. z o.o.",
}
BUILDING_SHORT = {
    "Kościół pw. Świętego Mikołaja": "Kościół św. Mikołaja",
    "Kościół pw. Matki Bożej Nieustającej Pomocy w Hrubieszowie": "Kościół MB Nieustającej Pomocy",
    "Kościół pw. św. Stanisława Kostki w Hrubieszowie": "Kościół św. Stanisława Kostki",
    "Kościół pw. Ducha Świętego": "Kościół Ducha Świętego",
    "Cerkiew Zaśnięcia Najświętszej Maryi Panny": "Cerkiew Zaśnięcia NMP",
    "Urząd Miasta Hrubieszów": "Urząd Miasta",
    "Starostwo Powiatowe w Hrubieszowie": "Starostwo Powiatowe",
    "Urząd Gminy Hrubieszów": "Urząd Gminy",
    "Urząd Skarbowy w Hrubieszowie": "Urząd Skarbowy",
    "Zakład Ubezpieczeń Społecznych": "ZUS",
    "Powiatowa Stacja Sanitarno Epidemiologiczna": "Sanepid",
    "Powiatowy Urząd Pracy": "Urząd Pracy",
    "Placówka Straży Granicznej w Hrubieszowie": "Straż Graniczna",
    "Biblioteka Pedagogiczna w Zamosciu Filia w Hrubieszowie": "Biblioteka Pedagogiczna",
    "Hrubieszowski Dom Kultury": "Dom Kultury",
    "Hala Sportowa OSiR Hrubieszów": "Hala Sportowa OSiR",
    "MKS Unia Hrubieszów": "MKS Unia",
    "Wyrób i Sprzedaż Lodów Duławscy": "Lody Duławscy",
    "Zbór Kościoła Ewangelicznych Chrześcijan w Hrubieszowie": "Zbór Ewangeliczny",
}
CURATED_LABEL_KIND = {
    "shop": "shop", "post": "civic", "civic": "civic", "museum": "landmark",
    "church": "church", "park": "park", "culture": "civic", "library": "civic",
    "food": "food", "landmark": "landmark", "fuel": "shop", "hotel": "hotel",
}


def norm_label(name: str) -> str:
    return " ".join(
        "".join(ch if (ch.isalnum() or ch == " ") else " " for ch in name.lower()).split()
    )


def building_label_kind(tags: dict, name: str) -> str:
    b = tags.get("building", "")
    amen = tags.get("amenity", "")
    shop = tags.get("shop", "")
    tour = tags.get("tourism", "")
    hist = tags.get("historic", "")
    if b in ("church", "chapel") or amen == "place_of_worship":
        return "church"
    if b in ("castle", "museum", "brewery") or hist or tour == "attraction":
        return "landmark"
    if b in ("school", "dormitory") or any(k in name for k in (
        "Pływalnia", "Hala Sportowa", "MKS ", "Bursa", "Przychodnia", "OSP ",
        "Urząd", "Starostwo", "Sąd", "Biblioteka", "Dom Kultury", "Straż Graniczna",
    )):
        return "sport" if any(k in name for k in ("Pływalnia", "Hala Sportowa", "MKS ")) else "civic"
    if b in ("public", "office", "civic") or amen in (
        "townhall", "library", "cinema", "public", "fire_station", "post",
    ):
        return "civic"
    if tour in ("hotel", "guest_house") or b in ("hotel", "guest_house"):
        return "hotel"
    if amen in ("restaurant", "fast_food", "ice_cream", "cafe", "bar", "pub"):
        return "food"
    if shop or amen == "fuel" or b in ("retail", "commercial", "supermarket"):
        return "shop"
    return "shop"


# Building style codes stored parallel to `buildings` so the renderer can draw
# pseudo-3D blocks: 0 house, 1 residential, 2 outbuilding, 3 commercial,
# 4 civic, 5 church.
BUILDING_HOUSE = {
    "detached", "house", "semidetached_house", "bungalow", "villa", "cottage",
    "hut", "farmhouse", "manor", "cabin", "static_caravan",
}
BUILDING_RESIDENTIAL = {"residential", "apartments", "terrace", "dormitory"}
BUILDING_OUTBUILDING = {
    "garage", "garages", "outbuilding", "shed", "roof", "greenhouse", "carport",
    "farm_auxiliary", "service", "transformer_tower", "construction", "ruins",
    "toilets", "storage_tank", "barn",
}
BUILDING_COMMERCIAL = {
    "retail", "commercial", "office", "supermarket", "warehouse", "industrial",
    "hangar", "brewery", "transportation", "kiosk", "shop", "mall", "factory",
}
BUILDING_CIVIC = {
    "public", "civic", "school", "kindergarten", "hospital", "hotel",
    "fire_station", "sports_hall", "monastery", "college", "university",
    "townhall", "library", "museum", "community_centre", "preschool",
}
BUILDING_CHURCH = {"church", "chapel", "cathedral", "basilica", "temple", "mosque", "synagogue"}


def _unit_hash(x: float, y: float) -> float:
    v = math.sin(x * 0.0129898 + y * 0.078233) * 43758.5453
    return v - math.floor(v)


def building_kind_and_height(tags: dict, area: float, cx: int, cy: int) -> tuple[int, float]:
    b = tags.get("building", "yes")
    hsh = _unit_hash(cx, cy)
    if b in BUILDING_CHURCH:
        kind = 5
    elif b in BUILDING_CIVIC:
        kind = 4
    elif b in BUILDING_COMMERCIAL:
        kind = 3
    elif b in BUILDING_OUTBUILDING:
        kind = 2
    elif b in BUILDING_RESIDENTIAL:
        kind = 1 if b != "apartments" else 1
    elif b in BUILDING_HOUSE:
        kind = 0
    elif b == "yes":
        kind = 0 if area < 150 else 1 if area < 420 else 3
    else:
        kind = 0 if area < 150 else 1 if area < 420 else 3

    height = None
    raw_h = tags.get("height")
    if raw_h:
        try:
            digits = "".join(ch for ch in str(raw_h).replace(",", ".") if ch.isdigit() or ch in ".")
            if digits:
                parsed = float(digits)
                if 2.0 <= parsed <= 60.0:
                    height = parsed
        except ValueError:
            pass
    if height is None and tags.get("building:levels"):
        try:
            lv = float(str(tags["building:levels"]).replace(",", "."))
            if 1 <= lv <= 25:
                height = 0.8 + lv * 2.95
        except ValueError:
            pass
    if height is None:
        if kind == 5:
            height = 13.5 + hsh * 4.5
        elif kind == 4:
            if b == "school":
                height = 8.2 + hsh * 1.0
            elif b == "kindergarten":
                height = 6.2 + hsh * 0.8
            elif b == "hospital":
                height = 12.5
            elif b == "hotel":
                height = 10.5
            elif b == "sports_hall":
                height = 9.5
            elif b == "monastery":
                height = 11.0
            else:
                height = 7.4 + hsh * 1.8
        elif kind == 3:
            if area < 160:
                height = 4.8 + hsh * 1.4
            elif area < 650:
                height = 6.0 + hsh * 2.0
            else:
                height = 8.0 + hsh * 2.4
        elif kind == 2:
            if b == "transformer_tower":
                height = 3.4
            elif b == "construction":
                height = 3.6
            elif b == "service":
                height = 4.2
            else:
                height = 2.9 + hsh * 1.5
        elif kind == 1:
            if b == "apartments":
                height = 12.5 + hsh * 3.0 + (1.5 if area > 700 else 0.0)
            else:
                height = 9.4 + hsh * 2.6
        else:
            # Detached houses: mostly one or two storeys with varied frontage.
            if area > 150:
                height = 7.0 + hsh * 0.8
            else:
                height = 5.2 + hsh * 2.2
    return kind, max(2.8, min(24.0, height))



def main() -> None:
    roads_raw, land_raw = fetch_all()

    names: list[str] = []
    refs: list[str] = []
    name_idx: dict[str, int] = {}
    ref_idx: dict[str, int] = {}

    def intern(table: list[str], lookup: dict[str, int], value: str) -> int:
        if value not in lookup:
            lookup[value] = len(table)
            table.append(value)
        return lookup[value]

    # ---- roads ----
    roads: list[list] = []
    road_segments: list[tuple[float, float, float, float]] = []
    for el in roads_raw["elements"]:
        tags = el.get("tags", {})
        hw = tags.get("highway")
        if hw not in ROAD_CLASS:
            continue
        if tags.get("motor_vehicle") in ("no", "private") or tags.get("vehicle") == "no":
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        if not any(in_bbox(p["lat"], p["lon"], ROAD_BBOX) for p in geom):
            continue
        flat = geo_to_dm(geom)
        if len(flat) < 4:
            continue
        nm = tags.get("name", "")
        rf = tags.get("ref", "")
        # Some roads carry multiple refs separated by ';' — keep the first.
        if ";" in rf:
            rf = rf.split(";")[0].strip()
        cls = ROAD_CLASS[hw]
        ni = intern(names, name_idx, nm) if nm else -1
        ri = intern(refs, ref_idx, rf) if rf else -1
        roads.append([cls, ni, ri, flat])
        for i in range(0, len(flat) - 2, 2):
            road_segments.append(
                (flat[i] / SCALE, flat[i + 1] / SCALE, flat[i + 2] / SCALE, flat[i + 3] / SCALE)
            )

    # ---- land polygons ----
    buildings: list[list[int]] = []
    building_h: list[int] = []  # height in decimetres
    building_k: list[str] = []  # kind code per building
    named_buildings: list[tuple[str, dict, int, int]] = []
    areas_by_kind: dict[str, list[list[int]]] = {}
    waters: list[list] = []  # [kind, flat]
    rails: list[list] = []  # [kind, flat]

    for el in land_raw["elements"]:
        tags = el.get("tags", {})
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        flat = geo_to_dm(geom)
        if len(flat) < 4:
            continue

        if "building" in tags:
            if len(flat) < 8 or flat[:2] != flat[-2:]:
                continue
            simp = simplify_flat(flat, 0.55)
            area = poly_area_m2(simp)
            if len(simp) < 8 or area < 9:
                continue
            buildings.append(simp)
            xs = simp[0:-2:2]
            ys = simp[1:-2:2]
            bcx = round((min(xs) + max(xs)) / 2)
            bcy = round((min(ys) + max(ys)) / 2)
            bkind, bh = building_kind_and_height(tags, area, bcx, bcy)
            building_h.append(round(bh * 10))
            building_k.append(str(bkind))
            nm = tags.get("name")
            if nm:
                named_buildings.append((nm, tags, bcx, bcy))
            continue

        kind: str | None = None
        if "landuse" in tags:
            kind = AREA_KIND.get(tags["landuse"])
        elif tags.get("leisure") in ("park", "garden", "playground"):
            kind = "park"
        elif tags.get("leisure") in ("pitch", "sports_centre", "track", "fitness_station", "bleachers"):
            kind = "sport"
        elif tags.get("natural") == "wood":
            kind = "forest"
        elif tags.get("natural") in ("grassland", "scrub"):
            kind = "green"
        elif tags.get("natural") == "water":
            kind = "water"

        if kind:
            if len(flat) < 8 or flat[:2] != flat[-2:]:
                continue
            simp = simplify_flat(flat, 0.8)
            if len(simp) < 8 or poly_area_m2(simp) < 25:
                continue
            areas_by_kind.setdefault(kind, []).append(simp)
            continue

        if "waterway" in tags:
            wk = tags["waterway"]
            if wk in ("river", "canal", "ditch", "drain"):
                waters.append([wk, flat])
            continue

        if "railway" in tags:
            rk = tags["railway"]
            if rk in ("rail", "disused", "abandoned"):
                rails.append([rk, flat])

    # ---- places snapped to nearest road ----
    def nearest_on_roads(lon: float, lat: float) -> tuple[float, float, float, int, float]:
        px, py = project(lat, lon)
        best = (1e18, 0.0, 0.0, -1, 1.0)
        for ri, road in enumerate(roads):
            flat = road[3]
            nm = names[road[1]] if road[1] >= 0 else ""
            for i in range(0, len(flat) - 2, 2):
                x1, y1 = flat[i] / SCALE, flat[i + 1] / SCALE
                x2, y2 = flat[i + 2] / SCALE, flat[i + 3] / SCALE
                dx, dy = x2 - x1, y2 - y1
                l2 = dx * dx + dy * dy
                t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
                qx, qy = x1 + t * dx, y1 + t * dy
                d = math.hypot(px - qx, py - qy)
                if d < best[0]:
                    best = (d, qx, qy, ri, t)  # type: ignore[assignment]
        return best  # type: ignore[return-value]

    places: list[list] = []
    for nm, kind, lat, lon in CURATED_PLACES:
        d, qx, qy, ri, t = nearest_on_roads(lon, lat)
        if ri < 0 or d > 180:
            print(f"  skipping {nm}: nearest road {d:.0f} m", file=sys.stderr)
            continue
        ix, iy = dm(qx, qy)
        if abs(ix) > 22500 or abs(iy) > 17400:
            print(f"  skipping {nm}: outside playable area", file=sys.stderr)
            continue
        # Avoid places that snap to the same spot.
        if any(abs(ix - p[2]) < 300 and abs(iy - p[3]) < 300 for p in places):
            print(f"  skipping {nm}: too close to another place", file=sys.stderr)
            continue
        road_name = names[roads[ri][1]] if roads[ri][1] >= 0 else ""
        places.append([nm, kind, ix, iy, road_name])

    # ---- building labels: named OSM buildings + curated places not already covered ----
    building_labels: list[list] = []

    def add_building_label(name: str, kind: str, ix: int, iy: int) -> None:
        for lbl in building_labels:
            if math.hypot((lbl[2] - ix) / SCALE, (lbl[3] - iy) / SCALE) < 60:
                if norm_label(lbl[0]) == norm_label(name):
                    return
        building_labels.append([name, kind, ix, iy])

    for raw_name, tags, ix, iy in named_buildings:
        if raw_name in BUILDING_SKIP:
            continue
        name = BUILDING_SHORT.get(raw_name, raw_name)
        add_building_label(name, building_label_kind(tags, raw_name), ix, iy)

    for nm, pkind, lat, lon in CURATED_PLACES:
        px, py = project(lat, lon)
        ix, iy = dm(px, py)
        if abs(ix) > 22800 or abs(iy) > 17750:
            continue
        add_building_label(nm, CURATED_LABEL_KIND.get(pkind, "shop"), ix, iy)

    # ---- labels: longest polyline per name and ref ----
    def poly_len(flat: list[int]) -> float:
        return sum(
            math.hypot((flat[i + 2] - flat[i]) / SCALE, (flat[i + 3] - flat[i + 1]) / SCALE)
            for i in range(0, len(flat) - 2, 2)
        )

    best_by_name: dict[str, tuple[float, list]] = {}
    best_by_ref: dict[str, tuple[float, list]] = {}
    for road in roads:
        cls, ni, ri, flat = road
        ln = poly_len(flat)
        if ni >= 0:
            nm = names[ni]
            if ln > best_by_name.get(nm, (0, None))[0]:
                best_by_name[nm] = (ln, road)
        if ri >= 0:
            rf = refs[ri]
            if ln > best_by_ref.get(rf, (0, None))[0]:
                best_by_ref[rf] = (ln, road)

    def midpoint_pose(flat: list[int]) -> tuple[int, int, int]:
        total = poly_len(flat)
        acc = 0.0
        for i in range(0, len(flat) - 2, 2):
            x1, y1, x2, y2 = (flat[i] / SCALE, flat[i + 1] / SCALE, flat[i + 2] / SCALE, flat[i + 3] / SCALE)
            seg = math.hypot(x2 - x1, y2 - y1)
            if acc + seg >= total / 2:
                t = 0 if seg == 0 else (total / 2 - acc) / seg
                mx, my = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                # Keep the label readable left-to-right.
                ang = math.atan2(y2 - y1, x2 - x1)
                if ang > math.pi / 2:
                    ang -= math.pi
                elif ang < -math.pi / 2:
                    ang += math.pi
                ix, iy = dm(mx, my)
                return ix, iy, round(math.degrees(ang) * 10)
            acc += seg
        return flat[0], flat[1], 0

    labels: list[list] = []
    for nm, (ln, road) in sorted(best_by_name.items(), key=lambda kv: -kv[1][0]):
        if ln < 120:
            continue
        # Skip minor names that sit right on top of an already placed label.
        ix, iy, ang = midpoint_pose(road[3])
        if any(abs(ix - l[2]) < 450 and abs(iy - l[3]) < 450 for l in labels):
            continue
        labels.append([nm, road[0], ix, iy, ang])

    ref_labels: list[list] = []
    for rf, (ln, road) in best_by_ref.items():
        ix, iy, _ = midpoint_pose(road[3])
        ref_labels.append([rf, ix, iy])

    minx = min(l[2] for l in labels) if labels else 0
    maxx = max(l[2] for l in labels) if labels else 0

    payload = {
        "meta": {
            "center": [CENTER_LAT, CENTER_LON],
            "scale": SCALE,
            "bounds": [-2280, -1775, 2280, 1775],
            "attribution": "© OpenStreetMap contributors (ODbL)",
            "source": "openstreetmap.org via Overpass API",
        },
        "names": names,
        "refs": refs,
        "roads": roads,
        "buildings": buildings,
        "buildingH": building_h,
        "buildingK": "".join(building_k),
        "areas": areas_by_kind,
        "waters": waters,
        "rails": rails,
        "places": places,
        "buildingLabels": building_labels,
        "labels": labels,
        "refLabels": ref_labels,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    js = (
        "// Generated by tools/build_map.py — do not edit by hand.\n"
        "// Map data © OpenStreetMap contributors, ODbL 1.0.\n"
        "window.HRUB_MAP = "
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    OUT.write_text(js)
    n_area = sum(len(v) for v in areas_by_kind.values())
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)")
    print(f"  roads: {len(roads)} ({sum(n for n in (1 for _ in roads))} ways, {len(names)} names)")
    print(f"  buildings: {len(buildings)} (heights {min(building_h) / 10:.1f}-{max(building_h) / 10:.1f} m, kinds {dict((k, building_k.count(str(k))) for k in range(6))})")
    print(f"  areas: {n_area} {dict((k, len(v)) for k, v in areas_by_kind.items())}")
    print(f"  waters: {len(waters)}  rails: {len(rails)}")
    print(f"  places: {len(places)} {[p[0] for p in places]}")
    print(f"  building labels: {len(building_labels)}")
    print(f"  labels: {len(labels)}  ref labels: {len(ref_labels)}  minx={minx} maxx={maxx}")


if __name__ == "__main__":
    main()
