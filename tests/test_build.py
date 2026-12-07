"""Regression tests for scripts/build_data.py that need neither the real WCA export nor the network.

    python -X utf8 tests/test_build.py

The tests build miniature exports (zips of TSV files in a temporary folder) and run the script on
them; a few call one of its functions directly. What has to come out was worked out BY HAND from the
story below and is written down as plain literals; none of it is computed with code of the script.
The data files are read back with a few lines of independent code (ranking_on, records_on).
Where node is installed, tests/check_engine.mjs is run on the miniature data as well.

The story (event 333, rankings are built as a top 3)
-----------------------------------------------------
  AlphaOpen2010    2010-03-06 .. 03-07   Ann 10.00 / 12.00 in the first round (type d) AND in the
                                         second (type 2), Bob (for the USA) 11.00 / 13.00,
                                         Dee 13.00 / 15.00
  BetaCup2010      2010-03-07            Ann 10.00 / 12.00 once more (in a qualification round,
                                         type 0), Cy 10.00 / 12.50
  GammaOpen2010    2010-06-30 .. 07-01   Bob (now for Germany) 10.50 / 12.80, Eve 12.00 / 14.00,
                                         Fay 9.90 / DNF
  GammaTwin2010    2010-06-30 .. 07-01   Eve 12.00 / 14.00 here as well, in the same type of round
  DeltaDays2011    2010-12-31 .. 01-02   Dee 9.95 / 12.50, Ann 10.00 / 12.00 (nothing new)
  EpsilonOpen2011  2011-05-14            Bob 9.80 / 11.90
  ZetaOpen2011     2011-05-28            Eve 9.80 / 11.90
  EtaOpen2011      2011-06-01            Cy DNF (a result row, but nothing for a ranking)
  (single / average; Ann and Fay represent Poland, Dee and Eve Germany, Cy the USA)

  Event 222:    Gus (Japan) 3.00 at BetaCup2010, Ann 3.50 at AlphaOpen2010.
  Event magic:  Ann 1.50, Fay 1.50 and Dee 1.70 at EpsilonOpen2011, Eve 1.70 at ZetaOpen2011.
                (Magic is no longer an official event: its rank in the events table is 997.)

What that exercises:
  * a result counts from the LAST day of its competition - also when that day lies in the next
    month (GammaOpen2010) or in the next year (DeltaDays2011): nothing on 2010-03-06, 2010-06-30,
    2010-12-31 or 2011-01-01;
  * Ann has 10.00 / 12.00 three times on 2010-03-07. The row that stays is the one of the competition
    that started first (Alpha) and there the earlier round - although both other rows come first in
    the file and have smaller ids, although BetaCup's round is of an earlier type than both of
    Alpha's, and although Alpha's rounds sort the other way round by their ids ("2" before "d")
    than by round_types.rank (d = 20, 2 = 50). Only that row has the marker NR and the solves
    10.00 11.00 12.00 13.00 14.00. Her equal result at DeltaDays2011 changes nothing either;
  * Eve has 12.00 / 14.00 twice on 2010-07-01, at two competitions on the same days and in the same
    type of round: nothing but the result id is left to tell the rows apart, and the smaller id
    stays (GammaOpen2010, without a marker), although the other row comes first in the file;
  * Bob changed country: his American results stay in the rankings of the USA and of North America
    for good, his German ones count for Germany and Europe, and the world sees his best;
  * ties at the top (Ann = Cy, later Bob = Eve) and at the last place (four rows in a top 3, set on
    the same day in 333 and on different days in magic: Eve's 1.70 only EQUALS the third place);
  * record holders: Ann and Fay set the same Polish (and European, and world) record for magic on
    the same day, Dee and Eve the German one on different days;
  * names: Dee's contains an escaped tab, Eve's an escaped backslash followed by the letter t, Gus
    is missing from the persons table so his name comes from the results table, and GammaOpen2010
    has both escapes in its name. Bob and Cy have two rows in the persons table; the one with
    sub_id 1 gives the name and the country, whether it comes last (Bob) or first (Cy);
  * eight competitions have result rows; of the six others three count as pending on the export day
    2011-06-10 (ended 05-11, 06-05 and 06-10), the others are too old, cancelled or not over yet.
"""

from __future__ import annotations

import contextlib
import datetime
import glob
import io
import json
import os
import random
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import types
import unittest
import zipfile
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(ROOT, "scripts", "build_data.py")
CHECK_ENGINE = os.path.join(HERE, "check_engine.mjs")

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(SCRIPT))
import build_data  # noqa: E402  (the script under test)

TOP = 3
NODE = shutil.which("node")

# --------------------------------------------------------------------------
# The miniature export
# --------------------------------------------------------------------------

ANN, BOB, CY, DEE, EVE, FAY, GUS = ("2010ALFA01", "2010BETA01", "2010CHAR01", "2010DELT01", "2010ECHO01",
                                    "2010FOXF01", "2010GOLF01")

METADATA = {"export_format_version": "v2.0.2", "version_label": "current", "end_of_life_date": None,
            "export_date": "2011-06-10 00:30:06 UTC"}

CONTINENTS = [
    ["id", "name", "record_name"],
    ["_Europe", "Europe", "ER"],
    ["_North America", "North America", "NAR"],
    ["_Asia", "Asia", "AsR"],
]
COUNTRIES = [
    ["id", "iso2", "name", "continent_id"],
    ["Germany", "DE", "Germany", "_Europe"],
    ["Japan", "JP", "Japan", "_Asia"],
    ["Poland", "PL", "Poland", "_Europe"],
    ["USA", "US", "United States", "_North America"],
]
EVENTS = [
    ["id", "format", "name", "rank"],
    ["222", "time", "2x2x2 Cube", 20],
    ["333", "time", "3x3x3 Cube", 10],
    ["magic", "time", "Magic", 997],                # a rank from 900 on: no longer an official event
]
FORMATS = [
    ["id", "expected_solve_count", "name", "sort_by", "sort_by_second", "trim_fastest_n", "trim_slowest_n"],
    ["1", 1, "Best of 1", "single", "average", 0, 0],
    ["2", 2, "Best of 2", "single", "average", 0, 0],
    ["3", 3, "Best of 3", "single", "average", 0, 0],
    ["a", 5, "Average of 5", "average", "single", 1, 1],
    ["m", 3, "Mean of 3", "average", "single", 0, 0],
]
# As in the real export: the rank says which round comes first, the ids do not (d before 1 before 2).
ROUND_TYPES = [
    ["id", "final", "name", "rank", "cell_name"],
    ["0", 0, "Qualification round", 19, "Qualification round"],
    ["1", 0, "First round", 29, "First round"],
    ["2", 0, "Second round", 50, "Second round"],
    ["3", 0, "Semi Final", 79, "Semi Final"],
    ["b", 0, "B Final", 39, "B Final"],
    ["c", 1, "Final", 90, "Final"],
    ["d", 0, "First round", 20, "First round"],
    ["e", 0, "Second round", 59, "Second round"],
    ["f", 1, "Final", 99, "Final"],
    ["g", 0, "Semi Final", 70, "Semi Final"],
    ["h", 0, "Qualification round", 10, "Qualification round"],
]
COMPETITION_COLUMNS = ["id", "name", "information", "external_website", "venue", "city_name", "country_id",
                       "venue_address", "venue_details", "cell_name", "cancelled", "event_specs", "delegates",
                       "organizers", "year", "month", "day", "end_year", "end_month", "end_day",
                       "latitude_microdegrees", "longitude_microdegrees"]


def competition(comp_id: str, name: str, start: str, end: str, cancelled: int = 0) -> list:
    (year, month, day), (end_year, end_month, end_day) = start.split("-"), end.split("-")
    return [comp_id, name, r"Bring a cube.\nHave fun.", "NULL", "Town Hall", "Sometown", "Poland",
            r"1 Main Street\t", "NULL", name[:12], cancelled, "222 333", "A Delegate", "An Organiser",
            int(year), int(month), int(day), int(end_year), int(end_month), int(end_day), 52000000, 21000000]


COMPETITIONS = [
    COMPETITION_COLUMNS,
    competition("AlphaOpen2010", "Alpha Open 2010", "2010-03-06", "2010-03-07"),
    competition("BetaCup2010", "Beta Cup 2010", "2010-03-07", "2010-03-07"),
    competition("GammaOpen2010", r"Gamma \\ Open\t2010", "2010-06-30", "2010-07-01"),      # ends in the next month
    competition("GammaTwin2010", "Gamma Twin 2010", "2010-06-30", "2010-07-01"),
    competition("DeltaDays2011", "Delta Days 2011", "2010-12-31", "2011-01-02"),            # ends in the next year
    competition("EpsilonOpen2011", "Epsilon Open 2011", "2011-05-14", "2011-05-14"),
    competition("ZetaOpen2011", "Zeta Open 2011", "2011-05-28", "2011-05-28"),
    competition("EtaOpen2011", "Eta Open 2011", "2011-06-01", "2011-06-01"),
    # No result rows below this line. The export day is 2011-06-10, so the window is 05-11 .. 06-10.
    competition("ThetaOpen2011", "Theta Open 2011", "2011-05-11", "2011-05-11"),            # pending (first day of the window)
    competition("IotaOpen2011", "Iota Open 2011", "2011-05-10", "2011-05-10"),              # one day too old
    competition("KappaOpen2011", "Kappa Open 2011", "2011-06-04", "2011-06-05"),            # pending
    competition("LambdaOpen2011", "Lambda Open 2011", "2011-06-05", "2011-06-05", 1),       # cancelled
    competition("MuOpen2011", "Mu Open 2011", "2011-06-10", "2011-06-10"),                  # pending (the export day)
    competition("NuOpen2011", "Nu Open 2011", "2011-06-11", "2011-06-12"),                  # not over yet
]
PERSONS = [
    ["name", "gender", "wca_id", "sub_id", "country_id"],
    ["Ann Alfa", "f", ANN, 1, "Poland"],
    ["Robert Beta", "m", BOB, 2, "USA"],            # his former name and country, listed first on purpose
    ["Bob Beta", "m", BOB, 1, "Germany"],
    ["Cy Char", "m", CY, 1, "USA"],                 # the order of the real export: the current row first,
    ["Cyrus Char", "m", CY, 2, "Japan"],            # older ones after it (he never competed for Japan)
    [r"Dee\tDelta", "f", DEE, 1, "Germany"],        # an escaped tab
    [r"Eve \\tEcho", "f", EVE, 1, "Germany"],       # an escaped backslash, then the letter t
    ["Fay Fox", "f", FAY, 1, "Poland"],
]
RESULTS = [
    ["id", "pos", "best", "average", "competition_id", "round_type_id", "event_id", "person_name", "person_id",
     "format_id", "regional_single_record", "regional_average_record", "person_country_id"],
    [5, 1, 1000, 1200, "BetaCup2010", "0", "333", "Ann Alfa", ANN, "a", "NULL", "NULL", "Poland"],
    [6, 2, 1000, 1250, "BetaCup2010", "0", "333", "Cy Char", CY, "a", "NAR", "NAR", "USA"],
    [11, 1, 1000, 1200, "AlphaOpen2010", "2", "333", "Ann Alfa", ANN, "a", "WR", "ER", "Poland"],
    [12, 1, 1000, 1200, "AlphaOpen2010", "d", "333", "Ann Alfa", ANN, "a", "NR", "NR", "Poland"],
    [13, 2, 1100, 1300, "AlphaOpen2010", "d", "333", "Robert Beta", BOB, "a", "NULL", "NULL", "USA"],
    [14, 3, 1300, 1500, "AlphaOpen2010", "d", "333", r"Dee\tDelta", DEE, "a", "NR", "NR", "Germany"],
    [25, 1, 1200, 1400, "GammaTwin2010", "1", "333", r"Eve \\tEcho", EVE, "a", "NR", "NR", "Germany"],
    [21, 2, 1050, 1280, "GammaOpen2010", "1", "333", "Bob Beta", BOB, "a", "NR", "NR", "Germany"],
    [22, 3, 1200, 1400, "GammaOpen2010", "1", "333", r"Eve \\tEcho", EVE, "a", "NULL", "NULL", "Germany"],
    [23, 1, 990, -1, "GammaOpen2010", "1", "333", "Fay Fox", FAY, "a", "WR", "NULL", "Poland"],
    [31, 1, 995, 1250, "DeltaDays2011", "1", "333", r"Dee\tDelta", DEE, "a", "NR", "NULL", "Germany"],
    [32, 2, 1000, 1200, "DeltaDays2011", "1", "333", "Ann Alfa", ANN, "a", "NULL", "NULL", "Poland"],
    [41, 1, 980, 1190, "EpsilonOpen2011", "f", "333", "Bob Beta", BOB, "a", "WR", "WR", "Germany"],
    [51, 1, 980, 1190, "ZetaOpen2011", "f", "333", r"Eve \\tEcho", EVE, "a", "WR", "WR", "Germany"],
    [61, 1, -1, -1, "EtaOpen2011", "1", "333", "Cy Char", CY, "a", "NULL", "NULL", "USA"],
    [71, 1, 300, 0, "BetaCup2010", "1", "222", r"Gus\nGolf", GUS, "2", "AsR", "NULL", "Japan"],    # not in persons
    [72, 1, 350, 0, "AlphaOpen2010", "1", "222", "Ann Alfa", ANN, "2", "NR", "NULL", "Poland"],
    [82, 1, 150, 0, "EpsilonOpen2011", "f", "magic", "Fay Fox", FAY, "2", "WR", "NULL", "Poland"],
    [81, 1, 150, 0, "EpsilonOpen2011", "f", "magic", "Ann Alfa", ANN, "2", "WR", "NULL", "Poland"],
    [83, 3, 170, 0, "EpsilonOpen2011", "f", "magic", r"Dee\tDelta", DEE, "2", "NR", "NULL", "Germany"],
    [91, 1, 170, 0, "ZetaOpen2011", "f", "magic", r"Eve \\tEcho", EVE, "2", "NR", "NULL", "Germany"],
]
# The competitions that have result rows.
WITH_RESULTS = ("AlphaOpen2010", "BetaCup2010", "GammaOpen2010", "GammaTwin2010", "DeltaDays2011", "EpsilonOpen2011",
                "ZetaOpen2011", "EtaOpen2011")
# result id -> its solves in attempt order
SOLVES = {
    5: [1000, 1190, 1200, 1210, 1900],
    6: [1300, 1250, 1000, 1200, 1350],
    11: [1500, 1000, 1150, 1250, 1200],
    12: [1000, 1100, 1200, 1300, 1400],
    13: [1100, 1250, 1300, 1350, 1600],
    14: [1300, 1450, 1500, 1550, 1700],
    21: [1400, 1050, 1270, 1280, 1290],
    22: [1200, 1350, 1400, 1450, 1500],
    23: [990, -1, -1, 1100, 1200],
    25: [1400, 1200, 1400, 1400, 1600],
    31: [995, 1200, 1250, 1300, 1500],
    32: [1000, 1200, 1200, 1200, 1300],
    61: [-1, -1, -1, -1, -1],
    71: [300, 320],
    72: [350, -1],
    81: [150, 160],
    82: [-1, 150],
    83: [170, 180],
    91: [170, -1],
    51: [1210, 1180, 980, 1180, 1300],
    41: [980, 1180, 1190, 1200, -1],
}
# The averages that appear in some ranking of the story (see RANKINGS further down): everybody's
# except Ann's three repeats (5, 11, 32), Eve's repeat (25) and the results without an average.
KEPT_AVERAGES = {6, 12, 13, 14, 21, 22, 31, 41, 51}
# The rows of a result are not in attempt order in the real file either (1, 5, 2, 4, 3 here).
ATTEMPTS = [["value", "attempt_number", "result_id"]] + [
    [solves[number - 1], number, result_id]
    for result_id, solves in SOLVES.items() for number in (1, 5, 2, 4, 3) if number <= len(solves)]
