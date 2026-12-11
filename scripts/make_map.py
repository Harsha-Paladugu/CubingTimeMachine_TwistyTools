"""Make js/ui/worldmap.js, the outlines of the countries for map.html.

    python scripts/make_map.py countries-110m.json

The input is the file of that name from the package "world-atlas" (version 2), which is Natural
Earth's 1:110m map of the countries (naturalearthdata.com, public domain) as TopoJSON:
https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json

The outlines are projected once, here (Equal Earth), and written as SVG paths in tenths of a unit
of a picture that is 10,000 wide, one per country, under the two-letter code the site knows a
country by. Antarctica is left out. Countries that are too small for a map of this scale but have
results (Singapore, Hong Kong, ...) get a point each, which the page draws as a small square.
Run it again only when the map itself is to change; its output is part of the repository.
"""
from __future__ import annotations

import json
import math
import os
import sys

WIDTH = 10000
# The names of the map that are not the names the WCA uses, and the countries the WCA does not list.
CODES = {
    "Afghanistan": "AF", "Angola": "AO", "Albania": "AL", "United Arab Emirates": "AE", "Argentina": "AR", "Armenia": "AM",
    "Australia": "AU", "Austria": "AT", "Azerbaijan": "AZ", "Burundi": "BI", "Belgium": "BE", "Benin": "BJ", "Burkina Faso": "BF",
    "Bangladesh": "BD", "Bulgaria": "BG", "Bahamas": "BS", "Bosnia and Herz.": "BA", "Belarus": "BY", "Belize": "BZ", "Bolivia": "BO",
    "Brazil": "BR", "Brunei": "BN", "Bhutan": "BT", "Botswana": "BW", "Central African Rep.": "CF", "Canada": "CA", "Switzerland": "CH",
    "Chile": "CL", "China": "CN", "Côte d'Ivoire": "CI", "Cameroon": "CM", "Dem. Rep. Congo": "CD", "Congo": "CG", "Colombia": "CO",
    "Costa Rica": "CR", "Cuba": "CU", "N. Cyprus": "", "Cyprus": "CY", "Czechia": "CZ", "Germany": "DE", "Djibouti": "DJ",
    "Denmark": "DK", "Dominican Rep.": "DO", "Algeria": "DZ", "Ecuador": "EC", "Egypt": "EG", "Eritrea": "ER", "Spain": "ES",
    "Estonia": "EE", "Ethiopia": "ET", "Finland": "FI", "Fiji": "FJ", "Falkland Is.": "FK", "France": "FR", "Gabon": "GA",
    "United Kingdom": "GB", "Georgia": "GE", "Ghana": "GH", "Guinea": "GN", "Gambia": "GM", "Guinea-Bissau": "GW", "Eq. Guinea": "GQ",
    "Greece": "GR", "Greenland": "GL", "Guatemala": "GT", "Guyana": "GY", "Honduras": "HN", "Croatia": "HR", "Haiti": "HT",
    "Hungary": "HU", "Indonesia": "ID", "India": "IN", "Ireland": "IE", "Iran": "IR", "Iraq": "IQ", "Iceland": "IS", "Israel": "IL",
    "Italy": "IT", "Jamaica": "JM", "Jordan": "JO", "Japan": "JP", "Kazakhstan": "KZ", "Kenya": "KE", "Kyrgyzstan": "KG",
    "Cambodia": "KH", "South Korea": "KR", "Kosovo": "XK", "Kuwait": "KW", "Laos": "LA", "Lebanon": "LB", "Liberia": "LR",
    "Libya": "LY", "Sri Lanka": "LK", "Lesotho": "LS", "Lithuania": "LT", "Luxembourg": "LU", "Latvia": "LV", "Morocco": "MA",
    "Moldova": "MD", "Madagascar": "MG", "Mexico": "MX", "Macedonia": "MK", "North Macedonia": "MK", "Mali": "ML", "Myanmar": "MM",
    "Montenegro": "ME", "Mongolia": "MN", "Mozambique": "MZ", "Mauritania": "MR", "Malawi": "MW", "Malaysia": "MY", "Namibia": "NA",
    "New Caledonia": "NC", "Niger": "NE", "Nigeria": "NG", "Nicaragua": "NI", "Netherlands": "NL", "Norway": "NO", "Nepal": "NP",
    "New Zealand": "NZ", "Oman": "OM", "Pakistan": "PK", "Panama": "PA", "Peru": "PE", "Philippines": "PH", "Papua New Guinea": "PG",
    "Poland": "PL", "Puerto Rico": "PR", "North Korea": "KP", "Portugal": "PT", "Paraguay": "PY", "Palestine": "PS", "Qatar": "QA",
    "Romania": "RO", "Russia": "RU", "Rwanda": "RW", "W. Sahara": "EH", "Saudi Arabia": "SA", "Sudan": "SD", "S. Sudan": "SS",
    "Senegal": "SN", "Solomon Is.": "SB", "Sierra Leone": "SL", "El Salvador": "SV", "Somaliland": "", "Somalia": "SO",
    "Serbia": "RS", "Suriname": "SR", "Slovakia": "SK", "Slovenia": "SI", "Sweden": "SE", "eSwatini": "SZ", "Syria": "SY",
    "Chad": "TD", "Togo": "TG", "Thailand": "TH", "Tajikistan": "TJ", "Turkmenistan": "TM", "Timor-Leste": "TL",
    "Trinidad and Tobago": "TT", "Tunisia": "TN", "Turkey": "TR", "Taiwan": "TW", "Tanzania": "TZ", "Uganda": "UG", "Ukraine": "UA",
    "Uruguay": "UY", "United States of America": "US", "Uzbekistan": "UZ", "Venezuela": "VE", "Vietnam": "VN", "Vanuatu": "VU",
    "Yemen": "YE", "South Africa": "ZA", "Zambia": "ZM", "Zimbabwe": "ZW", "Fr. S. Antarctic Lands": "TF",
}
# Too small for the map: code -> (longitude, latitude, name).
POINTS = {
    "AD": (1.52, 42.51, "Andorra"), "AG": (-61.8, 17.07, "Antigua and Barbuda"), "BH": (50.55, 26.07, "Bahrain"),
    "BB": (-59.55, 13.17, "Barbados"), "CV": (-23.6, 15.1, "Cabo Verde"), "KM": (43.3, -11.7, "Comoros"), "DM": (-61.37, 15.41, "Dominica"),
    "GD": (-61.68, 12.12, "Grenada"), "HK": (114.17, 22.32, "Hong Kong"), "LI": (9.55, 47.16, "Liechtenstein"), "MO": (113.55, 22.17, "Macau"),
    "MV": (73.5, 4.2, "Maldives"), "MT": (14.45, 35.9, "Malta"), "MU": (57.55, -20.25, "Mauritius"), "MC": (7.42, 43.74, "Monaco"),
    "KN": (-62.75, 17.3, "Saint Kitts and Nevis"), "LC": (-60.98, 13.9, "Saint Lucia"), "VC": (-61.2, 13.25, "Saint Vincent and the Grenadines"),
    "WS": (-172.1, -13.76, "Samoa"), "SM": (12.46, 43.94, "San Marino"), "ST": (6.6, 0.3, "Sao Tome and Principe"), "SC": (55.45, -4.68, "Seychelles"),
    "SG": (103.82, 1.35, "Singapore"), "TO": (-175.2, -21.18, "Tonga"),
}
SQUARE = 80         # the side of the square of a point, and how far apart two of them are kept