# What the WCA would publish for the export day: best, person, event, world / continent / country rank.
# A person is ranked inside the continent and country they represent NOW (Bob: Europe and Germany).
RANKS_SINGLE = [
    ["best", "person_id", "event_id", "world_rank", "continent_rank", "country_rank"],
    [300, GUS, "222", 1, 1, 1],
    [350, ANN, "222", 2, 1, 1],
    [980, BOB, "333", 1, 1, 1],
    [980, EVE, "333", 1, 1, 1],
    [990, FAY, "333", 3, 3, 1],
    [995, DEE, "333", 4, 4, 3],
    [1000, ANN, "333", 5, 5, 2],
    [1000, CY, "333", 5, 1, 1],
    [150, ANN, "magic", 1, 1, 1],
    [150, FAY, "magic", 1, 1, 1],
    [170, DEE, "magic", 3, 3, 1],
    [170, EVE, "magic", 3, 3, 1],
]
RANKS_AVERAGE = [
    ["best", "person_id", "event_id", "world_rank", "continent_rank", "country_rank"],
    [1190, BOB, "333", 1, 1, 1],
    [1190, EVE, "333", 1, 1, 1],
    [1200, ANN, "333", 3, 3, 1],
    [1250, CY, "333", 4, 1, 1],
    [1250, DEE, "333", 4, 4, 3],
]


def standard_tables() -> dict:
    """A fresh copy of the tables above, {table name: [header, row, ...]}, for a test to change."""
    tables = {"continents": CONTINENTS, "countries": COUNTRIES, "events": EVENTS, "formats": FORMATS,
              "round_types": ROUND_TYPES, "competitions": COMPETITIONS, "persons": PERSONS, "results": RESULTS,
              "result_attempts": ATTEMPTS, "ranks_single": RANKS_SINGLE, "ranks_average": RANKS_AVERAGE}
    return {name: [list(row) for row in rows] for name, rows in tables.items()}


def tsv(rows: list, newline: str = "\n", final_newline: bool = True) -> str:
    return newline.join("\t".join(str(cell) for cell in row) for row in rows) + (newline if final_newline else "")


def write_export(path: str, tables: dict, raw: dict | None = None, metadata: dict | None = METADATA) -> str:
    """Write an export zip. A table set to None is left out; `raw` gives a table's text verbatim."""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        if metadata is not None:
            zf.writestr("metadata.json", json.dumps(metadata))
        zf.writestr("README.md", "A hand-made miniature of the WCA results export, for tests.\n")
        for name, rows in tables.items():
            if rows is None:
                continue
            text = (raw or {}).get(name)
            zf.writestr(f"WCA_export_{name}.tsv", (tsv(rows) if text is None else text).encode("utf-8"))
    return path


def set_cells(tables: dict, table: str, key: str, **cells) -> None:
    """Change cells of the row whose first column is `key`."""
    header = tables[table][0]
    row = next(row for row in tables[table][1:] if str(row[0]) == key)
    for column, value in cells.items():
        row[header.index(column)] = value


def without(tables: dict, table: str, keep) -> None:
    """Drop the rows of a table for which keep(row as dict) is false."""
    header = tables[table][0]
    tables[table][1:] = [row for row in tables[table][1:] if keep(dict(zip(header, row)))]


def run_build(*args) -> tuple[int, str]:
    """Run the script's main() in this process; returns (exit code, everything it printed)."""
    stream = io.StringIO()
    with contextlib.redirect_stdout(stream), contextlib.redirect_stderr(stream):
        try:
            code = build_data.main([str(arg) for arg in args])
        except SystemExit as stop:          # argparse errors and the script's own SystemExit("message")
            if stop.code is None or isinstance(stop.code, int):
                code = stop.code or 0
            else:
                print(stop.code)
                code = 1
    return code, stream.getvalue()


def snapshot(folder: str) -> dict:
    """{relative path: content} of every file below a folder (None for an empty folder itself)."""
    found = {}
    for base, folders, files in os.walk(folder):
        for name in files:
            path = os.path.join(base, name)
            with open(path, "rb") as handle:
                found[os.path.relpath(path, folder).replace(os.sep, "/")] = handle.read()
        if not folders and not files:
            found[os.path.relpath(base, folder).replace(os.sep, "/") + "/"] = None
    return found


def listing(folder: str) -> list:
    """The relative paths of the files below a folder, sorted (their contents are not read)."""
    return sorted(os.path.relpath(os.path.join(base, name), folder).replace(os.sep, "/")
                  for base, _folders, files in os.walk(folder) for name in files)


def read_json(*path: str):
    with open(os.path.join(*path), encoding="utf-8") as handle:
        return json.load(handle)


def remove_folder(path: str) -> None:
    """Remove a temporary folder. On Windows a file can stay locked for a moment after the process
    that read it has ended (virus scanners), so this tries a few times before it gives up quietly."""
    for wait in (0.05, 0.1, 0.2, 0.4, 0.8):
        try:
            shutil.rmtree(path)
            return
        except FileNotFoundError:
            return
        except OSError:
            time.sleep(wait)
    shutil.rmtree(path, True)


def link_folder(target: str, link: str) -> bool:
    """Make `link` another name for the folder `target`; False where the system does not allow that."""
    try:
        os.symlink(target, link, target_is_directory=True)
        return True
    except (OSError, NotImplementedError, AttributeError):
        pass
    try:                    # Windows without the right to make symbolic links: a junction does the same
        import _winapi
        _winapi.CreateJunction(target, link)
        return True
    except (ImportError, OSError, AttributeError):
        return False


def log_of(function, *args) -> tuple:
    """Call a function of the script; returns (its result, what it wrote to the log)."""
    stream = io.StringIO()
    with contextlib.redirect_stdout(stream):
        result = function(*args)
    return result, stream.getvalue()


# --------------------------------------------------------------------------
# Reading the data files back (independent of the script)
# --------------------------------------------------------------------------

def day_of(iso: str) -> int:
    return (datetime.date.fromisoformat(iso) - datetime.date(1970, 1, 1)).days


def ranking_on(data_dir: str, event: str, region: str, kind: str, iso: str, top: int = TOP) -> list:
    """The ranking of a day, read from a data file the plain way: per person the last row up to that
    day, best value first, equal values share a rank, everybody up to rank `top`.

    Rows are (rank, WCA id, value, competition id, country id, marker) plus the solves for averages.
    """
    file = read_json(data_dir, event, region + ".json")
    table = file[kind]
    if table is None:
        return []
    day = day_of(iso)
    last = {}
    for row, person in enumerate(table["p"]):
        if file["comps"][table["c"][row]][3] <= day:
            last[person] = row
    out = []
    for place, row in enumerate(sorted(last.values(), key=lambda row: table["v"][row]), 1):
        value = table["v"][row]
        rank = out[-1][0] if out and out[-1][2] == value else place
        if rank > top:
            break
        entry = (rank, file["persons"][table["p"][row]][0], value, file["comps"][table["c"][row]][0],
                 file["countries"][table["k"][row]], file["markers"][table["m"][row]])
        out.append(entry + (table["a"][row],) if kind == "average" else entry)
    return out


# The regions a country belongs to, as the site derives them from meta.json "countries".
REGIONS_OF = {"Germany": ("world", "europe", "DE"), "Japan": ("world", "asia", "JP"),
              "Poland": ("world", "europe", "PL"), "USA": ("world", "north-america", "US")}


def records_on(data_dir: str, event: str, kind: str, iso: str) -> dict:
    """{region: (record, {holders})} on a day, read from records.json."""
    file = read_json(data_dir, event, "records.json")
    table = file[kind]
    best = {}
    for row in range(len(table["p"]) if table else 0):
        if file["comps"][table["c"][row]][3] > day_of(iso):
            continue
        value, person = table["v"][row], file["persons"][table["p"][row]][0]
        for region in REGIONS_OF[file["countries"][table["k"][row]]]:
            if region not in best or value < best[region][0]:
                best[region] = (value, {person})
            elif value == best[region][0]:
                best[region][1].add(person)
    return best


# --------------------------------------------------------------------------
# What has to come out (written by hand, see the story at the top)
# --------------------------------------------------------------------------

# One line per result that appears in a ranking: (WCA id, value, competition, country, marker[, solves]).
S12 = (ANN, 1000, "AlphaOpen2010", "Poland", "NR")
S6 = (CY, 1000, "BetaCup2010", "USA", "NAR")
S13 = (BOB, 1100, "AlphaOpen2010", "USA", "")
S14 = (DEE, 1300, "AlphaOpen2010", "Germany", "NR")
S21 = (BOB, 1050, "GammaOpen2010", "Germany", "NR")
S22 = (EVE, 1200, "GammaOpen2010", "Germany", "")
S23 = (FAY, 990, "GammaOpen2010", "Poland", "WR")
S31 = (DEE, 995, "DeltaDays2011", "Germany", "NR")
S41 = (BOB, 980, "EpsilonOpen2011", "Germany", "WR")
S51 = (EVE, 980, "ZetaOpen2011", "Germany", "WR")
S71 = (GUS, 300, "BetaCup2010", "Japan", "AsR")
S72 = (ANN, 350, "AlphaOpen2010", "Poland", "NR")
S81 = (ANN, 150, "EpsilonOpen2011", "Poland", "WR")
S82 = (FAY, 150, "EpsilonOpen2011", "Poland", "WR")
S83 = (DEE, 170, "EpsilonOpen2011", "Germany", "NR")
S91 = (EVE, 170, "ZetaOpen2011", "Germany", "NR")
A12 = (ANN, 1200, "AlphaOpen2010", "Poland", "NR", [1000, 1100, 1200, 1300, 1400])
A6 = (CY, 1250, "BetaCup2010", "USA", "NAR", [1300, 1250, 1000, 1200, 1350])
A13 = (BOB, 1300, "AlphaOpen2010", "USA", "", [1100, 1250, 1300, 1350, 1600])
A14 = (DEE, 1500, "AlphaOpen2010", "Germany", "NR", [1300, 1450, 1500, 1550, 1700])
A21 = (BOB, 1280, "GammaOpen2010", "Germany", "NR", [1400, 1050, 1270, 1280, 1290])
A22 = (EVE, 1400, "GammaOpen2010", "Germany", "", [1200, 1350, 1400, 1450, 1500])
A31 = (DEE, 1250, "DeltaDays2011", "Germany", "", [995, 1200, 1250, 1300, 1500])
A41 = (BOB, 1190, "EpsilonOpen2011", "Germany", "WR", [980, 1180, 1190, 1200, -1])
A51 = (EVE, 1190, "ZetaOpen2011", "Germany", "WR", [1210, 1180, 980, 1180, 1300])

# (event, kind, region) -> {day: [(rank, result line), ...]}
RANKINGS = {
    ("333", "single", "world"): {
        "2010-03-06": [],                                           # Alpha has started but not ended
        "2010-03-07": [(1, S12), (1, S6), (3, S13)],                # Dee's 13.00 is fourth
        "2010-06-30": [(1, S12), (1, S6), (3, S13)],                # Gamma has started; it ends in July
        "2010-07-01": [(1, S23), (2, S12), (2, S6)],                # Bob's 10.50 is fourth: he drops out
        "2010-12-31": [(1, S23), (2, S12), (2, S6)],                # Delta has started; it ends next year
        "2011-01-01": [(1, S23), (2, S12), (2, S6)],
        "2011-01-02": [(1, S23), (2, S31), (3, S12), (3, S6)],      # two people share the last place
        "2011-05-13": [(1, S23), (2, S31), (3, S12), (3, S6)],
        "2011-05-14": [(1, S41), (2, S23), (3, S31)],               # Bob is back, as a German
        "2011-05-27": [(1, S41), (2, S23), (3, S31)],
        "2011-05-28": [(1, S41), (1, S51), (3, S23)],
        "2011-06-10": [(1, S41), (1, S51), (3, S23)],
    },
    ("333", "single", "europe"): {
        "2010-03-06": [],
        "2010-03-07": [(1, S12), (2, S14)],
        "2010-06-30": [(1, S12), (2, S14)],
        "2010-07-01": [(1, S23), (2, S12), (3, S21)],
        "2011-01-01": [(1, S23), (2, S12), (3, S21)],
        "2011-01-02": [(1, S23), (2, S31), (3, S12)],
        "2011-05-14": [(1, S41), (2, S23), (3, S31)],
        "2011-05-28": [(1, S41), (1, S51), (3, S23)],
    },
    ("333", "single", "north-america"): {
        "2010-03-06": [],
        "2010-03-07": [(1, S6), (2, S13)],
        "2011-06-10": [(1, S6), (2, S13)],                          # Bob's American best stays here
    },
    ("333", "single", "PL"): {
        "2010-03-07": [(1, S12)],
        "2010-06-30": [(1, S12)],
        "2010-07-01": [(1, S23), (2, S12)],
        "2011-06-10": [(1, S23), (2, S12)],
    },
    ("333", "single", "DE"): {
        "2010-03-07": [(1, S14)],
        "2010-07-01": [(1, S21), (2, S22), (3, S14)],               # Eve's row of GammaOpen, not of GammaTwin
        "2011-01-01": [(1, S21), (2, S22), (3, S14)],
        "2011-01-02": [(1, S31), (2, S21), (3, S22)],
        "2011-05-14": [(1, S41), (2, S31), (3, S22)],
        "2011-05-28": [(1, S41), (1, S51), (3, S31)],
    },
    ("333", "single", "US"): {
        "2010-03-07": [(1, S6), (2, S13)],
        "2011-06-10": [(1, S6), (2, S13)],
    },
    ("333", "average", "world"): {
        "2010-03-06": [],
        "2010-03-07": [(1, A12), (2, A6), (3, A13)],
        "2010-06-30": [(1, A12), (2, A6), (3, A13)],
        "2010-07-01": [(1, A12), (2, A6), (3, A21)],
        "2011-01-01": [(1, A12), (2, A6), (3, A21)],
        "2011-01-02": [(1, A12), (2, A6), (2, A31)],                # Bob's 12.80 is fourth
        "2011-05-14": [(1, A41), (2, A12), (3, A6), (3, A31)],
        "2011-05-28": [(1, A41), (1, A51), (3, A12)],
        "2011-06-10": [(1, A41), (1, A51), (3, A12)],
    },
    ("333", "average", "europe"): {
        "2010-03-07": [(1, A12), (2, A14)],
        "2010-07-01": [(1, A12), (2, A21), (3, A22)],
        "2011-01-02": [(1, A12), (2, A31), (3, A21)],
        "2011-05-14": [(1, A41), (2, A12), (3, A31)],
        "2011-05-28": [(1, A41), (1, A51), (3, A12)],
    },
    ("333", "average", "north-america"): {
        "2010-03-07": [(1, A6), (2, A13)],
        "2011-06-10": [(1, A6), (2, A13)],
    },
    ("333", "average", "PL"): {
        "2010-03-07": [(1, A12)],
        "2011-06-10": [(1, A12)],                                   # Fay has no average
    },
    ("333", "average", "DE"): {
        "2010-03-07": [(1, A14)],
        "2010-07-01": [(1, A21), (2, A22), (3, A14)],
        "2011-01-02": [(1, A31), (2, A21), (3, A22)],
        "2011-05-14": [(1, A41), (2, A31), (3, A22)],
        "2011-05-28": [(1, A41), (1, A51), (3, A31)],
    },
    ("333", "average", "US"): {
        "2011-06-10": [(1, A6), (2, A13)],
    },
    ("222", "single", "world"): {
        "2010-03-06": [],
        "2010-03-07": [(1, S71), (2, S72)],
    },
    ("222", "single", "asia"): {"2010-03-07": [(1, S71)]},
    ("222", "single", "europe"): {"2010-03-07": [(1, S72)]},
    ("222", "single", "JP"): {"2010-03-07": [(1, S71)]},
    ("222", "single", "PL"): {"2010-03-07": [(1, S72)]},
    ("magic", "single", "world"): {
        "2011-05-13": [],
        "2011-05-14": [(1, S81), (1, S82), (3, S83)],
        "2011-05-27": [(1, S81), (1, S82), (3, S83)],
        "2011-05-28": [(1, S81), (1, S82), (3, S83), (3, S91)],     # Eve equals the third place: both are listed
        "2011-06-10": [(1, S81), (1, S82), (3, S83), (3, S91)],
    },
    ("magic", "single", "europe"): {
        "2011-05-14": [(1, S81), (1, S82), (3, S83)],
        "2011-05-28": [(1, S81), (1, S82), (3, S83), (3, S91)],
    },
    ("magic", "single", "PL"): {
        "2011-05-14": [(1, S81), (1, S82)],
        "2011-06-10": [(1, S81), (1, S82)],
    },
    ("magic", "single", "DE"): {
        "2011-05-14": [(1, S83)],
        "2011-05-28": [(1, S83), (1, S91)],
    },
}

# (event, kind) -> {day: {region: (record, holders)}}
RECORDS = {
    ("333", "single"): {
        "2010-03-06": {},
        "2010-03-07": {"world": (1000, {ANN, CY}), "europe": (1000, {ANN}), "north-america": (1000, {CY}),
                       "PL": (1000, {ANN}), "DE": (1300, {DEE}), "US": (1000, {CY})},
        "2010-06-30": {"world": (1000, {ANN, CY}), "europe": (1000, {ANN}), "north-america": (1000, {CY}),
                       "PL": (1000, {ANN}), "DE": (1300, {DEE}), "US": (1000, {CY})},
        "2010-07-01": {"world": (990, {FAY}), "europe": (990, {FAY}), "north-america": (1000, {CY}),
                       "PL": (990, {FAY}), "DE": (1050, {BOB}), "US": (1000, {CY})},
        "2011-01-01": {"world": (990, {FAY}), "europe": (990, {FAY}), "north-america": (1000, {CY}),
                       "PL": (990, {FAY}), "DE": (1050, {BOB}), "US": (1000, {CY})},
        "2011-01-02": {"world": (990, {FAY}), "europe": (990, {FAY}), "north-america": (1000, {CY}),
                       "PL": (990, {FAY}), "DE": (995, {DEE}), "US": (1000, {CY})},
        "2011-05-14": {"world": (980, {BOB}), "europe": (980, {BOB}), "north-america": (1000, {CY}),
                       "PL": (990, {FAY}), "DE": (980, {BOB}), "US": (1000, {CY})},
        "2011-06-10": {"world": (980, {BOB, EVE}), "europe": (980, {BOB, EVE}), "north-america": (1000, {CY}),
                       "PL": (990, {FAY}), "DE": (980, {BOB, EVE}), "US": (1000, {CY})},
    },
    ("333", "average"): {
        "2010-03-07": {"world": (1200, {ANN}), "europe": (1200, {ANN}), "north-america": (1250, {CY}),
                       "PL": (1200, {ANN}), "DE": (1500, {DEE}), "US": (1250, {CY})},
        "2010-07-01": {"world": (1200, {ANN}), "europe": (1200, {ANN}), "north-america": (1250, {CY}),
                       "PL": (1200, {ANN}), "DE": (1280, {BOB}), "US": (1250, {CY})},
        "2011-01-02": {"world": (1200, {ANN}), "europe": (1200, {ANN}), "north-america": (1250, {CY}),
                       "PL": (1200, {ANN}), "DE": (1250, {DEE}), "US": (1250, {CY})},
        "2011-05-14": {"world": (1190, {BOB}), "europe": (1190, {BOB}), "north-america": (1250, {CY}),
                       "PL": (1200, {ANN}), "DE": (1190, {BOB}), "US": (1250, {CY})},
        "2011-06-10": {"world": (1190, {BOB, EVE}), "europe": (1190, {BOB, EVE}), "north-america": (1250, {CY}),
                       "PL": (1200, {ANN}), "DE": (1190, {BOB, EVE}), "US": (1250, {CY})},
    },
    ("222", "single"): {
        "2010-03-07": {"world": (300, {GUS}), "asia": (300, {GUS}), "europe": (350, {ANN}),
                       "JP": (300, {GUS}), "PL": (350, {ANN})},
    },
    ("magic", "single"): {
        "2011-05-13": {},
        # Two people of one country set the same record on the same day: both hold it, everywhere.
        "2011-05-14": {"world": (150, {ANN, FAY}), "europe": (150, {ANN, FAY}), "PL": (150, {ANN, FAY}),
                       "DE": (170, {DEE})},
        "2011-06-10": {"world": (150, {ANN, FAY}), "europe": (150, {ANN, FAY}), "PL": (150, {ANN, FAY}),
                       "DE": (170, {DEE, EVE})},
    },
}

# The name of the sub_id 1 row of the persons table: not "Robert Beta", not "Cyrus Char".
NAMES = {ANN: "Ann Alfa", BOB: "Bob Beta", CY: "Cy Char", DEE: "Dee\tDelta", EVE: "Eve \\tEcho",
         FAY: "Fay Fox", GUS: "Gus\nGolf"}