A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796


def project(longitude: float, latitude: float) -> tuple:
    """Equal Earth (Savric, Patterson and Jenny 2018): x to the right, y upwards, for a sphere of radius 1."""
    theta = math.asin(math.sqrt(3) / 2 * math.sin(math.radians(latitude)))
    square = theta * theta
    sixth = square * square * square
    x = 2 * math.sqrt(3) * math.radians(longitude) * math.cos(theta) / (3 * (9 * A4 * sixth * square + 7 * A3 * sixth + 3 * A2 * square + A1))
    return x, theta * (A4 * sixth * square + A3 * sixth + A2 * square + A1)


def split_at_date_line(points: list) -> list:
    """The parts of a ring on either side of the 180th meridian.

    The outlines of the file are whole on the globe: Russia and Fiji reach across the date line, and
    their rings jump from one edge of a flat map to the other there. Each part that lies between
    two such jumps becomes a ring of its own, closed along the edge of the map.
    """
    ring = points[:-1] if points[0] == points[-1] else points
    jumps = [i for i in range(len(ring)) if abs(ring[(i + 1) % len(ring)][0] - ring[i][0]) > 180]
    if not jumps:
        return [points]
    parts = []
    for number, jump in enumerate(jumps):
        # From the point behind this jump to the point in front of the next one, with the edge at both ends.
        until = jumps[(number + 1) % len(jumps)]
        chain = []
        i = (jump + 1) % len(ring)
        while True:
            chain.append(ring[i])
            if i == until:
                break
            i = (i + 1) % len(ring)
        ends = []
        for before, after in ((ring[jump], ring[(jump + 1) % len(ring)]), (ring[until], ring[(until + 1) % len(ring)])):
            east = before[0] > 0                    # the jump leaves the map on its right-hand side
            there = after[0] + (360 if east else -360)
            share = ((180 if east else -180) - before[0]) / (there - before[0]) if there != before[0] else 0     # both on the line
            ends.append(before[1] + share * (after[1] - before[1]))
        edge = 180 if chain[0][0] > 0 else -180
        parts.append([(edge, ends[0])] + chain + [(edge, ends[1]), (edge, ends[0])])
    return parts