# data/meta.json without "generatedAt" and the "bytes" of the events.
META = {
    "schema": 2,
    "export": {"date": "2011-06-10T00:30:06Z", "formatVersion": "v2.0.2"},
    "topN": 3,
    "regionLevels": "all",
    "firstDay": day_of("2010-03-07"),
    "lastDay": day_of("2011-06-10"),
    "lastResultDay": day_of("2011-05-28"),
    "totals": {
        "results": 21,          # rows of the results table
        "competitions": 8,      # Alpha .. Eta and GammaTwin; the table has 14
        "persons": 6,           # people in the persons table (it has 8 rows)
        "keptRows": 20,         # world: 7 singles and 7 averages of 333, 2 singles of 222, 4 of magic
        "regionRows": 69,       # 333 single 7+7+2+6+2+2, 333 average 7+7+2+6+1+2, 222 single 2+1+1+1+1,
                                # magic single 4+4+2+2
        "files": 19,            # 7 files of 333, 6 of 222, 5 of magic, meta.json
    },
    "pending": {"competitions": 3, "fromDay": day_of("2011-05-11"), "toDay": day_of("2011-06-10")},
    "events": [
        {"id": "333", "name": "3x3x3 Cube", "format": "time", "rank": 10, "retired": False,
         "lastResultDay": day_of("2011-05-28"),
         "single": {"rows": 7, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2011-05-28")},
         "average": {"rows": 7, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2011-05-28")},
         "regions": {"world": [7, 7], "europe": [7, 7], "north-america": [2, 2], "DE": [6, 6], "PL": [2, 1],
                     "US": [2, 2]},
         "records": True},
        {"id": "222", "name": "2x2x2 Cube", "format": "time", "rank": 20, "retired": False,
         "lastResultDay": day_of("2010-03-07"),
         "single": {"rows": 2, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2010-03-07")},
         "average": None,
         "regions": {"world": [2, 0], "asia": [1, 0], "europe": [1, 0], "JP": [1, 0], "PL": [1, 0]},
         "records": True},
        {"id": "magic", "name": "Magic", "format": "time", "rank": 997, "retired": True,
         "lastResultDay": day_of("2011-05-28"),
         "single": {"rows": 4, "firstDay": day_of("2011-05-14"), "lastDay": day_of("2011-05-28")},
         "average": None,
         "regions": {"world": [4, 0], "europe": [4, 0], "DE": [2, 0], "PL": [2, 0]},
         "records": True},
    ],
    "countries": {"Germany": ["Germany", "DE", "europe"], "Japan": ["Japan", "JP", "asia"],
                  "Poland": ["Poland", "PL", "europe"], "USA": ["United States", "US", "north-america"]},
    "continents": {"asia": "Asia", "europe": "Europe", "north-america": "North America"},
}

FILES = sorted(
    [f"333/{name}.json" for name in ("world", "europe", "north-america", "DE", "PL", "US", "records")]
    + [f"222/{name}.json" for name in ("world", "asia", "europe", "JP", "PL", "records")]
    + [f"magic/{name}.json" for name in ("world", "europe", "DE", "PL", "records")]
    + ["meta.json", "manifest.json"])
FILES_OF_222 = [name for name in FILES if name.startswith("222/")]

# data/333/PL.json in full: the format the site reads (schema 2).
# Markers are numbered in the order the results table first mentions them: "", NAR, WR, ER, NR, AsR.
FILE_333_PL = {
    "schema": 2, "event": "333", "region": "PL",
    "single": {"p": [0, 1], "v": [1000, 990], "c": [0, 1], "k": [0, 0], "m": [4, 2]},
    "average": {"p": [0], "v": [1200], "c": [0], "k": [0], "m": [4], "a": [[1000, 1100, 1200, 1300, 1400]]},
    "markers": ["", "NAR", "WR", "ER", "NR", "AsR"],
    "countries": ["Poland"],
    "persons": [[ANN, "Ann Alfa"], [FAY, "Fay Fox"]],
    "comps": [["AlphaOpen2010", "Alpha Open 2010", day_of("2010-03-06"), day_of("2010-03-07")],
              ["GammaOpen2010", "Gamma \\ Open\t2010", day_of("2010-06-30"), day_of("2010-07-01")]],
}


class BuildCase(unittest.TestCase):
    """A temporary folder per test, and the usual way to call the script."""

    maxDiff = None

    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp(prefix="ctm-build-test-")
        self.addCleanup(remove_folder, self.tmp)
        self.out = os.path.join(self.tmp, "data")

    def export(self, tables: dict | None = None, name: str = "export.zip", **options) -> str:
        return write_export(os.path.join(self.tmp, name), standard_tables() if tables is None else tables, **options)

    def build(self, export: str, *args, out: str | None = None) -> tuple[int, str]:
        return run_build("--zip", export, "--out", out or self.out, "--cache", os.path.join(self.tmp, "cache"),
                         "--top", TOP, *args)

    def assert_nothing_written(self, code: int, output: str) -> None:
        self.assertEqual(code, 1, output)
        self.assertIn("Nothing was written", output)
        self.assertFalse(os.path.exists(self.out), "the output folder was created although the build failed")

    def assert_no_temporary_files(self, folder: str | None = None) -> None:
        self.assertEqual(glob.glob(os.path.join(folder or self.tmp, "**", "*.tmp"), recursive=True), [])


class StandardBuild(unittest.TestCase):
    """One build of the story, looked at from every side."""

    maxDiff = None

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.mkdtemp(prefix="ctm-build-test-")
        cls.addClassCleanup(remove_folder, cls.tmp)
        cls.out = os.path.join(cls.tmp, "data")
        cls.fixtures = os.path.join(cls.tmp, "fixtures.json")
        cls.zip = write_export(os.path.join(cls.tmp, "export.zip"), standard_tables())
        cls.code, cls.output = run_build("--zip", cls.zip, "--out", cls.out, "--cache", os.path.join(cls.tmp, "cache"),
                                         "--top", TOP, "--selftest", 120, "--seed", 7, "--fixtures", cls.fixtures)

    def test_build_succeeds(self) -> None:
        self.assertEqual(self.code, 0, self.output)
        self.assertNotIn("CHECK FAILED", self.output)
        self.assertNotIn("WARNING", self.output)
        # 333, 222 and magic for the world; 5 + 4 + 3 continents and countries for the singles, 5 for the averages
        self.assertIn("checked single rankings against ranks_single: 3 world, 12 continental and national - OK", self.output)
        self.assertIn("checked average rankings against ranks_average: 1 world, 5 continental and national - OK", self.output)
        self.assertIn("(seed 7;", self.output)

    def test_rankings_of_world_continents_and_countries(self) -> None:
        checked = 0
        for (event, kind, region), days in RANKINGS.items():
            for iso, expected in days.items():
                with self.subTest(event=event, kind=kind, region=region, day=iso):
                    want = sorted(((rank,) + line for rank, line in expected), key=repr)
                    got = sorted(ranking_on(self.out, event, region, kind, iso), key=repr)
                    self.assertEqual(got, want)
                    checked += 1
        self.assertEqual(checked, 76)       # 35 + 24 days for 333, 6 for 222, 11 for magic

    def test_a_result_counts_from_the_last_day_of_its_competition(self) -> None:
        world = read_json(self.out, "333", "world.json")
        comps = {comp[0]: comp[2:] for comp in world["comps"]}
        self.assertEqual(comps["AlphaOpen2010"], [day_of("2010-03-06"), day_of("2010-03-07")])
        self.assertEqual(comps["GammaOpen2010"], [day_of("2010-06-30"), day_of("2010-07-01")])
        self.assertEqual(comps["DeltaDays2011"], [day_of("2010-12-31"), day_of("2011-01-02")])
        # The day numbers themselves, counted by hand: 2010-01-01 is 40 years with 10 leap days after
        # 1970-01-01, i.e. day 14610; then January and February (59 days) and six days of March ...
        self.assertEqual(comps["AlphaOpen2010"], [14610 + 59 + 5, 14610 + 59 + 6])
        # ... 181 days up to the end of June for the first of July, 365 for the first of January.
        self.assertEqual(comps["GammaOpen2010"], [14610 + 180, 14610 + 181])
        self.assertEqual(comps["DeltaDays2011"], [14610 + 364, 14610 + 366])
        # Nothing of a competition is visible before its last day, everything on it.
        for kind in ("single", "average"):
            self.assertEqual(ranking_on(self.out, "333", "world", kind, "2010-03-06"), [])
            self.assertEqual(len(ranking_on(self.out, "333", "world", kind, "2010-03-07")), 3)
        # GammaOpen2010 ends in the month after the one it starts in ...
        self.assertNotIn(FAY, [row[1] for row in ranking_on(self.out, "333", "world", "single", "2010-06-30")])
        self.assertIn(FAY, [row[1] for row in ranking_on(self.out, "333", "world", "single", "2010-07-01")])
        # ... and DeltaDays2011 in the year after, on its third day: Germany's number one changes then, not before.
        self.assertEqual(ranking_on(self.out, "333", "DE", "single", "2010-12-30")[0], (1,) + S21)
        self.assertEqual(ranking_on(self.out, "333", "DE", "single", "2010-12-31")[0], (1,) + S21)
        self.assertEqual(ranking_on(self.out, "333", "DE", "single", "2011-01-01")[0], (1,) + S21)
        self.assertEqual(ranking_on(self.out, "333", "DE", "single", "2011-01-02")[0], (1,) + S31)

    def test_a_competitions_table_without_end_year(self) -> None:
        # Very old exports have no end_year column: the end then lies in the year of the start, or in
        # the next one when the end month comes before the start month (DeltaDays2011).
        tables = standard_tables()
        column = tables["competitions"][0].index("end_year")
        for row in tables["competitions"]:
            del row[column]
        out = os.path.join(self.tmp, "no-end-year")
        code, output = run_build("--zip", write_export(os.path.join(self.tmp, "no-end-year.zip"), tables), "--out", out,
                                 "--cache", os.path.join(self.tmp, "cache"), "--top", TOP)
        self.assertEqual(code, 0, output)
        for name in FILES:
            if "/" in name:
                self.assertEqual(read_json(out, *name.split("/")), read_json(self.out, *name.split("/")), name)

    def test_which_row_is_kept_for_equal_values(self) -> None:
        # Ann's 10.00 / 12.00 exists in Alpha's first round (id 12, type d), in Alpha's second round (id 11,
        # type 2), in the qualification round of BetaCup on the same day (id 5, type 0) and at DeltaDays
        # later (id 32). Everywhere she is listed it must be id 12: the competition that started first
        # comes first, then the round with the smaller round_types.rank.
        for region in ("world", "europe", "PL"):
            for iso in ("2010-03-07", "2010-07-01", "2011-01-02"):
                with self.subTest(region=region, day=iso):
                    single = [row for row in ranking_on(self.out, "333", region, "single", iso) if row[1] == ANN]
                    average = [row for row in ranking_on(self.out, "333", region, "average", iso) if row[1] == ANN]
                    self.assertEqual([row[1:] for row in single], [S12])
                    self.assertEqual([row[1:] for row in average], [A12])
        # ... and she has exactly one row in each table: the equal results were not stored as improvements.
        for region in ("world", "europe", "PL"):
            file = read_json(self.out, "333", region + ".json")
            ann = [person[0] for person in file["persons"]].index(ANN)
            self.assertEqual(file["single"]["p"].count(ann), 1)
            self.assertEqual(file["average"]["p"].count(ann), 1)
        # Eve's 12.00 / 14.00 exists at GammaOpen2010 (id 22) and at GammaTwin2010 (id 25): the same days,
        # the same type of round. The smaller id stays, with its marker (none) and its solves.
        self.assertEqual(ranking_on(self.out, "333", "DE", "single", "2010-07-01")[1], (2,) + S22)
        self.assertEqual(ranking_on(self.out, "333", "DE", "average", "2010-07-01")[1], (2,) + A22)
        self.assertEqual(ranking_on(self.out, "333", "europe", "average", "2010-07-01")[2], (3,) + A22)
        for name in FILES:
            if name.startswith("333/"):
                self.assertNotIn("GammaTwin2010", [comp[0] for comp in read_json(self.out, *name.split("/"))["comps"]])

    def test_a_person_who_changed_country(self) -> None:
        # Bob: USA until 2010, Germany afterwards. Both regions keep the best he set for them.
        self.assertIn((2,) + S13, ranking_on(self.out, "333", "US", "single", "2011-06-10"))
        self.assertIn((2,) + S13, ranking_on(self.out, "333", "north-america", "single", "2011-06-10"))
        self.assertIn((1,) + S41, ranking_on(self.out, "333", "DE", "single", "2011-06-10"))
        self.assertIn((1,) + S41, ranking_on(self.out, "333", "europe", "single", "2011-06-10"))
        world = [row for row in ranking_on(self.out, "333", "world", "single", "2011-06-10") if row[1] == BOB]
        self.assertEqual(world, [(1,) + S41])
        # In between his 10.50 for Germany was good enough for Europe but not for the world.
        self.assertIn((3,) + S21, ranking_on(self.out, "333", "europe", "single", "2010-07-01"))
        self.assertNotIn(BOB, [row[1] for row in ranking_on(self.out, "333", "world", "single", "2010-07-01")])

    def test_records_of_every_region(self) -> None:
        for (event, kind), days in RECORDS.items():
            for iso, expected in days.items():
                with self.subTest(event=event, kind=kind, day=iso):
                    self.assertEqual(records_on(self.out, event, kind, iso), expected)
        self.assertIsNone(read_json(self.out, "222", "records.json")["average"])

    def test_two_people_who_set_a_record_on_the_same_day(self) -> None:
        # Ann and Fay, both for Poland, both 1.50 at EpsilonOpen2011: records.json has a row for each.
        records = read_json(self.out, "magic", "records.json")
        table = records["single"]
        rows = sorted((records["persons"][table["p"][row]][0], table["v"][row], records["comps"][table["c"][row]][0],
                       records["countries"][table["k"][row]]) for row in range(len(table["p"])))
        self.assertEqual(rows, [(ANN, 150, "EpsilonOpen2011", "Poland"), (DEE, 170, "EpsilonOpen2011", "Germany"),
                                (EVE, 170, "ZetaOpen2011", "Germany"), (FAY, 150, "EpsilonOpen2011", "Poland")])
        for region in ("world", "europe", "PL"):
            self.assertEqual(records_on(self.out, "magic", "single", "2011-05-14")[region], (150, {ANN, FAY}))

    def test_the_name_and_country_of_the_current_persons_row(self) -> None:
        # Bob's older row comes first in the persons table, Cy's older row last: sub_id 1 decides.
        for name in FILES:
            if "/" in name:
                persons = dict(read_json(self.out, *name.split("/"))["persons"])
                self.assertEqual(persons.get(BOB, "Bob Beta"), "Bob Beta", name)
                self.assertEqual(persons.get(CY, "Cy Char"), "Cy Char", name)
        self.assertEqual(dict(read_json(self.out, "333", "US.json")["persons"]), {CY: "Cy Char", BOB: "Bob Beta"})

    def test_escapes_in_names_are_decoded(self) -> None:
        names = {}
        comps = {}
        for name in FILES:
            if "/" in name:
                file = read_json(self.out, *name.split("/"))
                names.update(dict(file["persons"]))
                comps.update({comp[0]: comp[1] for comp in file["comps"]})
        self.assertEqual(names, NAMES)
        self.assertEqual(comps["GammaOpen2010"], "Gamma \\ Open\t2010")
        self.assertEqual(comps["AlphaOpen2010"], "Alpha Open 2010")

    def test_file_format(self) -> None:
        self.assertEqual(read_json(self.out, "333", "PL.json"), FILE_333_PL)
        records = read_json(self.out, "333", "records.json")
        self.assertEqual(records["region"], "records")
        self.assertNotIn("a", records["average"])           # records files carry no solves

    def test_meta(self) -> None:
        meta = read_json(self.out, "meta.json")
        stamp = meta.pop("generatedAt")
        datetime.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ")
        for event in meta["events"]:
            size = event.pop("bytes")
            on_disk = sum(os.path.getsize(os.path.join(self.out, name)) for name in FILES
                          if name.startswith(event["id"] + "/"))
            self.assertEqual(size, on_disk)
        self.assertEqual(meta, META)
        self.assertEqual(list(meta["events"][0]["regions"]), ["world", "europe", "north-america", "DE", "PL", "US"])

    def test_pending_competitions_are_reported(self) -> None:
        self.assertIn("3 competition(s) that ended between 2011-05-11 and 2011-06-10 have no results in this "
                      "export yet", self.output)

    def test_files_and_manifest(self) -> None:
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": FILES})
        self.assertEqual(glob.glob(os.path.join(self.tmp, "**", "*.tmp"), recursive=True), [])

    def test_fixtures(self) -> None:
        fixtures = read_json(self.fixtures)
        self.assertEqual(fixtures["topN"], TOP)
        self.assertEqual(fixtures["seed"], 7)
        self.assertEqual(len(fixtures["rankings"]), 120)
        self.assertGreaterEqual(len(fixtures["records"]), 4)
        rows = 0
        for sample in fixtures["rankings"]:
            with self.subTest(sample={key: sample[key] for key in ("event", "type", "region", "date")}):
                self.assertEqual(sample["day"], day_of(sample["date"]))
                for row in sample["rows"]:
                    self.assertEqual(len(row), 7)
                    self.assertIsInstance(row[5], str)
                    if sample["type"] == "average":
                        self.assertEqual(row[6], SOLVES[self.result_id(sample, row)])
                    else:
                        self.assertIsNone(row[6])
                    rows += 1
                # The same ranking, read from the data files with the code of this test.
                mine = ranking_on(self.out, sample["event"], sample["region"], sample["type"], sample["date"])
                mine = [list(row) + [None] if sample["type"] == "single" else list(row) for row in mine]
                self.assertEqual(sorted(mine, key=repr), sorted(sample["rows"], key=repr))
                # Where this file has a hand-written expectation for that day, it must agree as well.
                expected = RANKINGS.get((sample["event"], sample["type"], sample["region"]), {}).get(sample["date"])
                if expected is not None:
                    want = [list((rank,) + line) + ([None] if sample["type"] == "single" else []) for rank, line in expected]
                    self.assertEqual(sorted(sample["rows"], key=repr), sorted(want, key=repr))
        self.assertGreater(rows, 100)
        for sample in fixtures["records"]:
            with self.subTest(records={key: sample[key] for key in ("event", "type", "date")}):
                mine = records_on(self.out, sample["event"], sample["type"], sample["date"])
                self.assertEqual({region: [value, sorted(holders)] for region, (value, holders) in mine.items()},
                                 sample["best"])

    @staticmethod
    def result_id(sample: dict, row: list) -> int:
        """The id of the result a fixture row stands for, looked up in the hand-written results table."""
        _rank, person, value, comp, _country, marker, _solves = row
        # columns of RESULTS: 0 id, 3 average, 4 competition, 6 event, 8 person, 11 marker of the average
        matches = [r[0] for r in RESULTS[1:]
                   if (r[8], r[3], r[4], r[6]) == (person, value, comp, sample["event"])
                   and (r[11] if r[11] != "NULL" else "") == marker]
        if len(matches) != 1:
            raise AssertionError(f"fixture row {row} matches the results {matches}")
        return matches[0]

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_accepts_the_fixtures(self) -> None:
        done = subprocess.run([NODE, CHECK_ENGINE, self.fixtures, self.out], capture_output=True, text=True,
                              encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("18 data files are well-formed", done.stdout)
        self.assertIn("120 reference rankings (self-test seed 7)", done.stdout)
        self.assertIn("all reproduced", done.stdout)

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_rejects_empty_and_altered_fixtures(self) -> None:
        fixtures = read_json(self.fixtures)

        def first_row(altered: dict, kind: str) -> list:
            return next(sample["rows"][0] for sample in altered["rankings"] if sample["type"] == kind and sample["rows"])

        def unchanged(altered: dict) -> None:
            pass

        def no_samples(altered: dict) -> None:
            altered["rankings"] = []

        def other_marker(altered: dict) -> None:
            first_row(altered, "single")[5] = "XX"

        def other_solves(altered: dict) -> None:
            first_row(altered, "average")[6][0] += 1

        def solves_for_a_single(altered: dict) -> None:
            first_row(altered, "single")[6] = []

        def old_layout(altered: dict) -> None:
            for sample in altered["rankings"]:
                sample["rows"] = [row[:5] for row in sample["rows"]]

        # One process per changed copy of the fixtures, all started before the first is waited for.
        running = {}
        for change in (unchanged, no_samples, other_marker, other_solves, solves_for_a_single, old_layout):
            altered = json.loads(json.dumps(fixtures))
            change(altered)
            path = os.path.join(self.tmp, f"fixtures-{change.__name__}.json")
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(altered, handle)
            running[change.__name__] = subprocess.Popen(
                [NODE, CHECK_ENGINE, path, self.out], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                encoding="utf-8", cwd=ROOT)
        for name, process in running.items():
            with self.subTest(change=name):
                stdout, stderr = process.communicate()
                if name == "unchanged":
                    self.assertEqual(process.returncode, 0, stdout + stderr)
                else:
                    self.assertEqual(process.returncode, 1, stdout + stderr)
                    self.assertIn("MISMATCH", stderr)


class Attempts(BuildCase):
    """The result_attempts table in other clothes, and the gate that guards the solves."""

    def data_files(self, export: str, *args) -> dict:
        code, output = self.build(export, *args)
        self.assertEqual(code, 0, output)
        self.assert_no_temporary_files()
        files = snapshot(self.out)
        meta = json.loads(files.pop("meta.json"))
        meta.pop("generatedAt")
        files["meta.json"] = meta
        remove_folder(self.out)
        return files

    def test_line_ends_and_column_layouts(self) -> None:
        header, rows = ATTEMPTS[0], ATTEMPTS[1:]
        self.assertEqual(rows[-1][2], 41)       # the last line belongs to a kept average with a two-digit id
        variants = {
            "as the WCA writes it": tsv(ATTEMPTS),
            "CRLF": tsv(ATTEMPTS, newline="\r\n"),
            "no final newline": tsv(ATTEMPTS, final_newline=False),
            "CRLF, no final newline": tsv(ATTEMPTS, newline="\r\n", final_newline=False),
            "blank lines at the end": tsv(ATTEMPTS) + "\n\n",
            "a fourth column": tsv([header + ["updated_at"]] + [row + ["2011-06-09 12:00:00"] for row in rows]),
            "a fourth column, CRLF, no final newline": tsv(
                [header + ["updated_at"]] + [row + ["x"] for row in rows], newline="\r\n", final_newline=False),
            "a column in front": tsv([["id"] + header] + [[number] + row for number, row in enumerate(rows, 1)]),
            "columns reversed": tsv([header[::-1]] + [row[::-1] for row in rows], final_newline=False),
            "rows reversed": tsv([header] + rows[::-1]),
            "every row twice": tsv([header] + rows + rows),
        }
        # The loader on its own: the solves of the nine averages a ranking shows (and of nobody else).
        expected = {result_id: SOLVES[result_id] for result_id in KEPT_AVERAGES}
        for name, text in variants.items():
            with self.subTest(variant=name):
                with zipfile.ZipFile(self.export(name="variant.zip", raw={"result_attempts": text})) as zf:
                    found = log_of(build_data.load_attempts, zf, KEPT_AVERAGES | {4, 410, 999})
                self.assertEqual(found, ((expected, 0), ""))
        # And whole builds: the data files come out the same, byte for byte.
        reference = self.data_files(self.export())
        self.assertEqual(json.loads(reference["333/PL.json"]), FILE_333_PL)
        for name in ("CRLF, no final newline", "a fourth column, CRLF, no final newline", "columns reversed"):
            with self.subTest(build_with=name):
                export = self.export(name="variant.zip", raw={"result_attempts": variants[name]})
                self.assertEqual(self.data_files(export), reference)

    def test_line_ends_of_every_table(self) -> None:
        reference = self.data_files(self.export())
        tables = standard_tables()
        export = self.export(tables, name="crlf.zip", raw={name: tsv(rows, newline="\r\n", final_newline=name != "results")
                                                           for name, rows in tables.items()})
        self.assertEqual(self.data_files(export), reference)

    def test_a_missing_solve_of_a_kept_average_fails_the_build(self) -> None:
        for number in (1, 3, 5):                # the first, one in the middle, the last attempt
            with self.subTest(attempt=number):
                tables = standard_tables()
                without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (41, number))
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 of 9 kept averages have an incomplete or overlong list of solves", output)
                self.assertIn("result 41", output)
                self.assertIn("where 5 solves are expected", output)

    def test_a_solve_too_many_fails_the_build(self) -> None:
        # A sixth solve for an average of five: whatever it is, it does not belong to that round.
        tables = standard_tables()
        tables["result_attempts"].append([1234, 6, 41])
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 1 of 9 kept averages have an incomplete or overlong list of solves, e.g. result 41: "
                      "[980, 1180, 1190, 1200, -1, 1234] where 5 solves are expected", output)
        # Without a formats table an average may have three or five solves: not four, not six, not seven.
        tables["formats"] = None
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("[980, 1180, 1190, 1200, -1, 1234] where 3 or 5 solves are expected", output)
        tables["result_attempts"].append([1235, 7, 41])
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("[980, 1180, 1190, 1200, -1, 1234, 1235] where 3 or 5 solves are expected", output)

    def test_missing_solves_fail_the_build(self) -> None:
        tables = standard_tables()
        without(tables, "result_attempts", lambda row: row["result_id"] not in (12, 51))
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 2 of 9 kept averages have no solves in the result_attempts table, "
                      "e.g. result id(s) [12, 51]", output)

    def test_a_missing_attempts_table_fails_the_build(self) -> None:
        tables = standard_tables()
        tables["result_attempts"] = None
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("the export has no result_attempts table", output)
        self.assertIn("CHECK FAILED: 9 of 9 kept averages have no solves", output)
        header_only = standard_tables()
        del header_only["result_attempts"][1:]
        code, output = self.build(self.export(header_only))
        self.assert_nothing_written(code, output)

    def test_unusable_rows_fail_the_build(self) -> None:
        # Not a number, an impossible attempt number, another value for an attempt that is already
        # there, a row with a column too many. The loader counts each and keeps what it had.
        bad_rows = (["1180", "x", "41"], ["oops", "2", "41"], ["1180", "0", "41"], ["1180", "250", "41"],
                    ["1180", "-1", "41"], ["999", "2", "41"], ["1180", "2", "9", "41"])
        expected = {result_id: SOLVES[result_id] for result_id in KEPT_AVERAGES}
        for bad_row in bad_rows:
            with self.subTest(row=bad_row):
                tables = standard_tables()
                tables["result_attempts"].append(bad_row)
                with zipfile.ZipFile(self.export(tables)) as zf:
                    self.assertEqual(build_data.load_attempts(zf, KEPT_AVERAGES), (expected, 1))
        tables = standard_tables()
        tables["result_attempts"] += [bad_rows[0], bad_rows[5]]
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 2 row(s) of the result_attempts table", output)

    def test_solves_nobody_shows_do_not_matter(self) -> None:
        # Ann's other 12.00 averages (ids 5, 11, 32), Eve's other 14.00 (id 25) and the DNF average are in
        # no ranking, and of a result without an average no solves are shown.
        tables = standard_tables()
        without(tables, "result_attempts",
                lambda row: row["result_id"] not in (5, 11, 23, 25, 32, 61, 71, 72, 81, 82, 83, 91))
        tables["result_attempts"].append(["oops", "x", "5"])
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "333", "PL.json"), FILE_333_PL)

    def test_allow_mismatch_writes_anyway(self) -> None:
        tables = standard_tables()
        without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (41, 2))
        code, output = self.build(self.export(tables), "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertIn("CHECK FAILED", output)
        self.assertNotIn("Nothing was written", output)
        world = [row for row in ranking_on(self.out, "333", "world", "average", "2011-06-10") if row[1] == BOB]
        self.assertEqual(world, [(1, BOB, 1190, "EpsilonOpen2011", "Germany", "WR", [980, 0, 1190, 1200, -1])])

    def test_without_a_formats_table_an_average_has_three_or_five_solves(self) -> None:
        tables = standard_tables()
        tables["formats"] = None
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertIn("WARNING: the export has no formats table", output)
        remove_folder(self.out)
        without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (41, 5))
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("where 3 or 5 solves are expected", output)


class FailClosed(BuildCase):
    """Exports the script must refuse."""

    def test_results_of_a_competition_missing_from_the_table(self) -> None:
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] != "GammaOpen2010")
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 3 successful result(s) of 1 competition(s) were left out because the competition "
                      "is missing from the competitions table, e.g. ['GammaOpen2010']", output)
        self.assertNotIn("no usable date", output)

    def test_only_unsuccessful_results_of_a_missing_competition_are_no_reason(self) -> None:
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] != "EtaOpen2011")     # Cy's DNF
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "meta.json")["totals"]["competitions"], 8)

    def test_results_of_a_competition_without_a_usable_date(self) -> None:
        cases = {
            "placeholder start": (dict(year="0000", month="00", day="00"), "start date 0000-00-00"),
            "NULL start": (dict(year="NULL", month="NULL", day="NULL"), "start date NULL-NULL-NULL"),
            "impossible start": (dict(month=2, day=30), "start date 2010-2-30"),
            "valid start, impossible end": (dict(end_month=6, end_day=31), "end date 2010-6-31"),
            "valid start, NULL end": (dict(end_year="NULL", end_month="NULL", end_day="NULL"), "end date NULL-NULL-NULL"),
            # An end before the start is no end either. Gamma runs from 2010-06-30 to 2010-07-01:
            "end on the day before the start": (dict(end_month=6, end_day=29),
                                                "end date 2010-6-29, before the start date 2010-6-30"),
            "end month taken for the start month": (dict(end_month=6), "end date 2010-6-1, before the start date 2010-6-30"),
            "end in the year before": (dict(end_year=2009), "end date 2009-7-1, before the start date 2010-6-30"),
        }
        for name, (cells, shown) in cases.items():
            with self.subTest(case=name):
                tables = standard_tables()
                set_cells(tables, "competitions", "GammaOpen2010", **cells)
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 3 successful result(s) of 1 competition(s) were left out because the "
                              f"competition has no usable date, e.g. GammaOpen2010 ({shown})", output)
                self.assertIn("A competition with a valid start date but an invalid end date is left out too rather than "
                              "dated by its first day, and so is one whose end date lies before its start date", output)
                self.assertNotIn("missing from the competitions table", output)
                self.assertIn("(plus 1 without a usable date)", output)

    def test_both_reasons_are_told_apart(self) -> None:
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] != "ZetaOpen2011")
        set_cells(tables, "competitions", "AlphaOpen2010", end_day=32)
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("2 successful result(s) of 1 competition(s) were left out because the competition is missing "
                      "from the competitions table, e.g. ['ZetaOpen2011']", output)
        self.assertIn("5 successful result(s) of 1 competition(s) were left out because the competition has no "
                      "usable date, e.g. AlphaOpen2010 (end date 2010-3-32)", output)

    def test_an_undated_competition_without_results_is_no_reason(self) -> None:
        tables = standard_tables()
        set_cells(tables, "competitions", "NuOpen2011", year="0000", month="00", day="00")
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "meta.json")["pending"]["competitions"], 3)

    def test_allow_mismatch_writes_without_the_dropped_results(self) -> None:
        tables = standard_tables()
        set_cells(tables, "competitions", "GammaOpen2010", end_day=32)
        code, output = self.build(self.export(tables), "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertNotIn("Nothing was written", output)
        # Not dated by its first day (2010-06-30) either: Fay's 9.90 is in no ranking at all.
        self.assertEqual(ranking_on(self.out, "333", "PL", "single", "2011-06-10"), [(1,) + S12])

    def test_a_missing_ranks_table(self) -> None:
        for table, kind in (("ranks_single", "single"), ("ranks_average", "average")):
            with self.subTest(table=table):
                tables = standard_tables()
                tables[table] = None
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn(f"CHECK FAILED: the export has no {table} table, so the {kind} rankings cannot be "
                              "compared", output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        # Without both: the existing way to skip the comparison still works, and --allow-mismatch still writes.
        tables = standard_tables()
        tables["ranks_single"] = tables["ranks_average"] = None
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertEqual(output.count("CHECK FAILED"), 2)
        code, output = self.build(export, "--skip-verify")
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        self.assertEqual(listing(self.out), FILES)
        remove_folder(self.out)
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(listing(self.out), FILES)

    def test_an_empty_or_wrong_ranks_table(self) -> None:
        tables = standard_tables()
        del tables["ranks_average"][1:]
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the ranks_average table of the export is empty", output)
        tables = standard_tables()
        set_cells(tables, "ranks_single", "990", best=991)
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 333 single world: 1 row(s) only in this build [(3, '2010FOXF01', 990)]", output)

    def test_a_wrong_regional_rank_alone(self) -> None:
        # The world ranks and the values of the WCA's table fit; one continent or country rank does not.
        cases = {
            "country rank of a single": ("ranks_single", "995", dict(country_rank=2),
                                         "333 single DE: 1 row(s) only in this build [(3, '2010DELT01')], "
                                         "1 only in the WCA table [(2, '2010DELT01')]"),
            "continent rank of a single": ("ranks_single", "990", dict(continent_rank=2),
                                           "333 single europe: 1 row(s) only in this build [(3, '2010FOXF01')], "
                                           "1 only in the WCA table [(2, '2010FOXF01')]"),
            "continent rank of an average": ("ranks_average", "1200", dict(continent_rank=1),
                                             "333 average europe: 1 row(s) only in this build [(3, '2010ALFA01')], "
                                             "1 only in the WCA table [(1, '2010ALFA01')]"),
            "country rank of an average": ("ranks_average", "1200", dict(country_rank=2),
                                           "333 average PL: 1 row(s) only in this build [(1, '2010ALFA01')], "
                                           "1 only in the WCA table [(2, '2010ALFA01')]"),
        }
        for name, (table, best, cells, message) in cases.items():
            for newline in ("\n", "\r\n"):         # the same with the line ends of another system in every table
                with self.subTest(case=name, newline=newline):
                    tables = standard_tables()
                    set_cells(tables, table, best, **cells)
                    raw = {name: tsv(rows, newline=newline) for name, rows in tables.items()}
                    code, output = self.build(self.export(tables, raw=raw))
                    self.assert_nothing_written(code, output)
                    self.assertIn("CHECK FAILED: " + message, output)
                    self.assertEqual(output.count("CHECK FAILED"), 1)

    def test_a_ranks_table_without_regional_ranks(self) -> None:
        tables = standard_tables()
        tables["ranks_single"] = [row[:4] for row in tables["ranks_single"]]
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the ranks_single table has no continent_rank / country_rank column, so the "
                      "continental and national single rankings cannot be compared with the WCA's own", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # The world rankings alone can be built from such an export.
        code, output = self.build(export, "--regions", "world")
        self.assertEqual(code, 0, output)
        self.assertEqual(listing(self.out), ["222/world.json", "333/world.json", "magic/world.json", "manifest.json",
                                             "meta.json"])

    def test_the_persons_row_with_sub_id_1_is_the_current_one(self) -> None:
        # Exchange the sub_ids of somebody's two rows in the persons table: the other name, the other
        # country - and the WCA's table, which ranks the person where they belong now, no longer fits.
        cases = {
            CY: ("Cyrus Char", "333 single asia: 0 row(s) only in this build [], "
                               "1 only in the WCA table [(1, '2010CHAR01')]"),
            BOB: ("Robert Beta", "333 single north-america: 1 row(s) only in this build [(2, '2010BETA01')], "
                                 "1 only in the WCA table [(1, '2010BETA01')]"),
        }
        for person, (name, message) in cases.items():
            with self.subTest(person=person):
                tables = standard_tables()
                for row in tables["persons"][1:]:
                    if row[2] == person:
                        row[3] = 3 - row[3]
                code, output = self.build(self.export(tables), "--allow-mismatch")
                self.assertEqual(code, 1, output)
                self.assertIn("CHECK FAILED: " + message, output)
                self.assertEqual(dict(read_json(self.out, "333", "US.json")["persons"])[person], name)
                remove_folder(self.out)

    def test_an_empty_export_never_replaces_good_data(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        self.assertEqual(sorted(before), FILES)

        empty = standard_tables()
        for table in ("results", "result_attempts", "ranks_single", "ranks_average"):
            del empty[table][1:]
        no_ranks = standard_tables()
        del no_ranks["results"][1:]
        no_ranks["ranks_single"] = no_ranks["ranks_average"] = None
        only_failures = standard_tables()
        for row in only_failures["results"][1:]:
            row[2], row[3] = -1, -1
        for table in ("ranks_single", "ranks_average"):
            del only_failures[table][1:]
        for name, tables in (("header-only tables", empty), ("no ranks tables", no_ranks), ("only DNFs", only_failures)):
            for options in ((), ("--skip-verify", "--allow-mismatch", "--allow-shrink", "--selftest", 5)):
                with self.subTest(export=name, options=options):
                    code, output = self.build(self.export(tables, name="empty.zip"), *options)
                    self.assertEqual(code, 1, output)
                    self.assertIn("Nothing was written: this export yields no event and no ranking row", output)
                    self.assertEqual(snapshot(self.out), before)
        # ... and into a folder that does not exist yet nothing is created.
        fresh = os.path.join(self.tmp, "fresh")
        code, output = self.build(self.export(empty, name="empty.zip"), out=fresh)
        self.assertEqual(code, 1, output)
        self.assertFalse(os.path.exists(fresh))

    def test_a_build_that_shrank_needs_allow_shrink(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # The same export with event 333 only: one event instead of three, 14 world rows instead of 20.
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] == "333")
        without(tables, "ranks_single", lambda row: row["event_id"] == "333")
        smaller = self.export(tables, name="smaller.zip")
        code, output = self.build(smaller)
        self.assertEqual(code, 1, output)
        self.assertIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertIn("1 event(s), the previous build had 3", output)
        self.assertIn("14 world ranking rows, the previous build had 20", output)
        self.assertIn("Nothing was written because this build is over 10 % smaller", output)
        self.assertEqual(snapshot(self.out), before)
        code, output = self.build(smaller, "--allow-mismatch")            # not the right key for this lock
        self.assertEqual(code, 1, output)
        self.assertEqual(snapshot(self.out), before)

        code, output = self.build(smaller, "--allow-shrink")
        self.assertEqual(code, 0, output)
        self.assertIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertEqual(listing(self.out), [name for name in FILES if name.startswith("333/") or "/" not in name])
        # Growing back is never a problem.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        self.assertNotIn("SMALLER", output)

    def test_previous_meta_option(self) -> None:
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        smaller = self.export(tables, name="smaller.zip")
        previous = os.path.join(self.tmp, "previous-meta.json")
        code, output = self.build(self.export(), out=os.path.join(self.tmp, "elsewhere"))
        self.assertEqual(code, 0, output)
        shutil.copy(os.path.join(self.tmp, "elsewhere", "meta.json"), previous)

        code, output = self.build(smaller, "--previous-meta", previous)
        self.assert_nothing_written(code, output)
        code, output = self.build(smaller, "--previous-meta", previous, "--allow-shrink")
        self.assertEqual(code, 0, output)
        remove_folder(self.out)
        # A file that is not there is a mistake in the command line, found before any work is done.
        code, output = self.build(smaller, "--previous-meta", os.path.join(self.tmp, "no-such-file.json"))
        self.assertEqual(code, 2, output)
        self.assertIn("--previous-meta: there is no file", output)
        self.assertFalse(os.path.exists(self.out))

    def test_previous_meta_is_not_trusted(self) -> None:
        previous = os.path.join(self.tmp, "previous-meta.json")
        good = {"topN": TOP, "events": [{}, {}], "totals": {"keptRows": 16}}
        unusable = [
            b"", b"not json", b"\xff\xfe\x00", b"[]", b"null", b"42", b'"text"', b"{}",
            b"[" * 100000,
            json.dumps({**good, "events": "many"}).encode(), json.dumps({**good, "events": 2}).encode(),
            json.dumps({**good, "events": None}).encode(), json.dumps({**good, "totals": [16]}).encode(),
            json.dumps({**good, "totals": {"keptRows": "16"}}).encode(),
            json.dumps({**good, "totals": {"keptRows": 16.5}}).encode(),
            json.dumps({**good, "totals": {"keptRows": -1}}).encode(),
            json.dumps({**good, "totals": {"keptRows": True}}).encode(),
            json.dumps({**good, "totals": {}}).encode(), json.dumps({**good, "topN": "3"}).encode(),
            json.dumps({**good, "topN": None}).encode(),
        ]
        for content in unusable:
            with self.subTest(previous=content[:40]):
                with open(previous, "wb") as handle:
                    handle.write(content)
                size, output = log_of(build_data.read_previous_meta, previous)
                self.assertIsNone(size)
                self.assertIn("NOTE: ", output)
                self.assertIn("this build is not compared with the previous one", output)
        with open(previous, "w", encoding="utf-8") as handle:
            json.dump({**good, "more": [1, {"a": None}]}, handle)
        self.assertEqual(log_of(build_data.read_previous_meta, previous),
                         ({"events": 2, "keptRows": 16, "topN": TOP}, ""))

        # The same seen from outside: a build goes through, with a note, whatever that file holds ...
        export = self.export()
        with open(previous, "wb") as handle:
            handle.write(b"[" * 100000)
        code, output = self.build(export, "--previous-meta", previous)
        self.assertEqual(code, 0, output)
        self.assertIn("this build is not compared with the previous one", output)
        remove_folder(self.out)
        # ... figures that can be read are used: 100 events before, 3 now ...
        with open(previous, "w", encoding="utf-8") as handle:
            json.dump({**good, "events": [{}] * 100}, handle)
        code, output = self.build(export, "--previous-meta", previous)
        self.assert_nothing_written(code, output)
        self.assertIn("3 event(s), the previous build had 100", output)
        # ... and row counts of another top N say nothing, the number of events still does.
        with open(previous, "w", encoding="utf-8") as handle:
            json.dump({"topN": 100, "events": [{}, {}], "totals": {"keptRows": 5000}}, handle)
        code, output = self.build(export, "--previous-meta", previous)
        self.assertEqual(code, 0, output)
        self.assertIn("NOTE: the previous build was a top 100, this one is a top 3", output)

    def test_shrink_threshold(self) -> None:
        previous = {"events": 20, "keptRows": 1000, "topN": 100}
        self.assertEqual(build_data.shrunk_against(previous, 20, 1000, 100), [])
        self.assertEqual(build_data.shrunk_against(previous, 18, 900, 100), [])             # exactly 10 % less
        self.assertEqual(len(build_data.shrunk_against(previous, 17, 900, 100)), 1)
        self.assertEqual(len(build_data.shrunk_against(previous, 18, 899, 100)), 1)
        self.assertEqual(len(build_data.shrunk_against(previous, 17, 899, 100)), 2)
        self.assertEqual(build_data.shrunk_against(previous, 25, 5000, 100), [])
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(build_data.shrunk_against(previous, 20, 10, 50), [])           # another top N

    def test_an_event_id_that_is_no_file_name(self) -> None:
        # Event ids become folder names. One that could lead somewhere else is refused ...
        for name in ("../333/world.json", "33/3/world.json", "333 /world.json", "A33/world.json", "../world.json",
                     "/333/world.json", "333\\world.json", "333/../meta.json", "333/world.json.tmp", "333/world",
                     "world.json", "333/.json", "333/wor ld.json", "c:333/world.json", "333/world.JSON", ""):
            with self.subTest(file=name), build_data.OutputFiles(self.out) as files:
                with self.assertRaises(SystemExit) as refused:
                    files.add(name, {})
                self.assertIn("Refusing to write", str(refused.exception))
        self.assertFalse(os.path.exists(self.out))
        # ... also when it comes with a whole export: nothing is written, nothing is left behind.
        for event_id in ("../333", "333 "):
            with self.subTest(event=event_id):
                tables = standard_tables()
                for table, column in (("results", 6), ("ranks_single", 2), ("ranks_average", 2)):
                    for row in tables[table][1:]:
                        row[column] = event_id if row[column] == "333" else row[column]
                code, output = self.build(self.export(tables))
                self.assertEqual(code, 1, output)
                self.assertIn("Refusing to write", output)
                self.assertEqual(listing(self.tmp), ["export.zip"])
                self.assertFalse(os.path.exists(self.out))


class Pending(BuildCase):
    """meta.json "pending": competitions that are over but whose results are not in the export yet.

    The export day of the story is 2011-06-10, so the 30 days before it begin on 2011-05-11. The
    story itself has three such competitions (see META); here it gets other ones.
    """

    def pending(self, *waiting) -> tuple:
        """Build the story with `waiting` as its only competitions without result rows, each given as
        (id, start, end[, cancelled]); returns (meta.json "pending", the last line of the log)."""
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] in WITH_RESULTS)
        tables["competitions"] += [competition(comp[0], comp[0], *comp[1:]) for comp in waiting]
        code, output = self.build(self.export(tables), "--regions", "world")     # only meta.json is looked at
        self.assertEqual(code, 0, output)
        meta = read_json(self.out, "meta.json")
        self.assertEqual(meta["totals"]["competitions"], 8)
        remove_folder(self.out)
        return meta["pending"], output.splitlines()[-1].split("] ", 1)[1]

    def test_the_end_days_decide(self) -> None:
        pending, line = self.pending(
            ("WaitA2011", "2011-05-09", "2011-05-13"),      # starts before the 30 days, ends in them
            ("WaitB2011", "2011-06-06", "2011-06-08"),      # the last one that is over
            ("WaitC2011", "2011-06-10", "2011-06-11"),      # has started on the export day, is not over
            ("WaitD2011", "2011-05-08", "2011-05-10"),      # over since the day before the 30 days
        )
        self.assertEqual(pending, {"competitions": 2, "fromDay": day_of("2011-05-13"), "toDay": day_of("2011-06-08")})
        self.assertEqual(line, "2 competition(s) that ended between 2011-05-13 and 2011-06-08 have no results in this "
                               "export yet: the rankings from 2011-05-13 on are provisional")

    def test_a_single_competition(self) -> None:
        pending, line = self.pending(("WaitA2011", "2011-05-30", "2011-06-02"))
        self.assertEqual(pending, {"competitions": 1, "fromDay": day_of("2011-06-02"), "toDay": day_of("2011-06-02")})
        self.assertEqual(line, "1 competition(s) that ended between 2011-06-02 and 2011-06-02 have no results in this "
                               "export yet: the rankings from 2011-06-02 on are provisional")

    def test_nothing_is_waiting(self) -> None:
        # EtaOpen2011 ended on 2011-06-01 and has a result row, if only a DNF: its results are in.
        nobody = ()
        none_that_counts = (("WaitA2011", "2011-05-08", "2011-05-10"), ("WaitB2011", "2011-06-10", "2011-06-11"),
                            ("WaitC2011", "2011-06-05", "2011-06-05", 1), ("WaitD2011", "2011-07-01", "2011-07-02"))
        for waiting in (nobody, none_that_counts):
            with self.subTest(waiting=len(waiting)):
                pending, line = self.pending(*waiting)
                self.assertIsNone(pending)
                self.assertEqual(line, "No competition that ended in the 30 days before 2011-06-10 is waiting for "
                                       "its results")

    def test_the_first_and_the_last_day_that_count(self) -> None:
        for day, counts in (("2011-05-10", False), ("2011-05-11", True), ("2011-06-10", True), ("2011-06-11", False)):
            with self.subTest(day=day):
                pending, _line = self.pending(("WaitA2011", day, day))
                expected = {"competitions": 1, "fromDay": day_of(day), "toDay": day_of(day)} if counts else None
                self.assertEqual(pending, expected)

    def test_cancelled_competitions(self) -> None:
        # The column holds 0 or 1. NULL or nothing in it does not say "cancelled".
        for cancelled, counts in ((0, True), (1, False), ("NULL", True), ("", True)):
            with self.subTest(cancelled=cancelled):
                pending, _line = self.pending(("WaitA2011", "2011-06-04", "2011-06-05", cancelled))
                self.assertEqual(pending, {"competitions": 1, "fromDay": day_of("2011-06-05"),
                                           "toDay": day_of("2011-06-05")} if counts else None)