def main(source: str) -> int:
    with open(source, encoding="utf-8") as handle:
        topo = json.load(handle)
    (scale_x, scale_y), (move_x, move_y) = topo["transform"]["scale"], topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        points = []
        for step_x, step_y in arc:
            x += step_x
            y += step_y
            points.append((x * scale_x + move_x, y * scale_y + move_y))
        arcs.append(points)

    def ring(indices: list) -> list:
        points = []
        for index in indices:
            part = arcs[index] if index >= 0 else arcs[~index][::-1]
            points += part[1:] if points else part
        return points

    shapes, names, rings_of = {}, {}, {}
    for geometry in topo["objects"]["countries"]["geometries"]:
        name = geometry["properties"]["name"]
        if name == "Antarctica":
            continue
        if name not in CODES:
            raise SystemExit(f"The map has a country this script does not know: {name!r}. Add it to CODES.")
        key = CODES[name] or f"-{len(rings_of)}"        # a land without a code still belongs on the map
        polygons = [geometry["arcs"]] if geometry["type"] == "Polygon" else geometry["arcs"]
        rings_of.setdefault(key, []).extend(part for polygon in polygons for indices in polygon
                                            for part in split_at_date_line(ring(indices)))
        names[key] = name
    corner_x, _ = project(180, 0)
    top = max(project(lon, lat)[1] for rings in rings_of.values() for points in rings for lon, lat in points)
    bottom = min(project(lon, lat)[1] for rings in rings_of.values() for points in rings for lon, lat in points)
    unit = WIDTH / (2 * corner_x)
    place = lambda lon, lat: (round((project(lon, lat)[0] + corner_x) * unit), round((top - project(lon, lat)[1]) * unit) + 40)
    for key, rings in sorted(rings_of.items()):
        parts = []
        for points in rings:
            placed = [place(lon, lat) for lon, lat in points]
            path = f"M{placed[0][0]},{placed[0][1]}l"
            steps = [f"{x - before_x},{y - before_y}" for (before_x, before_y), (x, y) in zip(placed, placed[1:]) if (x, y) != (before_x, before_y)]
            if len(steps) >= 2:
                parts.append(path + " ".join(steps) + "z")
        shapes[key] = "".join(parts)
    points = {}
    for key, (lon, lat, name) in sorted(POINTS.items()):
        x, y = place(lon, lat)
        while any(abs(x - other_x) < SQUARE + 10 and abs(y - other_y) < SQUARE + 10 for other_x, other_y in points.values()):
            x += SQUARE + 10          # neighbours stand side by side instead of on top of each other
        points[key] = [x, y]
        names[key] = name
    height = round((top - bottom) * unit) + 80
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "js", "ui", "worldmap.js")
    with open(out, "w", encoding="utf-8", newline="\n") as handle:
        handle.write("// Cubing Time Machine - the outlines of the countries for map.html. Made by scripts/make_map.py from Natural\n"
                     "// Earth's 1:110m map (naturalearthdata.com, public domain): do not edit, run the script again instead.\n"
                     "// SHAPES are SVG paths by the two-letter code of the country (a land without one has a number), POINTS the\n"
                     "// places of the countries that are too small for a map of this scale, NAMES the names of both.\n"
                     f"export const VIEW = [{WIDTH}, {height}];\n"
                     f"export const SHAPES = {json.dumps(shapes, separators=(',', ':'))};\n"
                     f"export const POINTS = {json.dumps(points, separators=(',', ':'))};\n"
                     f"export const NAMES = {json.dumps(names, ensure_ascii=False, separators=(',', ':'))};\n")
    print(f"{len(shapes)} countries and {len(points)} points, {WIDTH} x {height}, {os.path.getsize(out):,} bytes: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:2]))