class OutputFolder(BuildCase):
    """What happens to the files that are already there."""

    def build_twice(self, change_folder) -> tuple[int, str]:
        """Build the story, let the test change the folder, then build the story without event 222."""
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        change_folder()
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        return self.build(self.export(tables, name="smaller.zip"), "--allow-shrink")

    def other_export(self) -> str:
        """The story with one result changed (Bob's 9.80 is a 9.70): four files of event 333 come out differently."""
        tables = standard_tables()
        set_cells(tables, "results", "41", best=970)
        set_cells(tables, "ranks_single", "980", best=970)                                          # Bob's row
        set_cells(tables, "ranks_single", "980", world_rank=2, continent_rank=2, country_rank=2)    # Eve's row
        without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (41, 1))
        tables["result_attempts"].append([970, 1, 41])
        return self.export(tables, name="other.zip")

    def write(self, relative: str, content: str = "{}") -> None:
        path = os.path.join(self.out, *relative.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(content)

    def test_outdated_files_are_removed_and_foreign_files_are_not(self) -> None:
        foreign = {"package.json": '{"name": "mine"}', "notes.txt": "hello", "manifest.json.bak": "{}",
                   "333/extra.json": "[1]", "333/notes.json": "{}", "222/own.txt": "mine", "444.json": "{}",
                   "other/world.json": '{"schema":2,"event":"other","region":"world","single":null}'}
        outside = os.path.join(self.tmp, "outside.json")

        def change() -> None:
            for name, content in foreign.items():
                self.write(name, content)
            with open(outside, "w", encoding="utf-8") as handle:
                handle.write("{}")
            os.makedirs(os.path.join(self.out, "folder.json"))

        code, output = self.build_twice(change)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)
        left = snapshot(self.out)
        self.assertEqual(sorted(left), sorted([name for name in FILES if not name.startswith("222/")]
                                              + list(foreign) + ["folder.json/"]))
        for name, content in foreign.items():
            self.assertEqual(left[name], content.encode())
        self.assertTrue(os.path.isfile(outside))
        self.assert_no_temporary_files()
        # The manifest is the one of a build into an empty folder: nothing is left to remove.
        self.assertEqual(read_json(self.out, "manifest.json"),
                         {"schema": 2, "files": sorted(name for name in FILES if not name.startswith("222/"))})

    def test_an_outdated_file_that_is_in_use(self) -> None:
        # Two of the six outdated files cannot be deleted at that moment: a web server is sending them, say.
        real_remove = os.remove
        attempts, waits = [], []

        def remove(path) -> None:
            name = os.path.relpath(path, self.out).replace(os.sep, "/")
            if name in ("222/JP.json", "222/PL.json"):
                attempts.append(name)
                raise PermissionError(13, "The process cannot access the file because it is being used", path)
            real_remove(path)

        with mock.patch.object(build_data.os, "remove", remove), mock.patch.object(build_data.time, "sleep", waits.append):
            code, output = self.build_twice(lambda: None)
        self.assertEqual(code, 0, output)
        # The first one was given a moment; after that nobody waits for the second one as well.
        self.assertEqual(attempts, ["222/JP.json"] * (len(build_data.REPLACE_WAITS) + 1) + ["222/PL.json"])
        self.assertEqual(waits, list(build_data.REPLACE_WAITS))
        self.assertEqual(output.count("WARNING: could not remove the outdated file"), 2)
        self.assertIn("the next build tries again", output)
        self.assertIn("removed 4 outdated file(s)", output)
        current = [name for name in FILES if not name.startswith("222/")]
        self.assertEqual(listing(self.out), sorted(current + ["222/JP.json", "222/PL.json"]))
        # The manifest goes on listing the two that are left ...
        self.assertEqual(read_json(self.out, "manifest.json"),
                         {"schema": 2, "files": current, "obsolete": ["222/JP.json", "222/PL.json"]})
        self.assert_no_temporary_files()
        # ... and that is how the next build finds them, although its own files are the same as before.
        code, output = self.build(os.path.join(self.tmp, "smaller.zip"))
        self.assertEqual(code, 0, output)
        self.assertIn("removed 2 outdated file(s)", output)
        self.assertEqual(listing(self.out), current)
        self.assertFalse(os.path.exists(os.path.join(self.out, "222")))
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": current})

    def test_outdated_files_of_a_run_that_was_stopped(self) -> None:
        # Stopped right after the new files were swapped in, before the first outdated file was removed:
        # the manifest that is in place by then says what is still to go, and the next run sees to it.
        with mock.patch.object(build_data, "remove_stale_files", side_effect=KeyboardInterrupt), \
                self.assertRaises(KeyboardInterrupt):
            self.build_twice(lambda: None)
        current = [name for name in FILES if not name.startswith("222/")]
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": current, "obsolete": FILES_OF_222})
        code, output = self.build(os.path.join(self.tmp, "smaller.zip"))
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)
        self.assertEqual(listing(self.out), current)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": current})

    def test_the_list_of_outdated_files_cannot_be_taken_out_of_the_manifest(self) -> None:
        # A build that removes files replaces manifest.json twice: with the list of what is to go, and
        # without it once that is done. Should the second time not work, the build is as good as it was.
        real_replace = os.replace
        replaced = []

        def replace(source, target) -> None:
            if os.path.basename(target) == "manifest.json":
                replaced.append(target)
                if len(replaced) > 2:           # once by the first build, once by the second - and then no more
                    raise PermissionError(13, "The process cannot access the file because it is being used", target)
            real_replace(source, target)

        with mock.patch.object(build_data.os, "replace", replace), mock.patch.object(build_data.time, "sleep"):
            code, output = self.build_twice(lambda: None)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)
        self.assertIn("NOTE: could not shorten the list of outdated files in manifest.json", output)
        self.assertEqual(len(replaced), 2 + len(build_data.REPLACE_WAITS) + 1)
        current = [name for name in FILES if not name.startswith("222/")]
        self.assertEqual(listing(self.out), current)                    # no manifest.json.tmp either
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": current, "obsolete": FILES_OF_222})

    def test_temporary_files_of_a_killed_run_are_removed(self) -> None:
        # What a run that was killed can leave behind: <file>.tmp next to the files it was writing and, if
        # it had begun to swap them in, <file>.old.tmp - the previous versions it kept to be able to go back.
        leftovers = ["333/XX.json.tmp", "333/south-america.json.tmp", "333/world.json.tmp", "222/JP.json.tmp",
                     "222/oceania.json.tmp", "meta.json.tmp", "manifest.json.tmp",
                     "333/XX.json.old.tmp", "333/world.json.old.tmp", "222/JP.json.old.tmp", "meta.json.old.tmp"]
        # Not this script's: other names, other folders, a folder that is called like a temporary file.
        foreign = ["zzz.json.tmp", "upload.tmp", "333/notes.txt.tmp", "333/My File.json.tmp", "333/XX.json.tmp.bak",
                   "333/yy.JSON.tmp", "notes/world.json.tmp", "333/sub/world.json.tmp", "222/ZZ.json.tmp/keep.txt",
                   "333/world.json.old", "meta.json.old", "zzz.json.old.tmp", "333/notes.txt.old.tmp",
                   "notes/world.json.old.tmp", "333/world.json.old.old.tmp"]

        def change() -> None:
            for name in leftovers + foreign:
                self.write(name, "half a fi")
            # Killed between keeping the previous version of a file and replacing it: two names of one file.
            europe = os.path.join(self.out, "333", "europe.json")
            try:
                os.link(europe, europe + ".old.tmp")
            except OSError:                     # no hard links here
                shutil.copyfile(europe, europe + ".old.tmp")

        code, output = self.build_twice(change)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)
        self.assertEqual(listing(self.out), sorted([name for name in FILES if not name.startswith("222/")] + foreign))
        # A build that fails does not tidy up either: it leaves the folder exactly as it is.
        self.write("333/XX.json.tmp", "half a fi")
        self.write("333/world.json.old.tmp", "half a fi")
        before = snapshot(self.out)
        tables = standard_tables()
        tables["ranks_single"] = None
        code, output = self.build(self.export(tables, name="broken.zip"))
        self.assertEqual(code, 1, output)
        self.assertEqual(snapshot(self.out), before)

    def test_an_emptied_event_folder_goes_too(self) -> None:
        code, output = self.build_twice(lambda: None)
        self.assertEqual(code, 0, output)
        self.assertFalse(os.path.exists(os.path.join(self.out, "222")))

    def test_the_previous_manifest_is_not_trusted(self) -> None:
        outside = os.path.join(self.tmp, "outside.json")
        victim = os.path.join(self.tmp, "victim", "world.json")
        mine = '{"schema":2,"event":"333","region":"mine","single":null}'
        # 333/mine.json: somebody's copy of world.json under another name.
        foreign = {"package.json": "{}", "999/world.json": "[]", "config.json": '{"schema":1}',
                   "333/mine.json": '{"schema":2,"event":"333","region":"world","single":null,"average":null}'}

        def change() -> None:
            for name, content in foreign.items():
                self.write(name, content)
            for path in (outside, victim):
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(mine)
            manifest = read_json(self.out, "manifest.json")
            manifest["files"] += [
                "../outside.json", "..\\outside.json", "333/../../outside.json", outside, outside.replace("\\", "/"),
                "/" + outside, "file:///" + outside, "../victim/world.json", "333/../../victim/world.json",
                "package.json", "config.json", "333/mine.json", "999/world.json", "333/PL.JSON", "333/pl.json",
                "333/Pl.json", "META.JSON", "Meta.json", "333/world.json ", " 333/world.json", "333//world.json",
                "333/./world.json", "333/world.json/", "", ".", "..", "333", "333/", "nul", "con.json", 7, None,
                ["333/world.json"], {"a": 1},
            ]
            manifest["obsolete"] = ["../outside.json", "../victim/world.json", outside, "config.json", "333/mine.json",
                                    "333/world.json", "meta.json", "222/JP.json", 7, None, ["222/PL.json"]]
            self.write("manifest.json", json.dumps(manifest))

        code, output = self.build_twice(change)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)      # the six files of event 222, nothing else
        left = snapshot(self.out)
        self.assertEqual(sorted(left), sorted([name for name in FILES if not name.startswith("222/")] + list(foreign)))
        for name, content in foreign.items():
            self.assertEqual(left[name], content.encode())
        for path in (outside, victim):
            with open(path, encoding="utf-8") as handle:
                self.assertEqual(handle.read(), mine)
        # Files that only have the NAME of a generated file are mentioned in the log and left alone:
        # package.json, config.json, 333/mine.json and 999/world.json.
        self.assertEqual(output.count("does not look like one of its files; left alone"), 4)
        self.assertEqual(ranking_on(self.out, "333", "PL", "single", "2011-06-10"), [(1,) + S23, (2,) + S12])

    def test_a_linked_folder_does_not_lead_outside(self) -> None:
        # data/999 is only another name for a folder elsewhere. Its world.json has the name and the first
        # bytes of a generated file and the manifest lists it - and still it is not this script's to delete.
        elsewhere = os.path.join(self.tmp, "elsewhere")
        precious = os.path.join(elsewhere, "world.json")
        linked = []

        def change() -> None:
            os.makedirs(elsewhere)
            for path in (precious, precious + ".tmp", precious + ".old.tmp"):
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write('{"schema":2,"event":"999","region":"world","single":null,"average":null}')
            linked.append(link_folder(elsewhere, os.path.join(self.out, "999")))
            manifest = read_json(self.out, "manifest.json")
            manifest["files"].append("999/world.json")
            self.write("manifest.json", json.dumps(manifest))

        code, output = self.build_twice(change)
        if not linked[0]:
            self.skipTest("this system does not let the test link a folder")
        self.assertEqual(code, 0, output)
        self.assertIn("removed 6 outdated file(s)", output)         # event 222 as usual
        self.assertTrue(os.path.isfile(precious))
        self.assertTrue(os.path.isfile(os.path.join(self.out, "999", "world.json")))
        for leftover in (precious + ".tmp", precious + ".old.tmp"):  # nor is what looks like a leftover of a killed run
            self.assertTrue(os.path.isfile(leftover))

    def test_a_manifest_that_is_no_manifest(self) -> None:
        unusable = ("", "not json", "[]", "null", '{"files": 7}', '{"files": "333/world.json"}', '{"files": {"a": 1}}',
                    "[" * 100000, '{"schema": 2}')
        for content in unusable:
            with self.subTest(manifest=content[:30]):
                self.write("manifest.json", content)
                self.assertEqual(build_data.previous_files(self.out), [])
        self.write("manifest.json", '{"files": ["333/world.json", 7, null, ["x"], {"a": 1}, "../x.json"]}')
        self.assertEqual(build_data.previous_files(self.out), ["333/world.json", "../x.json"])    # only text survives
        # "obsolete" lists files of still earlier builds; it is read like "files" and only together with it.
        self.write("manifest.json", '{"files": ["333/world.json"], "obsolete": ["222/JP.json", 7, null, "../x.json"]}')
        self.assertEqual(build_data.previous_files(self.out), ["333/world.json", "222/JP.json", "../x.json"])
        self.write("manifest.json", '{"files": ["333/world.json"], "obsolete": "222/JP.json"}')
        self.assertEqual(build_data.previous_files(self.out), ["333/world.json"])
        self.write("manifest.json", '{"obsolete": ["222/JP.json"]}')
        self.assertEqual(build_data.previous_files(self.out), [])
        remove_folder(self.out)
        # Seen from outside: without a list of its own files the script deletes nothing, event 222 stays.
        code, output = self.build_twice(lambda: self.write("manifest.json", "[" * 100000))
        self.assertEqual(code, 0, output)
        self.assertNotIn("outdated", output)
        self.assertEqual(listing(self.out), FILES)

    def test_a_folder_in_the_place_of_an_outdated_file(self) -> None:
        def change() -> None:
            os.remove(os.path.join(self.out, "222", "world.json"))
            os.makedirs(os.path.join(self.out, "222", "world.json", "inside"))

        code, output = self.build_twice(change)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 5 outdated file(s)", output)
        self.assertTrue(os.path.isdir(os.path.join(self.out, "222", "world.json", "inside")))

    def test_files_of_the_first_version_are_removed(self) -> None:
        # The first version wrote data/<event>.json and a meta.json with schema 1, and no manifest.
        legacy = {"333.json": '{"schema":1,"event":"333","single":null,"average":null}',
                  "222.json": '{"schema":1,"event":"222","single":null,"average":null}',
                  "sq1.json": '{"schema":1,"event":"sq1","single":null,"average":null}'}
        foreign = {"package.json": '{"name": "mine"}', "notes.json": '{"schema":1,"event":"other"}'}
        for name, content in {**legacy, **foreign}.items():
            self.write(name, content)
        self.write("meta.json", json.dumps({
            "schema": 1, "topN": TOP, "totals": {"keptRows": 16},
            "events": [{"id": "333"}, {"id": "222"}, {"id": "sq1"}, {"id": "package"}, {"id": "notes"},
                       {"id": "../outside"}, {"id": 5}, "333", None]}))
        code, output = self.build(self.export(), "--allow-shrink")
        self.assertEqual(code, 0, output)
        self.assertIn("removed 3 outdated file(s)", output)
        self.assertEqual(listing(self.out), sorted(FILES + list(foreign)))

    def test_a_failed_build_leaves_no_temporary_files_and_no_folders(self) -> None:
        tables = standard_tables()
        without(tables, "result_attempts", lambda row: row["result_id"] != 41)
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assert_no_temporary_files()

    def test_something_in_the_way_stops_the_build_before_anything_changes(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        os.remove(os.path.join(self.out, "222", "JP.json"))
        os.makedirs(os.path.join(self.out, "222", "JP.json"))
        before = snapshot(self.out)
        code, output = self.build(self.other_export())
        self.assertEqual(code, 1, output)
        self.assertIn("something that is not a file is in the way", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()

    def replace_except(self, stubborn: str, restore_fails: str | None = None, export: str | None = None,
                       options: tuple = ()) -> tuple[str, list]:
        """Build other_export() (or `export`) over the story while os.replace refuses the file `stubborn` (and,
        when named, the second replacement of `restore_fails`); returns (the log, the targets of all calls)."""
        real_replace = os.replace
        calls = []

        def replace(source, target) -> None:
            name = os.path.relpath(target, self.out).replace(os.sep, "/")
            calls.append(name)
            if name == stubborn or (name == restore_fails and calls.count(name) > 1):
                raise PermissionError(13, "The process cannot access the file because it is being used", target)
            real_replace(source, target)

        other = export or self.other_export()
        stream = io.StringIO()
        with mock.patch.object(build_data.os, "replace", replace), mock.patch.object(build_data.time, "sleep"), \
                contextlib.redirect_stdout(stream), self.assertRaises(PermissionError):
            build_data.main(["--zip", other, "--out", self.out, "--top", str(TOP), *options])
        return stream.getvalue(), calls

    def test_a_file_that_cannot_be_replaced(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # 222/world.json is the eighth file: the seven of event 333 have been replaced by then, and
        # four of them differ from the first build.
        output, calls = self.replace_except("222/world.json")
        self.assertEqual(calls[:7], ["333/world.json", "333/europe.json", "333/north-america.json", "333/DE.json",
                                     "333/PL.json", "333/US.json", "333/records.json"])
        # Tried seven times, then gave up and put the seven back, the last one first.
        self.assertEqual(calls[7:7 + len(build_data.REPLACE_WAITS) + 1], ["222/world.json"] * 7)
        self.assertEqual(calls[14:], calls[6::-1])
        self.assertIn("the 7 already replaced were put back, so the folder is as it was before this run", output)
        self.assertNotIn("WARNING", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The very first file: nothing to put back.
        output, calls = self.replace_except("333/world.json")
        self.assertEqual(calls, ["333/world.json"] * 7)
        self.assertIn("none had been replaced yet, so the folder is as it was before this run", output)
        self.assertEqual(snapshot(self.out), before)
        # The last one, after meta.json: the previous meta.json is back as well.
        output, calls = self.replace_except("manifest.json")
        self.assertIn("the 19 already replaced were put back", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()

    def test_a_new_file_that_cannot_be_put_in_place(self) -> None:
        # The first build has no event 222, the second brings its six files - and fails at the fourth.
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        code, output = self.build(self.export(tables, name="smaller.zip"))
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        output, calls = self.replace_except("222/JP.json")
        self.assertIn("the 10 already replaced were put back", output)          # 7 of event 333, 3 of event 222
        self.assertEqual(snapshot(self.out), before)                            # no folder 222 either
        self.assert_no_temporary_files()

    def test_a_failed_swap_removes_no_outdated_file(self) -> None:
        # The story without event 222 over the story: the six files of 222 are outdated then, but they
        # only go once the new files are in place - and here the very last of those, manifest.json, is not.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        output, calls = self.replace_except("manifest.json", export=self.export(tables, name="smaller.zip"),
                                            options=("--allow-shrink",))
        self.assertIn("the 13 already replaced were put back", output)          # 7 of 333, 5 of magic, meta.json
        self.assertNotIn("outdated", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()

    def test_a_file_that_cannot_be_put_back(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # As above, but 333/DE.json is replaced once and then refuses to be replaced again.
        output, calls = self.replace_except("222/world.json", restore_fails="333/DE.json")
        self.assertIn("WARNING: could not put the previous", output)
        self.assertIn("it now holds files of two builds. Run the build again.", output)
        after = snapshot(self.out)
        self.assertEqual(sorted(after), sorted(before))
        # Put back: the three files that were replaced after 333/DE.json. Not replaced at all: all others.
        changed = sorted(name for name in before if after[name] != before[name])
        self.assertEqual(changed, ["333/DE.json", "333/europe.json", "333/world.json"])
        self.assert_no_temporary_files()
        # The next build that works leaves no trace of all that.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        self.assertEqual({name: content for name, content in snapshot(self.out).items() if name != "meta.json"},
                         {name: content for name, content in before.items() if name != "meta.json"})

    def test_the_previous_versions_are_second_names_not_copies(self) -> None:
        # While the new files are swapped in, the previous version of each file stays next to it as
        # <name>.old.tmp. Where the file system has hard links nothing is read or copied for that: a
        # virus scanner looks at every file that is opened, and that takes a minute for 2,600 of them.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        probe = os.path.join(self.tmp, "probe")
        try:
            os.link(os.path.join(self.out, "meta.json"), probe)
        except OSError:
            self.skipTest("no hard links in the temporary folder")
        os.remove(probe)
        real_replace = os.replace
        during = {}

        def watch(source, target) -> None:
            if os.path.basename(target) == "manifest.json":     # the last one: all others are in place by now
                during.update(snapshot(self.out))
            real_replace(source, target)

        with mock.patch.object(build_data.shutil, "copyfile", wraps=shutil.copyfile) as copyfile, \
                mock.patch.object(build_data.os, "replace", watch):
            code, output = self.build(self.other_export())
        self.assertEqual(code, 0, output)
        copyfile.assert_not_called()
        self.assertEqual({name: content for name, content in during.items() if name.endswith(".old.tmp")},
                         {name + ".old.tmp": before[name] for name in FILES})
        self.assertEqual(sorted(name for name in during if not name.endswith(".old.tmp")),
                         sorted(FILES + ["manifest.json.tmp"]))
        self.assertEqual(listing(self.out), FILES)              # and afterwards they are gone

    def test_without_hard_links_the_previous_versions_are_copies(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        with mock.patch.object(build_data.os, "link", side_effect=OSError(1, "Incorrect function")) as link:
            # A swap that fails is undone from the copies ...
            output, calls = self.replace_except("222/world.json")
            self.assertIn("the 7 already replaced were put back, so the folder is as it was before this run", output)
            self.assertEqual(snapshot(self.out), before)
            self.assert_no_temporary_files()
            # ... and one that works leaves none of them behind.
            code, output = self.build(self.other_export())
        self.assertEqual(code, 0, output)
        self.assertEqual(link.call_count, 8 + len(FILES))       # tried for every file that was there before
        after = snapshot(self.out)
        self.assertEqual(sorted(after), FILES)
        self.assertEqual(sorted(name for name in FILES if after[name] != before[name] and name != "meta.json"),
                         ["333/DE.json", "333/europe.json", "333/records.json", "333/world.json"])

    def test_a_write_protected_file(self) -> None:
        # Windows does not replace such a file, and it would not remove a second name of it either: the
        # build stops, and nothing of it stays behind. Elsewhere the file is replaced like any other.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        path = os.path.join(self.out, "222", "world.json")
        os.chmod(path, stat.S_IREAD)
        self.addCleanup(os.chmod, path, stat.S_IREAD | stat.S_IWRITE)
        before = snapshot(self.out)
        stream = io.StringIO()
        try:
            with mock.patch.object(build_data.time, "sleep"), contextlib.redirect_stdout(stream):
                code = build_data.main(["--zip", self.other_export(), "--out", self.out, "--top", str(TOP)])
        except PermissionError:
            self.assertIn("the 7 already replaced were put back, so the folder is as it was before this run",
                          stream.getvalue())
            self.assertEqual(snapshot(self.out), before)
        else:
            self.assertEqual(code, 0, stream.getvalue())
            self.assertEqual(listing(self.out), FILES)
        self.assert_no_temporary_files()

    def test_a_file_that_is_busy_for_a_moment(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        first = read_json(self.out, "meta.json")["generatedAt"]
        real_replace = os.replace
        refusals = {"meta.json": 3, "world.json": 1}
        waits = []

        def busy(source, target) -> None:
            name = os.path.basename(target)
            if refusals.get(name, 0) > 0:
                refusals[name] -= 1
                raise PermissionError(13, "Access is denied", target)
            real_replace(source, target)

        with mock.patch.object(build_data.os, "replace", busy), mock.patch.object(build_data.time, "sleep", waits.append):
            code, output = self.build(self.export(), "--selftest", 5, "--fixtures", os.path.join(self.tmp, "f.json"))
        self.assertEqual(code, 0, output)
        self.assertEqual(waits, [0.05, 0.05, 0.1, 0.2])             # 333/world.json once, meta.json three times
        self.assertEqual(listing(self.out), FILES)
        self.assertGreaterEqual(read_json(self.out, "meta.json")["generatedAt"], first)
        self.assert_no_temporary_files()

    def test_meta_and_manifest_are_replaced_last(self) -> None:
        order = []
        real_replace = os.replace
        fixtures = os.path.join(self.tmp, "fixtures.json")

        def watch(source, target) -> None:
            self.assertEqual(source, target + ".tmp")           # a temporary file in the same folder
            if not order:                                       # until the first swap nothing is in place
                self.assertEqual([name for name in listing(self.out) if not name.endswith(".tmp")], [])
                self.assertEqual(len(listing(self.out)), len(FILES))
            order.append(target)
            real_replace(source, target)

        with mock.patch.object(build_data.os, "replace", watch):
            code, output = self.build(self.export(), "--selftest", 5, "--fixtures", fixtures)
        self.assertEqual(code, 0, output)
        # Every file of the site went through os.replace, the two index files last; then the fixtures.
        data = [os.path.relpath(target, self.out).replace(os.sep, "/") for target in order[:-1]]
        self.assertEqual(sorted(data), FILES)
        self.assertEqual(data[-2:], ["meta.json", "manifest.json"])
        self.assertEqual(order[-1], fixtures)

    def test_an_interrupted_build_cleans_up(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        real_dump = build_data.dump_json

        def interrupted(path, payload) -> int:
            if path.replace(os.sep, "/").endswith("222/world.json.tmp"):
                raise KeyboardInterrupt
            return real_dump(path, payload)

        with mock.patch.object(build_data, "dump_json", interrupted), contextlib.redirect_stdout(io.StringIO()), \
                self.assertRaises(KeyboardInterrupt):
            build_data.main(["--zip", self.export(), "--out", self.out, "--top", str(TOP)])
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The same into a new folder: the folders the run made are gone again.
        fresh = os.path.join(self.tmp, "fresh")
        with mock.patch.object(build_data, "dump_json", interrupted), contextlib.redirect_stdout(io.StringIO()), \
                self.assertRaises(KeyboardInterrupt):
            build_data.main(["--zip", self.export(), "--out", fresh, "--top", str(TOP)])
        self.assertFalse(os.path.exists(fresh))
        # Interrupted later, while the new files are swapped in (the seven of event 333 already are):
        # those are put back, as after any other failure at that point.
        real_replace = os.replace

        def stopped(source, target) -> None:
            if target.replace(os.sep, "/").endswith("222/world.json"):
                raise KeyboardInterrupt
            real_replace(source, target)

        log = io.StringIO()
        with mock.patch.object(build_data.os, "replace", stopped), contextlib.redirect_stdout(log), \
                self.assertRaises(KeyboardInterrupt):
            build_data.main(["--zip", self.other_export(), "--out", self.out, "--top", str(TOP)])
        self.assertIn("the 7 already replaced were put back, so the folder is as it was before this run", log.getvalue())
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()


class Pieces(BuildCase):
    """Functions of the script on their own."""

    def test_unescape_tsv(self) -> None:
        decode = build_data.unescape_tsv
        self.assertEqual(decode("plain"), "plain")
        self.assertEqual(decode(r"a\tb"), "a\tb")
        self.assertEqual(decode(r"a\nb\rc"), "a\nb\rc")
        self.assertEqual(decode(r"a\\b"), "a\\b")
        self.assertEqual(decode(r"a\0b"), "a\0b")
        # One pass, left to right: an escaped backslash does not team up with the letter after it.
        self.assertEqual(decode(r"a\\tb"), "a\\tb")
        self.assertEqual(decode(r"a\\\tb"), "a\\\tb")
        self.assertEqual(decode(r"a\\\\tb"), "a\\\\tb")
        self.assertEqual(decode(r"\\n"), "\\n")
        self.assertEqual(decode(r"\t\t"), "\t\t")
        # What is no escape of the export stays as it is.
        self.assertEqual(decode(r"a\qb"), r"a\qb")
        self.assertEqual(decode("ends with \\"), "ends with \\")
        self.assertEqual(decode(r"Zoë"), r"Zoë")
        self.assertEqual(decode(""), "")

    def test_replace_file_waits_and_gives_up(self) -> None:
        source, target = os.path.join(self.tmp, "a.tmp"), os.path.join(self.tmp, "a")
        real_replace = os.replace
        for failures in (0, 1, len(build_data.REPLACE_WAITS)):
            with self.subTest(failures=failures):
                with open(source, "w", encoding="utf-8") as handle:
                    handle.write(str(failures))
                left = [failures]
                waits = []

                def replace(a, b) -> None:
                    if left[0]:
                        left[0] -= 1
                        raise PermissionError(13, "busy")
                    real_replace(a, b)

                with mock.patch.object(build_data.os, "replace", replace), \
                        mock.patch.object(build_data.time, "sleep", waits.append):
                    build_data.replace_file(source, target)
                self.assertEqual(waits, list(build_data.REPLACE_WAITS[:failures]))
                with open(target, encoding="utf-8") as handle:
                    self.assertEqual(handle.read(), str(failures))
        with open(source, "w", encoding="utf-8") as handle:
            handle.write("x")
        with mock.patch.object(build_data.os, "replace", side_effect=PermissionError(13, "busy")) as replace, \
                mock.patch.object(build_data.time, "sleep"), self.assertRaises(PermissionError):
            build_data.replace_file(source, target)
        self.assertEqual(replace.call_count, len(build_data.REPLACE_WAITS) + 1)
        self.assertLess(sum(build_data.REPLACE_WAITS), 5)           # "a moment", not a hang
        # Other errors are not retried.
        with mock.patch.object(build_data.os, "replace", side_effect=FileNotFoundError(2, "gone")) as replace, \
                self.assertRaises(FileNotFoundError):
            build_data.replace_file(source, target)
        self.assertEqual(replace.call_count, 1)

    def test_write_json_leaves_no_temporary_file(self) -> None:
        path = os.path.join(self.tmp, "fixtures.json")
        self.assertEqual(build_data.write_json(path, {"a": "ä"}), len('{"a":"ä"}'.encode("utf-8")))
        with mock.patch.object(build_data.os, "replace", side_effect=OSError("disk trouble")), self.assertRaises(OSError):
            build_data.write_json(path, {"a": 2})
        self.assertEqual(os.listdir(self.tmp), ["fixtures.json"])
        self.assertEqual(read_json(path), {"a": "ä"})

    def test_pick_day_prefers_days_on_which_the_table_changes(self) -> None:
        ev = types.SimpleNamespace(eday=[100, 100, 130, 200, 200, 450, 700])
        rows = list(range(7))
        rng = random.Random(1)
        days = [build_data.pick_day(rng, ev, rows, 1000) for _ in range(4000)]
        self.assertTrue(all(99 <= day <= 1000 for day in days))
        change_days, days_before = {100, 130, 200, 450, 700}, {99, 129, 199, 449, 699}
        for day in change_days | days_before | {1000}:
            self.assertIn(day, days)
        on_change = sum(day in change_days for day in days) / len(days)
        before_change = sum(day in days_before for day in days) / len(days)
        elsewhere = sum(day not in change_days | days_before | {1000} for day in days) / len(days)
        self.assertGreater(on_change, 0.25)
        self.assertGreater(before_change, 0.17)
        self.assertGreater(elsewhere, 0.25)             # and still a good part from the whole period
        self.assertEqual(build_data.pick_day(rng, ev, [], 1000), 1000)

    def test_the_default_seed_is_the_utc_date(self) -> None:
        before = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")
        code, output = self.build(self.export(), "--selftest", 3)
        after = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")
        self.assertEqual(code, 0, output)
        self.assertTrue(any(f"(seed {day}; --seed {day} repeats exactly these)" in output for day in (before, after)), output)

    def test_the_seed_decides_the_samples(self) -> None:
        export = self.export()

        def samples(seed: int) -> list:
            path = os.path.join(self.tmp, "f.json")
            code, output = self.build(export, "--selftest", 40, "--fixtures", path, "--seed", seed)
            self.assertEqual(code, 0, output)
            self.assertIn(f"(seed {seed}; --seed {seed} repeats exactly these)", output)
            self.assertEqual(read_json(path)["seed"], seed)
            return [(s["event"], s["type"], s["region"], s["day"]) for s in read_json(path)["rankings"]]

        first = samples(5)
        self.assertEqual(samples(5), first)
        self.assertNotEqual(samples(6), first)

    def wrong_round(self, *args) -> tuple[int, str]:
        """Build with a sweep that keeps Ann's SECOND round of AlphaOpen2010 (id 11) instead of the first
        (id 12): same person, value, competition and day - only the round differs."""
        real_sweep = build_data.sweep

        def sweep(export, ev, order, values, top_n) -> list:
            ids = list(ev.rid)
            swap = {ids.index(12): ids.index(11)} if 12 in ids and 11 in ids else {}
            return [swap.get(row, row) for row in real_sweep(export, ev, order, values, top_n)]

        with mock.patch.object(build_data, "sweep", sweep):
            return self.build(self.export(), *args)

    def test_the_selftest_notices_the_wrong_round(self) -> None:
        code, output = self.wrong_round()
        self.assertEqual(code, 0, output)       # the comparison with the ranks tables cannot see it
        remove_folder(self.out)
        code, output = self.wrong_round("--selftest", 150, "--seed", 3)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 333 ", output)
        self.assertIn("'AlphaOpen2010', 12)], pruned data gives [", output)
        self.assertIn("'AlphaOpen2010', 11)]", output)

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_notices_the_wrong_round(self) -> None:
        fixtures = os.path.join(self.tmp, "fixtures.json")
        code, output = self.wrong_round("--selftest", 150, "--seed", 3, "--fixtures", fixtures, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        done = subprocess.run([NODE, CHECK_ENGINE, fixtures, self.out], capture_output=True, text=True,
                              encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 1, done.stdout + done.stderr)
        self.assertIn('"AlphaOpen2010","Poland","NR"', done.stderr)     # expected: the marker of the first round
        self.assertIn('"AlphaOpen2010","Poland","WR"', done.stderr)     # found: the one of the second round

    def test_cache_pruning_only_touches_its_own_files(self) -> None:
        cache = os.path.join(self.tmp, "cache")
        os.makedirs(cache)
        own = ["WCA_export_20261129003004.tsv.zip", "WCA_export_20261129003004.tsv.zip.part",
               "WCA_export_latest.tsv.zip", "WCA_export_latest.tsv.zip.part"]
        foreign = ["WCA_export.tsv.zip", "WCA_export_analysis_backup.zip", "WCA_export_v2_333_20261129T003004Z.sql.zip",
                   "WCA_export_v2_333_20261129T003004Z.tsv.zip", "WCA_export_2026112900300.tsv.zip",
                   "WCA_export_202611290030040.tsv.zip", "WCA_export_20261129003004.tsv.zip.bak",
                   "WCA_export_20261129003004.sql.zip", "xWCA_export_20261129003004.tsv.zip",
                   "WCA_export_٢٠٢٦١١٢٩٠٠٣٠٠٤.tsv.zip",
                   "my_notes.txt"]
        for name in own + foreign:
            with open(os.path.join(cache, name), "wb") as handle:
                handle.write(b"old")
        os.makedirs(os.path.join(cache, "WCA_export_20251129003004.tsv.zip"))       # a folder with such a name
        with open(self.export(), "rb") as handle:
            body = handle.read()
        requests = []

        def open_url(url, timeout, accept=None, attempts=4):
            requests.append(url)
            response = io.BytesIO(body)
            response.headers = {"Content-Length": str(len(body))}
            return response

        info = {"tsv_url": "https://example.invalid/export.tsv.zip", "export_date": "2026-12-06T00:30:06Z"}
        with mock.patch.object(build_data, "fetch_export_info", return_value=info), \
                mock.patch.object(build_data, "open_url", open_url), contextlib.redirect_stdout(io.StringIO()):
            target = build_data.download_export(cache)
            self.assertEqual(os.path.basename(target), "WCA_export_20261206003006.tsv.zip")
            self.assertEqual(sorted(os.listdir(cache)),
                             sorted(foreign + ["WCA_export_20251129003004.tsv.zip", "WCA_export_20261206003006.tsv.zip"]))
            self.assertTrue(zipfile.is_zipfile(target))
            # A dated copy is used again without a request ...
            self.assertEqual(build_data.download_export(cache), target)
            self.assertEqual(len(requests), 1)
            # ... a copy without a date never: nothing says whether it is still the newest export.
            for stamp in (None, "", "2026-12-06", "soon"):
                info["export_date"] = stamp
                latest = build_data.download_export(cache)
                self.assertEqual(os.path.basename(latest), "WCA_export_latest.tsv.zip")
            self.assertEqual(len(requests), 5)
            self.assertEqual(sorted(os.listdir(cache)),
                             sorted(foreign + ["WCA_export_20251129003004.tsv.zip", "WCA_export_latest.tsv.zip"]))
            # A download that is no zip archive never gets the final name.
            body = b"<html>Service unavailable</html>"
            info["export_date"] = "2026-12-07T00:30:06Z"
            with mock.patch.object(build_data.time, "sleep"), self.assertRaises(SystemExit):
                build_data.download_export(cache)
            self.assertEqual(sorted(os.listdir(cache)),
                             sorted(foreign + ["WCA_export_20251129003004.tsv.zip", "WCA_export_latest.tsv.zip"]))


class CommandLine(BuildCase):
    """The script as the workflow starts it: a process of its own."""

    def start_script(self, *args) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-I", "-X", "utf8", SCRIPT, "--cache", os.path.join(self.tmp, "cache"),
                                 "--top", str(TOP), *args],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", cwd=self.tmp)

    def test_exit_codes(self) -> None:
        fixtures = os.path.join(self.tmp, "fixtures.json")
        refused = os.path.join(self.tmp, "refused")
        tables = standard_tables()
        tables["ranks_single"] = None
        # A build that succeeds and one that fails a check, side by side.
        good = self.start_script("--zip", self.export(), "--out", self.out, "--selftest", "30", "--fixtures", fixtures)
        bad = self.start_script("--zip", self.export(tables, name="broken.zip"), "--out", refused)
        stdout, stderr = good.communicate()
        self.assertEqual(good.returncode, 0, stdout + stderr)
        self.assertEqual(stderr, "")
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(len(read_json(fixtures)["rankings"]), 30)
        self.assertEqual(ranking_on(self.out, "333", "world", "single", "2011-06-10"),
                         [(1,) + S41, (1,) + S51, (3,) + S23])
        stdout, stderr = bad.communicate()
        self.assertEqual(bad.returncode, 1, stdout + stderr)
        self.assertIn("CHECK FAILED: the export has no ranks_single table", stdout)
        self.assertIn("Nothing was written because a check failed", stdout)
        self.assertFalse(os.path.exists(refused))

    def test_mistakes_in_the_command_line(self) -> None:
        export = self.export()
        code, output = self.build(export, "--fixtures", os.path.join(self.tmp, "fixtures.json"))
        self.assertEqual(code, 2, output)
        self.assertIn("--fixtures needs --selftest N", output)
        code, output = self.build(export, "--top", 0)
        self.assertEqual(code, 2, output)
        with self.assertRaises(OSError):
            self.build(os.path.join(self.tmp, "no-such.zip"))
        self.assertEqual(listing(self.tmp), ["export.zip"])


if __name__ == "__main__":
    unittest.main()
