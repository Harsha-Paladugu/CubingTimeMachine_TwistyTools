"""Regression tests for scripts/build_data.py that need neither the real WCA export nor the network.

    python -X utf8 tests/test_build.py                  all tests, spread over several processes (a few seconds)
    python -X utf8 tests/test_build.py -v               all tests in one process, a line for each
    python -X utf8 tests/test_build.py Pending          one class or one test (with any argument this is the
                                                        usual command line of unittest, see main)

The tests build miniature exports (zips of TSV files in a temporary folder) and run the script on
them; a few call one of its functions directly. What has to come out was worked out BY HAND from the
story below and is written down as plain literals; none of it is computed with code of the script.
The data files are read back with a few lines of independent code (ranking_on, records_on,
segments_of and the two functions built on it). Where node is installed, tests/check_engine.mjs is
run on the miniature data as well.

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
    that started first (Alpha) and there the earlier round - although it is neither the first nor
    the last of the three in the file, although both other rows have smaller ids, although
    BetaCup's round is of an earlier type than both of Alpha's, and although Alpha's rounds sort
    the other way round by their ids ("2" before "d") than by round_types.rank (d = 20, 2 = 50).
    Only that row has the marker NR and the solves 10.00 11.00 12.00 13.00 14.00. Her equal
    result at DeltaDays2011 changes nothing either;
  * Eve has 12.00 / 14.00 twice on 2010-07-01, at two competitions on the same days and in the same
    type of round: nothing but the result id is left to tell the rows apart, and the smaller id
    stays (GammaOpen2010, without a marker), although the other row comes first in the file;
  * Bob changed country: his American results stay in the rankings of the USA and of North America
    for good, his German ones count for Germany and Europe, and the world sees his best;
  * ties at the top (Ann = Cy, later Bob = Eve) and at the last place (four rows in a top 3, set on
    the same day in 333 and on different days in magic: Eve's 1.70 only EQUALS the third place);
  * record holders: Ann and Fay set the same Polish (and European, and world) record for magic on
    the same day, Dee and Eve the German one on different days;
  * names: Dee's contains an escaped tab, Eve's an escaped backslash followed by the letter t, Gus's
    an escaped line break, and GammaOpen2010 has two escapes in its name. Bob and Cy have two rows
    in the persons table; the one with sub_id 1 gives the name and the country, whether it comes
    last (Bob) or first (Cy) - and not the results table, where Bob is still called Robert;
  * the order of the rows in the results table means nothing: people who enter a ranking on the
    same day are stored by value and WCA id (Eve's row comes before Bob's in the file, Fay's
    before Ann's), and the newest result of magic is the first of its rows;
  * eight competitions have result rows; of the six others three count as pending on the export day
    2011-06-10 (ended 05-11, 06-05 and 06-10), the others are too old, cancelled or not over yet;
  * lists longer than the top 3 (the build supports up to 1,000 places, which is everybody here):
    Dee's 13.00 / 15.00, Bob's 10.50 and Eve's 12.00 / 14.00 never made a top 3 of the world, and
    Eve's 12.00 none of Europe. These two regions therefore get a deeper file - Europe for its
    singles alone: its averages are all in the standard file. North America, the countries and the
    events 222 and magic get none, their standard files hold every improvement already. Built for
    a top 4 the deeper file of the world is one row shorter (Eve's 12.00 was fifth on its day);
  * the place of any result: the everyone files hold every improvement of everybody's best, per
    country. Bob has two such lists (segments), one for the USA and one for Germany: he is one
    person in the world and counts with different bests for North America and for Europe. Places
    are shared (Ann = Cy, Bob = Eve), Fay has a single but no average, and people get ahead of a
    result with their first one (Fay) or with a later improvement (Bob passed 10.00 with his third).
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import copy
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
import zlib
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPT = os.path.join(ROOT, "scripts", "build_data.py")
CHECK_ENGINE = os.path.join(HERE, "check_engine.mjs")

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(SCRIPT))
import build_data  # noqa: E402  (the script under test)
import dual_rounds  # noqa: E402  (which rounds are ranked together)
import person_history  # noqa: E402  (what writes everybody's rounds)
import stat_columns  # noqa: E402  (what writes the files of the statistics)

# The tests describe the script outside a run of GitHub Actions, where it prints nothing but its log.
# The one test of what it adds there sets the variable itself.
os.environ.pop("GITHUB_ACTIONS", None)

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
    [r"Gus\nGolf", "m", GUS, 1, "Japan"],           # an escaped line break
]
RESULTS = [
    ["id", "pos", "best", "average", "competition_id", "round_type_id", "event_id", "person_name", "person_id",
     "format_id", "regional_single_record", "regional_average_record", "person_country_id"],
    [5, 1, 1000, 1200, "BetaCup2010", "0", "333", "Ann Alfa", ANN, "a", "NULL", "NULL", "Poland"],
    [6, 2, 1000, 1250, "BetaCup2010", "0", "333", "Cy Char", CY, "a", "NAR", "NAR", "USA"],
    [12, 1, 1000, 1200, "AlphaOpen2010", "d", "333", "Ann Alfa", ANN, "a", "NR", "NR", "Poland"],
    [11, 1, 1000, 1200, "AlphaOpen2010", "2", "333", "Ann Alfa", ANN, "a", "WR", "ER", "Poland"],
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
    [71, 1, 300, 0, "BetaCup2010", "1", "222", r"Gus\nGolf", GUS, "2", "AsR", "NULL", "Japan"],
    [72, 1, 350, 0, "AlphaOpen2010", "1", "222", "Ann Alfa", ANN, "2", "NR", "NULL", "Poland"],
    [91, 1, 170, 0, "ZetaOpen2011", "f", "magic", r"Eve \\tEcho", EVE, "2", "NR", "NULL", "Germany"],
    [82, 1, 150, 0, "EpsilonOpen2011", "f", "magic", "Fay Fox", FAY, "2", "WR", "NULL", "Poland"],
    [81, 1, 150, 0, "EpsilonOpen2011", "f", "magic", "Ann Alfa", ANN, "2", "WR", "NULL", "Poland"],
    [83, 3, 170, 0, "EpsilonOpen2011", "f", "magic", r"Dee\tDelta", DEE, "2", "NR", "NULL", "Germany"],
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


WITH_PERSONS = "--with-persons"     # not an option of the script: see run_build
WITH_STATS = "--with-stats"         # the same for the files of the statistics


def run_build(*args) -> tuple[int, str]:
    """Run the script's main() in this process; returns (exit code, everything it printed).

    The tests of this file describe a build without the files of the competitor profiles, so
    --no-persons is added to every run - except one that asks for them with WITH_PERSONS. The files
    of the statistics (--no-stats, WITH_STATS) are left out in the same way.
    """
    args = ([arg for arg in args if arg not in (WITH_PERSONS, WITH_STATS)]
            + ([] if WITH_PERSONS in args else ["--no-persons"]) + ([] if WITH_STATS in args else ["--no-stats"]))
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


def meta_of(data_dir: str) -> dict:
    """meta.json without what differs from run to run and from system to system: the time of the build
    and the sizes in bytes of the events, of their everyone files and of the competition files."""
    meta = read_json(data_dir, "meta.json")
    del meta["generatedAt"]
    for event in meta["events"]:
        del event["bytes"]
        for entry in event.get("everyone", {}).values():
            del entry["bytes"]
    if "competitions" in meta:
        del meta["competitions"]["bytes"]
    return meta


def temporary_folder() -> str:
    """A new folder for a test, named by its real path.

    The system's temporary folder can be given by a short name (RUNNER~1 for "runner admin") or lie
    behind a link (/var/folders on macOS); the script names the files of its output folder by their real
    paths when it removes outdated ones, and a test that watches those calls must speak the same language.
    """
    return os.path.realpath(tempfile.mkdtemp(prefix="ctm-build-test-"))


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


def ranking_on(data_dir: str, event: str, region: str, kind: str, iso: str, top: int = TOP, deep: bool = False) -> list:
    """The ranking of a day, read from a data file the plain way: per person the last row up to that
    day, best value first, equal values share a rank, everybody up to rank `top`. With `deep` it is
    read from the deeper file of the region instead of the standard one.

    Rows are (rank, WCA id, value, competition id, country id, marker) plus the solves for averages.
    """
    file = read_json(data_dir, event, region + (".deep.json" if deep else ".json"))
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
              "Poland": ("world", "europe", "PL"), "USA": ("world", "north-america", "US"),
              # not in the story: the three countries of OtherRegions.test_the_other_continents
              "Australia": ("world", "oceania", "AU"), "Brazil": ("world", "south-america", "BR"),
              "Kenya": ("world", "africa", "KE")}
# The regions of the story by their kind.
KIND_OF_REGION = {"world": "world", "asia": "continent", "europe": "continent", "north-america": "continent",
                  "DE": "country", "JP": "country", "PL": "country", "US": "country"}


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


def segments_of(data_dir: str, event: str, kind: str) -> list:
    """An everyone file, read the plain way: [(person, country id, [(day, value), ...]), ...], one
    entry per segment in the order of the file.

    The file names nobody, so a person is a number here: the position of the first of their
    segments ("same" says which other segments belong to the same person).
    """
    file = read_json(data_dir, event, f"everyone.{kind}.json")
    first_segment = {position: group[0] for group in file["same"] for position in group}
    sizes, days, values = iter(file["n"]), iter(file["d"]), iter(file["v"])
    segments = []
    for country, count in zip(file["countries"], file["counts"]):
        start = 0                           # the first segment of a country begins with the day number itself
        for _ in range(count):
            start += next(days)
            entries = [(start, next(values))]
            for _ in range(next(sizes) - 1):
                entries.append((entries[-1][0] + next(days), entries[-1][1] - next(values)))
            segments.append((first_segment.get(len(segments), len(segments)), country, entries))
    return segments


def place_in(data_dir: str, event: str, kind: str, region: str, iso: str, value: int) -> tuple:
    """(better, equal, everybody): how many people of a region had a best below `value`, a best equal
    to it and any best at all at the end of a day. The place of `value` on that day is better + 1."""
    best = {}
    for person, country, entries in segments_of(data_dir, event, kind):
        reached = [entry_value for day, entry_value in entries if day <= day_of(iso)]
        if region in REGIONS_OF[country] and reached:
            best[person] = min(reached + [best.get(person, reached[0])])
    return (sum(1 for found in best.values() if found < value), sum(1 for found in best.values() if found == value),
            len(best))


def crossings_in(data_dir: str, event: str, kind: str, region: str, value: int) -> list:
    """The first day on which each person of a region who ever was better than `value` was so, in ascending order."""
    first = {}
    for person, country, entries in segments_of(data_dir, event, kind):
        better = [day for day, entry_value in entries if entry_value < value]
        if region in REGIONS_OF[country] and better:
            first[person] = min(better + [first.get(person, better[0])])
    return sorted(first.values())


def solves_of(data_dir: str, key: str) -> dict:
    """persons/<key>.solves.bin with its columns as plain lists, the attempts in fives: a row to a round."""
    with open(os.path.join(data_dir, "persons", key + ".solves.bin"), "rb") as handle:
        columns = stat_columns.decode(handle.read())
    tried = list(columns["attempts"])
    return {"from": list(columns["from"]), "attempts": [tried[at:at + 5] for at in range(0, len(tried), 5)],
            "apart": list(columns["apart"]), "more": columns["more"]}


def attempt_of(coded: int, best: int) -> int:
    """An attempt of such a file as the results table has it: 0, -1 and -2 are written as 0, 1 and 2, a solved
    one as 3 plus its distance from the best single of its round, folded to be small."""
    return -coded if coded < 3 else best + ((coded - 3) >> 1 ^ -((coded - 3) & 1))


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

# data/meta.json without "generatedAt" and the "bytes" of the events and of their everyone files.
META = {
    "schema": 2,
    "export": {"date": "2011-06-10T00:30:06Z", "formatVersion": "v2.0.2"},
    "topN": 3,
    "maxTopN": 1000,            # the size of the deeper files where nothing else is asked for
    "regionLevels": "all",
    "firstDay": day_of("2010-03-07"),
    "lastDay": day_of("2011-06-10"),
    "lastResultDay": day_of("2011-05-28"),
    "totals": {
        "results": 21,          # rows of the results table
        "competitions": 8,      # Alpha .. Eta and GammaTwin; the table has 14
        "persons": 7,           # people in the persons table (it has 9 rows)
        "keptRows": 20,         # world: 7 singles and 7 averages of 333, 2 singles of 222, 4 of magic
        "regionRows": 69,       # 333 single 7+7+2+6+2+2, 333 average 7+7+2+6+1+2, 222 single 2+1+1+1+1,
                                # magic single 4+4+2+2
        "deepRows": 34,         # 333 world 10 singles + 9 averages, 333 Europe 8 + 7
        "everyoneRows": 25,     # improvements of anybody: 10 singles and 9 averages of 333, 2 singles of 222, 4 of magic
        "files": 34,            # 11 files of 333, 7 of 222, 6 of magic, 8 competitions and their index, meta.json
    },
    # Theta ended on 05-11, Kappa on 06-05 (the cancelled Lambda on the same day does not count), Mu on 06-10.
    "pending": {"competitions": 3, "fromDay": day_of("2011-05-11"), "toDay": day_of("2011-06-10"),
                "days": [[day_of("2011-05-11"), 1], [day_of("2011-06-05"), 1], [day_of("2011-06-10"), 1]]},
    "events": [
        {"id": "333", "name": "3x3x3 Cube", "format": "time", "rank": 10, "retired": False,
         "lastResultDay": day_of("2011-05-28"),
         "single": {"rows": 7, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2011-05-28")},
         "average": {"rows": 7, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2011-05-28")},
         "regions": {"world": [7, 7], "europe": [7, 7], "north-america": [2, 2], "DE": [6, 6], "PL": [2, 1],
                     "US": [2, 2]},
         "records": True,
         "deep": {"world": [10, 9], "europe": [8, 7]},
         # six people have a single (Bob for two countries), Fay has no average
         "everyone": {"single": {"people": 6, "rows": 10}, "average": {"people": 5, "rows": 9}}},
        {"id": "222", "name": "2x2x2 Cube", "format": "time", "rank": 20, "retired": False,
         "lastResultDay": day_of("2010-03-07"),
         "single": {"rows": 2, "firstDay": day_of("2010-03-07"), "lastDay": day_of("2010-03-07")},
         "average": None,
         "regions": {"world": [2, 0], "asia": [1, 0], "europe": [1, 0], "JP": [1, 0], "PL": [1, 0]},
         "records": True,
         "everyone": {"single": {"people": 2, "rows": 2}}},
        {"id": "magic", "name": "Magic", "format": "time", "rank": 997, "retired": True,
         "lastResultDay": day_of("2011-05-28"),
         "single": {"rows": 4, "firstDay": day_of("2011-05-14"), "lastDay": day_of("2011-05-28")},
         "average": None,
         "regions": {"world": [4, 0], "europe": [4, 0], "DE": [2, 0], "PL": [2, 0]},
         "records": True,
         "everyone": {"single": {"people": 4, "rows": 4}}},
    ],
    "countries": {"Germany": ["Germany", "DE", "europe"], "Japan": ["Japan", "JP", "asia"],
                  "Poland": ["Poland", "PL", "europe"], "USA": ["United States", "US", "north-america"]},
    "continents": {"asia": "Asia", "europe": "Europe", "north-america": "North America"},
    # The competition files (tests/test_psych.py has what is in them). Every competition with a result
    # row has one. The people on their sheets: Alpha 3 + 1 (333, 222), Beta 2 + 1, GammaOpen 3,
    # GammaTwin 1, Delta 2, Epsilon 1 + 3 (333, magic), Zeta 1 + 1, Eta 1. The people in the files, each
    # once per competition: 3, 3, 3, 1, 2, 4, 1, 1.
    "competitions": {"count": 8, "entries": 20, "people": 18},
}

# In the order in which a build writes and swaps them in, event after event; the two index files come last.
FILES_OF_333 = [f"333/{name}.json" for name in ("world", "world.deep", "europe", "europe.deep", "north-america", "DE",
                                                 "PL", "US", "records", "everyone.single", "everyone.average")]
FILES_OF_222 = [f"222/{name}.json" for name in ("world", "asia", "europe", "JP", "PL", "records", "everyone.single")]
FILES_OF_MAGIC = [f"magic/{name}.json" for name in ("world", "europe", "DE", "PL", "records", "everyone.single")]
# After the events: one file per competition that has a result row, by first day, last day and id
# (the two Gammas share their days), and the list of them.
COMPETITION_FILES = [f"competitions/{name}.json" for name in (
    "AlphaOpen2010", "BetaCup2010", "GammaOpen2010", "GammaTwin2010", "DeltaDays2011", "EpsilonOpen2011",
    "ZetaOpen2011", "EtaOpen2011", "index")]
FILES = sorted(FILES_OF_333 + FILES_OF_222 + FILES_OF_MAGIC + COMPETITION_FILES + ["meta.json", "manifest.json"])
# The files in the layout of the rankings - standard, deeper and records files: they name people and competitions.
RANKING_FILES = [name for name in FILES
                 if "/" in name and "/everyone." not in name and name not in COMPETITION_FILES]
DEEPER_FILES = ["333/europe.deep.json", "333/world.deep.json"]
EVERYONE_FILES = ["222/everyone.single.json", "333/everyone.average.json", "333/everyone.single.json",
                  "magic/everyone.single.json"]

# Three data files in full: the format the site reads (schema 2). A table lists its rows by day and,
# within a day, by value and WCA id; people, competitions and countries are numbered in the order
# the rows of the file mention them (singles first), and the markers in the order the results table does.
MARKERS = ["", "NAR", "NR", "WR", "ER", "AsR"]
ALPHA = ["AlphaOpen2010", "Alpha Open 2010", day_of("2010-03-06"), day_of("2010-03-07")]
BETA = ["BetaCup2010", "Beta Cup 2010", day_of("2010-03-07"), day_of("2010-03-07")]
GAMMA = ["GammaOpen2010", "Gamma \\ Open\t2010", day_of("2010-06-30"), day_of("2010-07-01")]
DELTA = ["DeltaDays2011", "Delta Days 2011", day_of("2010-12-31"), day_of("2011-01-02")]
EPSILON = ["EpsilonOpen2011", "Epsilon Open 2011", day_of("2011-05-14"), day_of("2011-05-14")]
ZETA = ["ZetaOpen2011", "Zeta Open 2011", day_of("2011-05-28"), day_of("2011-05-28")]
FILE_333_PL = {
    "schema": 2, "event": "333", "region": "PL",
    "single": {"p": [0, 1], "v": [1000, 990], "c": [0, 1], "k": [0, 0], "m": [2, 3]},
    "average": {"p": [0], "v": [1200], "c": [0], "k": [0], "m": [2], "a": [[1000, 1100, 1200, 1300, 1400]]},
    "markers": MARKERS,
    "countries": ["Poland"],
    "persons": [[ANN, "Ann Alfa"], [FAY, "Fay Fox"]],
    "comps": [ALPHA, GAMMA],
}
# Germany: Dee on 2010-03-07; Bob (10.50 / 12.80) and Eve (12.00 / 14.00) on 2010-07-01, in this order
# although Eve's rows come first in the results table; then Dee, Bob and Eve once more, in that order.
FILE_333_DE = {
    "schema": 2, "event": "333", "region": "DE",
    "single": {"p": [0, 1, 2, 0, 1, 2], "v": [1300, 1050, 1200, 995, 980, 980], "c": [0, 1, 1, 2, 3, 4],
               "k": [0, 0, 0, 0, 0, 0], "m": [2, 2, 0, 2, 3, 3]},
    "average": {"p": [0, 1, 2, 0, 1, 2], "v": [1500, 1280, 1400, 1250, 1190, 1190], "c": [0, 1, 1, 2, 3, 4],
                "k": [0, 0, 0, 0, 0, 0], "m": [2, 2, 0, 0, 3, 3],
                "a": [[1300, 1450, 1500, 1550, 1700], [1400, 1050, 1270, 1280, 1290], [1200, 1350, 1400, 1450, 1500],
                      [995, 1200, 1250, 1300, 1500], [980, 1180, 1190, 1200, -1], [1210, 1180, 980, 1180, 1300]]},
    "markers": MARKERS,
    "countries": ["Germany"],
    "persons": [[DEE, "Dee\tDelta"], [BOB, "Bob Beta"], [EVE, "Eve \\tEcho"]],
    "comps": [ALPHA, GAMMA, DELTA, EPSILON, ZETA],
}
# Every result that set or equalled a national record, and no other: Eve's 12.00 of 2010-07-01 was
# third in Germany that day and is in DE.json, but the record of the day was Bob's 10.50. Bob's
# American 11.00 never was a record (Cy had 10.00 on the same day). Records files carry no solves.
FILE_333_RECORDS = {
    "schema": 2, "event": "333", "region": "records",
    # 2010-03-07 Ann, Cy, Dee; 2010-07-01 Fay, Bob; 2011-01-02 Dee; 2011-05-14 Bob; 2011-05-28 Eve
    "single": {"p": [0, 1, 2, 3, 4, 2, 4, 5], "v": [1000, 1000, 1300, 990, 1050, 995, 980, 980],
               "c": [0, 1, 0, 2, 2, 3, 4, 5], "k": [0, 1, 2, 0, 2, 2, 2, 2], "m": [2, 1, 2, 3, 2, 2, 3, 3]},
    # 2010-03-07 Ann, Cy, Dee; 2010-07-01 Bob; 2011-01-02 Dee; 2011-05-14 Bob; 2011-05-28 Eve
    "average": {"p": [0, 1, 2, 4, 2, 4, 5], "v": [1200, 1250, 1500, 1280, 1250, 1190, 1190],
                "c": [0, 1, 0, 2, 3, 4, 5], "k": [0, 1, 2, 2, 2, 2, 2], "m": [2, 1, 2, 2, 0, 3, 3]},
    "markers": MARKERS,
    "countries": ["Poland", "USA", "Germany"],
    "persons": [[ANN, "Ann Alfa"], [CY, "Cy Char"], [DEE, "Dee\tDelta"], [FAY, "Fay Fox"], [BOB, "Bob Beta"],
                [EVE, "Eve \\tEcho"]],
    "comps": [ALPHA, BETA, GAMMA, DELTA, EPSILON, ZETA],
}

# The longest lists there are: everybody who has a result. (event, kind, region) -> {day: [(rank, result line), ...]}
# The world and Europe need their deeper file for them; the other regions have none, and their
# standard file has to do.
LONG_RANKINGS = {
    ("333", "single", "world"): {
        "2010-03-06": [],
        "2010-03-07": [(1, S12), (1, S6), (3, S13), (4, S14)],
        "2010-06-30": [(1, S12), (1, S6), (3, S13), (4, S14)],
        "2010-07-01": [(1, S23), (2, S12), (2, S6), (4, S21), (5, S22), (6, S14)],     # Bob with his German 10.50
        "2011-01-01": [(1, S23), (2, S12), (2, S6), (4, S21), (5, S22), (6, S14)],
        "2011-01-02": [(1, S23), (2, S31), (3, S12), (3, S6), (5, S21), (6, S22)],
        "2011-05-14": [(1, S41), (2, S23), (3, S31), (4, S12), (4, S6), (6, S22)],
        "2011-05-27": [(1, S41), (2, S23), (3, S31), (4, S12), (4, S6), (6, S22)],
        "2011-05-28": [(1, S41), (1, S51), (3, S23), (4, S31), (5, S12), (5, S6)],
        "2011-06-10": [(1, S41), (1, S51), (3, S23), (4, S31), (5, S12), (5, S6)],     # as in RANKS_SINGLE
    },
    ("333", "single", "europe"): {
        "2010-03-07": [(1, S12), (2, S14)],
        "2010-07-01": [(1, S23), (2, S12), (3, S21), (4, S22), (5, S14)],
        "2011-01-02": [(1, S23), (2, S31), (3, S12), (4, S21), (5, S22)],
        "2011-05-14": [(1, S41), (2, S23), (3, S31), (4, S12), (5, S22)],
        "2011-05-28": [(1, S41), (1, S51), (3, S23), (4, S31), (5, S12)],
        "2011-06-10": [(1, S41), (1, S51), (3, S23), (4, S31), (5, S12)],
    },
    ("333", "average", "world"): {
        "2010-03-06": [],
        "2010-03-07": [(1, A12), (2, A6), (3, A13), (4, A14)],
        "2010-07-01": [(1, A12), (2, A6), (3, A21), (4, A22), (5, A14)],                # Fay has no average
        "2011-01-02": [(1, A12), (2, A6), (2, A31), (4, A21), (5, A22)],
        "2011-05-14": [(1, A41), (2, A12), (3, A6), (3, A31), (5, A22)],
        "2011-05-28": [(1, A41), (1, A51), (3, A12), (4, A6), (4, A31)],
        "2011-06-10": [(1, A41), (1, A51), (3, A12), (4, A6), (4, A31)],               # as in RANKS_AVERAGE
    },
    ("333", "average", "europe"): {
        "2010-03-07": [(1, A12), (2, A14)],
        "2010-07-01": [(1, A12), (2, A21), (3, A22), (4, A14)],
        "2011-01-02": [(1, A12), (2, A31), (3, A21), (4, A22)],
        "2011-05-14": [(1, A41), (2, A12), (3, A31), (4, A22)],
        "2011-05-28": [(1, A41), (1, A51), (3, A12), (4, A31)],
    },
    ("333", "single", "north-america"): {
        "2010-03-07": [(1, S6), (2, S13)],
        "2011-06-10": [(1, S6), (2, S13)],
    },
    ("333", "single", "DE"): {
        "2010-07-01": [(1, S21), (2, S22), (3, S14)],
        "2011-06-10": [(1, S41), (1, S51), (3, S31)],
    },
    ("333", "single", "PL"): {"2011-06-10": [(1, S23), (2, S12)]},
    ("333", "average", "US"): {"2011-06-10": [(1, A6), (2, A13)]},
    ("222", "single", "world"): {"2010-03-07": [(1, S71), (2, S72)]},
    ("magic", "single", "world"): {
        "2011-05-14": [(1, S81), (1, S82), (3, S83)],
        "2011-06-10": [(1, S81), (1, S82), (3, S83), (3, S91)],
    },
}

# data/333/world.deep.json in full: the layout of a standard file, with the rows of the top 1,000.
# The rows of a day are ordered by value and then by WCA id. People are numbered as the rows first
# mention them (0 Ann, 1 Cy, 2 Bob, 3 Dee, 4 Fay, 5 Eve), and so are the competitions (0 Alpha,
# 1 Beta, 2 Gamma, 3 Delta, 4 Epsilon, 5 Zeta) and the countries (0 Poland, 1 USA, 2 Germany).
FILE_333_WORLD_DEEP = {
    "schema": 2, "event": "333", "region": "world",
    "single": {"p": [0, 1, 2, 3, 4, 2, 5, 3, 2, 5],
               "v": [1000, 1000, 1100, 1300, 990, 1050, 1200, 995, 980, 980],
               "c": [0, 1, 0, 0, 2, 2, 2, 3, 4, 5],
               "k": [0, 1, 1, 2, 0, 2, 2, 2, 2, 2],
               # 2 is NR, 1 NAR, 3 WR, and 0 no marker: Bob's 11.00 and Eve's 12.00 (her row of GammaOpen2010)
               "m": [2, 1, 0, 2, 3, 2, 0, 2, 3, 3]},
    "average": {"p": [0, 1, 2, 3, 2, 5, 3, 2, 5],
                "v": [1200, 1250, 1300, 1500, 1280, 1400, 1250, 1190, 1190],
                "c": [0, 1, 0, 0, 2, 2, 3, 4, 5],
                "k": [0, 1, 1, 2, 2, 2, 2, 2, 2],
                "m": [2, 1, 0, 2, 2, 0, 0, 3, 3],
                "a": [[1000, 1100, 1200, 1300, 1400], [1300, 1250, 1000, 1200, 1350], [1100, 1250, 1300, 1350, 1600],
                      [1300, 1450, 1500, 1550, 1700], [1400, 1050, 1270, 1280, 1290], [1200, 1350, 1400, 1450, 1500],
                      [995, 1200, 1250, 1300, 1500], [980, 1180, 1190, 1200, -1], [1210, 1180, 980, 1180, 1300]]},
    "markers": MARKERS,
    "countries": ["Poland", "USA", "Germany"],
    "persons": [[ANN, "Ann Alfa"], [CY, "Cy Char"], [BOB, "Bob Beta"], [DEE, "Dee\tDelta"], [FAY, "Fay Fox"],
                [EVE, "Eve \\tEcho"]],
    "comps": [ALPHA, BETA, GAMMA, DELTA, EPSILON, ZETA],
}

# The four everyone files in full. A segment is what one person improved for one country:
#   333 single   Germany: Dee 13.00 on 2010-03-07 and 9.95 on 2011-01-02, Bob 10.50 on 2010-07-01 and 9.80 on
#                2011-05-14, Eve 12.00 on 2010-07-01 and 9.80 on 2011-05-28; Poland: Ann 10.00 on 2010-03-07,
#                Fay 9.90 on 2010-07-01; USA: Cy 10.00 and Bob 11.00, both on 2010-03-07
# Countries come in the order of their ids; the segments of a country in the order of their first
# day, then of their first value, then of the WCA id. Days and values are written as differences:
# 14675 is 2010-03-07 itself, 301 the days from there to 2011-01-02, 116 the days from Dee's first
# day to Bob's, 317 those from Bob's first day to his second, 0 the days from Bob's first day to
# Eve's, and 305 = 13.00 - 9.95. "same": the segments 1 and 6 are Bob's.
EVERYONE = {
    "333/everyone.single.json": {
        "schema": 2, "event": "333", "kind": "single",
        "countries": ["Germany", "Poland", "USA"],
        "counts": [3, 2, 2],
        "n": [2, 2, 2, 1, 1, 1, 1],
        "d": [14675, 301, 116, 317, 0, 331, 14675, 116, 14675, 0],
        "v": [1300, 305, 1050, 70, 1200, 220, 1000, 990, 1000, 1100],
        "same": [[1, 6]],
    },
    # The same people without Fay: Dee 15.00 and 12.50, Bob 12.80 and 11.90, Eve 14.00 and 11.90; Ann 12.00;
    # Cy 12.50 and Bob 13.00.
    "333/everyone.average.json": {
        "schema": 2, "event": "333", "kind": "average",
        "countries": ["Germany", "Poland", "USA"],
        "counts": [3, 1, 2],
        "n": [2, 2, 2, 1, 1, 1],
        "d": [14675, 301, 116, 317, 0, 331, 14675, 14675, 0],
        "v": [1500, 250, 1280, 90, 1400, 210, 1200, 1250, 1300],
        "same": [[1, 5]],
    },
    "222/everyone.single.json": {
        "schema": 2, "event": "222", "kind": "single",
        "countries": ["Japan", "Poland"], "counts": [1, 1], "n": [1, 1],
        "d": [14675, 14675], "v": [300, 350], "same": [],
    },
    # Germany: Dee on 2011-05-14 (day 15108), Eve fourteen days later. Poland: Ann and Fay on the same day
    # with the same time - the WCA id decides, not that Fay's row comes first in the results table.
    "magic/everyone.single.json": {
        "schema": 2, "event": "magic", "kind": "single",
        "countries": ["Germany", "Poland"], "counts": [2, 2], "n": [1, 1, 1, 1],
        "d": [15108, 14, 15108, 0], "v": [170, 170, 150, 150], "same": [],
    },
}

# What the lookup has to answer: (event, kind, region, day) -> {value: (better, equal, everybody)}.
# The place of a value on that day is "better" + 1; "everybody" counts the people who have a result
# for the region by then.
PLACES = {
    ("333", "single", "world", "2010-03-06"): {1000: (0, 0, 0)},                    # nobody has a result yet
    ("333", "single", "world", "2010-03-07"): {999: (0, 0, 4), 1000: (0, 2, 4), 1001: (2, 0, 4), 1100: (2, 1, 4),
                                               1300: (3, 1, 4), 1301: (4, 0, 4)},
    # Fay 9.90, Ann and Cy 10.00, Bob 10.50 (no longer 11.00), Eve 12.00, Dee 13.00
    ("333", "single", "world", "2010-07-01"): {990: (0, 1, 6), 1050: (3, 1, 6), 1100: (4, 0, 6)},
    ("333", "single", "world", "2011-06-10"): {979: (0, 0, 6), 980: (0, 2, 6), 985: (2, 0, 6), 1000: (4, 2, 6),
                                               5000: (6, 0, 6)},
    ("333", "single", "europe", "2010-07-01"): {1050: (2, 1, 5), 1100: (3, 0, 5)},
    # Bob's American 11.00 stays his best for North America, whatever he does for Germany.
    ("333", "single", "north-america", "2011-06-10"): {1050: (1, 0, 2), 1100: (1, 1, 2), 1101: (2, 0, 2)},
    ("333", "single", "US", "2010-03-06"): {1000: (0, 0, 0)},
    ("333", "single", "US", "2010-03-07"): {1000: (0, 1, 2)},
    ("333", "single", "DE", "2010-03-07"): {1300: (0, 1, 1)},
    ("333", "single", "DE", "2011-05-27"): {990: (1, 0, 3), 995: (1, 1, 3)},       # Bob 9.80, Dee 9.95, Eve 12.00
    ("333", "single", "PL", "2010-06-30"): {990: (0, 0, 1)},
    ("333", "single", "PL", "2010-07-01"): {990: (0, 1, 2), 1000: (1, 1, 2)},
    ("333", "average", "world", "2011-06-10"): {1190: (0, 2, 5), 1250: (3, 2, 5), 1251: (5, 0, 5)},
    ("333", "average", "PL", "2011-06-10"): {1200: (0, 1, 1)},                      # Fay has no average
    ("333", "average", "north-america", "2011-06-10"): {1300: (1, 1, 2)},
    ("222", "single", "world", "2010-03-07"): {300: (0, 1, 2), 350: (1, 1, 2)},
    ("222", "single", "asia", "2011-06-10"): {300: (0, 1, 1), 301: (1, 0, 1)},
    ("magic", "single", "world", "2011-05-27"): {170: (2, 1, 3)},
    ("magic", "single", "world", "2011-05-28"): {150: (0, 2, 4), 170: (2, 2, 4)},
    ("magic", "single", "DE", "2011-05-14"): {170: (0, 1, 1)},
}

# (event, kind, region) -> {value: the first day of everybody who ever was better than that value}. A value
# that was the best on its day stopped being number one on the first of these days, stopped being
# in the top 3 on the third, and so on.
CROSSINGS = {
    ("333", "single", "world"): {
        980: [],                                                                    # nobody ever was better
        981: ["2011-05-14", "2011-05-28"],                                          # Bob, then Eve
        1000: ["2010-07-01", "2011-01-02", "2011-05-14", "2011-05-28"],             # Fay, Dee, Bob, Eve
        1001: ["2010-03-07", "2010-03-07", "2010-07-01", "2011-01-02", "2011-05-14", "2011-05-28"],
        # Bob was below 11.01 from his first day on, Dee only with her 9.95 and Eve only with her 9.80.
        1101: ["2010-03-07", "2010-03-07", "2010-03-07", "2010-07-01", "2011-01-02", "2011-05-28"],
        1301: ["2010-03-07", "2010-03-07", "2010-03-07", "2010-03-07", "2010-07-01", "2010-07-01"],
    },
    # In Europe Bob only exists from 2010-07-01 on, with his 10.50.
    ("333", "single", "europe"): {1101: ["2010-03-07", "2010-07-01", "2010-07-01", "2011-01-02", "2011-05-28"]},
    ("333", "single", "north-america"): {1000: [], 1100: ["2010-03-07"], 1101: ["2010-03-07", "2010-03-07"]},
    ("333", "single", "DE"): {1000: ["2011-01-02", "2011-05-14", "2011-05-28"],
                              1201: ["2010-07-01", "2010-07-01", "2011-01-02"]},
    ("333", "average", "world"): {1191: ["2011-05-14", "2011-05-28"],
                                  1250: ["2010-03-07", "2011-05-14", "2011-05-28"]},  # Ann, Bob, Eve - not Cy, not Dee
    ("222", "single", "world"): {350: ["2010-03-07"], 351: ["2010-03-07", "2010-03-07"]},
    ("magic", "single", "europe"): {170: ["2011-05-14", "2011-05-14"],
                                    171: ["2011-05-14", "2011-05-14", "2011-05-14", "2011-05-28"]},
}


class BuildCase(unittest.TestCase):
    """A temporary folder per test, and the usual way to call the script."""

    maxDiff = None

    def setUp(self) -> None:
        self.tmp = temporary_folder()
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
        cls.tmp = temporary_folder()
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
        # 333, 222 and magic for the world; 5 + 4 + 3 continents and countries for the singles, 5 for the averages.
        # The places are those of people who are listed where they belong today, which is where the WCA
        # ranks them: all but Bob's two in North America and the USA. Singles: 333 3 + 1 + 3 + 2 + 1 (Europe,
        # North America, DE, PL, US), 222 four times 1, magic 4 + 2 + 2; averages 3 + 1 + 3 + 1 + 1.
        self.assertIn("checked single rankings against ranks_single: 3 world, 12 continental and national (22 places) - OK",
                      self.output)
        self.assertIn("checked average rankings against ranks_average: 1 world, 5 continental and national (9 places) - OK",
                      self.output)
        # ... the same lists once more at the size of the deeper files. Only Europe's are longer than
        # their top 3: five people with a single of 333 (Dee and Ann come after the three) and four with
        # an average (Dee).
        self.assertIn("checked single rankings of the top 1000 against ranks_single: 3 world, 12 continental and "
                      "national (24 places) - OK", self.output)
        self.assertIn("checked average rankings of the top 1000 against ranks_average: 1 world, 5 continental and "
                      "national (10 places) - OK", self.output)
        # ... and every row of the two tables against the everyone files: 2 + 6 + 4 people with a single, 5 with an average.
        self.assertIn("Checking the 4 everyone files against the ranking files", self.output)
        self.assertIn("checked everybody's single bests against ranks_single: 12 people in 3 event(s) - OK", self.output)
        self.assertIn("checked everybody's average bests against ranks_average: 5 people in 1 event(s) - OK", self.output)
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
        for name in RANKING_FILES:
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
        for name in RANKING_FILES:
            persons = dict(read_json(self.out, *name.split("/"))["persons"])
            self.assertEqual(persons.get(BOB, "Bob Beta"), "Bob Beta", name)
            self.assertEqual(persons.get(CY, "Cy Char"), "Cy Char", name)
        self.assertEqual(dict(read_json(self.out, "333", "US.json")["persons"]), {CY: "Cy Char", BOB: "Bob Beta"})

    def test_escapes_in_names_are_decoded(self) -> None:
        names = {}
        comps = {}
        for name in RANKING_FILES:
            file = read_json(self.out, *name.split("/"))
            names.update(dict(file["persons"]))
            comps.update({comp[0]: comp[1] for comp in file["comps"]})
        self.assertEqual(names, NAMES)
        self.assertEqual(comps["GammaOpen2010"], "Gamma \\ Open\t2010")
        self.assertEqual(comps["AlphaOpen2010"], "Alpha Open 2010")

    def test_file_format(self) -> None:
        self.assertEqual(read_json(self.out, "333", "PL.json"), FILE_333_PL)
        self.assertEqual(read_json(self.out, "333", "DE.json"), FILE_333_DE)
        self.assertEqual(read_json(self.out, "333", "records.json"), FILE_333_RECORDS)
        # Ann and Fay entered the magic ranking on the same day with the same result: Ann comes first
        # (by WCA id), although Fay's row comes first in the results table. Eve's row, the first of
        # all in that table, is the last one here: it is the newest.
        magic = read_json(self.out, "magic", "world.json")
        self.assertEqual(magic["persons"], [[ANN, "Ann Alfa"], [FAY, "Fay Fox"], [DEE, "Dee\tDelta"], [EVE, "Eve \\tEcho"]])
        self.assertEqual(magic["single"], {"p": [0, 1, 2, 3], "v": [150, 150, 170, 170], "c": [0, 0, 0, 1],
                                           "k": [0, 0, 1, 1], "m": [3, 3, 2, 2]})
        self.assertEqual(magic["comps"], [EPSILON, ZETA])
        # The keys come in a fixed order; by the first three the script recognises a file as its own.
        with open(os.path.join(self.out, "333", "PL.json"), encoding="utf-8") as handle:
            self.assertTrue(handle.read().startswith('{"schema":2,"event":"333","region":"PL","single":{"p":[0,1],'))

    @staticmethod
    def rows_of(file: dict, kind: str) -> list:
        """The rows of one table of a data file as result lines (see S12 and the lines after it)."""
        table = file[kind]
        return [(file["persons"][table["p"][row]][0], table["v"][row], file["comps"][table["c"][row]][0],
                 file["countries"][table["k"][row]], file["markers"][table["m"][row]])
                + ((table["a"][row],) if "a" in table else ())
                for row in range(len(table["p"]))]

    def test_deeper_files(self) -> None:
        # Only the world and Europe have results that never were in a top 3: nobody else gets a deeper file.
        self.assertEqual([name for name in listing(self.out) if name.endswith(".deep.json")], DEEPER_FILES)
        self.assertEqual(read_json(self.out, "333", "world.deep.json"), FILE_333_WORLD_DEEP)
        europe = read_json(self.out, "333", "europe.deep.json")
        self.assertEqual(self.rows_of(europe, "single"), [S12, S14, S23, S21, S22, S31, S41, S51])
        self.assertEqual(self.rows_of(europe, "average"), [A12, A14, A21, A22, A31, A41, A51])
        for name in DEEPER_FILES:
            with self.subTest(file=name):
                deeper = read_json(self.out, *name.split("/"))
                standard = read_json(self.out, *name.replace(".deep.json", ".json").split("/"))
                self.assertEqual(list(deeper), list(standard))              # the same keys in the same order
                self.assertEqual([deeper[key] for key in ("schema", "event", "region", "markers")],
                                 [standard[key] for key in ("schema", "event", "region", "markers")])
                more = 0
                for kind in ("single", "average"):
                    short, long = self.rows_of(standard, kind), self.rows_of(deeper, kind)
                    self.assertEqual([row for row in long if row in short], short)      # every row, in the same order
                    more += len(long) - len(short)
                self.assertGreater(more, 0)                                 # or there would be no reason for the file
        # Europe's averages are the same seven rows in both files: a deeper file is complete all the same.
        self.assertEqual(self.rows_of(europe, "average"),
                         self.rows_of(read_json(self.out, "333", "europe.json"), "average"))

    def test_longer_rankings(self) -> None:
        checked = 0
        for (event, kind, region), days in LONG_RANKINGS.items():
            deep = f"{event}/{region}.deep.json" in DEEPER_FILES
            for iso, expected in days.items():
                # Every size from 1 to one more than there are people, and the largest: a list ends with
                # the last rank that is not beyond its size.
                for size in list(range(1, len(expected) + 2)) + [1000]:
                    with self.subTest(event=event, kind=kind, region=region, day=iso, top=size):
                        want = sorted(((rank,) + line for rank, line in expected if rank <= size), key=repr)
                        got = sorted(ranking_on(self.out, event, region, kind, iso, top=size, deep=deep), key=repr)
                        self.assertEqual(got, want)
                        if deep and size <= TOP:        # up to the standard size both files give the same list
                            standard = sorted(ranking_on(self.out, event, region, kind, iso, top=size), key=repr)
                            self.assertEqual(standard, want)
                        checked += 1
        # 70 + 39 lists for the singles of the world and of Europe, 43 + 28 for their averages, 41 for the rest
        self.assertEqual(checked, 221)
        # The standard file of the world does not know who was fourth on the first day; its deeper file does.
        self.assertEqual(ranking_on(self.out, "333", "world", "single", "2010-03-07", top=4),
                         [(1,) + S12, (1,) + S6, (3,) + S13])
        self.assertEqual(ranking_on(self.out, "333", "world", "single", "2010-03-07", top=4, deep=True),
                         [(1,) + S12, (1,) + S6, (3,) + S13, (4,) + S14])

    def test_everyone_files(self) -> None:
        # One file per event and kind that has results: 222 and magic have no averages.
        self.assertEqual([name for name in listing(self.out) if "/everyone." in name], EVERYONE_FILES)
        self.assertEqual(sorted(EVERYONE), EVERYONE_FILES)
        for name, expected in EVERYONE.items():
            with self.subTest(file=name):
                with open(os.path.join(self.out, *name.split("/")), encoding="utf-8") as handle:
                    text = handle.read()
                self.assertEqual(json.loads(text), expected)
                self.assertEqual(list(json.loads(text)), ["schema", "event", "kind", "countries", "counts", "n", "d",
                                                          "v", "same"])
                self.assertNotIn(" ", text)             # written without any padding
                # The files say what was achieved, not by whom: no WCA id and no name.
                for person, person_name in NAMES.items():
                    self.assertNotIn(person, text)
                    self.assertNotIn(person_name.split()[0], text)
        # The same once more through the plain reader of this test, which the tests below rely on.
        self.assertEqual(segments_of(self.out, "333", "single"), [
            (0, "Germany", [(day_of("2010-03-07"), 1300), (day_of("2011-01-02"), 995)]),       # Dee
            (1, "Germany", [(day_of("2010-07-01"), 1050), (day_of("2011-05-14"), 980)]),       # Bob for Germany
            (2, "Germany", [(day_of("2010-07-01"), 1200), (day_of("2011-05-28"), 980)]),       # Eve
            (3, "Poland", [(day_of("2010-03-07"), 1000)]),                                      # Ann
            (4, "Poland", [(day_of("2010-07-01"), 990)]),                                       # Fay
            (5, "USA", [(day_of("2010-03-07"), 1000)]),                                         # Cy
            (1, "USA", [(day_of("2010-03-07"), 1100)]),                                         # Bob for the USA
        ])
        self.assertEqual(segments_of(self.out, "magic", "single"), [
            (0, "Germany", [(day_of("2011-05-14"), 170)]), (1, "Germany", [(day_of("2011-05-28"), 170)]),
            (2, "Poland", [(day_of("2011-05-14"), 150)]), (3, "Poland", [(day_of("2011-05-14"), 150)])])

    def test_the_place_of_any_result(self) -> None:
        countries = read_json(self.out, "meta.json")["countries"]
        checked = 0
        for (event, kind, region, iso), values in PLACES.items():
            # Counted twice: by the reader of this test, and by the functions with which the build
            # checks its own files (the page has the same ones in js/core/lookup.js).
            data = build_data.prepare_everyone(read_json(self.out, event, f"everyone.{kind}.json"))
            members = build_data.members_of(data, countries, region)
            for value, expected in values.items():
                with self.subTest(event=event, kind=kind, region=region, day=iso, value=value):
                    self.assertEqual(place_in(self.out, event, kind, region, iso, value), expected)
                    self.assertEqual(build_data.place_of(data, members, day_of(iso), value), expected)
                    checked += 1
        self.assertEqual(checked, 41)

    def test_the_days_on_which_a_result_was_overtaken(self) -> None:
        countries = read_json(self.out, "meta.json")["countries"]
        checked = 0
        for (event, kind, region), values in CROSSINGS.items():
            data = build_data.prepare_everyone(read_json(self.out, event, f"everyone.{kind}.json"))
            members = build_data.members_of(data, countries, region)
            for value, expected in values.items():
                with self.subTest(event=event, kind=kind, region=region, value=value):
                    days = [day_of(iso) for iso in expected]
                    self.assertEqual(crossings_in(self.out, event, kind, region, value), days)
                    self.assertEqual(build_data.crossing_days(data, members, value), days)
                    checked += 1
        self.assertEqual(checked, 18)
        # A 10.00 was the best in the world until Fay's 9.90, and on the podium until Bob's 9.80:
        # its place on a day is one more than the number of these days that have come.
        days = crossings_in(self.out, "333", "single", "world", 1000)
        for iso, place in (("2010-03-07", 1), ("2010-06-30", 1), ("2010-07-01", 2), ("2011-01-02", 3),
                           ("2011-05-13", 3), ("2011-05-14", 4), ("2011-06-10", 5)):
            self.assertEqual(1 + sum(1 for day in days if day <= day_of(iso)), place, iso)
            self.assertEqual(1 + place_in(self.out, "333", "single", "world", iso, 1000)[0], place, iso)

    def test_meta(self) -> None:
        meta = read_json(self.out, "meta.json")
        stamp = meta.pop("generatedAt")
        datetime.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ")
        for event in meta["events"]:
            size = event.pop("bytes")
            on_disk = sum(os.path.getsize(os.path.join(self.out, name)) for name in FILES
                          if name.startswith(event["id"] + "/"))
            self.assertEqual(size, on_disk)             # everything in the folder of the event
            for kind, entry in event["everyone"].items():
                self.assertEqual(entry.pop("bytes"),
                                 os.path.getsize(os.path.join(self.out, event["id"], f"everyone.{kind}.json")))
        # The competition files and their index, together.
        self.assertEqual(meta["competitions"].pop("bytes"),
                         sum(os.path.getsize(os.path.join(self.out, name)) for name in COMPETITION_FILES))
        self.assertEqual(meta, META)
        self.assertEqual(list(meta)[-1], "competitions")       # the key the competition files added comes last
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

    def test_fixtures_of_longer_rankings(self) -> None:
        fixtures = read_json(self.fixtures)
        self.assertEqual(list(fixtures), ["topN", "maxTopN", "seed", "rankings", "records", "deepRankings", "places",
                                          "crossings", "sheets"])
        self.assertEqual(fixtures["maxTopN"], 1000)
        samples = fixtures["deepRankings"]
        self.assertEqual(len(samples), 24)              # a fifth of the 120
        # The first one is the longest list there is: the world, at the full size, on the export day.
        self.assertEqual({key: samples[0][key] for key in ("event", "region", "date", "top")},
                         {"event": "333", "region": "world", "date": "2011-06-10", "top": 1000})
        sizes = [sample["top"] for sample in samples]
        self.assertTrue(all(TOP < size <= 1000 for size in sizes), sizes)
        self.assertGreater(sizes.count(1000), 4)        # the full size often,
        self.assertIn(TOP + 1, sizes)                   # the smallest size the standard files cannot serve,
        self.assertGreater(len(set(sizes)), 6)          # and sizes in between
        regions = {(sample["event"], sample["region"]) for sample in samples}
        self.assertLessEqual({("333", "world"), ("333", "europe")}, regions)
        self.assertTrue(any(f"{event}/{region}.deep.json" not in DEEPER_FILES for event, region in regions))
        by_hand = 0
        for sample in samples:
            with self.subTest(sample={key: sample[key] for key in ("event", "type", "region", "date", "top")}):
                self.assertEqual(sample["day"], day_of(sample["date"]))
                single = sample["type"] == "single"
                for row in sample["rows"]:
                    self.assertEqual(len(row), 7)
                    self.assertEqual(row[6], None if single else SOLVES[self.result_id(sample, row)])
                # The same ranking, read with the code of this test: from the deeper file of the region
                # if it has one, from its standard file otherwise.
                deep = f'{sample["event"]}/{sample["region"]}.deep.json' in DEEPER_FILES
                mine = ranking_on(self.out, sample["event"], sample["region"], sample["type"], sample["date"],
                                  top=sample["top"], deep=deep)
                mine = [list(row) + [None] if single else list(row) for row in mine]
                self.assertEqual(sorted(mine, key=repr), sorted(sample["rows"], key=repr))
                expected = LONG_RANKINGS.get((sample["event"], sample["type"], sample["region"]), {}).get(sample["date"])
                if expected is not None:
                    want = [list((rank,) + line) + ([None] if single else []) for rank, line in expected
                            if rank <= sample["top"]]
                    self.assertEqual(sorted(sample["rows"], key=repr), sorted(want, key=repr))
                    by_hand += 1
        self.assertGreater(by_hand, 8)                  # the hand-written lists had their say as well

    def test_fixtures_of_places(self) -> None:
        places = read_json(self.fixtures)["places"]
        self.assertEqual(len(places), 60 * 7)           # half of the 120 combinations, seven values each
        by_hand = 0
        for sample in places:
            with self.subTest(sample=sample):
                self.assertEqual(list(sample), ["event", "type", "region", "day", "date", "value", "better", "equal",
                                                "total"])
                self.assertEqual(sample["day"], day_of(sample["date"]))
                counted = place_in(self.out, sample["event"], sample["type"], sample["region"], sample["date"],
                                   sample["value"])
                self.assertEqual((sample["better"], sample["equal"], sample["total"]), counted)
                expected = PLACES.get((sample["event"], sample["type"], sample["region"], sample["date"]), {})
                if sample["value"] in expected:
                    self.assertEqual(counted, expected[sample["value"]])
                    by_hand += 1
        self.assertGreater(by_hand, 10)
        # The seven values of a combination: one better than everything the region has ever seen, one
        # worse than all of it, and five around the bests people held on that day.
        for start in range(0, len(places), 7):
            group = places[start:start + 7]
            self.assertEqual(len({(sample["event"], sample["type"], sample["region"], sample["day"]) for sample in group}), 1)
            self.assertEqual((group[0]["better"], group[0]["equal"]), (0, 0), group[0])
            self.assertEqual((group[1]["better"], group[1]["equal"]), (group[1]["total"], 0), group[1])
            self.assertEqual([sample["value"] - group[3]["value"] for sample in group[2:5]], [-1, 0, 1])
        # The mix: shared places, days before anybody had a result, the world on the first day of an
        # event and on the export day, continents and countries down to one with a single person.
        self.assertTrue(any(sample["equal"] > 1 for sample in places))
        self.assertTrue(any(sample["total"] == 0 for sample in places))
        first_days = {"333": "2010-03-07", "222": "2010-03-07", "magic": "2011-05-14"}
        self.assertTrue(any(sample["region"] == "world" and sample["date"] == first_days[sample["event"]]
                            for sample in places))
        self.assertTrue(any(sample["region"] == "world" and sample["date"] == "2011-06-10" for sample in places))
        self.assertLessEqual({"world", "europe", "north-america", "DE", "PL", "US", "JP"},
                             {sample["region"] for sample in places})

    def test_fixtures_of_crossing_days(self) -> None:
        crossings = read_json(self.fixtures)["crossings"]
        self.assertEqual(len(crossings), 20 * 6)        # a sixth of the 120 combinations, six values each
        by_hand = 0
        for sample in crossings:
            with self.subTest(sample=sample):
                self.assertEqual(list(sample), ["event", "type", "region", "value", "count", "days"])
                days = crossings_in(self.out, sample["event"], sample["type"], sample["region"], sample["value"])
                self.assertEqual(sample["days"], days)
                self.assertEqual(sample["count"], len(days))
                expected = CROSSINGS.get((sample["event"], sample["type"], sample["region"]), {})
                if sample["value"] in expected:
                    self.assertEqual(days, [day_of(iso) for iso in expected[sample["value"]]])
                    by_hand += 1
        self.assertGreater(by_hand, 5)
        # The six values of a region: the best result it has ever seen (nobody was better), one worse
        # than all of them (everybody was better at some time), and four in between.
        for start in range(0, len(crossings), 6):
            group = crossings[start:start + 6]
            self.assertEqual(len({(sample["event"], sample["type"], sample["region"]) for sample in group}), 1)
            everybody = place_in(self.out, group[0]["event"], group[0]["type"], group[0]["region"], "2011-06-10", 10 ** 9)[2]
            self.assertEqual(group[0]["count"], 0, group[0])
            self.assertEqual(group[1]["count"], everybody, group[1])
            self.assertEqual([sample["value"] - group[3]["value"] for sample in group[2:5]], [-1, 0, 1])
        self.assertLessEqual({"world", "europe", "DE"}, {sample["region"] for sample in crossings})
        self.assertTrue(any(sample["count"] == 6 for sample in crossings))      # all six people of the story

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_accepts_the_fixtures(self) -> None:
        done = subprocess.run([NODE, CHECK_ENGINE, self.fixtures, self.out], capture_output=True, text=True,
                              encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        # The 18 standard and record files of this build and its 2 deeper files.
        self.assertIn("20 data files are well-formed", done.stdout)
        self.assertIn("420 of 420 reference places and 120 of 120 lists", done.stdout)
        self.assertIn("120 reference rankings (self-test seed 7)", done.stdout)
        self.assertIn("all reproduced", done.stdout)

    def test_the_competitor_profiles(self) -> None:
        """The same build with the files of the profiles: everybody is in them, and the browser code reads them."""
        out, fixtures = os.path.join(self.tmp, "with-persons"), os.path.join(self.tmp, "with-persons.json")
        code, output = run_build("--zip", self.zip, "--out", out, "--cache", os.path.join(self.tmp, "cache"), "--top", TOP,
                                 "--selftest", 120, "--seed", 7, "--fixtures", fixtures, WITH_PERSONS)
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        meta, plain = read_json(out, "meta.json"), read_json(self.out, "meta.json")
        persons = meta["persons"]
        self.assertEqual(persons["count"], plain["totals"]["persons"])
        listed = read_json(out, "manifest.json")["files"]
        rounds = sorted(name for name in listed if name.endswith(".history.json"))
        solved = sorted(name for name in listed if name.endswith(".solves.bin"))
        names = sorted(name for name in listed
                       if name.startswith("persons/") and name != "persons/ids.json" and name not in rounds + solved)
        self.assertEqual(len(names), persons["files"] + persons["lists"])
        # Who the parts of the everyone files belong to: the list of everybody and one file per everyone file.
        identities = ["persons/ids.json"] + sorted(name for name in listed if "/owners." in name)
        self.assertEqual(len(identities), persons["identities"])
        self.assertEqual(len(identities) - 1, sum("/everyone." in name for name in listed))
        self.assertEqual(len(read_json(out, "persons/ids.json")["ids"]), 10 * persons["count"])
        # The fastest results of every event, one by one: a file per event and kind that has results.
        fast = sorted(name for name in listed if "/fast." in name)
        self.assertEqual(len(fast), persons["fast"])
        self.assertGreater(len(fast), 0)
        solves = read_json(out, "333/fast.single.json")
        self.assertEqual(solves["limit"], 0)                # a small build holds every result
        self.assertEqual(len(solves["p"]), len(solves["v"]))
        self.assertGreater(len(solves["v"]), len(read_json(out, "333/fast.average.json")["v"]))      # solves, not rounds
        self.assertEqual(sum(os.path.getsize(os.path.join(out, name)) for name in names + identities + fast), persons["bytes"])
        people = [row for name in names if "/find-" not in name for row in read_json(out, name)["rows"]]
        self.assertEqual(len(people), persons["count"])
        for wca_id, name, countries, competitions, bests in people:
            self.assertTrue(countries and competitions and bests, wca_id)
            self.assertTrue(all(len(lists) == 2 and len(lists[0]) % 2 == 0 and len(lists[1]) % 2 == 0 for lists in bests.values()))
        samples = read_json(fixtures)["profiles"]
        self.assertGreater(len(samples), 3)
        self.assertTrue(any(sample["bests"] for sample in samples))
        # What everybody did round by round: a file next to every file of profiles, with the same people.
        import person_history
        history, index = meta["history"], read_json(out, "competitions/index.json")
        self.assertEqual([name.replace(".history", "") for name in rounds], [name for name in names if "/find-" not in name])
        self.assertEqual(len(rounds), history["files"])
        self.assertEqual(sum(os.path.getsize(os.path.join(out, name)) for name in rounds), history["bytes"])
        self.assertEqual(history["events"], [event["id"] for event in meta["events"]])
        self.assertEqual([round_type[0] for round_type in history["rounds"]],
                         [row[0] for row in sorted(ROUND_TYPES[1:], key=lambda row: row[3])])
        self.assertEqual([round_type for round_type in history["rounds"] if round_type[2]], [["c", "Final", 1], ["f", "Final", 1]])
        found = {}
        for name in rounds:
            data = read_json(out, name)
            self.assertEqual(data["competitions"], len(index["ids"]))
            self.assertEqual(data["ids"], [row[0] for row in read_json(out, name.replace(".history", ""))["rows"]])
            for wca_id, text in zip(data["ids"], data["rows"]):
                numbers, at, position, mine = person_history.unpack(text), 0, 0, []
                while at < len(numbers):
                    position, count, at = position + numbers[at], numbers[at + 1], at + 2
                    for _round in range(count):
                        what, place, best, average = numbers[at:at + 4]
                        tags = numbers[at + 4:at + 6] if what & 1 else [0, 0]
                        at += 6 if what & 1 else 4
                        mine.append([index["ids"][position], history["events"][what >> 5], history["rounds"][what >> 1 & 15][0],
                                     place, best - 2, average - 2, history["markers"][tags[0]], history["markers"][tags[1]]])
                found[wca_id] = mine
        # The same straight from the table: every round of everybody, Fay's average that was a DNF too. Cy's only
        # round at Eta Open was a DNF, and the competition is his all the same: in the list of his rounds, on his
        # profile and in the lists his name is looked up in.
        rows = [dict(zip(RESULTS[0], row)) for row in RESULTS[1:]]
        expected = {}
        for row in rows:
            expected.setdefault(row["person_id"], []).append(
                [row["competition_id"], row["event_id"], row["round_type_id"], row["pos"], row["best"], row["average"]]
                + [marker.replace("NULL", "") for marker in (row["regional_single_record"], row["regional_average_record"])])
        self.assertEqual({wca_id: sorted(mine) for wca_id, mine in found.items()},
                         {wca_id: sorted(mine) for wca_id, mine in expected.items()})
        self.assertEqual(found[CY], [["BetaCup2010", "333", "0", 2, 1000, 1250, "NAR", "NAR"],
                                     ["EtaOpen2011", "333", "1", 1, -1, -1, "", ""]])
        self.assertEqual([competitions for wca_id, _name, _countries, competitions, _bests in people if wca_id == CY],
                         [[day_of("2010-03-07"), day_of("2011-06-01") - day_of("2010-03-07")]])
        self.assertIn([CY, "Cy Char", "USA", 2], read_json(out, "persons/find-cy.json")["rows"])
        self.assertIn(["GammaOpen2010", "333", "1", 1, 990, -1, "WR", ""], found[FAY])
        # In the order of the list of competitions, of the site's events and of the rounds as they were held:
        # Ann's first round at Alpha Open ("d", rank 20) stands before her second one ("2", rank 50).
        self.assertEqual([mine[:3] for mine in found[ANN] if mine[0] == "AlphaOpen2010"],
                         [["AlphaOpen2010", "333", "d"], ["AlphaOpen2010", "333", "2"], ["AlphaOpen2010", "222", "1"]])
        self.assertEqual(history["people"], len(found))
        self.assertEqual(history["results"], sum(len(mine) for mine in found.values()))
        self.assertEqual((history["people"], history["results"]), (7, 21))          # everybody, and every row of the table
        # The solves of those rounds: a file next to every file of rounds, with a row for every round in the order of
        # the texts. It is written like a file of the statistics, and nothing stands between its parts or after them.
        self.assertEqual([name.replace(".solves.bin", ".history.json") for name in solved], rounds)
        self.assertEqual(history["solves"], {"files": len(solved), "bytes": sum(os.path.getsize(os.path.join(out, name))
                                                                                for name in solved)})
        result_of = {(row["person_id"], row["competition_id"], row["event_id"], row["round_type_id"]): row["id"] for row in rows}
        for name in solved:
            key = name[len("persons/"):-len(".solves.bin")]
            beside = read_json(out, f"persons/{key}.history.json")
            total = sum(len(found[wca_id]) for wca_id in beside["ids"])
            with open(os.path.join(out, name), "rb") as handle:
                data = handle.read()
            head = json.loads(data[:data.index(b"\n")])
            self.assertEqual(list(head), ["schema", "stats", "columns"])
            self.assertEqual((head["schema"], head["stats"]), (beside["schema"], f"{key}.solves"))
            self.assertEqual([[column[part] for part in ("name", "type", "code", "count")] for column in head["columns"]],
                             [["from", "i32", "delta", len(beside["ids"]) + 1], ["attempts", "i32", "planes", 5 * total],
                              ["apart", "u8", "plain", total], ["more", "json", "plain", 0]])
            self.assertEqual(len(data), data.index(b"\n") + 1 + sum(column["bytes"] for column in head["columns"]))
            columns = solves_of(out, key)
            self.assertEqual(columns["from"], [sum(len(found[wca_id]) for wca_id in beside["ids"][:number])
                                               for number in range(len(beside["ids"]) + 1)])
            self.assertEqual((columns["apart"], columns["more"]), ([0] * total, []))    # no head-to-head final in the story
            # Every round unfolds to the attempts the table has for it: all five, or the two of a round of two.
            for wca_id, first in zip(beside["ids"], columns["from"]):
                for mine, coded in zip(found[wca_id], columns["attempts"][first:]):
                    self.assertEqual([attempt_of(code, mine[4]) for code in coded],
                                     (SOLVES[result_of[(wca_id, *mine[:3])]] + [0] * 5)[:5], (wca_id, mine))
        # Ann's first round at Alpha Open: 10.00 and four solves that were 1, 2, 3 and 4 seconds slower. Fay's 9.90 came
        # with two DNFs, Cy has a round of five of them, and Gus's round had two attempts.
        self.assertEqual(solves_of(out, ANN[:6])["attempts"][0], [3, 203, 403, 603, 803])
        self.assertEqual(solves_of(out, FAY[:6])["attempts"][0], [3, 1, 1, 223, 423])
        self.assertEqual(solves_of(out, CY[:6])["attempts"], [[603, 503, 3, 403, 703], [1, 1, 1, 1, 1]])
        self.assertEqual(solves_of(out, GUS[:6])["attempts"], [[3, 43, 0, 0, 0]])
        # The reference lists of the self-test: fewer people than a sample asks for, and every round with what tells
        # the solves apart from the table - that it was no head-to-head final, and all the attempts of its row.
        reference = {sample["id"]: sample["rounds"] for sample in read_json(fixtures)["histories"]}
        self.assertEqual(sorted(reference), sorted(found))
        self.assertEqual({wca_id: sorted(mine) for wca_id, mine in reference.items()},
                         {wca_id: sorted(mine + [0, SOLVES[result_of[(wca_id, *mine[:3])]]] for mine in found[wca_id])
                          for wca_id in found})
        self.assertIn(["AlphaOpen2010", "333", "d", 1, 1000, 1200, "NR", "NR", 0, [1000, 1100, 1200, 1300, 1400]], reference[ANN])
        self.assertIn(["BetaCup2010", "222", "1", 1, 300, 0, "AsR", "", 0, [300, 320]], reference[GUS])
        for numbers in ([0], [31], [32], [1023, 1024], [2, 0, 1, 32767, 32768, 2 ** 31 - 1]):
            self.assertEqual(person_history.unpack("".join(map(person_history.pack, numbers))), numbers)
        self.assertEqual([person_history.pack(number) for number in (0, 31, 32, 1023, 1024)], ["A", "f", "gB", "_f", "ggB"])
        # The lists a name is looked up in: every person stands in the list of each word of their name.
        import person_profiles
        for wca_id, name, *_rest in people:
            for key in {person_profiles.word_key(word) for word in person_profiles.name_words(name)}:
                self.assertIn(wca_id, [row[0] for row in read_json(out, f"persons/find-{key}.json")["rows"]])
        self.assertEqual(person_profiles.name_words("\u0141ukasz \u017be\u0105b (\u5362\u5361)"), ["lukasz", "zeab"])
        self.assertEqual(person_profiles.name_words("Nguy\u1ec5n \u0110\u1ee9c \u00c1nh"), ["nguyen", "duc", "anh"])
        self.assertEqual(person_profiles.word_key("j"), "j_")
        if NODE:
            done = subprocess.run([NODE, CHECK_ENGINE, fixtures, out], capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertIn(f"{persons['count']} competitor profiles are well-formed", done.stdout)
            self.assertIn(f"{len(samples)} of {len(samples)} reference profiles reproduced", done.stdout)
            self.assertIn(f"{history['results']} rounds of {len(found)} competitors are at the competitions that their "
                          f"profiles count; {len(found)} of {len(found)} reference lists of rounds reproduced with "
                          f"js/core/history.js; the solves of {history['results']} rounds read from {len(solved)} files",
                          done.stdout)
            # This build has no files of the statistics, so there is nothing to compare the solves with.
            self.assertNotIn("lines of attempts", done.stdout)
        # ... and the next build without them takes the files away again.
        code, output = run_build("--zip", self.zip, "--out", out, "--cache", os.path.join(self.tmp, "cache"), "--top", TOP)
        self.assertEqual(code, 0, output)
        self.assertFalse(os.path.exists(os.path.join(out, "persons")))
        self.assertNotIn("persons", read_json(out, "meta.json"))
        self.assertNotIn("history", read_json(out, "meta.json"))

    def test_a_round_that_the_export_has_twice_is_listed_twice(self) -> None:
        """The export now and then has a round under the id of another one: both rows are kept, as it has them."""
        import person_history
        tables = standard_tables()
        tables["results"].append([15, 2, 1010, 1210, "AlphaOpen2010", "d", "333", "Ann Alfa", ANN, "a", "NULL", "NULL", "Poland"])
        tables["result_attempts"] += [[value, number + 1, 15] for number, value in enumerate([1010, 1200, 1210, 1220, 1500])]
        out = os.path.join(self.tmp, "doubled")
        code, output = run_build("--zip", write_export(os.path.join(self.tmp, "doubled.zip"), tables), "--out", out,
                                 "--cache", os.path.join(self.tmp, "cache-doubled"), "--top", TOP, WITH_PERSONS)
        self.assertEqual(code, 0, output)
        self.assertIn(f"NOTE: 1 time(s) somebody has the same round of an event twice at a competition, e.g. {ANN} at "
                      "AlphaOpen2010 (333, round type d)", output)
        meta = read_json(out, "meta.json")
        data = read_json(out, f"persons/{ANN[:6]}.history.json")
        numbers = person_history.unpack(data["rows"][data["ids"].index(ANN)])
        # Alpha Open is the first competition of the list: its position, the number of rounds, then the rounds.
        self.assertEqual(numbers[:2], [0, 4])
        # 3x3x3 is the first event of the site, so a round is written as twice its round type, plus 1 with a record.
        first, record = meta["history"]["rounds"].index(["d", "First round", 0]), meta["history"]["markers"].index("NR")
        self.assertEqual(numbers[2:8], [first * 2 + 1, 1, 1000 + 2, 1200 + 2, record, record])
        self.assertEqual(numbers[8:12], [first * 2, 2, 1010 + 2, 1210 + 2])
        # Their solves stand in the same order, the row that the export has first before the other: 10.00 with
        # 11.00 to 14.00, then 10.10 with 12.00, 12.10, 12.20 and 15.00. Ann has seven rounds with the doubled one.
        solves = solves_of(out, ANN[:6])
        self.assertEqual(solves["from"], [0, 7])
        self.assertEqual(solves["attempts"][:2], [[3, 203, 403, 603, 803], [3, 383, 403, 423, 983]])

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_compares_the_attempts_of_the_statistics_and_of_the_rounds(self) -> None:
        """The attempts are in the data twice: by event among the rows of the statistics, and by person next to
        everybody's rounds. The browser code has to make the same lines of attempts of both."""
        hal = "2011HOTE01"
        tables = standard_tables()
        # Ann's first round at Alpha Open a second time: the first row of the table, and the second place of the round.
        # The list of her rounds has the two rows as the export does and the statistics have them by place, so her
        # line of 3x3x3 begins with 10.10 in the one and with 10.00 in the other. Whoever has a round twice is left out.
        tables["results"].insert(1, [15, 2, 1010, 1210, "AlphaOpen2010", "d", "333", "Ann Alfa", ANN, "a", "NULL", "NULL", "Poland"])
        tables["result_attempts"] += [[value, number + 1, 15] for number, value in enumerate([1010, 1200, 1210, 1220, 1500])]
        # Hal has two DNFs at Eta Open and nothing else: a row of the statistics, and no profile to compare it with.
        tables["persons"].append(["Hal Hotel", "m", hal, 1, "USA"])
        tables["results"].append([62, 2, -1, -1, "EtaOpen2011", "1", "333", "Hal Hotel", hal, "a", "NULL", "NULL", "USA"])
        tables["result_attempts"] += [[-1, 1, 62], [-1, 2, 62], [-2, 3, 62]]
        out, fixtures = os.path.join(self.tmp, "twice"), os.path.join(self.tmp, "twice.json")
        code, output = run_build("--zip", write_export(os.path.join(self.tmp, "twice.zip"), tables), "--out", out,
                                 "--cache", os.path.join(self.tmp, "cache-twice"), "--top", TOP, "--selftest", 60, "--seed", 7,
                                 "--fixtures", fixtures, WITH_PERSONS, WITH_STATS)
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(out, "stats", "index.json")["people"], 8)
        self.assertEqual(read_json(out, "meta.json")["persons"]["count"], 7)
        check = [NODE, CHECK_ENGINE, fixtures, out]
        done = subprocess.run(check, capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        # The other six: 3x3x3 for everybody but Gus, 2x2x2 for him, and Magic for Dee, Eve and Fay.
        self.assertIn("9 lines of attempts of 6 competitors are the same in the files of the statistics and in the files of "
                      "their rounds; 1 left out for a round that the export has twice\n", done.stdout)
        # One attempt of the statistics changed, where nothing else looks at it: Bob's 12.50 at Alpha Open, the second
        # attempt of the third row of 3x3x3 (after Ann's two). It is written as 3 plus twice its distance from his
        # best single of 11.00, and 2 more make it 12.51.
        path = os.path.join(out, "stats", "333.attempts.bin")
        with open(path, "rb") as handle:
            columns = stat_columns.decode(handle.read())
        name = columns.pop("stats")
        self.assertEqual([columns[f"a{slot}"][2] for slot in range(1, 6)], [3, 303, 403, 503, 1003])
        columns["a2"][2] += 2
        with open(path, "wb") as handle:
            handle.write(stat_columns.encode(name, build_data.SCHEMA_VERSION,
                                             [(column, "i32", "planes", values) for column, values in columns.items()]))
        done = subprocess.run(check, capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 1, done.stdout + done.stderr)
        self.assertEqual(done.stderr.count("MISMATCH"), 1, done.stderr)
        self.assertIn(f"MISMATCH the attempts of {BOB} are not the same in the files of the statistics and in the files of "
                      "their rounds\n  333: 15 attempts from the files of their rounds and 15 from the statistics; attempt 2 "
                      "is 1250 and 1251\n", done.stderr)

    def test_a_competition_without_a_successful_result_counts(self) -> None:
        """A competition is somebody's with any row there. One with nothing but DNFs before the first result is the
        first competition: on the profile, in the list of the rounds and among their solves."""
        tables = standard_tables()
        # Fay at Alpha Open, months before her 9.90 at Gamma Open: two DNFs and a third attempt she did not start.
        # The row is the first of the table, so it is read before anything says that she will have a profile.
        tables["results"].insert(1, [16, 4, -1, -1, "AlphaOpen2010", "d", "333", "Fay Fox", FAY, "a", "NULL", "NULL", "Poland"])
        tables["result_attempts"] += [[-1, 1, 16], [-1, 2, 16], [-2, 3, 16]]
        out, fixtures = os.path.join(self.tmp, "early"), os.path.join(self.tmp, "early.json")
        code, output = run_build("--zip", write_export(os.path.join(self.tmp, "early.zip"), tables), "--out", out,
                                 "--cache", os.path.join(self.tmp, "cache-early"), "--top", TOP, "--selftest", 60, "--seed", 7,
                                 "--fixtures", fixtures, WITH_PERSONS)
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        alpha, gamma, epsilon = day_of("2010-03-07"), day_of("2010-07-01"), day_of("2011-05-14")
        # The profile: three competitions, Alpha Open the first. Her bests begin at Gamma Open, as they did without it.
        self.assertEqual(read_json(out, f"persons/{FAY[:6]}.json")["rows"], [
            [FAY, "Fay Fox", ["Poland"], [alpha, gamma - alpha, epsilon - gamma],
             {"333": [[gamma, 990], []], "magic": [[epsilon, 150], []]}]])
        self.assertIn([FAY, "Fay Fox", "Poland", 3], read_json(out, "persons/find-fa.json")["rows"])
        # Her rounds: the competitions 0, 2 and 5 of the list with one round each, and a result is written with 2 added.
        history = read_json(out, "meta.json")["history"]
        kinds, record = [kind[0] for kind in history["rounds"]], history["markers"].index("WR")
        self.assertEqual((history["people"], history["results"]), (7, 22))
        self.assertEqual(person_history.unpack(read_json(out, f"persons/{FAY[:6]}.history.json")["rows"][0]), [
            0, 1, kinds.index("d") * 2, 4, 1, 1,                                        # place 4 with a DNF and no average
            2, 1, kinds.index("1") * 2 + 1, 1, 992, 1, record, 0,                       # 9.90, a world record
            3, 1, 2 * 32 + kinds.index("f") * 2 + 1, 1, 152, 2, record, 0])             # magic, the third event of the site
        # ... and their solves: DNF, DNF, DNS and nothing more; 9.90 with two DNFs, 11.00 and 12.00; a DNF and 1.50.
        self.assertEqual(solves_of(out, FAY[:6]), {"from": [0, 3], "apart": [0, 0, 0], "more": [],
                                                   "attempts": [[1, 1, 2, 0, 0], [3, 1, 1, 223, 423], [1, 3, 0, 0, 0]]})
        # The self-test looks at her on two days more than at the others: the day before Alpha Open ended, when she
        # had not competed, and the day before her first result, with a competition and no best.
        samples = [sample for sample in read_json(fixtures)["profiles"] if sample["id"] == FAY]
        self.assertEqual(samples[:2], [{"id": FAY, "day": alpha - 1, "country": "Poland", "competitions": 0, "bests": {}},
                                       {"id": FAY, "day": gamma - 1, "country": "Poland", "competitions": 1, "bests": {}}])
        self.assertEqual(samples[-1], {"id": FAY, "day": day_of("2011-06-10"), "country": "Poland", "competitions": 3,
                                       "bests": {"333": [990, gamma, 0, 0], "magic": [150, epsilon, 0, 0]}})
        self.assertEqual([len([sample for sample in read_json(fixtures)["profiles"] if sample["id"] == wca_id]) <= 3
                          for wca_id in (ANN, BOB, CY, DEE, EVE, GUS)], [True] * 6)
        if NODE:
            done = subprocess.run([NODE, CHECK_ENGINE, fixtures, out], capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            count = len(read_json(fixtures)["profiles"])
            self.assertIn(f"{count} of {count} reference profiles reproduced with js/core/person.js", done.stdout)
            self.assertIn("22 rounds of 7 competitors are at the competitions that their profiles count; 7 of 7 reference lists "
                          "of rounds reproduced with js/core/history.js; the solves of 22 rounds read from 7 files", done.stdout)

    def test_the_solves_are_made_with_and_without_the_statistics(self) -> None:
        """The attempts table is read once, for the solves of everybody's rounds and for the statistics, whichever
        of the two a build has: the files of the solves are the same, byte for byte."""
        solves = {}
        for name, options, files in (("the rounds alone", (WITH_PERSONS,), 7), ("both", (WITH_PERSONS, WITH_STATS), 7),
                                     ("the statistics alone", (WITH_STATS,), 0), ("neither", (), 0)):
            with self.subTest(build_with=name):
                out = os.path.join(self.tmp, "solves-" + name.replace(" ", "-"))
                with mock.patch.object(stat_columns, "Attempts", wraps=stat_columns.Attempts) as read:
                    code, output = run_build("--zip", self.zip, "--out", out, "--cache", os.path.join(self.tmp, "cache"),
                                             "--top", TOP, *options)
                self.assertEqual(code, 0, output)
                self.assertEqual(read.call_count, 1 if options else 0)
                self.assertEqual(output.count("Reading the attempts of every row of the results table"), 1 if options else 0)
                self.assertEqual("Putting together the solves of everybody's rounds" in output, WITH_PERSONS in options)
                meta = read_json(out, "meta.json")
                self.assertEqual("stats" in meta, WITH_STATS in options)
                solves[name] = {path: content for path, content in snapshot(out).items() if path.endswith(".solves.bin")}
                self.assertEqual(len(solves[name]), files)
                self.assertEqual(meta.get("history", {}).get("solves", {}).get("files", 0), files)
        self.assertEqual(solves["the rounds alone"], solves["both"])

    def test_profiles_without_competition_files_have_no_rounds(self) -> None:
        """What everybody did round by round names a competition by its place in the list of competitions: no list, no rounds."""
        out, whole = os.path.join(self.tmp, "persons-only"), os.path.join(self.tmp, "persons-whole")
        code, output = run_build("--zip", self.zip, "--out", out, "--cache", os.path.join(self.tmp, "cache"), "--top", TOP,
                                 "--no-competitions", WITH_PERSONS)
        self.assertEqual(code, 0, output)
        meta = read_json(out, "meta.json")
        self.assertIn("persons", meta)
        self.assertNotIn("history", meta)
        files = read_json(out, "manifest.json")["files"]
        self.assertFalse([name for name in files if name.endswith((".history.json", ".solves.bin"))])
        # The profiles themselves are those of a build with competition files, byte for byte: which competitions
        # are somebody's - Cy's Eta Open with nothing but a DNF among them - does not take those files.
        code, output = run_build("--zip", self.zip, "--out", whole, "--cache", os.path.join(self.tmp, "cache"), "--top", TOP,
                                 WITH_PERSONS)
        self.assertEqual(code, 0, output)
        profiles = [name for name in files if name.startswith("persons/")]
        self.assertIn(f"persons/{CY[:6]}.json", profiles)
        self.assertEqual({name: content for name, content in snapshot(out).items() if name in profiles},
                         {name: content for name, content in snapshot(whole).items() if name in profiles})
        self.assertEqual(read_json(out, f"persons/{CY[:6]}.json")["rows"][0][3],
                         [day_of("2010-03-07"), day_of("2011-06-01") - day_of("2010-03-07")])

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


class Options(BuildCase):
    """The story built with --deep and --no-everyone: other long lists, or none of the further files."""

    def build_with_samples(self, export: str, *args) -> tuple[str, dict, dict]:
        """Build with a self-test; returns (the log, the data folder as snapshot() gives it, the fixtures)."""
        fixtures = os.path.join(self.tmp, "fixtures.json")
        code, output = self.build(export, "--selftest", 40, "--seed", 7, "--fixtures", fixtures, *args)
        self.assertEqual(code, 0, output)
        self.assertNotIn("WARNING", output)
        self.assert_no_temporary_files()
        return output, snapshot(self.out), read_json(fixtures)

    def test_without_deeper_files(self) -> None:
        export = self.export()
        _output, default, default_fixtures = self.build_with_samples(export)
        self.assertEqual(sorted(default), FILES)
        output, files, fixtures = self.build_with_samples(export, "--deep", 0)
        # The two deeper files of the build before are outdated now, and nothing speaks of such files any more.
        self.assertIn("removed 2 outdated file(s)", output)
        self.assertNotIn("deeper", output)
        self.assertNotIn("larger size", output)
        self.assertNotIn("top 1000", output)
        without = [name for name in FILES if name not in DEEPER_FILES]
        self.assertEqual(sorted(files), without)
        self.assertEqual(json.loads(files["manifest.json"]), {"schema": 2, "files": without})
        meta = json.loads(files["meta.json"])
        self.assertEqual((meta["topN"], meta["maxTopN"]), (3, 3))       # no list is longer than the standard ones
        self.assertEqual(meta["totals"]["deepRows"], 0)
        self.assertEqual(meta["totals"]["everyoneRows"], 25)
        self.assertEqual(meta["totals"]["files"], 32)
        self.assertEqual(meta["competitions"], json.loads(default["meta.json"])["competitions"])
        self.assertEqual([event["id"] for event in meta["events"] if "deep" in event], [])
        # Every other file is the same, byte for byte.
        for name in without:
            if name not in ("meta.json", "manifest.json"):
                self.assertEqual(files[name], default[name], name)
        # The reference file: no rankings of a larger size, and the samples of the standard size are
        # those of the build with deeper files - a seed stands for the same ones either way.
        self.assertEqual((fixtures["topN"], fixtures["maxTopN"]), (3, 3))
        self.assertEqual(fixtures["deepRankings"], [])
        self.assertEqual(len(default_fixtures["deepRankings"]), 8)      # a fifth of the 40
        self.assertEqual(fixtures["rankings"], default_fixtures["rankings"])
        self.assertEqual(fixtures["records"], default_fixtures["records"])
        self.assertEqual(fixtures["sheets"], default_fixtures["sheets"])
        self.assertEqual((len(fixtures["places"]), len(fixtures["crossings"])), (20 * 7, 6 * 6))

    def test_deeper_files_of_another_size(self) -> None:
        export = self.export()
        output, files, fixtures = self.build_with_samples(export, "--deep", 4)
        # The lists of StandardBuild.test_build_succeeds at this size. Ann is the fifth of the five Europeans
        # with a single: one place less than in the top 1,000. The four with an average are all there.
        self.assertIn("checked single rankings of the top 4 against ranks_single: 3 world, 12 continental and "
                      "national (23 places) - OK", output)
        self.assertIn("checked average rankings of the top 4 against ranks_average: 1 world, 5 continental and "
                      "national (10 places) - OK", output)
        self.assertIn("2 deeper file(s) for the top 4", output)
        self.assertNotIn("top 1000", output)
        self.assertEqual(sorted(files), FILES)
        meta = json.loads(files["meta.json"])
        self.assertEqual((meta["topN"], meta["maxTopN"]), (3, 4))
        # Eve's 12.00 was fifth in the world on its day and fourth in Europe: of the 34 rows of the
        # top 1,000 it is the only one that a top 4 does not need, and only in the file of the world.
        self.assertEqual(meta["events"][0]["deep"], {"world": [9, 9], "europe": [8, 7]})
        self.assertEqual(meta["totals"]["deepRows"], 33)
        expected = json.loads(json.dumps(FILE_333_WORLD_DEEP))
        for column in expected["single"].values():
            del column[6]                                               # the seventh row of the singles
        self.assertEqual(json.loads(files["333/world.deep.json"]), expected)
        self.assertNotIn(S22, StandardBuild.rows_of(expected, "single"))
        for iso, ranking in LONG_RANKINGS[("333", "single", "world")].items():
            with self.subTest(day=iso):
                want = sorted(((rank,) + line for rank, line in ranking if rank <= 4), key=repr)
                self.assertEqual(sorted(ranking_on(self.out, "333", "world", "single", iso, top=4, deep=True), key=repr),
                                 want)
        # On 2010-07-01 this file can no longer tell who was fifth: it takes Dee for it, who was sixth.
        self.assertEqual(ranking_on(self.out, "333", "world", "single", "2010-07-01", top=5, deep=True)[-1], (5,) + S14)
        # The larger rankings of the reference file all have the one size there is between 3 and 4:
        # the standard size is never among them, however many are drawn.
        self.assertEqual(fixtures["maxTopN"], 4)
        self.assertEqual([sample["top"] for sample in fixtures["deepRankings"]], [4] * 8)
        for sample in fixtures["deepRankings"]:
            self.assertTrue(all(row[0] <= 4 for row in sample["rows"]), sample)
        _output, _files, fixtures = self.build_with_samples(export, "--deep", 4, "--selftest", 400)
        self.assertEqual([sample["top"] for sample in fixtures["deepRankings"]], [4] * 80)

    def test_the_deeper_files_do_not_depend_on_the_top(self) -> None:
        # Built as a top 1 the standard files hold little more than the record holders. Dee, never a
        # number one of the world, is in the deeper file alone - from where the comparison with the
        # WCA's tables has to take her. The files of the top 1,000 are the same as with a top 3.
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        default = snapshot(self.out)
        remove_folder(self.out)
        code, output = self.build(export, "--top", 1, "--selftest", 60, "--seed", 7)
        self.assertEqual(code, 0, output)
        # The places of the number ones who are listed where they belong today: Bob and Eve in Europe and
        # in Germany, Cy in North America and in the USA, Fay in Poland; four in event 222; Ann and Fay in
        # Europe and in Poland, Dee and Eve in Germany for magic. The longer lists have their 24 as ever.
        self.assertIn("checked single rankings against ranks_single: 3 world, 12 continental and national (17 places) - OK",
                      output)
        self.assertIn("checked single rankings of the top 1000 against ranks_single: 3 world, 12 continental and "
                      "national (24 places) - OK", output)
        meta = read_json(self.out, "meta.json")
        self.assertEqual((meta["topN"], meta["maxTopN"]), (1, 1000))
        # World: Ann and Cy (both 10.00), Fay, Bob and Eve (both 9.80) were number one; Ann, Bob and Eve by average.
        self.assertEqual(meta["events"][0]["regions"]["world"], [5, 3])
        self.assertEqual(meta["events"][0]["deep"]["world"], [10, 9])
        self.assertNotIn(DEE, dict(read_json(self.out, "333", "world.json")["persons"]))
        # Far more regions have somebody who never led them: North America and the USA (Bob's 11.00),
        # Germany (Eve's 12.00), the world of 222 (Ann) and of magic (Dee and Eve), Europe twice.
        files = snapshot(self.out)
        self.assertEqual([name for name in sorted(files) if name.endswith(".deep.json")],
                         ["222/world.deep.json", "333/DE.deep.json", "333/US.deep.json", "333/europe.deep.json",
                          "333/north-america.deep.json", "333/world.deep.json", "magic/europe.deep.json",
                          "magic/world.deep.json"])
        for name in DEEPER_FILES + EVERYONE_FILES:
            self.assertEqual(files[name], default[name], name)
        self.assertEqual(json.loads(files["333/world.deep.json"]), FILE_333_WORLD_DEEP)

    def test_a_country_that_only_a_deeper_file_mentions(self) -> None:
        # Gus with a 4.00 instead of his 3.00: Ann leads the 2x2x2 ranking and Gus, the only one who ever
        # competed for Japan, is second. In a top 1 of the world alone his row is in the deeper file and
        # nowhere else - and meta.json has to say what "Japan" is all the same.
        tables = standard_tables()
        set_cells(tables, "results", "71", best=400)
        set_cells(tables, "ranks_single", "300", best=400, world_rank=2)
        set_cells(tables, "ranks_single", "350", world_rank=1)
        code, output = self.build(self.export(tables), "--top", 1, "--regions", "world", "--no-everyone")
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "222", "world.json")["countries"], ["Poland"])
        self.assertEqual(read_json(self.out, "222", "world.deep.json")["countries"], ["Poland", "Japan"])
        self.assertEqual(read_json(self.out, "meta.json")["countries"], META["countries"])

    def test_a_country_that_the_countries_table_does_not_have(self) -> None:
        # Ann's 3.50 on the 2x2x2 for "Atlantis", a country the countries table has never heard of: it
        # belongs to no continent and gets no ranking of its own. Such an export is refused (see
        # FailClosed.test_a_country_that_is_missing_from_the_countries_table). Told to write all the same,
        # the build treats the result like any other, for the world alone: the everyone file lists it
        # under the id of the country, and meta.json says that this country counts for the world and for
        # nothing else. (Ann lives in Poland, so the WCA has no European or Polish rank for her.)
        tables = standard_tables()
        set_cells(tables, "results", "72", person_country_id="Atlantis")
        set_cells(tables, "ranks_single", "350", continent_rank=0, country_rank=0)
        export = self.export(tables)
        hole = ("CHECK FAILED: 1 successful result(s) were set for 1 country id(s) that are missing from the countries "
                "table, e.g. ['Atlantis']: they would count for the world rankings only")
        # The file of AlphaOpen2010 has her rows for both countries; it takes the first of the two ids
        # for her (see tests/test_psych.py), and that is the one the table does not have.
        sheet = ("CHECK FAILED: 1 time(s) somebody in a competition file stands for one of 1 country id(s) that are "
                 "missing from the countries table, e.g. ['Atlantis']: a psych sheet could not tell which country that is")
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn(hole, output)
        self.assertIn(sheet, output)
        self.assertEqual(output.count("CHECK FAILED"), 2)
        self.assertIn("NOTE: 1 time(s) the rows of one person at one competition name more than one country: "
                      "2010ALFA01 at AlphaOpen2010 (Atlantis / Poland)", output)
        fixtures = os.path.join(self.tmp, "fixtures.json")
        code, output = self.build(export, "--allow-mismatch", "--selftest", 60, "--seed", 7, "--fixtures", fixtures)
        self.assertEqual(code, 1, output)
        self.assertIn(hole, output)
        self.assertIn(sheet, output)
        self.assertEqual(output.count("CHECK FAILED"), 2)       # every other check holds, the self-test included
        self.assertNotIn("Nothing was written", output)
        self.assertEqual([name for name in listing(self.out) if name.startswith("222/")],
                         ["222/JP.json", "222/asia.json", "222/everyone.single.json", "222/records.json",
                          "222/world.json"])
        self.assertEqual(sorted(read_json(self.out, "222", "world.json")["countries"]), ["Atlantis", "Japan"])
        self.assertEqual(read_json(self.out, "222", "everyone.single.json"),
                         {"schema": 2, "event": "222", "kind": "single", "countries": ["Atlantis", "Japan"],
                          "counts": [1, 1], "n": [1, 1], "d": [14675, 14675], "v": [350, 300], "same": []})
        meta = read_json(self.out, "meta.json")
        self.assertEqual(meta["countries"], {**META["countries"], "Atlantis": ["Atlantis", "", ""]})
        self.assertEqual(list(meta["countries"]), ["Atlantis", "Germany", "Japan", "Poland", "USA"])
        self.assertEqual(meta["continents"], META["continents"])
        # The world: Gus first, Ann second. Asia and Japan: Gus alone. Europe and Poland have nobody any more.
        with mock.patch.dict(REGIONS_OF, {"Atlantis": ("world",)}):
            self.assertEqual(place_in(self.out, "222", "single", "world", "2011-06-10", 300), (0, 1, 2))
            self.assertEqual(place_in(self.out, "222", "single", "world", "2011-06-10", 350), (1, 1, 2))
            self.assertEqual(place_in(self.out, "222", "single", "asia", "2011-06-10", 350), (1, 0, 1))
            self.assertEqual(place_in(self.out, "222", "single", "JP", "2011-06-10", 300), (0, 1, 1))
            self.assertEqual(place_in(self.out, "222", "single", "europe", "2011-06-10", 350), (0, 0, 0))
            self.assertEqual(place_in(self.out, "222", "single", "PL", "2011-06-10", 350), (0, 0, 0))
            self.assertEqual(crossings_in(self.out, "222", "single", "world", 351), [14675, 14675])
            self.assertEqual(crossings_in(self.out, "222", "single", "asia", 351), [14675])
            self.assertEqual(crossings_in(self.out, "222", "single", "europe", 351), [])
            # The reference file has what the build counted over all results: the same numbers.
            regions = set()
            for sample in read_json(fixtures)["places"]:
                if sample["event"] == "222":
                    self.assertEqual((sample["better"], sample["equal"], sample["total"]),
                                     place_in(self.out, "222", "single", sample["region"], sample["date"], sample["value"]),
                                     sample)
                    regions.add(sample["region"])
        self.assertLessEqual({"world", "asia"}, regions)        # with Atlantis in the count, and without it

    def test_a_deep_that_is_not_larger_than_the_top(self) -> None:
        export = self.export()
        for deep in (3, 2, 1, -1, -1000):
            with self.subTest(deep=deep):
                code, output = self.build(export, "--deep", deep)
                self.assertEqual(code, 2, output)
                self.assertIn(f"--deep has to be larger than --top (got --deep {deep} and --top 3; --deep is 1000 "
                              "unless given)", output)
                self.assertIn("--deep 0 builds without them", output)
                self.assertNotIn("Traceback", output)
        # --deep is 1000 where nothing else is said, so a --top of that size needs a word about --deep as well.
        code, output = self.build(export, "--top", 1000)
        self.assertEqual(code, 2, output)
        self.assertIn("got --deep 1000 and --top 1000; --deep is 1000 unless given", output)
        self.assertEqual(listing(self.tmp), ["export.zip"])             # nothing was written, no folder was made
        # Either of these is one. A top 1,001 holds nothing that the top 1,000 of the story does not
        # hold already, so no region gets a deeper file - and none is written.
        without = [name for name in FILES if name not in DEEPER_FILES]
        for options, largest in ((("--deep", 0), 1000), (("--deep", 1001), 1001)):
            with self.subTest(options=options):
                code, output = self.build(export, "--top", 1000, *options)
                self.assertEqual(code, 0, output)
                self.assertEqual(listing(self.out), without)
                meta = read_json(self.out, "meta.json")
                self.assertEqual((meta["topN"], meta["maxTopN"]), (1000, largest))
                self.assertEqual(meta["totals"]["deepRows"], 0)
                self.assertEqual(meta["events"][0]["regions"]["world"], [10, 9])    # the rows of FILE_333_WORLD_DEEP
                self.assertNotIn("deep", meta["events"][0])
                remove_folder(self.out)

    def test_without_everyone_files(self) -> None:
        export = self.export()
        _output, default, default_fixtures = self.build_with_samples(export)
        output, files, fixtures = self.build_with_samples(export, "--no-everyone")
        self.assertIn("removed 4 outdated file(s)", output)
        self.assertNotIn("everyone", output)
        self.assertNotIn("everybody", output)
        without = [name for name in FILES if name not in EVERYONE_FILES]
        self.assertEqual(sorted(files), without)
        self.assertEqual(json.loads(files["manifest.json"]), {"schema": 2, "files": without})
        meta = json.loads(files["meta.json"])
        self.assertEqual((meta["topN"], meta["maxTopN"]), (3, 1000))
        self.assertEqual(meta["totals"]["everyoneRows"], 0)
        self.assertEqual(meta["totals"]["deepRows"], 34)
        self.assertEqual(meta["totals"]["files"], 30)
        self.assertEqual(meta["competitions"], json.loads(default["meta.json"])["competitions"])
        self.assertEqual([event["id"] for event in meta["events"] if "everyone" in event], [])
        self.assertEqual(meta["countries"], META["countries"])
        for name in without:
            if name not in ("meta.json", "manifest.json"):
                self.assertEqual(files[name], default[name], name)
        # Nothing can be looked up, so the reference file has no places and no crossing days; its rankings
        # and its psych sheets stay.
        self.assertEqual((fixtures["places"], fixtures["crossings"]), ([], []))
        for section in ("rankings", "records", "deepRankings", "sheets"):
            self.assertEqual(fixtures[section], default_fixtures[section], section)

    def test_without_any_of_the_further_files(self) -> None:
        # What the build wrote before there were deeper, everyone and competition files, and what it still
        # writes when asked to. (tests/test_psych.py has --no-competitions on its own.)
        export = self.export()
        _output, default, _fixtures = self.build_with_samples(export)
        output, files, fixtures = self.build_with_samples(export, "--deep", 0, "--no-everyone", "--no-competitions")
        self.assertIn("removed 15 outdated file(s)", output)            # 2 deeper, 4 everyone, 9 competition files
        self.assertNotIn("psych sheets", output)
        plain = [name for name in FILES if name not in DEEPER_FILES + EVERYONE_FILES + COMPETITION_FILES]
        self.assertEqual(len(plain), 20)
        self.assertEqual(sorted(files), plain)
        self.assertEqual(os.listdir(self.out).count("competitions"), 0)         # the folder went with its files
        meta = json.loads(files["meta.json"])
        self.assertEqual(list(meta), ["schema", "generatedAt", "export", "topN", "maxTopN", "regionLevels", "firstDay",
                                      "lastDay", "lastResultDay", "totals", "pending", "events", "countries",
                                      "continents"])
        self.assertEqual(meta["totals"], {**META["totals"], "deepRows": 0, "everyoneRows": 0, "files": 19})
        self.assertEqual(meta["maxTopN"], 3)
        for event in meta["events"]:
            self.assertEqual(list(event), ["id", "name", "format", "rank", "retired", "lastResultDay", "single", "average",
                                           "regions", "records", "bytes"])
            self.assertEqual(event["bytes"], sum(len(files[name]) for name in plain if name.startswith(event["id"] + "/")))
        for name in plain:
            if name not in ("meta.json", "manifest.json"):
                self.assertEqual(files[name], default[name], name)
        self.assertEqual((fixtures["deepRankings"], fixtures["places"], fixtures["crossings"]), ([], [], []))
        self.assertEqual(list(fixtures), ["topN", "maxTopN", "seed", "rankings", "records", "deepRankings", "places",
                                          "crossings"])

    def test_the_same_everyone_files_whatever_the_order_of_the_rows(self) -> None:
        # Here Eve's first result is a 10.50 like Bob's, on the same day and for the same country: only
        # their WCA ids are left to say whose segment comes first - not the order of the rows in the export.
        def export_with(rows_in_order, name: str) -> str:
            tables = standard_tables()
            for result in ("22", "25"):
                set_cells(tables, "results", result, best=1050)
            for table in tables.values():
                table[1:] = rows_in_order(table[1:])
            return self.export(tables, name=name)

        def shuffled(seed: int):
            def shuffle(rows: list) -> list:
                rows = list(rows)
                random.Random(seed).shuffle(rows)
                return rows
            return shuffle

        orders = {
            "as listed": list,
            "every table backwards": lambda rows: rows[::-1],
            "shuffled": shuffled(1),
            "shuffled another way": shuffled(2),
            "sorted by every column from the right": lambda rows: sorted(rows, key=lambda row: [str(cell) for cell in row[::-1]]),
        }
        first = None
        for name, rows_in_order in orders.items():
            with self.subTest(order=name):
                code, output = self.build(export_with(rows_in_order, "reordered.zip"), "--selftest", 30, "--seed", 7)
                self.assertEqual(code, 0, output)
                files = {name: content for name, content in snapshot(self.out).items() if name in EVERYONE_FILES}
                self.assertEqual(sorted(files), EVERYONE_FILES)
                if first is None:
                    first = files
                self.assertEqual(files, first)
                remove_folder(self.out)
        # Germany: Dee, Bob, Eve - as in the story, only that Eve now improves by 0.70 like Bob.
        self.assertEqual(json.loads(first["333/everyone.single.json"]), {
            **EVERYONE["333/everyone.single.json"], "v": [1300, 305, 1050, 70, 1050, 70, 1000, 990, 1000, 1100]})
        for name in EVERYONE_FILES:
            if name != "333/everyone.single.json":
                self.assertEqual(json.loads(first[name]), EVERYONE[name], name)

    def test_what_a_selftest_draws_whatever_the_seed(self) -> None:
        # Not everything is left to chance. However few samples are asked for, there are two rankings of
        # a larger size, four combinations for the places and two regions for the crossing days; the
        # first long ranking is the longest list there is (the world at the full size on the export day)
        # and the second one a continent's - Europe, the only one with a deeper file here. The places
        # are asked for the world on the first day of an event and on the export day, for a continent
        # and for a country; the crossing days for the world and for a continent.
        export = self.export()
        first_days = {"333": "2010-03-07", "222": "2010-03-07", "magic": "2011-05-14"}
        for seed in range(1, 13):
            with self.subTest(seed=seed):
                _output, _files, fixtures = self.build_with_samples(export, "--selftest", 5, "--seed", seed)
                self.assertEqual(fixtures["seed"], seed)
                self.assertEqual(len(fixtures["rankings"]), 5)
                longer = fixtures["deepRankings"]
                self.assertEqual(len(longer), 2)
                self.assertEqual({key: longer[0][key] for key in ("event", "region", "date", "top")},
                                 {"event": "333", "region": "world", "date": "2011-06-10", "top": 1000})
                self.assertEqual((longer[1]["event"], longer[1]["region"]), ("333", "europe"))
                places = fixtures["places"]
                self.assertEqual((len(places), len(fixtures["crossings"])), (4 * 7, 2 * 6))
                self.assertTrue(any(sample["region"] == "world" and sample["date"] == first_days[sample["event"]]
                                    for sample in places), places)
                self.assertTrue(any(sample["region"] == "world" and sample["date"] == "2011-06-10" for sample in places),
                                places)
                # Seven values per combination and six per region: every seventh and every sixth sample is a new one.
                self.assertEqual(sorted(KIND_OF_REGION[sample["region"]] for sample in places[::7]),
                                 ["continent", "country", "world", "world"])
                self.assertEqual(sorted(KIND_OF_REGION[sample["region"]] for sample in fixtures["crossings"][::6]),
                                 ["continent", "world"])

    def test_one_part_of_the_selftest_does_not_shift_the_samples_of_the_next(self) -> None:
        # The rankings of a larger size, the places and the crossing days are drawn from generators of
        # their own. From 5 to 9 samples the build draws as many rankings of the standard size, but
        # always two of a larger size, four combinations for the places and two regions for the
        # crossing days - and these are the same ones each time, however many random numbers the
        # rankings before them have used up.
        export = self.export()
        for seed in (5, 6):
            with self.subTest(seed=seed):
                _output, _files, first = self.build_with_samples(export, "--selftest", 5, "--seed", seed)
                self.assertEqual((len(first["rankings"]), len(first["deepRankings"])), (5, 2))
                self.assertEqual((len(first["places"]), len(first["crossings"])), (4 * 7, 2 * 6))
                for samples in (6, 7, 8, 9):
                    _output, _files, fixtures = self.build_with_samples(export, "--selftest", samples, "--seed", seed)
                    self.assertEqual(len(fixtures["rankings"]), samples)
                    for section in ("deepRankings", "places", "crossings"):
                        self.assertEqual(fixtures[section], first[section], (samples, section))

    def test_the_regions_take_turns_in_the_samples(self) -> None:
        # With 40 samples (the number build_with_samples asks for) the build draws
        #   * 8 rankings of a larger size: the world, then in turn a continent with a deeper file, a
        #     country with one, the world and a region without one - twice, less the last turn;
        #   * 20 combinations for the places: the world on the first day of an event and on the export
        #     day, then a continent, a country, another country and the world, four and a half times
        #     over - the world six times in all, a continent five times, a country nine times;
        #   * 6 regions for the crossing days: the world, a continent, two countries, the world, a continent.
        # Which continent and which country is left to the seed, the kind of region is not.
        def kinds(samples: list, step: int = 1) -> list:
            return [KIND_OF_REGION[sample["region"]] for sample in samples[::step]]

        def how_many(samples: list, step: int) -> dict:
            found = kinds(samples, step)
            return {kind: found.count(kind) for kind in ("world", "continent", "country")}

        export = self.export()
        for seed in (7, 8, 9):
            with self.subTest(seed=seed):
                _output, _files, fixtures = self.build_with_samples(export, "--seed", seed)
                self.assertEqual(how_many(fixtures["places"], 7), {"world": 6, "continent": 5, "country": 9})
                self.assertEqual(how_many(fixtures["crossings"], 6), {"world": 2, "continent": 2, "country": 2})
                # In a top 3 no country of the story has a deeper file: its turns go to the lists that
                # have one, which are those of the world and of Europe for the 3x3x3.
                longer = fixtures["deepRankings"]
                self.assertEqual(len(longer), 8)
                self.assertEqual([longer[turn]["region"] for turn in (0, 1, 3, 5, 7)],
                                 ["world", "europe", "world", "europe", "world"])
                for turn in (0, 1, 2, 3, 5, 6, 7):
                    self.assertEqual(longer[turn]["event"], "333", turn)
                    self.assertIn(longer[turn]["region"], ("world", "europe"), turn)
                self.assertNotIn(f'{longer[4]["event"]}/{longer[4]["region"]}.deep.json', DEEPER_FILES)
        # In a top 1 more regions have a deeper file (test_the_deeper_files_do_not_depend_on_the_top
        # lists them), two countries among them: now the turns of the countries are theirs. 400 samples
        # make 80 rankings of a larger size: the first one, then every turn twenty times, less the last.
        _output, files, fixtures = self.build_with_samples(export, "--top", 1, "--selftest", 400)
        longer = fixtures["deepRankings"]
        self.assertEqual(len(longer), 80)
        for turn, sample in enumerate(longer):
            with self.subTest(turn=turn):
                kind = "world" if turn == 0 else ("continent", "country", "world", None)[(turn - 1) % 4]
                has_a_deeper_file = f'{sample["event"]}/{sample["region"]}.deep.json' in files
                self.assertEqual(has_a_deeper_file, kind is not None)
                if kind is not None:
                    self.assertEqual(KIND_OF_REGION[sample["region"]], kind)
        # Without national rankings the turns of the countries go to the continents, and where only the
        # world is built everything is asked of the world.
        _output, _files, fixtures = self.build_with_samples(export, "--regions", "continents")
        self.assertEqual(how_many(fixtures["places"], 7), {"world": 6, "continent": 14, "country": 0})
        self.assertEqual(how_many(fixtures["crossings"], 6), {"world": 2, "continent": 4, "country": 0})
        _output, _files, fixtures = self.build_with_samples(export, "--regions", "world")
        self.assertEqual(how_many(fixtures["places"], 7), {"world": 20, "continent": 0, "country": 0})
        self.assertEqual(how_many(fixtures["crossings"], 6), {"world": 6, "continent": 0, "country": 0})
        self.assertEqual(kinds(fixtures["deepRankings"]), ["world"] * 8)

    def test_the_reference_file_lists_a_limited_number_of_crossing_days(self) -> None:
        # A list of crossing days can be as long as a country has people. The reference file keeps the
        # first 1,200 of each (more than the longest ranking needs) next to the full count - here the first 2.
        self.assertEqual(build_data.CROSSING_DAYS_SAVED, 1200)
        with mock.patch.object(build_data, "CROSSING_DAYS_SAVED", 2):
            _output, _files, fixtures = self.build_with_samples(self.export())
        counts = []
        for sample in fixtures["crossings"]:
            days = crossings_in(self.out, sample["event"], sample["type"], sample["region"], sample["value"])
            self.assertEqual(sample["count"], len(days), sample)
            self.assertEqual(sample["days"], days[:2], sample)
            counts.append(sample["count"])
        self.assertIn(0, counts)                    # nobody ever was better than the best result of a region
        self.assertGreater(max(counts), 2)          # and lists that are longer than what is kept of them


class FurtherChecks(BuildCase):
    """What stands between a wrong deeper or everyone file and the site, each check on its own.

    The script gets a helping hand to go wrong: for the singles of event 333 it is made to encode
    other segments than the true ones, to write another text than the one it encoded, or to stop a
    long list too early.
    """

    def with_other_segments(self, change, *args) -> tuple[int, str]:
        """Build the story with an everyone file of the 333 singles that is made of changed segments.

        change(segments, person, country) gets them as {(person, country): [day, value, day, value, ...]}
        together with two functions that turn a WCA id and a country id into the numbers used there.
        """
        real_encode = build_data.encode_everyone

        def encode(export, event_id, kind, segments):
            if (event_id, kind) == ("333", "single"):
                segments = {key: list(entries) for key, entries in segments.items()}
                change(segments, export.person_index.__getitem__, export.country_index.__getitem__)
            return real_encode(export, event_id, kind, segments)

        with mock.patch.object(build_data, "encode_everyone", encode):
            return self.build(self.export(), *args)

    def with_other_text(self, change, *args) -> tuple[int, str]:
        """Build the story with an everyone file of the 333 singles whose content went through change(content)."""
        real_encode = build_data.encode_everyone

        def encode(export, event_id, kind, segments):
            item = real_encode(export, event_id, kind, segments)
            if (event_id, kind) == ("333", "single"):
                content = json.loads(item.text)
                change(content)
                item.text = json.dumps(content, separators=(",", ":"))
            return item

        with mock.patch.object(build_data, "encode_everyone", encode):
            return self.build(self.export(), *args)

    def test_a_row_of_a_ranking_file_that_the_everyone_file_does_not_have(self) -> None:
        def no_first_result(segments, person, country) -> None:     # Bob's 10.50 for Germany is not there ...
            del segments[(person(BOB), country("Germany"))][:2]

        def another_value(segments, person, country) -> None:       # ... or it is a 10.51
            segments[(person(BOB), country("Germany"))][1] = 1051

        def a_day_late(segments, person, country) -> None:          # Fay's 9.90 on 2010-07-02
            segments[(person(FAY), country("Poland"))][0] += 1

        def another_country(segments, person, country) -> None:     # Cy's 10.00 for Japan instead of the USA
            segments[(person(CY), country("Japan"))] = segments.pop((person(CY), country("USA")))

        cases = {
            no_first_result: ("('2010-07-01', '2010BETA01', 1050, 'Germany')", 1),
            another_value: ("('2010-07-01', '2010BETA01', 1050, 'Germany')", 1),
            a_day_late: ("('2010-07-01', '2010FOXF01', 990, 'Poland')", 1),
            # This one shows a second time: Cy lives in the USA, and now he has no result for that country.
            another_country: ("('2010-03-07', '2010CHAR01', 1000, 'USA')", 2),
        }
        for change, (row, failures) in cases.items():
            with self.subTest(change=change.__name__):
                code, output = self.with_other_segments(change)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 333/everyone.single.json: 1 row(s) of the ranking files of 333 single are "
                              f"not among its entries, e.g. [{row}] (day, person, value, country)", output)
                self.assertEqual(output.count("CHECK FAILED"), failures)
        self.assertIn("CHECK FAILED: 333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                      "[('2010CHAR01', (1000, 5, 1, 1), (1000, 5, 0, 0))]", output)

    def test_a_row_of_a_deeper_file_that_the_everyone_file_does_not_have(self) -> None:
        # Built for the world alone, Eve's 12.00 is a row of the deeper file and of no other file.
        def no_first_result(segments, person, country) -> None:
            del segments[(person(EVE), country("Germany"))][:2]

        code, output = self.with_other_segments(no_first_result, "--regions", "world")
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 333/everyone.single.json: 1 row(s) of the ranking files of 333 single are not "
                      "among its entries, e.g. [('2010-07-01', '2010ECHO01', 1200, 'Germany')]", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # Without deeper files no file shows that row, and no check of the files can miss it (the
        # self-test would: see test_the_selftest_notices_a_wrong_day_that_no_ranking_file_shows).
        code, output = self.with_other_segments(no_first_result, "--regions", "world", "--deep", 0)
        self.assertEqual(code, 0, output)

    def test_a_difference_that_is_off_by_one(self) -> None:
        # "d" and "v" of the story begin 14675, 301 and 1300, 305: Dee's 13.00 and, 301 days later, her 9.95.
        def a_day_more(content: dict) -> None:
            content["d"][1] = 302

        def a_hundredth_less(content: dict) -> None:
            content["v"][1] = 304

        for change, failures in ((a_day_more, 1), (a_hundredth_less, 2)):
            with self.subTest(change=change.__name__):
                code, output = self.with_other_text(change)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 333/everyone.single.json: 1 row(s) of the ranking files of 333 single are "
                              "not among its entries, e.g. [('2011-01-02', '2010DELT01', 995, 'Germany')]", output)
                self.assertEqual(output.count("CHECK FAILED"), failures)
        # With a 9.96 as her best Dee no longer has what the WCA's table says about her either.
        self.assertIn("CHECK FAILED: 333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                      "[('2010DELT01', (995, 4, 4, 3), (996, 4, 4, 3))]", output)

    def test_same_lists_that_do_not_join_what_belongs_together(self) -> None:
        # Segment 1 is what Bob did for Germany and segment 6 what he did for the USA; 0 is Dee's, 2 Eve's, 3 Ann's.
        def nobody_joined(content: dict) -> None:
            content["same"] = []

        def joined_with_somebody_else(content: dict) -> None:
            content["same"] = [[2, 6]]

        def two_people_as_one(content: dict) -> None:
            content["same"] = [[0, 3], [1, 6]]

        cases = {
            nobody_joined: "6 people have results, the file makes it 7; 1 segment(s) are not joined",
            joined_with_somebody_else: "6 people have results, the file makes it 6; 1 segment(s) are not joined",
            two_people_as_one: "6 people have results, the file makes it 5; 0 segment(s) are not joined",
        }
        for change, counted in cases.items():
            with self.subTest(change=change.__name__):
                code, output = self.with_other_text(change)
                self.assert_nothing_written(code, output)
                self.assertIn('CHECK FAILED: 333/everyone.single.json: "same" does not say which segments belong to the '
                              f"same person ({counted} with the others of their owner)", output)
                self.assertEqual(output.count("CHECK FAILED"), 1)

    def test_an_everyone_file_that_cannot_be_read_as_one(self) -> None:
        def a_segment_too_long(content: dict) -> None:
            content["n"][0] = 3

        def no_improvement(content: dict) -> None:
            content["v"][1] = 0

        def text_for_a_number(content: dict) -> None:
            content["d"][0] = "14675"

        def countries_out_of_order(content: dict) -> None:
            content["countries"] = ["Poland", "Germany", "USA"]

        def a_country_without_results(content: dict) -> None:
            content["countries"] = ["Germany", "Poland", "Utopia"]

        def another_kind(content: dict) -> None:
            content["kind"] = "average"

        cases = {
            a_segment_too_long: '"n" adds up to 11 entries, "d" has 10 and "v" has 10',
            no_improvement: 'entry 1 is no improvement on a later day ("d" 301, "v" 0)',
            text_for_a_number: '"d" is not a list of whole numbers',
            countries_out_of_order: '"countries" is not in ascending order',
            a_country_without_results: "nobody has a result for the countries ['Utopia']",
            another_kind: "it is for 333 average and has 7 segments, expected were 333 single and 7",
        }
        for change, reason in cases.items():
            with self.subTest(change=change.__name__):
                code, output = self.with_other_text(change)
                self.assert_nothing_written(code, output)
                self.assertIn(f"CHECK FAILED: 333/everyone.single.json is not what an everyone file should be: {reason}",
                              output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        # It is said once: the comparison with the WCA's tables and the self-test leave alone what they cannot read.
        code, output = self.with_other_text(a_segment_too_long, "--selftest", 60, "--seed", 7)
        self.assert_nothing_written(code, output)
        # Of the 12 people with a single the 6 of event 333 are not compared, and the log does not claim they were.
        self.assertIn("checked everybody's single bests against ranks_single: 6 people in 2 event(s) (1 left out: the "
                      "everyone file cannot be read) - OK", output)
        self.assertIn("checked everybody's average bests against ranks_average: 5 people in 1 event(s) - OK", output)
        self.assertRegex(output, r"self-test places \d+ and crossing days \d+ \(0 problem\(s\) in total\)")
        self.assertEqual(output.count("CHECK FAILED"), 1)

    def test_allow_mismatch_writes_the_everyone_file_all_the_same(self) -> None:
        def nobody_joined(content: dict) -> None:
            content["same"] = []

        code, output = self.with_other_text(nobody_joined, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertIn("CHECK FAILED: 333/everyone.single.json", output)
        self.assertNotIn("Nothing was written", output)
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(read_json(self.out, "333", "everyone.single.json"),
                         {**EVERYONE["333/everyone.single.json"], "same": []})

    def test_the_selftest_notices_a_wrong_day_that_no_ranking_file_shows(self) -> None:
        # Eve's 12.00 of 2010-07-01 never made a top 3 of the world. In a build of the world alone and
        # without deeper files no ranking file has that row, and the WCA's tables only know the 9.80
        # she has now: nothing but a count over all results can tell that the file dates it 100 days late.
        def late(content: dict) -> None:
            self.assertEqual(content["d"][4:6], [0, 331])
            content["d"][4:6] = [100, 231]          # her second result stays where it is

        code, output = self.with_other_text(late, "--regions", "world", "--deep", 0)
        self.assertEqual(code, 0, output)
        remove_folder(self.out)
        code, output = self.with_other_text(late, "--regions", "world", "--deep", 0, "--selftest", 120, "--seed", 7)
        self.assert_nothing_written(code, output)
        # Everybody's first result was better than a 13.01, four of them on 2010-03-07 and two on 2010-07-01 ...
        self.assertIn("CHECK FAILED: 333 single world: 6 people were better than 1301 at some time by brute force, 6 by "
                      "the everyone file; the lists of their first days differ from position 5 on", output)
        # ... and from 2010-07-01 to 2010-10-08 the file counts five people where there were six.
        self.assertRegex(output, r"CHECK FAILED: 333 single world on 2010-(0[789]|10)-\d\d: for the value \d+ brute force "
                                 r"counts \(\d, \d, 6\), the everyone file gives \(\d, \d, 5\) \(better, equal, everybody\)")

    def long_lists_that_stop_at(self, place: int, *args) -> tuple[int, str]:
        """Build with a sweep that stops at that place wherever the top 1,000 is asked for."""
        real_sweep = build_data.sweep

        def sweep(export, ev, order, values, top_n) -> list:
            return real_sweep(export, ev, order, values, place if top_n == 1000 else top_n)

        with mock.patch.object(build_data, "sweep", sweep):
            return self.build(self.export(), *args)

    def top_4_for_top_1000(self, *args) -> tuple[int, str]:
        """Build with a sweep that stops at the fourth place wherever the top 1,000 is asked for."""
        return self.long_lists_that_stop_at(4, *args)

    def test_the_selftest_notices_a_deeper_file_that_is_too_short(self) -> None:
        # Such a file lacks Eve's 12.00, fifth in the world on 2010-07-01 (see Options above). On the
        # export day she has her 9.80, so everybody stands where the WCA's tables have them, and every
        # row the file does have is right: only a ranking of a day in between shows what is missing.
        code, output = self.top_4_for_top_1000()
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "meta.json")["events"][0]["deep"], {"world": [9, 9], "europe": [8, 7]})
        remove_folder(self.out)
        code, output = self.top_4_for_top_1000("--selftest", 300, "--seed", 7)
        self.assert_nothing_written(code, output)
        # Fifth until Dee's 9.95 of 2011-01-02, sixth from then on.
        self.assertRegex(output, r"CHECK FAILED: 333 single world on 201[01]-\d\d-\d\d, top \d+: brute force has "
                                 r"\[\([56], '2010ECHO01', 1200, 'GammaOpen2010', 22\)")
        self.assertIn("the rows of the deeper list give [", output)
        self.assertNotIn("pruned data gives", output)           # the standard files are as they should be

    def test_the_reference_file_of_a_failed_build_has_the_solves_of_what_is_missing(self) -> None:
        # Long lists that stop at the third place are the standard lists once more. Built for the world
        # alone, no file then has Dee's first average (a 15.00, fourth on 2010-03-07) or Eve's (a 14.00,
        # fourth on 2010-07-01). The self-test says so - and the reference file, written all the same
        # when asked to, is there to show what the files should have said: it lists these rows like
        # any other, with their solves, which are looked up for the reference alone.
        fixtures = os.path.join(self.tmp, "fixtures.json")
        code, output = self.long_lists_that_stop_at(3, "--regions", "world", "--selftest", 100, "--seed", 7,
                                                    "--fixtures", fixtures, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertRegex(output, r"CHECK FAILED: 333 average world on 201[01]-\d\d-\d\d, top \d+: brute force has "
                                 r"\[\([45], '2010DELT01', 1500, 'AlphaOpen2010', 14\)")
        self.assertNotIn("Nothing was written", output)
        self.assertEqual([name for name in listing(self.out) if name.endswith(".deep.json")], [])
        in_the_file = StandardBuild.rows_of(read_json(self.out, "333", "world.json"), "average")
        self.assertNotIn(A14, in_the_file)
        self.assertNotIn(A22, in_the_file)
        rows = []
        for sample in read_json(fixtures)["deepRankings"]:
            if sample["type"] == "average":
                for row in sample["rows"]:
                    self.assertEqual(row[6], SOLVES[StandardBuild.result_id(sample, row)], (sample["date"], row))
                    rows.append(row)
        # Dee's 15.00 was fourth until Eve's 14.00 came, which was fourth until Dee's 12.50 of 2011-01-02.
        self.assertIn([4] + list(A14), rows)
        self.assertIn([5] + list(A14), rows)
        self.assertIn([4] + list(A22), rows)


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
        # And whole builds: the data files come out the same, byte for byte. Those of the competitors and of the
        # statistics are among them, for which the table is read a second time, every line of it.
        reference = self.data_files(self.export(), WITH_PERSONS, WITH_STATS)
        self.assertEqual(json.loads(reference["333/PL.json"]), FILE_333_PL)
        for name in ("CRLF, no final newline", "a fourth column, CRLF, no final newline", "columns reversed"):
            with self.subTest(build_with=name):
                export = self.export(name="variant.zip", raw={"result_attempts": variants[name]})
                self.assertEqual(self.data_files(export, WITH_PERSONS, WITH_STATS), reference)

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

    def test_the_averages_of_the_deeper_files_need_their_solves_too(self) -> None:
        # Built for the world alone, Dee's 15.00 (result 14) is in no top 3: only the deeper file lists it.
        tables = standard_tables()
        without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (14, 3))
        export = self.export(tables)
        code, output = self.build(export, "--regions", "world", "--deep", 0)
        self.assertEqual(code, 0, output)
        self.assertIn("Looking up the solves of 7 averages", output)
        remove_folder(self.out)
        code, output = self.build(export, "--regions", "world")
        self.assert_nothing_written(code, output)
        self.assertIn("Looking up the solves of 9 averages", output)
        self.assertIn("CHECK FAILED: 1 of 9 kept averages have an incomplete or overlong list of solves, e.g. result 14: "
                      "[1300, 1450, 0, 1550, 1700] where 5 solves are expected", output)
        # With its solves in place the deeper file shows them like any standard file.
        code, output = self.build(self.export(), "--regions", "world")
        self.assertEqual(code, 0, output)
        self.assertEqual(ranking_on(self.out, "333", "world", "average", "2010-03-07", top=4, deep=True)[-1], (4,) + A14)

    def test_the_attempts_table_is_read_once(self) -> None:
        # The table is by far the largest of the export. Whatever needs solves - standard files, deeper
        # files, the reference rows of the self-test - gets them from one pass over it.
        with mock.patch.object(build_data, "load_attempts", wraps=build_data.load_attempts) as load:
            code, output = self.build(self.export(), "--selftest", 20, "--fixtures", os.path.join(self.tmp, "f.json"))
        self.assertEqual(code, 0, output)
        self.assertEqual(load.call_count, 1)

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

    def test_without_the_table_the_rounds_of_everybody_have_no_solves(self) -> None:
        # The files of the solves of everybody's rounds are made of this table and of nothing else. A build that is
        # written without it has the rounds, no solves and no word of them in meta.json - the pages tell by that -
        # and takes away the files of the build before it.
        fixtures = os.path.join(self.tmp, "fixtures.json")
        code, output = self.build(self.export(), WITH_PERSONS)
        self.assertEqual(code, 0, output)
        self.assertEqual(len([name for name in listing(self.out) if name.endswith(".solves.bin")]), 7)
        self.assertEqual(read_json(self.out, "meta.json")["history"]["solves"]["files"], 7)
        tables = standard_tables()
        tables["result_attempts"] = None
        bare = self.export(tables, name="bare.zip")
        code, output = self.build(bare, WITH_PERSONS)
        self.assertEqual(code, 1, output)
        self.assertIn("Nothing was written", output)
        self.assertEqual(len([name for name in listing(self.out) if name.endswith(".solves.bin")]), 7)
        code, output = self.build(bare, WITH_PERSONS, "--allow-mismatch", "--selftest", 20, "--fixtures", fixtures)
        self.assertEqual(code, 1, output)
        self.assertIn("the export has no result_attempts table", output)
        self.assertNotIn("Nothing was written", output)
        history = read_json(self.out, "meta.json")["history"]
        self.assertNotIn("solves", history)
        self.assertEqual((history["files"], history["people"], history["results"]), (7, 7, 21))
        names = listing(self.out)
        self.assertEqual(len([name for name in names if name.endswith(".history.json")]), 7)
        self.assertEqual([name for name in names if name.endswith(".bin")], [])
        self.assertEqual(read_json(self.out, "manifest.json")["files"], names)
        self.assertNotIn("obsolete", read_json(self.out, "manifest.json"))
        self.assert_no_temporary_files()
        # The reference rounds of the self-test come without attempts then: the eight entries of a round, and no more.
        rounds = [row for sample in read_json(fixtures)["histories"] for row in sample["rounds"]]
        self.assertEqual((len(rounds), {len(row) for row in rounds}), (21, {8}))

    def test_an_attempt_too_far_from_the_best_single_ends_the_build(self) -> None:
        # A solve of everybody's rounds is written by its distance from the best single of its round, which has to
        # fit into 31 bits when it is folded. Twelve million seconds beside Ann's 3.50 do not, and neither does the
        # largest number the table can hold beside Cy's DNF.
        for result_id, number, value in ((72, 1, 1200000000), (61, 3, 2 ** 31 - 1)):
            with self.subTest(result=result_id):
                tables = standard_tables()
                without(tables, "result_attempts", lambda row: (row["result_id"], row["attempt_number"]) != (result_id, number))
                tables["result_attempts"].append([value, number, result_id])
                code, output = self.build(self.export(tables), WITH_PERSONS)
                self.assertEqual(code, 1, output)
                self.assertIn("An attempt is further from the best single of its round than the files of the solves have room "
                              "for. The export may have changed.", output)
                self.assertFalse(os.path.exists(self.out))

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
        # The competition files say what they lose: the sheet of that competition, with Fay's DNF average
        # as much on it as the others.
        self.assertIn("CHECK FAILED: 3 result row(s) of 1 competition(s) are on no psych sheet because the competition "
                      "is missing from the competitions table, e.g. ['GammaOpen2010']", output)
        self.assertNotIn("no usable date", output)

    def test_only_unsuccessful_results_of_a_missing_competition_are_no_reason(self) -> None:
        # ... for the rankings, which are made of successful results. A psych sheet lists everybody who
        # took part, so the competition files do lose something: Cy's sheet at EtaOpen2011.
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] != "EtaOpen2011")     # Cy's DNF
        export = self.export(tables)
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        self.assertEqual(read_json(self.out, "meta.json")["totals"]["competitions"], 8)
        remove_folder(self.out)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 1 result row(s) of 1 competition(s) are on no psych sheet because the competition "
                      "is missing from the competitions table, e.g. ['EtaOpen2011']", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        self.assertNotIn("were left out", output)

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
                self.assertIn("CHECK FAILED: 3 result row(s) of 1 competition(s) are on no psych sheet because the "
                              "competition has no usable date, e.g. ['GammaOpen2010']", output)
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
        # ... by the competition files as well, which miss the sheets of both.
        self.assertIn("2 result row(s) of 1 competition(s) are on no psych sheet because the competition is missing "
                      "from the competitions table, e.g. ['ZetaOpen2011']", output)
        self.assertIn("5 result row(s) of 1 competition(s) are on no psych sheet because the competition has no "
                      "usable date, e.g. ['AlphaOpen2010']", output)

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

    def test_skip_verify_skips_the_ranks_tables_and_nothing_else(self) -> None:
        # Results that were left out stay a failed check ...
        tables = standard_tables()
        without(tables, "competitions", lambda row: row["id"] != "GammaOpen2010")
        code, output = self.build(self.export(tables), "--skip-verify")
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 3 successful result(s) of 1 competition(s) were left out", output)
        self.assertNotIn("checked single rankings", output)
        # ... and so do an average without its solves and a self-test that disagrees.
        tables = standard_tables()
        without(tables, "result_attempts", lambda row: row["result_id"] != 41)
        code, output = self.build(self.export(tables), "--skip-verify")
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 1 of 9 kept averages have no solves", output)
        with mock.patch.object(build_data, "brute_force_ranking", return_value=[]):
            code, output = self.build(self.export(), "--skip-verify", "--selftest", 5)
        self.assert_nothing_written(code, output)
        self.assertIn("brute force has [], pruned data gives [", output)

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

    def test_a_wrong_cell_beyond_the_standard_lists(self) -> None:
        # Dee is fourth in the world and Ann fifth, Cy's average is fourth: a top 3 says nothing about
        # them. The longer list of the deeper files does, and so does the complete one of the everyone files.
        everybody = (" (person, then best / world / continent / country rank there and here), 0 person(s) only in the "
                     "WCA table [], 0 only in the everyone file []")
        cases = {
            "world rank of a single": (
                "ranks_single", "995", dict(world_rank=5),
                "333 single world, top 1000: 1 row(s) only in this build [(4, '2010DELT01', 995)], "
                "1 only in the WCA table [(5, '2010DELT01', 995)]",
                "333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                "[('2010DELT01', (995, 5, 4, 3), (995, 4, 4, 3))]"),
            "value of a single": (
                "ranks_single", "1000", dict(best=1001),
                "333 single world, top 1000: 1 row(s) only in this build [(5, '2010ALFA01', 1000)], "
                "1 only in the WCA table [(5, '2010ALFA01', 1001)]",
                "333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                "[('2010ALFA01', (1001, 5, 5, 2), (1000, 5, 5, 2))]"),
            "continent rank of a single": (
                "ranks_single", "1000", dict(continent_rank=4),
                "333 single europe, top 1000: 1 row(s) only in this build [(5, '2010ALFA01')], "
                "1 only in the WCA table [(4, '2010ALFA01')]",
                "333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                "[('2010ALFA01', (1000, 5, 4, 2), (1000, 5, 5, 2))]"),
            "world rank of an average": (
                "ranks_average", "1250", dict(world_rank=5),
                "333 average world, top 1000: 1 row(s) only in this build [(4, '2010CHAR01', 1250)], "
                "1 only in the WCA table [(5, '2010CHAR01', 1250)]",
                "333 average, everybody: 1 row(s) of the WCA table differ from the everyone file "
                "[('2010CHAR01', (1250, 5, 1, 1), (1250, 4, 1, 1))]"),
        }
        for name, (table, best, cells, deeper_says, everyone_says) in cases.items():
            tables = standard_tables()
            set_cells(tables, table, best, **cells)
            export = self.export(tables)
            # Whichever of the two kinds of files is built notices. With both, the list that differs
            # first is reported and the same mistake is not told a second time.
            for options, message in (((), deeper_says), (("--no-everyone",), deeper_says),
                                     (("--deep", 0), everyone_says + everybody)):
                with self.subTest(case=name, options=options):
                    code, output = self.build(export, *options)
                    self.assert_nothing_written(code, output)
                    self.assertIn("CHECK FAILED: " + message, output)
                    self.assertEqual(output.count("CHECK FAILED"), 1)
            # Without both, nothing of the build reaches that far down.
            with self.subTest(case=name, options="neither"):
                code, output = self.build(export, "--deep", 0, "--no-everyone")
                self.assertEqual(code, 0, output)
                remove_folder(self.out)

    def test_a_wrong_cell_far_down_a_national_list(self) -> None:
        # With a top 2 Germany's standard list ends before Dee, its third. Her country rank is then for
        # the everyone files to check - where national rankings are built at all.
        tables = standard_tables()
        set_cells(tables, "ranks_single", "995", country_rank=4)
        export = self.export(tables)
        code, output = self.build(export, "--top", 2, "--deep", 0)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 333 single, everybody: 1 row(s) of the WCA table differ from the everyone file "
                      "[('2010DELT01', (995, 4, 4, 4), (995, 4, 4, 3))]", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        code, output = self.build(export, "--top", 2, "--deep", 0, "--regions", "continents")
        self.assertEqual(code, 0, output)
        remove_folder(self.out)
        # The same for her continent rank and a build of the world alone.
        tables = standard_tables()
        set_cells(tables, "ranks_single", "995", continent_rank=5)
        export = self.export(tables)
        code, output = self.build(export, "--top", 2, "--deep", 0, "--regions", "continents")
        self.assert_nothing_written(code, output)
        self.assertIn("[('2010DELT01', (995, 4, 5, 3), (995, 4, 4, 3))]", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        code, output = self.build(export, "--top", 2, "--deep", 0, "--regions", "world")
        self.assertEqual(code, 0, output)

    def test_somebody_who_is_in_one_of_the_two_only(self) -> None:
        differ = ("333 single, everybody: 0 row(s) of the WCA table differ from the everyone file [] (person, then best / "
                  "world / continent / country rank there and here), ")
        # A second row for Ann. The comparisons of the lists work with sets and cannot see it.
        tables = standard_tables()
        tables["ranks_single"].append([1000, ANN, "333", 5, 5, 2])
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn(f"CHECK FAILED: {differ}1 person(s) only in the WCA table ['2010ALFA01'], 0 only in the everyone "
                      "file []", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # Somebody without any result, ranked seventh.
        tables = standard_tables()
        tables["ranks_single"].append([1500, "2011ZULU01", "333", 7, 7, 4])
        code, output = self.build(self.export(tables), "--deep", 0)
        self.assert_nothing_written(code, output)
        self.assertIn(f"CHECK FAILED: {differ}1 person(s) only in the WCA table ['2011ZULU01'], 0 only in the everyone "
                      "file []", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # Dee is missing from the table. In a top 2 nobody would miss her: she is third in Germany and fourth elsewhere.
        tables = standard_tables()
        without(tables, "ranks_single", lambda row: row["person_id"] != DEE or row["event_id"] != "333")
        code, output = self.build(self.export(tables), "--top", 2, "--deep", 0)
        self.assert_nothing_written(code, output)
        self.assertIn(f"CHECK FAILED: {differ}0 person(s) only in the WCA table [], 1 only in the everyone file "
                      "['2010DELT01']", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        code, output = self.build(self.export(tables), "--top", 2, "--deep", 0, "--no-everyone")
        self.assertEqual(code, 0, output)

    @staticmethod
    def tables_before_zeta() -> dict:
        """The export with the ranks tables as they were before the results of ZetaOpen2011 came in.

        That competition gave Eve her 980 and her 1190 in 3x3x3 (1200 and 1400 before) and her only
        result in magic.
        """
        tables = standard_tables()
        tables["ranks_single"][1:] = [
            [300, GUS, "222", 1, 1, 1], [350, ANN, "222", 2, 1, 1],
            [980, BOB, "333", 1, 1, 1], [990, FAY, "333", 2, 2, 1], [995, DEE, "333", 3, 3, 2],
            [1000, ANN, "333", 4, 4, 2], [1000, CY, "333", 4, 1, 1], [1200, EVE, "333", 6, 5, 3],
            [150, ANN, "magic", 1, 1, 1], [150, FAY, "magic", 1, 1, 1], [170, DEE, "magic", 3, 3, 1]]
        tables["ranks_average"][1:] = [
            [1190, BOB, "333", 1, 1, 1], [1200, ANN, "333", 2, 2, 1], [1250, CY, "333", 3, 1, 1],
            [1250, DEE, "333", 3, 3, 2], [1400, EVE, "333", 5, 4, 3]]
        return tables

    def test_ranks_tables_that_lag_behind_the_results(self) -> None:
        """An export made after results were posted and before the WCA ranked them is built all the same."""
        code, output = self.build(self.export(self.tables_before_zeta()))
        self.assertEqual(code, 0, output)
        self.assertIn("MISMATCH(ES)", output)       # the tables do differ from the build ...
        self.assertIn("The ranks tables may lack the results of 1 competition(s) of this export (ZetaOpen2011)", output)
        self.assertIn("checked everybody's single bests against ranks_single, without 1 competition(s) the table "
                      "lacks: 11 people in 3 event(s) - OK", output)
        self.assertIn("checked everybody's average bests against ranks_average, without 1 competition(s) the table "
                      "lacks: 5 people in 1 event(s) - OK", output)
        self.assertIn("NOTE: the ranks tables of this export do not have the results of ZetaOpen2011 yet.", output)
        self.assertNotIn("CHECK FAILED", output)    # ... and that is no reason to keep the data back
        with open(os.path.join(self.out, "333", "world.json"), encoding="utf-8") as handle:
            self.assertIn("ZetaOpen2011", handle.read())        # the results the tables lack are in the files

    def test_ranks_tables_that_lag_and_differ_otherwise(self) -> None:
        differ = "The ranks tables may lack the results of 1 competition(s) of this export (ZetaOpen2011)"
        # Ann is second in 2x2x2 and the table makes her third: no competition that is missing explains it.
        tables = self.tables_before_zeta()
        set_cells(tables, "ranks_single", "350", world_rank=3)
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn(differ, output)
        self.assertIn("That is not all there is to the difference: the mismatches stand", output)
        self.assertIn("CHECK FAILED: 333 single", output)
        # A table that knows a better result than the export has: that is no lag, and nothing is tried.
        tables = self.tables_before_zeta()
        set_cells(tables, "ranks_single", "990", best=985)
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertNotIn("The ranks tables may lack", output)
        # Without the everyone files there are no bests of everybody to compare without a competition.
        code, output = self.build(self.export(self.tables_before_zeta()), "--no-everyone")
        self.assert_nothing_written(code, output)
        self.assertNotIn("The ranks tables may lack", output)

    def test_a_failed_check_is_shown_on_the_page_of_a_github_run(self) -> None:
        tables = standard_tables()
        set_cells(tables, "ranks_single", "350", world_rank=3)
        for inside, expected in (("true", 1), ("", 0)):
            with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": inside}):
                code, output = self.build(self.export(tables))
            self.assert_nothing_written(code, output)
            self.assertEqual(output.count("::error title=The data was not built::222 single"), expected, output)

    def test_a_ranks_table_without_regional_ranks(self) -> None:
        tables = standard_tables()
        tables["ranks_single"] = [row[:4] for row in tables["ranks_single"]]
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the ranks_single table has no continent_rank / country_rank column, so the "
                      "continental and national single rankings cannot be compared with the WCA's own", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # The world rankings alone can be built from such an export. The everyone and the competition files
        # are not a matter of regions, and the world still has its deeper file; records are national
        # records, so there are none.
        code, output = self.build(export, "--regions", "world")
        self.assertEqual(code, 0, output)
        self.assertEqual(listing(self.out), sorted(["222/everyone.single.json", "222/world.json",
                                                    "333/everyone.average.json", "333/everyone.single.json",
                                                    "333/world.deep.json", "333/world.json", "magic/everyone.single.json",
                                                    "magic/world.json", "manifest.json", "meta.json"] + COMPETITION_FILES))

    def test_an_event_that_the_ranks_table_does_not_have(self) -> None:
        # The WCA's table says nothing about event 222, this build has a ranking for it: that is a difference
        # like any other - for the world alone, and for the world and each of the four regions of the event.
        tables = standard_tables()
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        export = self.export(tables)
        world = ("CHECK FAILED: 222 single world: 2 row(s) only in this build [(1, '2010GOLF01', 300), "
                 "(2, '2010ALFA01', 350)], 0 only in the WCA table []")
        code, output = self.build(export, "--regions", "world", "--no-everyone")
        self.assert_nothing_written(code, output)
        self.assertIn(world, output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        code, output = self.build(export, "--no-everyone")
        self.assert_nothing_written(code, output)
        self.assertIn(world, output)
        self.assertIn("CHECK FAILED: 222 single asia: 1 row(s) only in this build [(1, '2010GOLF01')], "
                      "0 only in the WCA table []", output)
        self.assertEqual(output.count("CHECK FAILED"), 5)
        # The places the log counts are those of this build's lists - the 22 of the story, four of which
        # the table does not have.
        self.assertIn("checked single rankings against ranks_single: 3 world, 12 continental and national (22 places) - "
                      "5 MISMATCH(ES)", output)
        # The everyone file of the event is held against the table as well, person by person: it has two
        # people the table does not have. That is said once more, whatever the lists have said - and the
        # longer lists do not repeat what the shorter ones have reported.
        everybody = ("CHECK FAILED: 222 single, everybody: 0 row(s) of the WCA table differ from the everyone file [] "
                     "(person, then best / world / continent / country rank there and here), 0 person(s) only in the "
                     "WCA table [], 2 only in the everyone file ['2010ALFA01', '2010GOLF01']")
        for options, failures in ((("--regions", "world"), 2), ((), 6)):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn(world, output)
                self.assertIn(everybody, output)
                self.assertEqual(output.count("CHECK FAILED"), failures)
        # The other way round: the WCA ranks somebody in an event of which this build has no result -
        # and therefore no everyone file, which is the second thing to say about it.
        tables = standard_tables()
        tables["ranks_single"].append([4000, ANN, "444", 1, 1, 1])
        code, output = self.build(self.export(tables), "--regions", "world")
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 444 single world: 0 row(s) only in this build [], 1 only in the WCA table "
                      "[(1, '2010ALFA01', 4000)]", output)
        self.assertIn("CHECK FAILED: 444 single, everybody: 0 row(s) of the WCA table differ from the everyone file [] "
                      "(person, then best / world / continent / country rank there and here), 1 person(s) only in the "
                      "WCA table ['2010ALFA01'], 0 only in the everyone file []", output)
        self.assertEqual(output.count("CHECK FAILED"), 2)

    def test_a_countries_table_that_lost_its_rows(self) -> None:
        # A result names its country by an id; the ISO code (the name of the national ranking's file) and
        # the continent are in the countries table. Without them only the world rankings could be built,
        # and the comparison with the WCA's regional ranks would have nothing on either side.
        tables = standard_tables()
        del tables["countries"][1:]
        damaged = self.export(tables, name="no-countries.zip")
        hole = ("CHECK FAILED: 20 successful result(s) were set for 4 country id(s) that are missing from the countries "
                "table, e.g. ['Poland', 'USA', 'Germany', 'Japan']: they would count for the world rankings only")
        # The competition files need the table twice: for the name of the country a competition took
        # place in (all eight in Poland), and for the countries of the people in them (18, see META).
        hosts = ("CHECK FAILED: 8 competition(s) took place in 1 country id(s) that the countries table has no name "
                 "for, e.g. ['Poland']: the id would stand in for the name")
        people = ("CHECK FAILED: 18 time(s) somebody in a competition file stands for one of 4 country id(s) that are "
                  "missing from the countries table, e.g. ['Germany', 'Japan', 'Poland', 'USA']: a psych sheet could "
                  "not tell which country that is")
        code, output = self.build(damaged)
        self.assert_nothing_written(code, output)
        self.assertIn(hole, output)
        self.assertIn("checked single rankings against ranks_single: 3 world, 0 continental and national (0 places) - "
                      "1 MISMATCH(ES)", output)
        self.assertIn("CHECK FAILED: the continental and national single rankings could not be compared with the "
                      "ranks_single table: there are none", output)
        self.assertIn("CHECK FAILED: the continental and national average rankings could not be compared with the "
                      "ranks_average table: there are none", output)
        self.assertIn(hosts, output)
        self.assertIn(people, output)
        self.assertEqual(output.count("CHECK FAILED"), 5)
        code, output = self.build(damaged, "--no-competitions")
        self.assert_nothing_written(code, output)
        self.assertEqual(output.count("CHECK FAILED"), 3)
        # A world-only build has no use for the continents, but meta.json would describe the countries wrongly.
        code, output = self.build(damaged, "--regions", "world")
        self.assert_nothing_written(code, output)
        self.assertIn(hole, output)
        self.assertIn(hosts, output)
        self.assertIn(people, output)
        self.assertEqual(output.count("CHECK FAILED"), 3)
        code, output = self.build(damaged, "--regions", "world", "--no-competitions")
        self.assert_nothing_written(code, output)
        self.assertEqual(output.count("CHECK FAILED"), 1)

        # Over a complete build the second lock holds as well, whatever --allow-mismatch says: the world's rows
        # are all there, but most of the rows and files for all regions together are not. Of the 19 files
        # that any build of the story has, the three of the world and meta.json are left; of the two deeper
        # files the one of the world, with 19 of the 34 rows. The everyone files are as they were, and
        # there are as many competition files with as many entries as before.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        code, output = self.build(damaged, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertIn(hole, output)
        self.assertIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertIn("20 ranking rows for all regions together, the previous build had 69", output)
        self.assertIn("4 files, the previous build had 19 (not counting deeper, everyone and competition files)", output)
        self.assertIn("19 rows in the deeper files, the previous build had 34", output)
        # Not the events, not the world's rows, not the everyone files, not the competition files:
        self.assertEqual(output.count("the previous build had"), 3)
        self.assertIn("Nothing was written because this build is over 10 % smaller", output)
        self.assertEqual(snapshot(self.out), before)
        code, output = self.build(damaged, "--allow-shrink")
        self.assertEqual(code, 1, output)
        self.assertIn("Nothing was written because a check failed", output)
        self.assertEqual(snapshot(self.out), before)
        # With both keys it is written, and the exit code still says that something is wrong.
        code, output = self.build(damaged, "--allow-mismatch", "--allow-shrink")
        self.assertEqual(code, 1, output)
        self.assertEqual(output.count("CHECK FAILED"), 5)
        self.assertEqual(listing(self.out), sorted(["222/world.json", "333/world.json", "333/world.deep.json",
                                                    "magic/world.json", "manifest.json", "meta.json"] + EVERYONE_FILES
                                                   + COMPETITION_FILES))
        meta = read_json(self.out, "meta.json")
        self.assertEqual(meta["countries"]["Japan"], ["Japan", "", ""])
        self.assertEqual((meta["totals"]["regionRows"], meta["totals"]["deepRows"], meta["totals"]["everyoneRows"],
                          meta["totals"]["files"]), (20, 19, 25, 18))
        # The id of a country stands in for the name that the table does not have.
        index = read_json(self.out, "competitions", "index.json")
        self.assertEqual((index["countries"], index["countryNames"]), (["Poland"], ["Poland"]))
        self.assertEqual(read_json(self.out, "competitions", "BetaCup2010.json")["countryName"], "Poland")
        # Built without the further files, the same export is refused for the standard files alone.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        self.assertNotIn("SMALLER", output)
        for options in ((), ("--no-competitions",)):
            code, output = self.build(damaged, "--allow-mismatch", "--deep", 0, "--no-everyone", *options)
            self.assertEqual(code, 1, output)
            self.assertIn("4 files, the previous build had 19 (not counting deeper, everyone and competition files)", output)
            self.assertEqual(output.count("the previous build had"), 2)
            self.assertIn("Nothing was written because this build is over 10 % smaller", output)

    def test_a_country_that_is_missing_from_the_countries_table(self) -> None:
        # One row is enough. Japan is Gus's country; the WCA's table ranks him first in Asia and in Japan,
        # this build would have neither ranking - and the comparison would skip both without a word,
        # because it cannot tell where somebody from an unknown country belongs.
        tables = standard_tables()
        without(tables, "countries", lambda row: row["id"] != "Japan")
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 1 successful result(s) were set for 1 country id(s) that are missing from the "
                      "countries table, e.g. ['Japan']", output)
        # ... and the file of BetaCup2010 would list him for a country that nothing can put a name to.
        self.assertIn("CHECK FAILED: 1 time(s) somebody in a competition file stands for one of 1 country id(s) that "
                      "are missing from the countries table, e.g. ['Japan']", output)
        self.assertEqual(output.count("CHECK FAILED"), 2)

    def test_a_missing_country_that_only_the_further_files_would_show(self) -> None:
        # Hal, who lives in Germany, has one result: a 20.00 at ZetaOpen2011 for "Atlantis", a country the
        # countries table does not have. It is seventh in the world, so no standard file of a top 3 lists
        # it; the deeper file of the world does, and the everyone file counts it under the id of that
        # country. The hole in the table is a failed check whichever of these files are built.
        hal = "2011HOTE01"
        tables = standard_tables()
        tables["persons"].append(["Hal Hotel", "m", hal, 1, "Germany"])
        tables["results"].append([95, 9, 2000, 0, "ZetaOpen2011", "f", "333", "Hal Hotel", hal, "a", "NULL", "NULL",
                                  "Atlantis"])
        tables["ranks_single"].append([2000, hal, "333", 7, 0, 0])      # no rank in Europe or Germany: no result for them
        export = self.export(tables)
        hole = ("CHECK FAILED: 1 successful result(s) were set for 1 country id(s) that are missing from the countries "
                "table, e.g. ['Atlantis']: they would count for the world rankings only")
        # The file of ZetaOpen2011 shows him as well, on the sheet of that event: a second thing the hole spoils.
        sheet = ("CHECK FAILED: 1 time(s) somebody in a competition file stands for one of 1 country id(s) that are "
                 "missing from the countries table, e.g. ['Atlantis']: a psych sheet could not tell which country that is")
        for options in ((), ("--deep", 0), ("--no-everyone",), ("--deep", 0, "--no-everyone"), ("--skip-verify",),
                        ("--regions", "world"), ("--selftest", 20)):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn(hole, output)
                self.assertIn(sheet, output)
                self.assertEqual(output.count("CHECK FAILED"), 2)
                code, output = self.build(export, "--no-competitions", *options)
                self.assert_nothing_written(code, output)
                self.assertIn(hole, output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        # Told to write all the same, the build has the result where it belongs, and meta.json says that
        # this country counts for the world and for nothing else.
        code, output = self.build(export, "--allow-mismatch", "--selftest", 20)
        self.assertEqual(code, 1, output)
        self.assertEqual(output.count("CHECK FAILED"), 2)
        self.assertEqual(listing(self.out), FILES)
        zeta = read_json(self.out, "competitions", "ZetaOpen2011.json")
        self.assertEqual((zeta["countries"], zeta["persons"]),
                         (["Atlantis", "Germany"], [[EVE, NAMES[EVE], 1], [hal, "Hal Hotel", 0]]))
        self.assertEqual(read_json(self.out, "333", "world.json")["countries"], ["Poland", "USA", "Germany"])
        deep = read_json(self.out, "333", "world.deep.json")
        self.assertEqual(deep["countries"], ["Poland", "USA", "Germany", "Atlantis"])
        self.assertEqual(deep["persons"][-1], [hal, "Hal Hotel"])
        self.assertEqual(read_json(self.out, "333", "everyone.single.json")["countries"],
                         ["Atlantis", "Germany", "Poland", "USA"])
        self.assertEqual(read_json(self.out, "meta.json")["countries"], {**META["countries"], "Atlantis": ["Atlantis", "", ""]})
        with mock.patch.dict(REGIONS_OF, {"Atlantis": ("world",)}):
            self.assertEqual(place_in(self.out, "333", "single", "world", "2011-06-10", 2000), (6, 1, 7))
            self.assertEqual(place_in(self.out, "333", "single", "europe", "2011-06-10", 2000), (5, 0, 5))
            self.assertEqual(place_in(self.out, "333", "single", "DE", "2011-06-10", 2000), (3, 0, 3))
        # Without the further files nothing mentions that country, and the hole is one all the same.
        code, output = self.build(export, "--allow-mismatch", "--deep", 0, "--no-everyone")
        self.assertEqual(code, 1, output)
        self.assertIn(hole, output)
        self.assertEqual(read_json(self.out, "meta.json")["countries"], META["countries"])

    def test_a_country_without_a_usable_iso_code(self) -> None:
        # The ISO code is the name of the file of a national ranking. No code, something that is no code
        # or the code of another country: no file, and again nothing the ranks comparison could notice.
        for iso2 in ("", "NULL", "J1", "JPN", "J", "PL"):
            with self.subTest(iso2=iso2):
                tables = standard_tables()
                set_cells(tables, "countries", "Japan", iso2=iso2)
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 successful result(s) were set for 1 country(ies) without a usable ISO "
                              f"code (two letters that no other country has), e.g. Japan ('{iso2}'): no national "
                              "ranking would be built for them", output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        # Small letters and blanks around the code are no reason to refuse it.
        tables = standard_tables()
        set_cells(tables, "countries", "Japan", iso2=" jp ")
        code, output = self.build(self.export(tables), "--regions", "continents")
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "meta.json")["countries"]["Japan"], ["Japan", "JP", "asia"])

    def test_a_continents_table_that_lost_rows(self) -> None:
        # All of them: there would be national rankings but no continental ones, and the WCA's continent
        # ranks would be compared with nothing.
        tables = standard_tables()
        del tables["continents"][1:]
        code, output = self.build(self.export(tables))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 20 successful result(s) were set for 4 country(ies) whose continent is not in the "
                      "continents table or has no name there, e.g. Poland ('_Europe'), USA ('_North America'), "
                      "Germany ('_Europe'), Japan ('_Asia'): no continental ranking would list them", output)
        self.assertEqual(output.count("CHECK FAILED"), 1)
        # One of them: Asia. Its ranking of event 222 would simply not be there.
        for change in ("the row is gone", "the continent has no name"):
            with self.subTest(change=change):
                tables = standard_tables()
                if change == "the row is gone":
                    without(tables, "continents", lambda row: row["id"] != "_Asia")
                else:
                    set_cells(tables, "continents", "_Asia", name="")
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 successful result(s) were set for 1 country(ies) whose continent is not in "
                              "the continents table or has no name there, e.g. Japan ('_Asia')", output)
                self.assertEqual(output.count("CHECK FAILED"), 1)

    def test_an_event_that_is_missing_from_the_events_table(self) -> None:
        # The name of an event, how its results are written (a time, a number of moves ...) and whether it
        # is still an official event stand in the events table and nowhere else.
        tables = standard_tables()
        without(tables, "events", lambda row: row["id"] != "magic")
        export = self.export(tables)
        for options in ((), ("--skip-verify",), ("--regions", "world")):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 4 successful result(s) belong to 1 event(s) that are missing from the "
                              "events table, e.g. ['magic']: the name, the format and the rank of such an event "
                              "would be guesses", output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        del tables["events"][1:]
        code, output = self.build(self.export(tables, name="no-events.zip"))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 20 successful result(s) belong to 3 event(s) that are missing from the events "
                      "table, e.g. ['222', '333', 'magic']", output)

    def test_a_round_type_that_is_missing_from_the_round_types_table(self) -> None:
        # The rank of a round type says which of two rounds of a competition came first, and with that
        # which of two equal results of one day is shown (see the story: Ann's two rounds at AlphaOpen2010,
        # types d and 2). Without the row of type d nothing says so; the self-test cannot know better.
        # The competition files need the rank for one more thing: the place somebody finished in is that
        # of their last round. Ann is the only one with two rounds of an event at one competition.
        tables = standard_tables()
        without(tables, "round_types", lambda row: row["id"] != "d")
        export = self.export(tables)
        for options in ((), ("--skip-verify", "--selftest", 30)):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 3 successful result(s) have a round type that is missing from the "
                              "round_types table, e.g. ['d']: its rank says which of two equal results of one day "
                              "comes first", output)
                self.assertIn("CHECK FAILED: 1 time(s) somebody has several rows in one event of a competition and one "
                              "of a round type that is missing from the round_types table, e.g. ['d']: the place they "
                              "finished in is that of their last round, and the rank of the round type says which one "
                              "that is", output)
                self.assertEqual(output.count("CHECK FAILED"), 2)
                code, output = self.build(export, "--no-competitions", *options)
                self.assert_nothing_written(code, output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        del tables["round_types"][1:]
        code, output = self.build(self.export(tables, name="no-round-types.zip"))
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 20 successful result(s) have a round type that is missing from the round_types "
                      "table, e.g. ['0', '1', '2', 'd', 'f']", output)
        self.assertIn("CHECK FAILED: 1 time(s) somebody has several rows in one event of a competition and one of a "
                      "round type that is missing from the round_types table, e.g. ['2', 'd']", output)
        # The round of a result that is in no ranking anyway (Cy's DNF, here the only result of a semi final)
        # is nobody's loss - on his sheet neither: it is his only row there, so the place is that row's.
        tables = standard_tables()
        set_cells(tables, "results", "61", round_type_id="3")
        without(tables, "round_types", lambda row: row["id"] != "3")
        code, output = self.build(self.export(tables, name="semi-final.zip"), "--regions", "world")
        self.assertEqual(code, 0, output)
        self.assertNotIn("WARNING", output)
        self.assertEqual(read_json(self.out, "competitions", "EtaOpen2011.json")["events"][0]["f"], [1])

    def test_people_who_are_missing_from_the_persons_table(self) -> None:
        # The persons table gives a person's current name and country. Without Gus's row he would be shown
        # under the name of his first result, and the WCA's ranks for Asia and Japan would go unchecked.
        tables = standard_tables()
        without(tables, "persons", lambda row: row["wca_id"] != GUS)
        export = self.export(tables)
        for options in ((), ("--skip-verify",), ("--regions", "world")):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: the persons table lacks 1 of the 7 people in the rankings, e.g. "
                              "['2010GOLF01']: they would be shown under the name of their first result, and the "
                              "WCA's regional ranks cannot be compared for somebody without a current country", output)
                # The competition files name everybody who took part: that is a second place to miss him in.
                self.assertIn("CHECK FAILED: the persons table lacks 1 of the 7 people in the competition files, e.g. "
                              "['2010GOLF01']: they would be shown under the name of one of their results", output)
                self.assertEqual(output.count("CHECK FAILED"), 2)
                code, output = self.build(export, "--no-competitions", *options)
                self.assert_nothing_written(code, output)
                self.assertEqual(output.count("CHECK FAILED"), 1)

        # A persons table without any row: nobody has a current country, so nobody's regional rank can
        # be compared - which is no reason to call that comparison a success.
        del tables["persons"][1:]
        export = self.export(tables, name="no-persons.zip")
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the persons table lacks 7 of the 7 people in the rankings, e.g. ['2010ALFA01', "
                      "'2010BETA01', '2010CHAR01', '2010DELT01', '2010ECHO01']", output)
        self.assertIn("checked single rankings against ranks_single: 3 world, 12 continental and national (0 places) - "
                      "1 MISMATCH(ES)", output)
        self.assertIn("CHECK FAILED: the continental and national single rankings could not be compared with the "
                      "ranks_single table: none of the 12 lists anybody under the country the persons table gives "
                      "them", output)
        self.assertIn("CHECK FAILED: the continental and national average rankings could not be compared with the "
                      "ranks_average table: none of the 5 lists anybody under the country the persons table gives "
                      "them", output)
        self.assertIn("CHECK FAILED: the persons table lacks 7 of the 7 people in the competition files, e.g. "
                      "['2010ALFA01', '2010BETA01', '2010CHAR01', '2010DELT01', '2010ECHO01']", output)
        self.assertEqual(output.count("CHECK FAILED"), 4)

    def test_somebody_without_a_persons_row_who_is_in_no_ranking(self) -> None:
        # Hal's only result, 20.00 for Germany at ZetaOpen2011, is fourth in Germany that day and further
        # down everywhere else (seventh in the world, where the WCA's table has him). In a top 3 without
        # longer lists his name is shown nowhere and his regional ranks are compared nowhere: a line in
        # the log, no failed check - with or without the everyone files, which name nobody. The file of
        # the competition is another matter: it names everybody who took part, so these builds are
        # made without the competition files.
        tables = standard_tables()
        tables["results"].append([95, 9, 2000, 0, "ZetaOpen2011", "f", "333", "Hal Hotel", "2011HOTE01", "a", "NULL",
                                  "NULL", "Germany"])
        tables["ranks_single"].append([2000, "2011HOTE01", "333", 7, 6, 4])
        export = self.export(tables)
        in_a_competition_file = ("CHECK FAILED: the persons table lacks 1 of the 8 people in the competition files, e.g. "
                                 "['2011HOTE01']: they would be shown under the name of one of their results")
        for options in (("--deep", 0), ("--deep", 0, "--no-everyone")):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn(in_a_competition_file, output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
                code, output = self.build(export, "--no-competitions", *options)
                self.assertEqual(code, 0, output)
                self.assertNotIn("CHECK FAILED", output)
                self.assertIn("WARNING: the persons table lacks 1 of the people who have results; none of them is in a "
                              "ranking", output)
                self.assertEqual(read_json(self.out, "333", "DE.json"), FILE_333_DE)
                if "--no-everyone" not in options:
                    # His result counts like anybody's: the last of seven in the world, of four in Germany.
                    self.assertIn("checked everybody's single bests against ranks_single: 13 people in 3 event(s) - OK",
                                  output)
                    self.assertEqual(place_in(self.out, "333", "single", "world", "2011-06-10", 2000), (6, 1, 7))
                    self.assertEqual(place_in(self.out, "333", "single", "DE", "2011-06-10", 2000), (3, 1, 4))
                remove_folder(self.out)
        # The longer lists are another matter. A top 1,000 is everybody here, so the deeper files of the
        # world, of Europe and of Germany list Hal - and somebody a ranking lists needs that row.
        for options in ((), ("--no-everyone",), ("--skip-verify",), ("--deep", 4)):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: the persons table lacks 1 of the 8 people in the rankings, e.g. "
                              "['2011HOTE01']: they would be shown under the name of their first result", output)
                self.assertIn(in_a_competition_file, output)
                self.assertEqual(output.count("CHECK FAILED"), 2)
                code, output = self.build(export, "--no-competitions", *options)
                self.assert_nothing_written(code, output)
                self.assertEqual(output.count("CHECK FAILED"), 1)
        # Told to write all the same, the build shows him under the name of his result.
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(dict(read_json(self.out, "333", "DE.deep.json")["persons"])["2011HOTE01"], "Hal Hotel")
        self.assertNotIn("2011HOTE01", dict(read_json(self.out, "333", "DE.json")["persons"]))
        self.assertEqual(read_json(self.out, "competitions", "ZetaOpen2011.json")["persons"],
                         [[EVE, NAMES[EVE], 0], ["2011HOTE01", "Hal Hotel", 0]])

    def test_allow_mismatch_writes_in_spite_of_such_holes(self) -> None:
        # Four holes at once: Asia is missing from the continents table, magic from the events table, the
        # round type d from the round_types table, Bob and Gus from the persons table. --allow-mismatch
        # writes what can be written and still ends with exit code 1. Two of the holes show in the
        # competition files as well.
        tables = standard_tables()
        without(tables, "continents", lambda row: row["id"] != "_Asia")
        without(tables, "events", lambda row: row["id"] != "magic")
        without(tables, "round_types", lambda row: row["id"] != "d")
        without(tables, "persons", lambda row: row["wca_id"] not in (BOB, GUS))
        code, output = self.build(self.export(tables), "--allow-mismatch")
        self.assertEqual(code, 1, output)
        for hole in ("4 successful result(s) belong to 1 event(s) that are missing from the events table",
                     "3 successful result(s) have a round type that is missing from the round_types table",
                     "1 successful result(s) were set for 1 country(ies) whose continent is not in the continents table",
                     "the persons table lacks 2 of the 7 people in the rankings, e.g. ['2010BETA01', '2010GOLF01']",
                     "1 time(s) somebody has several rows in one event of a competition and one of a round type that "
                     "is missing from the round_types table, e.g. ['d']",
                     "the persons table lacks 2 of the 7 people in the competition files, e.g. ['2010BETA01', "
                     "'2010GOLF01']"):
            self.assertIn("CHECK FAILED: " + hole, output)
        self.assertEqual(output.count("CHECK FAILED"), 6)
        self.assertNotIn("Nothing was written", output)
        # No ranking for Asia; everything else is there.
        self.assertEqual(listing(self.out), [name for name in FILES if name != "222/asia.json"])
        meta = read_json(self.out, "meta.json")
        self.assertEqual(meta["continents"], {"europe": "Europe", "north-america": "North America"})
        self.assertEqual(meta["countries"]["Japan"], ["Japan", "JP", ""])
        # The event without a row is published under its id, as an event that is no longer official.
        self.assertEqual([(event["id"], event["name"], event["format"], event["retired"]) for event in meta["events"]],
                         [("333", "3x3x3 Cube", "time", False), ("222", "2x2x2 Cube", "time", False),
                          ("magic", "magic", "time", True)])
        # Who has no row in the persons table is called what the results table calls them in their first
        # result (Bob: Robert), with the escapes of that table decoded (Gus).
        self.assertEqual(meta["totals"]["persons"], 5)
        self.assertEqual(dict(read_json(self.out, "333", "US.json")["persons"]), {CY: "Cy Char", BOB: "Robert Beta"})
        self.assertEqual(dict(read_json(self.out, "222", "JP.json")["persons"]), {GUS: "Gus\nGolf"})
        # The competition files call them the same, at every competition (Bob was no Robert any more at Epsilon).
        self.assertEqual(read_json(self.out, "competitions", "EpsilonOpen2011.json")["persons"][1], [BOB, "Robert Beta", 0])
        self.assertEqual(read_json(self.out, "competitions", "BetaCup2010.json")["persons"][2], [GUS, "Gus\nGolf", 0])
        # A round of a type without a row counts as the first of its competition: of Ann's two equal
        # results at AlphaOpen2010 the one of type d is shown, with its NR, as in the story.
        self.assertEqual(read_json(self.out, "333", "PL.json"), FILE_333_PL)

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
        # Why a build is empty is said before that: here every result was left out, because the
        # competitions table has lost its rows (Cy's DNF at EtaOpen2011 is no successful result).
        undated = standard_tables()
        del undated["competitions"][1:]
        code, output = self.build(self.export(undated, name="empty.zip"), "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertIn("CHECK FAILED: 20 successful result(s) of 7 competition(s) were left out because the competition "
                      "is missing from the competitions table", output)
        self.assertIn("Nothing was written: this export yields no event and no ranking row", output)
        self.assertEqual(snapshot(self.out), before)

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
        # Every competition of the story held event 333, so each of them still has a file; six of the
        # 20 people on their sheets were on those of the other two events.
        self.assertIn("14 entries on the sheets of the competition files, the previous build had 20", output)
        self.assertNotIn("competition files, the previous build had 8", output)
        self.assertIn("Nothing was written because this build is over 10 % smaller", output)
        self.assertEqual(snapshot(self.out), before)
        code, output = self.build(smaller, "--allow-mismatch")            # not the right key for this lock
        self.assertEqual(code, 1, output)
        self.assertEqual(snapshot(self.out), before)

        code, output = self.build(smaller, "--allow-shrink")
        self.assertEqual(code, 0, output)
        self.assertIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertEqual(listing(self.out), [name for name in FILES
                                             if name.startswith(("333/", "competitions/")) or "/" not in name])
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
        # The meta.json of a build with everything counts all of its files, and says of each further kind how many it
        # has - seven of everybody's rounds, and seven of their solves. All of them are taken off again: the whole
        # story without them is no smaller than that build, with its 19 files that every build has.
        whole = os.path.join(self.tmp, "everything", "meta.json")
        code, output = self.build(self.export(), WITH_PERSONS, WITH_STATS, out=os.path.dirname(whole))
        self.assertEqual(code, 0, output)
        history = read_json(whole)["history"]
        self.assertEqual((history["files"], history["solves"]["files"]), (7, 7))
        self.assertEqual(log_of(build_data.read_previous_meta, whole)[0]["files"], 19)
        code, output = self.build(self.export(), "--previous-meta", whole)
        self.assertEqual(code, 0, output)
        self.assertNotIn("SMALLER", output)

    def previous_builds(self) -> dict:
        """Build the story twice, elsewhere; returns {what kind of build: the path of its meta.json}.

        "before the further files" is the meta.json of the version of this script that knew neither
        deeper nor everyone nor competition files, which is what a site has online when its first
        build with them is made: it says nothing about such files. "with them" is one that this
        version wrote.
        """
        paths = {}
        for name, options in (("before the further files", ("--deep", 0, "--no-everyone", "--no-competitions")),
                              ("with them", ())):
            folder = os.path.join(self.tmp, name)
            code, output = self.build(self.export(), *options, out=folder)
            self.assertEqual(code, 0, output)
            paths[name] = os.path.join(folder, "meta.json")
        meta = read_json(paths["before the further files"])
        del meta["maxTopN"], meta["totals"]["deepRows"], meta["totals"]["everyoneRows"], meta["pending"]["days"]
        self.assertEqual(list(meta), ["schema", "generatedAt", "export", "topN", "regionLevels", "firstDay", "lastDay",
                                      "lastResultDay", "totals", "pending", "events", "countries", "continents"])
        self.assertEqual(meta["totals"], {"results": 21, "competitions": 8, "persons": 7, "keptRows": 20, "regionRows": 69,
                                          "files": 19})
        with open(paths["before the further files"], "w", encoding="utf-8") as handle:
            json.dump(meta, handle)
        return paths

    def test_the_first_build_with_further_files_is_not_taken_for_a_larger_one(self) -> None:
        # A build is held against the previous one by the files that any build has. Counted with its
        # fifteen further files, a build that lost standard files would still look as large as one without them.
        previous = self.previous_builds()
        size = {"events": 3, "keptRows": 20, "topN": TOP, "regionRows": 69, "files": 19, "regionLevels": "all"}
        self.assertEqual(log_of(build_data.read_previous_meta, previous["before the further files"]),
                         ({**size, "maxTopN": None, "deepRows": None, "everyoneRows": None, "competitions": None,
                           "competitionEntries": None}, ""))
        self.assertEqual(log_of(build_data.read_previous_meta, previous["with them"]),
                         ({**size, "maxTopN": 1000, "deepRows": 34, "everyoneRows": 25, "competitions": 8,
                           "competitionEntries": 20}, ""))
        # One country less in the countries table, Japan: the rankings of Asia and of Japan for event 222
        # are gone. That leaves 17 of the 19 standard files, records files and meta.json - but 32 files in
        # all, more than the 19 the build before the further files had - and all rows but two. The
        # competition files do not depend on that table: as many of them, with as many entries.
        tables = standard_tables()
        without(tables, "countries", lambda row: row["id"] != "Japan")
        lost = self.export(tables, name="lost.zip")
        for name, meta in previous.items():
            with self.subTest(previous=name):
                # The story itself goes through without a word, with the further files and without them.
                for options in ((), ("--deep", 0), ("--no-everyone",), ("--no-competitions",), ("--deep", 0, "--no-everyone"),
                                ("--deep", 0, "--no-everyone", "--no-competitions")):
                    code, output = self.build(self.export(), "--previous-meta", meta, *options)
                    self.assertEqual(code, 0, output)
                    self.assertNotIn("SMALLER", output)
                    self.assertNotIn("NOTE", output)
                    remove_folder(self.out)
                for options in ((), ("--deep", 0, "--no-everyone"), ("--deep", 0, "--no-everyone", "--no-competitions")):
                    code, output = self.build(lost, "--previous-meta", meta, "--allow-mismatch", *options)
                    self.assert_nothing_written(code, output)
                    self.assertIn("17 files, the previous build had 19 (not counting deeper, everyone and competition "
                                  "files)", output)
                    self.assertEqual(output.count("the previous build had"), 1)
                    self.assertIn("Nothing was written because this build is over 10 % smaller", output)
                code, output = self.build(lost, "--previous-meta", meta, "--allow-mismatch", "--allow-shrink")
                self.assertEqual(code, 1, output)
                self.assertEqual(listing(self.out), [file for file in FILES if file not in ("222/JP.json", "222/asia.json")])
                self.assertEqual(read_json(self.out, "meta.json")["totals"]["files"], 32)
                remove_folder(self.out)

    def test_fewer_entries_in_the_everyone_files(self) -> None:
        # The story without four results that never made the top 3 of the world: Dee's 13.00, Bob's 10.50
        # and Eve's two 12.00. Everybody's best is what it was, so the WCA's tables still fit - but six of
        # the 25 improvements of a personal best are gone (10 + 9 of event 333 are 7 + 6 now).
        previous = self.previous_builds()
        tables = standard_tables()
        without(tables, "results", lambda row: row["id"] not in (14, 21, 22, 25))
        fewer = self.export(tables, name="fewer.zip")
        # A build for the world alone: its rows and files for all regions say nothing next to those of a
        # build for all regions, and of the world's 20 rows only Bob's 12.80 average is missing. The
        # entries of the everyone files are the number that shows what happened - and so are the
        # competition files, which list everybody who has a result row: four of the 20 entries on their
        # sheets are gone, and with Eve's the only row of GammaTwin2010, which has no file any more.
        code, output = self.build(fewer, "--regions", "world", "--previous-meta", previous["with them"])
        self.assert_nothing_written(code, output)
        self.assertIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertIn("19 entries in the everyone files, the previous build had 25", output)
        self.assertIn("7 competition files, the previous build had 8", output)
        self.assertIn("16 entries on the sheets of the competition files, the previous build had 20", output)
        self.assertEqual(output.count("the previous build had"), 3)
        self.assertEqual(output.count("NOTE: "), 1)                 # the two were made for different regions
        self.assertIn("Nothing was written because this build is over 10 % smaller", output)
        # Without competition files the entries of the everyone files are the only number left to show it.
        code, output = self.build(fewer, "--regions", "world", "--previous-meta", previous["with them"], "--no-competitions")
        self.assert_nothing_written(code, output)
        self.assertIn("19 entries in the everyone files, the previous build had 25", output)
        self.assertEqual(output.count("the previous build had"), 1)
        code, output = self.build(fewer, "--regions", "world", "--previous-meta", previous["with them"], "--allow-shrink")
        self.assertEqual(code, 0, output)
        meta = read_json(self.out, "meta.json")
        self.assertEqual((meta["totals"]["keptRows"], meta["totals"]["everyoneRows"]), (19, 19))
        self.assertEqual((meta["competitions"]["count"], meta["competitions"]["entries"]), (7, 16))
        remove_folder(self.out)
        # Where one of the two builds has neither everyone nor competition files there is nothing of
        # these kinds to compare.
        for meta, options in ((previous["with them"], ("--no-everyone", "--no-competitions")),
                              (previous["before the further files"], ())):
            with self.subTest(options=options):
                code, output = self.build(fewer, "--regions", "world", "--previous-meta", meta, *options)
                self.assertEqual(code, 0, output)
                self.assertNotIn("SMALLER", output)
                remove_folder(self.out)
        # For all regions the same export is refused whatever the previous build was: Germany's and
        # Europe's lists are shorter too (333: 6 + 6 rows of Germany are 3 + 3, 7 + 7 of Europe are 5 + 4,
        # 7 averages of the world are 6). No list is longer than its top 3 any more, so there is no deeper
        # file left - which a previous build that had some shows as well, next to the numbers of its
        # everyone and competition files.
        for name, meta in previous.items():
            with self.subTest(previous=name):
                code, output = self.build(fewer, "--previous-meta", meta)
                self.assert_nothing_written(code, output)
                self.assertIn("57 ranking rows for all regions together, the previous build had 69", output)
                if name == "with them":
                    self.assertIn("0 rows in the deeper files, the previous build had 34", output)
                    self.assertIn("19 entries in the everyone files, the previous build had 25", output)
                    self.assertIn("7 competition files, the previous build had 8", output)
                    self.assertIn("16 entries on the sheets of the competition files, the previous build had 20", output)
                self.assertEqual(output.count("the previous build had"), 5 if name == "with them" else 1)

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
        size = {"events": 2, "keptRows": 16, "topN": TOP, "regionRows": None, "files": None, "regionLevels": None,
                "maxTopN": None, "deepRows": None, "everyoneRows": None, "competitions": None, "competitionEntries": None}
        self.assertEqual(log_of(build_data.read_previous_meta, previous), (size, ""))
        # The numbers for all regions together are read with the same suspicion; what is unusable is left out.
        for more, expected in (
                ({"regionLevels": "all", "totals": {"keptRows": 16, "regionRows": 50, "files": 12}},
                 {"regionRows": 50, "files": 12, "regionLevels": "all"}),
                ({"regionLevels": "continents", "totals": {"keptRows": 16, "regionRows": "50", "files": 12.5}},
                 {"regionLevels": "continents"}),
                ({"regionLevels": "everything", "totals": {"keptRows": 16, "regionRows": -50, "files": True}}, {}),
                ({"regionLevels": ["all"], "totals": {"keptRows": 16, "regionRows": None, "files": [12]}}, {}),
                ({"regionLevels": 7, "totals": {"keptRows": 16, "regionRows": {"n": 50}, "files": 0}}, {"files": 0}),
                # So are the numbers of the deeper and of the everyone files.
                ({"maxTopN": 1000, "totals": {"keptRows": 16, "deepRows": 300, "everyoneRows": 400}},
                 {"maxTopN": 1000, "deepRows": 300, "everyoneRows": 400}),
                ({"maxTopN": "1000", "totals": {"keptRows": 16, "deepRows": -300, "everyoneRows": 400.5}}, {}),
                ({"maxTopN": True, "totals": {"keptRows": 16, "deepRows": None, "everyoneRows": [400]}}, {}),
                ({"maxTopN": 0, "totals": {"keptRows": 16, "deepRows": 0, "everyoneRows": 0}},
                 {"maxTopN": 0, "deepRows": 0, "everyoneRows": 0}),
                # "files" counts every file of a build. Its events say which deeper and everyone files there
                # were - here for two regions and for three kinds: these five are taken off, and what is left
                # are the files that any build has.
                ({"totals": {"keptRows": 16, "files": 30},
                  "events": [{"deep": {"world": [9, 9], "europe": [8, 7]}, "everyone": {"single": {}, "average": {}}},
                             {"everyone": {"single": {}}}]},
                 {"files": 25}),
                # What does not have the form of such an entry announces no file ...
                ({"totals": {"keptRows": 16, "files": 30},
                  "events": [{"deep": 2, "everyone": ["single", "average"]}, {"deep": None, "everyone": "both"}, "333", None, 7]},
                 {"events": 5, "files": 30}),
                # ... and more announced files than there are files at all leave nothing to go by.
                ({"totals": {"keptRows": 16, "files": 4},
                  "events": [{"deep": {"world": [9, 9], "europe": [8, 7]}, "everyone": {"single": {}, "average": {}}},
                             {"everyone": {"single": {}}}]},
                 {"files": None}),
                # The competition files: how many there are and how many entries their sheets have. The
                # files themselves and their index are taken off "files" like the others: 7 + 1 of the 30.
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": 7, "entries": 40, "people": 35,
                                                                             "bytes": 9000}},
                 {"competitions": 7, "competitionEntries": 40, "files": 22}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": 0, "entries": 0}},
                 {"competitions": 0, "competitionEntries": 0, "files": 29}),
                ({"totals": {"keptRows": 16, "files": 30},
                  "events": [{"deep": {"world": [9, 9]}, "everyone": {"single": {}}}],
                  "competitions": {"count": 7, "entries": 40}},
                 {"events": 1, "competitions": 7, "competitionEntries": 40, "files": 20}),
                # What is no such block, or holds no such numbers, announces nothing ...
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": [7, 40]}, {"files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": 7}, {"files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": None}, {"files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": "7", "entries": -40}}, {"files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": True, "entries": 40.5}}, {"files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": 7.0, "entries": 40}},
                 {"competitionEntries": 40, "files": 30}),
                ({"totals": {"keptRows": 16, "files": 30}, "competitions": {"count": 7, "entries": [40]}},
                 {"competitions": 7, "files": 22}),
                # ... and more of them than there are files leave nothing to go by here either.
                ({"totals": {"keptRows": 16, "files": 7}, "competitions": {"count": 7, "entries": 40}},
                 {"competitions": 7, "competitionEntries": 40, "files": None}),
        ):
            with self.subTest(more=more):
                with open(previous, "w", encoding="utf-8") as handle:
                    json.dump({**good, **more}, handle)
                self.assertEqual(log_of(build_data.read_previous_meta, previous), ({**size, **expected}, ""))
        # What the script itself wrote is read back as what it is. The story: 19 of its 34 files (35 with
        # manifest.json, which is not counted) are neither deeper nor everyone nor competition files.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        self.assertEqual(log_of(build_data.read_previous_meta, os.path.join(self.out, "meta.json")),
                         ({"events": 3, "keptRows": 20, "topN": TOP, "regionRows": 69, "files": 19, "regionLevels": "all",
                           "maxTopN": 1000, "deepRows": 34, "everyoneRows": 25, "competitions": 8,
                           "competitionEntries": 20}, ""))
        remove_folder(self.out)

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
        # The numbers as build_size() and read_previous_meta() give them: the files are those that any
        # build has, "maxTopN" is the size of the deeper files (the top N itself for a build without them).
        previous = {"events": 20, "keptRows": 1000, "regionRows": 30000, "files": 2000, "topN": 100, "regionLevels": "all",
                    "maxTopN": 1000, "deepRows": 50000, "everyoneRows": 40000, "competitions": 500,
                    "competitionEntries": 60000}
        # A word that only the line about that number has. The first one found counts: the line about the
        # files speaks of competition files as well, and so does the one about the entries on their sheets.
        words = {"event(s)": "events", "world ranking rows": "keptRows", "all regions": "regionRows",
                 "rows in the deeper files": "deepRows", "entries in the everyone files": "everyoneRows",
                 "entries on the sheets": "competitionEntries", "not counting": "files", "competition files": "competitions"}

        def shrunk(**changed) -> tuple:
            """(what a build with these numbers has too little of, the number of notes in the log)"""
            lines, output = log_of(build_data.shrunk_against, previous, {**previous, "everyone": True, **changed})
            return [next(key for word, key in words.items() if word in line) for line in lines], output.count("NOTE: ")

        self.assertEqual(shrunk(), ([], 0))
        self.assertEqual(shrunk(events=18, keptRows=900, regionRows=27000, files=1800, deepRows=45000, everyoneRows=36000,
                                competitions=450, competitionEntries=54000),
                         ([], 0))                                                                    # exactly 10 % less
        self.assertEqual(shrunk(events=17), (["events"], 0))
        self.assertEqual(shrunk(keptRows=899), (["keptRows"], 0))
        self.assertEqual(shrunk(regionRows=26999), (["regionRows"], 0))
        self.assertEqual(shrunk(files=1799), (["files"], 0))
        self.assertEqual(shrunk(deepRows=44999), (["deepRows"], 0))
        self.assertEqual(shrunk(everyoneRows=35999), (["everyoneRows"], 0))
        self.assertEqual(shrunk(competitions=449), (["competitions"], 0))
        self.assertEqual(shrunk(competitionEntries=53999), (["competitionEntries"], 0))
        self.assertEqual(shrunk(events=17, keptRows=899, regionRows=26999, files=1799, deepRows=44999, everyoneRows=35999,
                                competitions=449, competitionEntries=53999),
                         (["events", "keptRows", "regionRows", "files", "deepRows", "everyoneRows", "competitions",
                           "competitionEntries"], 0))
        self.assertEqual(shrunk(events=25, keptRows=5000, regionRows=90000, files=9000, deepRows=99000, everyoneRows=99000,
                                competitions=900, competitionEntries=99000),
                         ([], 0))
        self.assertEqual(build_data.shrunk_against(previous, {**previous, "everyone": True, "events": 2, "keptRows": 345,
                                                              "regionRows": 12345, "files": 23, "deepRows": 6789,
                                                              "everyoneRows": 1234, "competitions": 321,
                                                              "competitionEntries": 4567}),
                         ["2 event(s), the previous build had 20",
                          "345 world ranking rows, the previous build had 1,000",
                          "12,345 ranking rows for all regions together, the previous build had 30,000",
                          "23 files, the previous build had 2,000 (not counting deeper, everyone and competition files)",
                          "6,789 rows in the deeper files, the previous build had 50,000",
                          "1,234 entries in the everyone files, the previous build had 40,000",
                          "321 competition files, the previous build had 500",
                          "4,567 entries on the sheets of the competition files, the previous build had 60,000"])
        # The rows of another top N say nothing, and their files are not compared either; the events are -
        # and so are the entries of the everyone files and the numbers of the competition files, which do
        # not depend on the size of any list.
        self.assertEqual(shrunk(topN=50, keptRows=10, regionRows=10, files=10, deepRows=10), ([], 1))
        self.assertEqual(shrunk(topN=50, events=1, keptRows=10), (["events"], 1))
        self.assertEqual(shrunk(topN=50, keptRows=10, everyoneRows=35999), (["everyoneRows"], 1))
        self.assertEqual(shrunk(topN=50, keptRows=10, competitions=449, competitionEntries=53999),
                         (["competitions", "competitionEntries"], 1))
        # A build for other regions: the world's rows are compared, the numbers for all regions are not,
        # the deeper files (most of them are regional) among them. Everybody is in an everyone file whatever
        # the regions, and every competition has its file.
        self.assertEqual(shrunk(regionLevels="world", regionRows=1000, files=21, deepRows=1000), ([], 1))
        self.assertEqual(shrunk(regionLevels="world", keptRows=10, regionRows=10, files=21), (["keptRows"], 1))
        self.assertEqual(shrunk(regionLevels="world", regionRows=10, everyoneRows=35999), (["everyoneRows"], 1))
        self.assertEqual(shrunk(regionLevels="world", regionRows=10, competitions=449), (["competitions"], 1))
        self.assertEqual(shrunk(regionLevels="world", regionRows=10, competitionEntries=53999), (["competitionEntries"], 1))
        # A previous build that does not say how much it had for all regions (the first version of the script).
        for missing in ("regionRows", "files", "regionLevels"):
            with self.subTest(missing=missing):
                complete = previous[missing]
                previous[missing] = None
                self.assertEqual(shrunk(regionRows=1, files=1, deepRows=1), ([], 1))
                self.assertEqual(shrunk(keptRows=1, regionRows=1, files=1), (["keptRows"], 1))
                self.assertEqual(shrunk(regionRows=1, everyoneRows=1), (["everyoneRows"], 1))
                self.assertEqual(shrunk(regionRows=1, competitions=1), (["competitions"], 1))
                previous[missing] = complete
        # Deeper files for another top M hold other numbers of rows: a note, no comparison.
        self.assertEqual(shrunk(maxTopN=500, deepRows=10), ([], 1))
        self.assertEqual(shrunk(maxTopN=5000, deepRows=10, files=1799), (["files"], 1))
        # A build that is made without deeper files (its "maxTopN" is its top N), without everyone files or
        # without competition files (it has no numbers for them) has nothing of that kind to compare: no
        # line, no note. One that is made with them and has nothing to put into them has shrunk.
        self.assertEqual(shrunk(maxTopN=100, deepRows=0), ([], 0))
        self.assertEqual(shrunk(everyone=False, everyoneRows=0), ([], 0))
        self.assertEqual(shrunk(competitions=None, competitionEntries=None), ([], 0))
        self.assertEqual(shrunk(maxTopN=100, deepRows=0, everyone=False, everyoneRows=0, competitions=None,
                                competitionEntries=None, files=1799), (["files"], 0))
        self.assertEqual(shrunk(deepRows=0), (["deepRows"], 0))
        self.assertEqual(shrunk(everyoneRows=0), (["everyoneRows"], 0))
        self.assertEqual(shrunk(competitions=0, competitionEntries=0), (["competitions", "competitionEntries"], 0))
        # A previous build without such files - or one that does not say: the meta.json of the version of
        # the script that knew neither kind, or one made with --deep 0 or --no-everyone. Its other numbers
        # are compared as ever.
        for without_deeper in ({"maxTopN": None, "deepRows": None}, {"maxTopN": 100, "deepRows": 0},
                               {"maxTopN": None, "deepRows": 50000}, {"maxTopN": 1000, "deepRows": None}):
            with self.subTest(previous=without_deeper):
                complete = dict(previous)
                previous.update(without_deeper)
                self.assertEqual(shrunk(maxTopN=1000, deepRows=10), ([], 0))
                self.assertEqual(shrunk(maxTopN=1000, deepRows=10, regionRows=26999, everyoneRows=35999),
                                 (["regionRows", "everyoneRows"], 0))
                previous.update(complete)
        for without_everyone in (None, 0):
            with self.subTest(previous=without_everyone):
                previous["everyoneRows"] = without_everyone
                self.assertEqual(shrunk(everyoneRows=10), ([], 0))
                self.assertEqual(shrunk(everyoneRows=10, files=1799, deepRows=44999), (["files", "deepRows"], 0))
                previous["everyoneRows"] = 40000
        # The same for the competition files: a previous build that says nothing about them - every build
        # of the versions before they existed, and every one made with --no-competitions - is no reason
        # to hold the first build with them back, and its other numbers are compared as ever.
        previous.update(competitions=None, competitionEntries=None)
        self.assertEqual(shrunk(competitions=1, competitionEntries=1), ([], 0))
        self.assertEqual(shrunk(competitions=1, competitionEntries=1, files=1799, everyoneRows=35999),
                         (["files", "everyoneRows"], 0))
        # One that only says how many files it had is compared by that number alone.
        previous.update(competitions=500, competitionEntries=None)
        self.assertEqual(shrunk(competitions=450, competitionEntries=1), ([], 0))
        self.assertEqual(shrunk(competitions=449, competitionEntries=1), (["competitions"], 0))
        previous.update(competitions=500, competitionEntries=60000)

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
                for table, column in (("events", 0), ("results", 6), ("ranks_single", 2), ("ranks_average", 2)):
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
        self.assertEqual(pending, {"competitions": 2, "fromDay": day_of("2011-05-13"), "toDay": day_of("2011-06-08"),
                                   "days": [[day_of("2011-05-13"), 1], [day_of("2011-06-08"), 1]]})
        self.assertEqual(line, "2 competition(s) that ended between 2011-05-13 and 2011-06-08 have no results in this "
                               "export yet: the rankings from 2011-05-13 on are provisional")

    def test_a_single_competition(self) -> None:
        pending, line = self.pending(("WaitA2011", "2011-05-30", "2011-06-02"))
        self.assertEqual(pending, {"competitions": 1, "fromDay": day_of("2011-06-02"), "toDay": day_of("2011-06-02"),
                                   "days": [[day_of("2011-06-02"), 1]]})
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
                expected = {"competitions": 1, "fromDay": day_of(day), "toDay": day_of(day),
                            "days": [[day_of(day), 1]]} if counts else None
                self.assertEqual(pending, expected)

    def test_cancelled_competitions(self) -> None:
        # The column holds 0 or 1; any number but 0 is taken for "cancelled". NULL or nothing in it is not.
        for cancelled, counts in ((0, True), (1, False), (2, False), ("NULL", True), ("", True)):
            with self.subTest(cancelled=cancelled):
                pending, _line = self.pending(("WaitA2011", "2011-06-04", "2011-06-05", cancelled))
                self.assertEqual(pending, {"competitions": 1, "fromDay": day_of("2011-06-05"), "toDay": day_of("2011-06-05"),
                                           "days": [[day_of("2011-06-05"), 1]]} if counts else None)

    def test_how_many_ended_on_each_day(self) -> None:
        # "days" has one entry per day on which a waiting competition ended, the earliest day first,
        # whatever the order of the table. The page counts from it how many were still waiting on a day.
        pending, _line = self.pending(
            ("WaitA2011", "2011-06-03", "2011-06-05"),
            ("WaitB2011", "2011-05-20", "2011-05-20"),
            ("WaitC2011", "2011-06-05", "2011-06-05"),
            ("WaitD2011", "2011-06-04", "2011-06-05"),
            ("WaitE2011", "2011-05-20", "2011-05-20", 1),       # cancelled
            ("WaitF2011", "2011-05-19", "2011-05-20"),
            ("WaitG2011", "2011-05-31", "2011-05-31"),
        )
        self.assertEqual(pending, {"competitions": 6, "fromDay": day_of("2011-05-20"), "toDay": day_of("2011-06-05"),
                                   "days": [[day_of("2011-05-20"), 2], [day_of("2011-05-31"), 1], [day_of("2011-06-05"), 3]]})

    def test_a_competitions_table_without_the_cancelled_column(self) -> None:
        # Only this count looks at the column. An export without it is built all the same, with a
        # warning, and Lambda - cancelled in the story - then waits for its results like the others:
        # it ended on 2011-06-05, the day Kappa did.
        reference = os.path.join(self.tmp, "reference")
        code, output = self.build(self.export(), out=reference)
        self.assertEqual(code, 0, output)
        tables = standard_tables()
        column = tables["competitions"][0].index("cancelled")
        for row in tables["competitions"]:
            del row[column]
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(output.count("WARNING"), 1)
        self.assertIn("WARNING: the competitions table has no 'cancelled' column; no competition counts as cancelled",
                      output)
        self.assertIn("4 competition(s) that ended between 2011-05-11 and 2011-06-10 have no results in this export yet",
                      output)
        self.assertEqual(read_json(self.out, "meta.json")["pending"], {
            "competitions": 4, "fromDay": day_of("2011-05-11"), "toDay": day_of("2011-06-10"),
            "days": [[day_of("2011-05-11"), 1], [day_of("2011-06-05"), 2], [day_of("2011-06-10"), 1]]})
        # Nothing else depends on that column.
        files, expected = snapshot(self.out), snapshot(reference)
        self.assertEqual(sorted(files), FILES)
        for name in FILES:
            if name != "meta.json":
                self.assertEqual(files[name], expected[name], name)

    def test_an_export_that_is_older_than_its_newest_result(self) -> None:
        # That should not happen; if it does, the newest day one can choose is the day of that result and
        # not the export day. The story's last result is of 2011-05-28 (ZetaOpen2011); with an export of
        # 2011-05-20 the 30 days are 04-28 .. 05-28: IotaOpen2011 (ended 05-10) and ThetaOpen2011 (05-11)
        # are waiting for their results, KappaOpen2011 and MuOpen2011 end after that day.
        metadata = dict(METADATA, export_date="2011-05-20 00:30:06 UTC")
        code, output = self.build(self.export(metadata=metadata), "--regions", "world", "--selftest", 20)
        self.assertEqual(code, 0, output)
        meta = read_json(self.out, "meta.json")
        self.assertEqual(meta["export"]["date"], "2011-05-20T00:30:06Z")
        self.assertEqual((meta["lastDay"], meta["lastResultDay"]), (day_of("2011-05-28"), day_of("2011-05-28")))
        self.assertEqual(meta["pending"], {"competitions": 2, "fromDay": day_of("2011-05-10"), "toDay": day_of("2011-05-11"),
                                           "days": [[day_of("2011-05-10"), 1], [day_of("2011-05-11"), 1]]})
        self.assertIn("dates 2010-03-07 .. 2011-05-28", output)
        # The everyone files of such a build are like any other's: on that day Fay's 9.90 has Bob and Eve
        # ahead of it among the six people who have a single in event 333.
        self.assertEqual(place_in(self.out, "333", "single", "world", "2011-05-28", 990), (2, 1, 6))


class OtherRegions(BuildCase):
    """The continents the story does not visit, and builds for fewer regions than all."""

    IAN, JO, KIM = "2010INDI01", "2010JULI01", "2010KILO01"

    def test_the_other_continents(self) -> None:
        # Three more people in event 222 at BetaCup2010: Ian (Australia) 4.00, Jo (Brazil) 4.50 and
        # Kim (Kenya) 5.00. Ian is third in the world; Jo and Kim are in no world ranking, but each of the
        # three is the number one of a continent and of a country.
        IAN, JO, KIM = self.IAN, self.JO, self.KIM
        tables = standard_tables()
        tables["continents"] += [["_Africa", "Africa", "AfR"], ["_Oceania", "Oceania", "OcR"],
                                 ["_South America", "South America", "SAR"]]
        tables["countries"] += [["Australia", "AU", "Australia", "_Oceania"], ["Brazil", "BR", "Brazil", "_South America"],
                                ["Kenya", "KE", "Kenya", "_Africa"]]
        tables["persons"] += [["Ian India", "m", IAN, 1, "Australia"], ["Jo Juliett", "f", JO, 1, "Brazil"],
                              ["Kim Kilo", "f", KIM, 1, "Kenya"]]
        tables["results"] += [
            [73, 3, 400, 0, "BetaCup2010", "1", "222", "Ian India", IAN, "2", "OcR", "NULL", "Australia"],
            [74, 4, 450, 0, "BetaCup2010", "1", "222", "Jo Juliett", JO, "2", "SAR", "NULL", "Brazil"],
            [75, 5, 500, 0, "BetaCup2010", "1", "222", "Kim Kilo", KIM, "2", "AfR", "NULL", "Kenya"]]
        tables["ranks_single"] += [[400, IAN, "222", 3, 1, 1], [450, JO, "222", 4, 1, 1], [500, KIM, "222", 5, 1, 1]]
        code, output = self.build(self.export(tables), "--selftest", 60, "--seed", 5)
        self.assertEqual(code, 0, output)
        # Six lists and six places more than the story has (see StandardBuild.test_build_succeeds), at
        # either size, and three people more to hold against the table one by one.
        self.assertIn("checked single rankings against ranks_single: 3 world, 18 continental and national (28 places) - OK",
                      output)
        self.assertIn("checked single rankings of the top 1000 against ranks_single: 3 world, 18 continental and national "
                      "(30 places) - OK", output)
        self.assertIn("checked everybody's single bests against ranks_single: 15 people in 3 event(s) - OK", output)
        ian = (IAN, 400, "BetaCup2010", "Australia", "OcR")
        jo = (JO, 450, "BetaCup2010", "Brazil", "SAR")
        kim = (KIM, 500, "BetaCup2010", "Kenya", "AfR")
        rankings = {"world": [(1,) + S71, (2,) + S72, (3,) + ian],
                    "africa": [(1,) + kim], "asia": [(1,) + S71], "europe": [(1,) + S72], "oceania": [(1,) + ian],
                    "south-america": [(1,) + jo],
                    "AU": [(1,) + ian], "BR": [(1,) + jo], "JP": [(1,) + S71], "KE": [(1,) + kim], "PL": [(1,) + S72]}
        for region, ranking in rankings.items():
            with self.subTest(region=region):
                self.assertEqual(ranking_on(self.out, "222", region, "single", "2010-03-06"), [])
                self.assertEqual(ranking_on(self.out, "222", region, "single", "2011-06-10"), ranking)
        # Jo and Kim are in the longer list of the world, the only one of the event that is longer than
        # its top 3: 222 gets a deeper file here, for the world alone, and its everyone file.
        self.assertEqual([name for name in listing(self.out) if name.startswith("222/")],
                         sorted([f"222/{region}.json" for region in list(rankings) + ["records"]]
                                + ["222/everyone.single.json", "222/world.deep.json"]))
        self.assertEqual(ranking_on(self.out, "222", "world", "single", "2011-06-10", top=1000, deep=True),
                         [(1,) + S71, (2,) + S72, (3,) + ian, (4,) + jo, (5,) + kim])
        # The place of Jo's 4.50: fourth of five in the world, the best there is in South America and in
        # Brazil, and better than everything Africa has seen; in Oceania it would be second behind Ian.
        for region, place in (("world", (3, 1, 5)), ("south-america", (0, 1, 1)), ("BR", (0, 1, 1)),
                              ("africa", (0, 0, 1)), ("KE", (0, 0, 1)), ("oceania", (1, 0, 1)), ("AU", (1, 0, 1))):
            with self.subTest(place_in=region):
                self.assertEqual(place_in(self.out, "222", "single", region, "2010-03-06", 450), (0, 0, 0))
                self.assertEqual(place_in(self.out, "222", "single", region, "2011-06-10", 450), place)
        self.assertEqual(records_on(self.out, "222", "single", "2010-03-07"),
                         {"world": (300, {GUS}), "asia": (300, {GUS}), "JP": (300, {GUS}),
                          "europe": (350, {ANN}), "PL": (350, {ANN}), "oceania": (400, {IAN}), "AU": (400, {IAN}),
                          "south-america": (450, {JO}), "BR": (450, {JO}), "africa": (500, {KIM}), "KE": (500, {KIM})})
        meta = read_json(self.out, "meta.json")
        self.assertEqual(list(meta["events"][1]["regions"]), list(rankings))     # the world, continents, countries
        self.assertEqual(meta["continents"], {"africa": "Africa", "asia": "Asia", "europe": "Europe",
                                              "north-america": "North America", "oceania": "Oceania",
                                              "south-america": "South America"})
        self.assertEqual(meta["countries"], {**META["countries"], "Australia": ["Australia", "AU", "oceania"],
                                             "Brazil": ["Brazil", "BR", "south-america"],
                                             "Kenya": ["Kenya", "KE", "africa"]})

    def test_builds_for_fewer_regions(self) -> None:
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        complete = snapshot(self.out)

        # --regions continents: no national rankings and, records being national records, no records.json.
        # 333 has 16 + 16 rows then, 222 has 4, magic 8; 3 + 3 + 2 files and meta.json. The deeper files
        # of the story are those of the world and of a continent, and neither the everyone files nor the
        # competition files depend on the regions: these fifteen stay as they are.
        files = sorted(["333/world.json", "333/europe.json", "333/north-america.json", "222/world.json", "222/asia.json",
                        "222/europe.json", "magic/world.json", "magic/europe.json", "meta.json", "manifest.json"]
                       + DEEPER_FILES + EVERYONE_FILES + COMPETITION_FILES)
        meta = copy.deepcopy(META)
        meta["regionLevels"] = "continents"
        meta["totals"].update(regionRows=44, files=24)
        for event, regions in zip(meta["events"], ({"world": [7, 7], "europe": [7, 7], "north-america": [2, 2]},
                                                   {"world": [2, 0], "asia": [1, 0], "europe": [1, 0]},
                                                   {"world": [4, 0], "europe": [4, 0]})):
            event["regions"], event["records"] = regions, False
        code, output = self.build(export, "--regions", "continents", "--selftest", 40)
        self.assertEqual(code, 0, output)
        # Of the places of the story (see StandardBuild.test_build_succeeds) those of the continents are left:
        # with the longer lists two Europeans more for the singles (Dee and Ann) and one for the averages (Dee).
        self.assertIn("checked single rankings against ranks_single: 3 world, 5 continental and national (10 places) - OK",
                      output)
        self.assertIn("checked average rankings against ranks_average: 1 world, 2 continental and national (4 places) - OK",
                      output)
        self.assertIn("checked single rankings of the top 1000 against ranks_single: 3 world, 5 continental and national "
                      "(12 places) - OK", output)
        self.assertIn("checked average rankings of the top 1000 against ranks_average: 1 world, 2 continental and national "
                      "(5 places) - OK", output)
        self.assertIn("self-test records 0 day(s)", output)
        # Fewer rows and files for all regions together are what was asked for: a note, no refusal.
        self.assertIn("NOTE: the previous build was made with --regions all, this one with --regions continents; their "
                      "numbers of rows and files for all regions together are not compared", output)
        self.assertEqual(output.count("NOTE: "), 1)
        self.assertNotIn("SMALLER", output)
        self.assertIn("removed 10 outdated file(s)", output)
        self.assertEqual(listing(self.out), files)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": files})
        self.assertEqual(meta_of(self.out), meta)
        # The files themselves are those of the complete build.
        left = snapshot(self.out)
        for name in files:
            if "/" in name:
                self.assertEqual(left[name], complete[name], name)

        # --regions world: 20 rows in three files, and no continent is mentioned any more. Of the deeper
        # files the one of the world is left, with its 10 + 9 rows.
        files = sorted(["222/world.json", "333/world.json", "333/world.deep.json", "magic/world.json", "manifest.json",
                        "meta.json"] + EVERYONE_FILES + COMPETITION_FILES)
        meta["regionLevels"] = "world"
        meta["totals"].update(regionRows=20, deepRows=19, files=18)
        for event, rows in zip(meta["events"], ([7, 7], [2, 0], [4, 0])):
            event["regions"] = {"world": rows}
        meta["events"][0]["deep"] = {"world": [10, 9]}
        meta["continents"] = {}
        code, output = self.build(export, "--regions", "world", "--selftest", 40)
        self.assertEqual(code, 0, output)
        self.assertIn("checked single rankings against ranks_single: 3 world - OK", output)
        self.assertIn("checked average rankings against ranks_average: 1 world - OK", output)
        self.assertIn("checked single rankings of the top 1000 against ranks_single: 3 world - OK", output)
        self.assertIn("checked average rankings of the top 1000 against ranks_average: 1 world - OK", output)
        self.assertIn("NOTE: the previous build was made with --regions continents, this one with --regions world;", output)
        self.assertEqual(output.count("NOTE: "), 1)
        self.assertNotIn("SMALLER", output)
        self.assertIn("removed 6 outdated file(s)", output)
        self.assertEqual(listing(self.out), files)
        self.assertEqual(meta_of(self.out), meta)
        left = snapshot(self.out)
        for name in files:
            if "/" in name:
                self.assertEqual(left[name], complete[name], name)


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
        """The story with one result changed (Bob's 9.80 is a 9.70): seven files of event 333 come out differently."""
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
        self.assertIn("removed 7 outdated file(s)", output)         # all of event 222, its everyone file included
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
        # Two of the seven outdated files cannot be deleted at that moment: a web server is sending them, say.
        real_remove = os.remove
        attempts, waits = [], []

        def remove(path) -> None:
            name = os.path.relpath(os.path.realpath(path), os.path.realpath(self.out)).replace(os.sep, "/")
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
        self.assertIn("removed 5 outdated file(s)", output)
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

    def test_outdated_deeper_and_everyone_files(self) -> None:
        # A build without the further files over one that has them: its two deeper, four everyone and
        # nine competition files are outdated. One of each kind cannot be deleted at that moment.
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        real_remove = os.remove
        without_them = ("--deep", 0, "--no-everyone", "--no-competitions")

        def remove(path) -> None:
            name = os.path.relpath(os.path.realpath(path), os.path.realpath(self.out)).replace(os.sep, "/")
            if name in ("333/world.deep.json", "333/everyone.single.json", "competitions/DeltaDays2011.json"):
                raise PermissionError(13, "The process cannot access the file because it is being used", path)
            real_remove(path)

        with mock.patch.object(build_data.os, "remove", remove), mock.patch.object(build_data.time, "sleep"):
            code, output = self.build(export, *without_them)
        self.assertEqual(code, 0, output)
        self.assertEqual(output.count("WARNING: could not remove the outdated file"), 3)
        self.assertIn("removed 12 outdated file(s)", output)
        plain = [name for name in FILES if name not in DEEPER_FILES + EVERYONE_FILES + COMPETITION_FILES]
        stuck = ["333/everyone.single.json", "333/world.deep.json", "competitions/DeltaDays2011.json"]
        self.assertEqual(listing(self.out), sorted(plain + stuck))
        # The manifest goes on listing the three as obsolete; meta.json speaks of the files of this build alone.
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": plain, "obsolete": stuck})
        meta = read_json(self.out, "meta.json")
        self.assertEqual((meta["totals"]["files"], meta["totals"]["deepRows"], meta["totals"]["everyoneRows"]), (19, 0, 0))
        self.assertNotIn("competitions", meta)
        self.assert_no_temporary_files()
        # A build that writes such files again makes them current again: nothing is outdated ...
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertNotIn("outdated", output)
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": FILES})
        # ... and without them once more, with nothing in the way, all fifteen go - the next build finds
        # the ones that stayed through the list in the manifest.
        with mock.patch.object(build_data.os, "remove", remove), mock.patch.object(build_data.time, "sleep"):
            code, output = self.build(export, *without_them)
        self.assertEqual(code, 0, output)
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": plain, "obsolete": stuck})
        self.assertEqual(os.listdir(os.path.join(self.out, "competitions")), ["DeltaDays2011.json"])
        code, output = self.build(export, *without_them)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 3 outdated file(s)", output)
        self.assertEqual(listing(self.out), plain)
        self.assertFalse(os.path.exists(os.path.join(self.out, "competitions")))    # the folder goes with its last file
        self.assertEqual(read_json(self.out, "manifest.json"), {"schema": 2, "files": plain})

    def test_foreign_files_with_the_names_of_the_further_files(self) -> None:
        # Named like a deeper or an everyone file and listed by the manifest - but each of these begins
        # the way some other file would, so none of them was written by this script.
        foreign = {
            "999/world.deep.json": '{"schema":2,"event":"999","region":"world.deep","single":null,"average":null}',
            "999/PL.deep.json": '{"schema":2,"event":"999","region":"DE","single":null,"average":null}',
            "999/everyone.single.json": '{"schema":2,"event":"999","kind":"average","countries":[]}',
            "999/everyone.average.json": '{"schema":2,"event":"999","region":"everyone.average","single":null}',
            "998/everyone.single.json": '{"schema":2,"event":"999","kind":"single","countries":[]}',
            "998/world.deep.json": '{"schema": 2, "event": "998", "region": "world", "single": null}',
        }
        # These two begin like the files of their names. Nothing of this build has them: they are outdated.
        own = {
            "997/world.deep.json": '{"schema":2,"event":"997","region":"world","single":null,"average":null}',
            "997/everyone.average.json": '{"schema":2,"event":"997","kind":"average","countries":[]}',
        }

        def change() -> None:
            for name, content in {**foreign, **own}.items():
                self.write(name, content)
            manifest = read_json(self.out, "manifest.json")
            manifest["files"] += list(foreign) + list(own)
            self.write("manifest.json", json.dumps(manifest))

        code, output = self.build_twice(change)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 9 outdated file(s)", output)         # the seven of event 222 and the two above
        self.assertEqual(output.count("does not look like one of its files; left alone"), 6)
        left = snapshot(self.out)
        self.assertEqual(sorted(left), sorted([name for name in FILES if not name.startswith("222/")] + list(foreign)))
        for name, content in foreign.items():
            self.assertEqual(left[name], content.encode())
        self.assertFalse(os.path.exists(os.path.join(self.out, "997")))

    def test_outdated_files_of_a_run_that_was_stopped(self) -> None:
        # Stopped right after the new files were swapped in, before the first outdated file was removed:
        # the manifest that is in place by then says what is still to go, and the next run sees to it.
        with mock.patch.object(build_data, "remove_stale_files", side_effect=KeyboardInterrupt), \
                self.assertRaises(KeyboardInterrupt):
            self.build_twice(lambda: None)
        current = [name for name in FILES if not name.startswith("222/")]
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(read_json(self.out, "manifest.json"),
                         {"schema": 2, "files": current, "obsolete": sorted(FILES_OF_222)})
        code, output = self.build(os.path.join(self.tmp, "smaller.zip"))
        self.assertEqual(code, 0, output)
        self.assertIn("removed 7 outdated file(s)", output)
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
        self.assertIn("removed 7 outdated file(s)", output)
        self.assertIn("NOTE: could not shorten the list of outdated files in manifest.json", output)
        self.assertEqual(len(replaced), 2 + len(build_data.REPLACE_WAITS) + 1)
        current = [name for name in FILES if not name.startswith("222/")]
        self.assertEqual(listing(self.out), current)                    # no manifest.json.tmp either
        self.assertEqual(read_json(self.out, "manifest.json"),
                         {"schema": 2, "files": current, "obsolete": sorted(FILES_OF_222)})

    def test_temporary_files_of_a_killed_run_are_removed(self) -> None:
        # What a run that was killed can leave behind: <file>.tmp next to the files it was writing and, if
        # it had begun to swap them in, <file>.old.tmp - the previous versions it kept to be able to go back.
        leftovers = ["333/XX.json.tmp", "333/south-america.json.tmp", "333/world.json.tmp", "222/JP.json.tmp",
                     "222/oceania.json.tmp", "meta.json.tmp", "manifest.json.tmp",
                     "333/XX.json.old.tmp", "333/world.json.old.tmp", "222/JP.json.old.tmp", "meta.json.old.tmp",
                     # the same for deeper and everyone files, also of regions and kinds this build does not have
                     "333/world.deep.json.tmp", "333/south-america.deep.json.tmp", "333/XX.deep.json.old.tmp",
                     "333/everyone.single.json.tmp", "333/everyone.average.json.old.tmp",
                     "222/everyone.average.json.tmp", "222/JP.deep.json.old.tmp"]
        # Not this script's: other names, other folders, a folder that is called like a temporary file.
        foreign = ["zzz.json.tmp", "upload.tmp", "333/notes.txt.tmp", "333/My File.json.tmp", "333/XX.json.tmp.bak",
                   "333/yy.JSON.tmp", "notes/world.json.tmp", "333/sub/world.json.tmp", "222/ZZ.json.tmp/keep.txt",
                   "333/world.json.old", "meta.json.old", "zzz.json.old.tmp", "333/notes.txt.old.tmp",
                   "notes/world.json.old.tmp", "333/world.json.old.old.tmp",
                   "333/everyone.both.json.tmp", "333/everyone.single.deep.json.tmp", "333/world.deeper.json.tmp",
                   "333/world.deep.deep.json.old.tmp", "333/yy.DEEP.json.tmp", "everyone.single.json.tmp",
                   "notes/everyone.single.json.old.tmp", "333/world.deep.json.old"]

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
        self.assertIn("removed 7 outdated file(s)", output)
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
        self.assertIn("removed 7 outdated file(s)", output)      # the seven files of event 222, nothing else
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
        self.assertIn("removed 7 outdated file(s)", output)         # event 222 as usual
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
        self.assertIn("removed 6 outdated file(s)", output)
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
        self.assertEqual(output.splitlines()[-1],
                         f"Cannot write {os.path.join(self.out, '222', 'JP.json')}: something that is not a file is in "
                         f"the way. Nothing was changed in {self.out}.")
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The same for a deeper file and for an everyone file.
        os.rmdir(os.path.join(self.out, "222", "JP.json"))
        for file in ("333/europe.deep.json", "magic/everyone.single.json"):
            with self.subTest(file=file):
                path = os.path.join(self.out, *file.split("/"))
                if os.path.isfile(path):
                    os.remove(path)
                os.makedirs(path)
                before = snapshot(self.out)
                code, output = self.build(self.other_export())
                self.assertEqual(code, 1, output)
                self.assertEqual(output.splitlines()[-1], f"Cannot write {path}: something that is not a file is in the "
                                                          f"way. Nothing was changed in {self.out}.")
                self.assertEqual(snapshot(self.out), before)
                self.assert_no_temporary_files()
                os.rmdir(path)

    def test_a_folder_with_the_name_of_a_temporary_file(self) -> None:
        # While a file is written it is called <file>.tmp, while it is swapped in its previous version is
        # <file>.old.tmp. A FOLDER of such a name can neither be written over nor moved away: the build
        # ends with exit code 1 and one line that names the file, and the output folder is as it was.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        other = self.other_export()
        cases = (("333/DE.json.tmp", "Cannot write", "333/DE.json"),
                 ("manifest.json.tmp", "Cannot write", "manifest.json"),
                 ("222/world.json.old.tmp", "Cannot replace", "222/world.json"),        # eleven files are in place by then
                 # A deeper file and an everyone file are written and swapped in like any other file.
                 ("333/world.deep.json.tmp", "Cannot write", "333/world.deep.json"),
                 ("333/everyone.single.json.tmp", "Cannot write", "333/everyone.single.json"),
                 ("222/everyone.single.json.tmp", "Cannot write", "222/everyone.single.json"),
                 ("333/europe.deep.json.old.tmp", "Cannot replace", "333/europe.deep.json"),
                 ("333/everyone.average.json.old.tmp", "Cannot replace", "333/everyone.average.json"),
                 ("magic/everyone.single.json.old.tmp", "Cannot replace", "magic/everyone.single.json"))
        for obstacle, start, file in cases:
            with self.subTest(obstacle=obstacle):
                folder = os.path.join(self.out, *obstacle.split("/"))
                os.makedirs(folder)
                before = snapshot(self.out)
                with mock.patch.object(build_data.time, "sleep"):
                    code, output = self.build(other)
                self.assertEqual(code, 1, output)
                last = output.splitlines()[-1]
                self.assertTrue(last.startswith(f"{start} {os.path.join(self.out, *file.split('/'))}: "), last)
                self.assertTrue(last.endswith(f"Nothing was changed in {self.out}."), last)
                self.assertEqual(snapshot(self.out), before)
                os.rmdir(folder)
                self.assert_no_temporary_files()
        # With nothing in the way the same build goes through.
        code, output = self.build(other)
        self.assertEqual(code, 0, output)
        self.assertEqual(listing(self.out), FILES)

    def test_a_disk_that_is_full_in_the_middle_of_a_further_file(self) -> None:
        # A deeper file is written like a standard file, an everyone file from text that is at hand
        # already. Either way a disk that is full by then ends the build with exit code 1 and one line
        # that names the file; the half-written file goes, and what was there before stays.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        other = self.other_export()
        fresh = os.path.join(self.tmp, "fresh")
        for function, file in (("dump_json", "333/europe.deep.json"), ("dump_text", "333/everyone.single.json"),
                               ("dump_text", "magic/everyone.single.json")):
            real_dump = getattr(build_data, function)

            def full(path, content, real_dump=real_dump, file=file) -> int:
                written = real_dump(path, content)              # the file is there by now, if not all of it
                if path.replace(os.sep, "/").endswith(file + ".tmp"):
                    raise OSError(28, "No space left on device")
                return written

            for out in (self.out, fresh):
                with self.subTest(file=file, out=os.path.basename(out)), mock.patch.object(build_data, function, full):
                    code, output = self.build(other, out=out)
                    self.assertEqual(code, 1, output)
                    self.assertEqual(output.splitlines()[-1],
                                     f"Cannot write {os.path.join(out, *file.split('/'))}: [Errno 28] No space left on "
                                     f"device. Nothing was changed in {out}.")
                    self.assertNotIn("Wrote ", output)
                    self.assertNotIn("Traceback", output)
            self.assertEqual(snapshot(self.out), before)
            self.assertFalse(os.path.exists(fresh))
            self.assert_no_temporary_files()

    def test_a_file_where_a_folder_belongs(self) -> None:
        # A file that has the name of an event's folder, in an output folder that is empty otherwise ...
        os.makedirs(self.out)
        with open(os.path.join(self.out, "222"), "w", encoding="utf-8") as handle:
            handle.write("mine")
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 1, output)
        last = output.splitlines()[-1]
        self.assertTrue(last.startswith(f"Cannot write {os.path.join(self.out, '222', 'world.json')}: "), last)
        self.assertTrue(last.endswith(f"Nothing was changed in {self.out}."), last)
        self.assertEqual(snapshot(self.out), {"222": b"mine"})         # no folder 333 either, no temporary file
        # ... and a file that has the name of the output folder itself.
        out = os.path.join(self.out, "222")
        code, output = self.build(export, out=out)
        self.assertEqual(code, 1, output)
        last = output.splitlines()[-1]
        self.assertTrue(last.startswith(f"Cannot write {os.path.join(out, '333', 'world.json')}: "), last)
        self.assertTrue(last.endswith(f"Nothing was changed in {out}."), last)
        self.assertEqual(snapshot(self.out), {"222": b"mine"})

    def test_a_fixtures_file_that_cannot_be_written(self) -> None:
        # The data files are in place by then; the one line the build ends with says so.
        fixtures = os.path.join(self.tmp, "fixtures.json")
        os.makedirs(fixtures)               # a folder of that name
        with mock.patch.object(build_data.time, "sleep"):
            code, output = self.build(self.export(), "--selftest", 5, "--fixtures", fixtures)
        self.assertEqual(code, 1, output)
        last = output.splitlines()[-1]
        self.assertTrue(last.startswith(f"The data files in {self.out} were written, but the fixtures file {fixtures} "
                                        "could not be: "), last)
        self.assertEqual(listing(self.out), FILES)
        self.assertEqual(os.listdir(fixtures), [])
        self.assert_no_temporary_files()

    def test_an_output_folder_that_is_a_link(self) -> None:
        # --out may be another name for a folder that lies elsewhere (a junction, a symbolic link): the
        # files are written there, and the outdated ones are found and removed there.
        real = os.path.join(self.tmp, "elsewhere")
        os.makedirs(real)
        if not link_folder(real, self.out):
            self.skipTest("this system does not let the test link a folder")
        code, output = self.build_twice(lambda: None)
        self.assertEqual(code, 0, output)
        self.assertIn("removed 7 outdated file(s)", output)         # all of event 222, its everyone file included
        self.assertEqual(listing(real), [name for name in FILES if not name.startswith("222/")])
        self.assertFalse(os.path.exists(os.path.join(real, "222")))
        self.assertEqual(glob.glob(os.path.join(real, "**", "*.tmp"), recursive=True), [])

    def replace_except(self, stubborn: str, restore_fails: str | None = None, export: str | None = None,
                       options: tuple = ()) -> tuple[str, list]:
        """Build other_export() (or `export`) over the story while os.replace refuses the file `stubborn` (and,
        when named, the second replacement of `restore_fails`); returns (the log, the targets of all calls).

        Such a build ends with exit code 1 and ONE line that names the file and says what became of the
        folder - not with a traceback."""
        real_replace = os.replace
        calls = []

        def replace(source, target) -> None:
            name = os.path.relpath(target, self.out).replace(os.sep, "/")
            calls.append(name)
            if name == stubborn or (name == restore_fails and calls.count(name) > 1):
                raise PermissionError(13, "The process cannot access the file because it is being used", target)
            real_replace(source, target)

        with mock.patch.object(build_data.os, "replace", replace), mock.patch.object(build_data.time, "sleep"):
            code, output = self.build(export or self.other_export(), *options)
        self.assertEqual(code, 1, output)
        last = output.splitlines()[-1]
        self.assertTrue(last.startswith(f"Cannot replace {os.path.join(self.out, *stubborn.split('/'))}: [Errno 13] "), last)
        self.assertTrue(last.endswith(f"{self.out} now holds files of two builds: run the build again." if restore_fails
                                      else f"Nothing was changed in {self.out}."), last)
        self.assertNotIn("Wrote ", output)
        return output, calls

    def test_a_file_that_cannot_be_replaced(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # 222/world.json is the twelfth file: the eleven of event 333 have been replaced by then - a deeper
        # file right after the standard file of its region, the everyone files after the records - and
        # seven of them differ from the first build.
        output, calls = self.replace_except("222/world.json")
        self.assertEqual(calls[:11], ["333/world.json", "333/world.deep.json", "333/europe.json", "333/europe.deep.json",
                                      "333/north-america.json", "333/DE.json", "333/PL.json", "333/US.json",
                                      "333/records.json", "333/everyone.single.json", "333/everyone.average.json"])
        self.assertEqual(calls[:11], FILES_OF_333)
        # Tried seven times, then gave up and put the eleven back, the last one first.
        self.assertEqual(calls[11:11 + len(build_data.REPLACE_WAITS) + 1], ["222/world.json"] * 7)
        self.assertEqual(calls[18:], calls[10::-1])
        self.assertIn("the 11 already replaced were put back, so the folder is as it was before this run", output)
        self.assertNotIn("WARNING", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The very first file: nothing to put back.
        output, calls = self.replace_except("333/world.json")
        self.assertEqual(calls, ["333/world.json"] * 7)
        self.assertIn("none had been replaced yet, so the folder is as it was before this run", output)
        self.assertEqual(snapshot(self.out), before)
        # The last one, after meta.json: the previous meta.json is back as well. Before the two come the
        # competition files, in the order of their list, and that list.
        output, calls = self.replace_except("manifest.json")
        self.assertEqual(calls[:24], FILES_OF_333 + FILES_OF_222 + FILES_OF_MAGIC)
        self.assertEqual(calls[24:34], COMPETITION_FILES + ["meta.json"])
        self.assertIn("the 34 already replaced were put back", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()

    def test_a_new_file_that_cannot_be_put_in_place(self) -> None:
        # The first build has no event 222, the second brings its seven files - and fails at the fourth.
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        code, output = self.build(self.export(tables, name="smaller.zip"))
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        output, calls = self.replace_except("222/JP.json")
        self.assertIn("the 14 already replaced were put back", output)          # 11 of event 333, 3 of event 222
        self.assertEqual(snapshot(self.out), before)                            # no folder 222 either
        self.assert_no_temporary_files()

    def test_a_swap_that_fails_among_the_further_files(self) -> None:
        # The first build has no deeper, no everyone and no competition files, the second brings them -
        # and cannot put the last file of event 333 in place. Three of the ten before it are new files:
        # they go again.
        export = self.export()
        code, output = self.build(export, "--deep", 0, "--no-everyone", "--no-competitions")
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        self.assertEqual(len(before), 20)
        output, calls = self.replace_except("333/everyone.average.json", export=export)
        self.assertEqual(calls[:10], FILES_OF_333[:10])
        self.assertIn("the 10 already replaced were put back, so the folder is as it was before this run", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The same further down, at the fourth competition file: the 24 files of the events and three
        # competition files go again, and the folder that was made for them goes too.
        output, calls = self.replace_except("competitions/GammaTwin2010.json", export=export)
        self.assertEqual(calls[24:27], COMPETITION_FILES[:3])
        self.assertIn("the 27 already replaced were put back, so the folder is as it was before this run", output)
        self.assertEqual(snapshot(self.out), before)
        self.assertFalse(os.path.exists(os.path.join(self.out, "competitions")))
        self.assert_no_temporary_files()
        # The other way round: a build without them over one with them, stopped at the very last file.
        # Nothing is outdated before the new files are in place, so the fifteen further files stay as well.
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        self.assertEqual(sorted(before), FILES)
        output, calls = self.replace_except("manifest.json", export=export,
                                            options=("--deep", "0", "--no-everyone", "--no-competitions"))
        self.assertIn("the 19 already replaced were put back", output)      # 7 of 333, 6 of 222, 5 of magic, meta.json
        self.assertNotIn("outdated", output)
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()

    def test_a_build_that_is_interrupted_in_the_middle_of_an_everyone_file(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        real_dump = build_data.dump_text

        def interrupted(path, text) -> int:
            if path.replace(os.sep, "/").endswith("333/everyone.average.json.tmp"):
                real_dump(path, text[:len(text) // 2])
                raise KeyboardInterrupt
            return real_dump(path, text)

        for out in (self.out, os.path.join(self.tmp, "fresh")):
            with mock.patch.object(build_data, "dump_text", interrupted), contextlib.redirect_stdout(io.StringIO()), \
                    self.assertRaises(KeyboardInterrupt):
                build_data.main(["--zip", self.other_export(), "--out", out, "--top", str(TOP), "--no-persons"])
        self.assertEqual(snapshot(self.out), before)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "fresh")))
        self.assert_no_temporary_files()

    def test_a_failed_swap_removes_no_outdated_file(self) -> None:
        # The story without event 222 over the story: the seven files of 222 are outdated then, but they
        # only go once the new files are in place - and here the very last of those, manifest.json, is not.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        tables = standard_tables()
        without(tables, "results", lambda row: row["event_id"] != "222")
        without(tables, "ranks_single", lambda row: row["event_id"] != "222")
        output, calls = self.replace_except("manifest.json", export=self.export(tables, name="smaller.zip"),
                                            options=("--allow-shrink",))
        # 11 of 333, 6 of magic, the 9 competition files, meta.json
        self.assertIn("the 27 already replaced were put back", output)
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
        # Put back: the five files that were replaced after 333/DE.json. Not replaced at all: those of the
        # other events. Of the six that stay as the second build wrote them, 333/north-america.json is
        # the same in both builds.
        changed = sorted(name for name in before if after[name] != before[name])
        self.assertEqual(changed, ["333/DE.json", "333/europe.deep.json", "333/europe.json", "333/world.deep.json",
                                   "333/world.json"])
        self.assert_no_temporary_files()
        # The next build that works leaves no trace of all that.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        self.assertEqual({name: content for name, content in snapshot(self.out).items() if name != "meta.json"},
                         {name: content for name, content in before.items() if name != "meta.json"})

    def test_the_previous_versions_are_second_names_not_copies(self) -> None:
        # While the new files are swapped in, the previous version of each file stays next to it as
        # <name>.old.tmp. Where the file system has hard links nothing is read or copied for that: a
        # virus scanner looks at every file that is opened, and that takes minutes for a few thousand of them.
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
            self.assertIn("the 11 already replaced were put back, so the folder is as it was before this run", output)
            self.assertEqual(snapshot(self.out), before)
            self.assert_no_temporary_files()
            # ... and one that works leaves none of them behind.
            code, output = self.build(self.other_export())
        self.assertEqual(code, 0, output)
        self.assertEqual(link.call_count, 12 + len(FILES))      # tried for every file that was there before
        after = snapshot(self.out)
        self.assertEqual(sorted(after), FILES)
        # Bob's 9.70 is in every list that has him as a German, and his German segment improves by 0.80 instead of 0.70.
        self.assertEqual(sorted(name for name in FILES if after[name] != before[name] and name != "meta.json"),
                         ["333/DE.json", "333/europe.deep.json", "333/europe.json", "333/everyone.single.json",
                          "333/records.json", "333/world.deep.json", "333/world.json"])

    def test_a_write_protected_file(self) -> None:
        # Windows does not replace such a file, and it would not remove a second name of it either: the
        # build stops, and nothing of it stays behind. Elsewhere the file is replaced like any other.
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        path = os.path.join(self.out, "222", "world.json")
        os.chmod(path, stat.S_IREAD)
        self.addCleanup(os.chmod, path, stat.S_IREAD | stat.S_IWRITE)
        before = snapshot(self.out)
        with mock.patch.object(build_data.time, "sleep"):
            code, output = self.build(self.other_export())
        if code:
            self.assertEqual(code, 1, output)
            self.assertIn("the 11 already replaced were put back, so the folder is as it was before this run", output)
            last = output.splitlines()[-1]
            self.assertTrue(last.startswith(f"Cannot replace {path}: "), last)
            self.assertTrue(last.endswith(f"Nothing was changed in {self.out}."), last)
            self.assertEqual(snapshot(self.out), before)
        else:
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
            build_data.main(["--zip", self.export(), "--out", self.out, "--top", str(TOP), "--no-persons"])
        self.assertEqual(snapshot(self.out), before)
        self.assert_no_temporary_files()
        # The same into a new folder: the folders the run made are gone again.
        fresh = os.path.join(self.tmp, "fresh")
        with mock.patch.object(build_data, "dump_json", interrupted), contextlib.redirect_stdout(io.StringIO()), \
                self.assertRaises(KeyboardInterrupt):
            build_data.main(["--zip", self.export(), "--out", fresh, "--top", str(TOP), "--no-persons"])
        self.assertFalse(os.path.exists(fresh))
        # Interrupted later, while the new files are swapped in (the eleven of event 333 already are):
        # those are put back, as after any other failure at that point.
        real_replace = os.replace

        def stopped(source, target) -> None:
            if target.replace(os.sep, "/").endswith("222/world.json"):
                raise KeyboardInterrupt
            real_replace(source, target)

        log = io.StringIO()
        with mock.patch.object(build_data.os, "replace", stopped), contextlib.redirect_stdout(log), \
                self.assertRaises(KeyboardInterrupt):
            build_data.main(["--zip", self.other_export(), "--out", self.out, "--top", str(TOP), "--no-persons"])
        self.assertIn("the 11 already replaced were put back, so the folder is as it was before this run", log.getvalue())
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

    # A hand-made everyone file. Country A has two segments: one with 500 on day 100 and 480 on day
    # 110, one with 450 on day 105. Country B has a single segment, 700 on day 90 and 600 on day 97.
    # The first and the last segment are one person's: 500, then 480 for A and 700, then 600 for B.
    SMALL = {"schema": 2, "event": "333", "kind": "single", "countries": ["A", "B"], "counts": [2, 1], "n": [2, 1, 2],
             "d": [100, 10, 5, 90, 7], "v": [500, 20, 450, 700, 100], "same": [[0, 2]]}

    def small(self, **changes) -> dict:
        """A fresh copy of SMALL with some of its entries replaced."""
        return {**json.loads(json.dumps(self.SMALL)), **changes}

    def test_reading_an_everyone_file(self) -> None:
        data = build_data.prepare_everyone(self.small())
        self.assertEqual((data.event, data.kind, data.countries), ("333", "single", ["A", "B"]))
        self.assertEqual((data.segments, data.entries, data.people), (3, 5, 2))
        self.assertEqual(list(data.country), [0, 0, 1])
        self.assertEqual(list(data.start), [0, 2, 3, 5])
        self.assertEqual(list(data.person), [0, 1, 0])
        self.assertEqual(list(data.day), [100, 110, 105, 90, 97])
        self.assertEqual(list(data.value), [500, 480, 450, 700, 600])
        # Nobody has changed country: three segments, three people.
        data = build_data.prepare_everyone(self.small(same=[]))
        self.assertEqual((list(data.person), data.people), ([0, 1, 2], 3))
        # Two segments may begin with the same entry (the WCA id then decided their order), and the
        # first segment of a country may begin on any day - also before the last one of the country before.
        data = build_data.prepare_everyone(self.small(d=[100, 10, 0, 0, 7], v=[500, 20, 500, 700, 100]))
        self.assertEqual(list(data.day), [100, 110, 100, 0, 7])
        self.assertEqual(list(data.value), [500, 480, 500, 700, 600])

    def test_an_everyone_file_that_is_not_one(self) -> None:
        cases = [
            ([], "it is not a JSON object"),
            (None, "it is not a JSON object"),
            ("text", "it is not a JSON object"),
            (self.small(schema=1), "it has schema 1, not 2"),
            (self.small(schema="2"), "it has schema '2', not 2"),
            (self.small(kind="both"), "it does not say for which event and kind"),
            (self.small(event=333), "it does not say for which event and kind"),
            (self.small(countries="AB"), '"countries" is not a list of country ids'),
            (self.small(countries=["A", 7]), '"countries" is not a list of country ids'),
            (self.small(countries=["B", "A"]), '"countries" is not in ascending order'),
            (self.small(countries=["A", "A"]), '"countries" is not in ascending order'),
            (self.small(counts=[3]), '"counts" does not give every country at least one segment'),
            (self.small(counts=[3, 0]), '"counts" does not give every country at least one segment'),
            (self.small(counts=[2, 2]), '"counts" adds up to 4 segments, "n" has 3'),
            (self.small(counts={"A": 2, "B": 1}), '"counts" is not a list of whole numbers'),
            (self.small(n=None), '"n" is not a list of whole numbers'),
            (self.small(n=[2, 0, 3]), '"n" has a segment without entries'),
            (self.small(n=[2, 1, 3]), '"n" adds up to 6 entries, "d" has 5 and "v" has 5'),
            (self.small(d=[100, 10, 5, 90, 7, 1]), '"n" adds up to 5 entries, "d" has 6 and "v" has 5'),
            (self.small(v=[500, 20, 450, 700]), '"n" adds up to 5 entries, "d" has 5 and "v" has 4'),
            (self.small(d=[100, 10.0, 5, 90, 7]), '"d" is not a list of whole numbers'),
            (self.small(d=[100, "10", 5, 90, 7]), '"d" is not a list of whole numbers'),
            (self.small(v=[500, True, 450, 700, 100]), '"v" is not a list of whole numbers'),
            (self.small(v=[0, 20, 450, 700, 100]), "segment 0 starts with the value 0"),
            (self.small(v=[500, 20, 450, -700, 100]), "segment 2 starts with the value -700"),
            # The second segment of A: a day before the first one, or on its day with a smaller value.
            (self.small(d=[100, 10, -1, 90, 7]), "segment 1 comes before the one in front of it"),
            (self.small(d=[100, 10, 0, 90, 7]), "segment 1 comes before the one in front of it"),
            # A later entry of a segment: on the same day, not better, or better by more than there is.
            (self.small(d=[100, 0, 5, 90, 7]), 'entry 1 is no improvement on a later day ("d" 0, "v" 20)'),
            (self.small(v=[500, 0, 450, 700, 100]), 'entry 1 is no improvement on a later day ("d" 10, "v" 0)'),
            (self.small(v=[500, 500, 450, 700, 100]), 'entry 1 is no improvement on a later day ("d" 10, "v" 500)'),
            (self.small(v=[500, 20, 450, 700, 700]), 'entry 4 is no improvement on a later day ("d" 7, "v" 700)'),
            (self.small(same=None), '"same" is not a list'),
            (self.small(same=[0, 2]), '"same" has the entry 0: it should list two or more segment positions'),
            (self.small(same=[[0]]), '"same" has the entry [0]: it should list two or more segment positions'),
            (self.small(same=[[2, 0]]), '"same" has the entry [2, 0]: it should list'),
            (self.small(same=[[0, 3]]), '"same" has the entry [0, 3]: it should list'),
            (self.small(same=[[-1, 2]]), '"same" has the entry [-1, 2]: it should list'),
            (self.small(same=[[0, 2.0]]), '"same" has the entry [0, 2.0]: it should list'),
            (self.small(same=[[1, 2], [0, 2]]), '"same" has the entry [0, 2]: it should list'),
            # Both segments of country A, and a segment that is in two lists.
            (self.small(same=[[0, 1]]), '"same" has the entry [0, 1]: a segment belongs to one person, and a person has '
                                        "one segment per country"),
            (self.small(same=[[0, 2], [1, 2]]), '"same" has the entry [1, 2]: a segment belongs to one person'),
        ]
        for raw, reason in cases:
            with self.subTest(reason=reason, raw=str(raw)[:80]):
                with self.assertRaises(ValueError) as refused:
                    build_data.prepare_everyone(raw)
                self.assertIn(reason, str(refused.exception))

    def test_places_and_crossing_days_of_a_small_file(self) -> None:
        data = build_data.prepare_everyone(self.small())
        # meta.json "countries": id -> [name, key of the country, key of its continent]
        countries = {"A": ["Aland", "AA", "europe"], "B": ["Bland", "BB", "asia"]}
        members = {region: build_data.members_of(data, countries, region)
                   for region in ("world", "europe", "asia", "AA", "BB", "africa")}
        self.assertEqual(members, {"world": [True, True], "europe": [True, False], "asia": [False, True],
                                   "AA": [True, False], "BB": [False, True], "africa": [False, False]})
        # A country that meta.json does not describe counts for the world and for nothing else.
        self.assertEqual(build_data.members_of(data, {"A": countries["A"]}, "world"), [True, True])
        self.assertEqual(build_data.members_of(data, {"A": countries["A"]}, "asia"), [False, False])
        self.assertEqual(build_data.region_keys_of_country(countries, "A"), ["world", "europe", "AA"])
        self.assertEqual(build_data.region_keys_of_country(countries, "C"), ["world"])
        self.assertEqual(build_data.region_keys_of_country({"C": ["Cland", "", "africa"]}, "C"), ["world", "africa"])
        self.assertEqual(build_data.region_keys_of_country({"C": ["Cland", "CC", ""]}, "C"), ["world", "CC"])
        places = {      # (region, day, value) -> (better, equal, everybody)
            ("world", 89, 700): (0, 0, 0),
            ("world", 90, 699): (0, 0, 1), ("world", 90, 700): (0, 1, 1), ("world", 90, 701): (1, 0, 1),
            ("world", 99, 600): (0, 1, 1),              # 600 for B since day 97
            ("world", 100, 600): (1, 0, 1),             # 500 for A: the better of the two is the best in the world ...
            ("world", 104, 600): (1, 0, 1),
            ("asia", 104, 600): (0, 1, 1),              # ... while in B's continent the 600 stands
            ("world", 105, 480): (1, 0, 2),             # 450 and 500
            ("world", 109, 480): (1, 0, 2),
            ("world", 110, 480): (1, 1, 2),             # 450 and 480
            ("europe", 110, 450): (0, 1, 2),
            ("AA", 10 ** 6, 10 ** 9): (2, 0, 2),
            ("BB", 10 ** 6, 1): (0, 0, 1),
            ("africa", 110, 480): (0, 0, 0),
        }
        for (region, day, value), expected in places.items():
            with self.subTest(region=region, day=day, value=value):
                self.assertEqual(build_data.place_of(data, members[region], day, value), expected)
        crossings = {   # (region, value) -> the first day of everybody who ever was better
            ("world", 450): [], ("world", 451): [105], ("world", 481): [105, 110], ("world", 501): [100, 105],
            ("world", 601): [97, 105],                  # below 601 for B on day 97, three days before the 500 for A
            ("world", 701): [90, 105],
            ("europe", 481): [105, 110], ("AA", 10 ** 9): [100, 105],
            ("asia", 600): [], ("asia", 601): [97], ("BB", 701): [90], ("africa", 10 ** 9): [],
        }
        for (region, value), expected in crossings.items():
            with self.subTest(region=region, value=value):
                self.assertEqual(build_data.crossing_days(data, members[region], value), expected)
        # The same person with B as the later country: 700 on day 120 and 470 on day 130. What counts
        # for the world is the better of the two bests and the earlier of the two days, whichever
        # segment comes first in the file.
        data = build_data.prepare_everyone(self.small(d=[100, 10, 5, 120, 10], v=[500, 20, 450, 700, 230]))
        self.assertEqual(list(data.day), [100, 110, 105, 120, 130])
        self.assertEqual(list(data.value), [500, 480, 450, 700, 470])
        world = members["world"]
        self.assertEqual(build_data.place_of(data, world, 125, 480), (1, 1, 2))         # 480 for A, 700 for B
        self.assertEqual(build_data.place_of(data, world, 130, 475), (2, 0, 2))         # 470 for B
        self.assertEqual(build_data.crossing_days(data, world, 501), [100, 105])        # day 100 for A, day 130 for B
        self.assertEqual(build_data.crossing_days(data, world, 475), [105, 130])

    def test_writing_an_everyone_file(self) -> None:
        # Three people and two countries, numbered as an export might number them: nothing is in order.
        export = types.SimpleNamespace(person_ids=["2015ZULU01", "2012ALFA01", "2013MIKE01"], country_ids=["Y", "X"])
        segments = {
            (0, 0): [100, 500, 110, 480],       # ZULU for Y: 500 on day 100, 480 on day 110
            (1, 0): [100, 500],                 # ALFA for Y: the same first entry, so the WCA id decides
            (2, 0): [100, 499],                 # MIKE for Y: the same day and a smaller value
            (0, 1): [90, 700],                  # ZULU for X
            (2, 1): [95, 650, 99, 640],         # MIKE for X
        }
        # X before Y. In X: ZULU, then MIKE five days later. In Y: MIKE (499), ALFA, ZULU. Positions 0 and
        # 4 are ZULU's segments, 1 and 2 are MIKE's.
        expected = ('{"schema":2,"event":"777","kind":"average","countries":["X","Y"],"counts":[2,3],"n":[1,2,1,1,2],'
                    '"d":[90,5,4,100,0,0,10],"v":[700,650,10,499,500,500,20],"same":[[0,4],[1,2]]}')
        item = build_data.encode_everyone(export, "777", "average", segments)
        self.assertEqual(item.text, expected)
        self.assertEqual((list(item.owners), item.countries, item.people, item.rows), ([0, 2, 2, 1, 0], ["X", "Y"], 3, 7))
        # In whatever order the segments were found, the file is the same.
        for keys in (sorted(segments), sorted(segments, reverse=True), [(2, 1), (0, 0), (1, 0), (0, 1), (2, 0)]):
            again = build_data.encode_everyone(export, "777", "average", {key: segments[key] for key in keys})
            self.assertEqual(again.text, expected)
        # And read back it says what went in.
        data = build_data.prepare_everyone(json.loads(expected))
        self.assertEqual(list(data.day), [90, 95, 99, 100, 100, 100, 110])
        self.assertEqual(list(data.value), [700, 650, 640, 499, 500, 500, 480])
        self.assertEqual((list(data.person), data.people), ([0, 1, 1, 3, 0], 3))

    def test_personal_bests_per_country(self) -> None:
        # Person 0 has eight results: seven for country 0 and, on day 9, one for country 1. Person 1 has a DNF.
        ev = types.SimpleNamespace(person=[0, 0, 0, 0, 0, 1, 0, 0, 0], ctry=[0, 0, 0, 0, 1, 0, 0, 0, 0],
                                   eday=[5, 5, 7, 9, 9, 5, 12, 12, 12])
        values = [100, 90, 95, 90, 200, -1, 80, 0, 85]
        # Day 5: the better of two results. Day 7: no improvement. Day 9: only equal for country 0, a first
        # result for country 1 - worse than anything before, but the best for that country. Day 12: 80 and
        # 85 both improve on the 90, the day keeps the 80; a 0 stands for "no result".
        expected = {(0, 0): [5, 90, 12, 80], (0, 1): [9, 200]}
        self.assertEqual(build_data.personal_bests(ev, [0, 1, 5, 2, 3, 4, 6, 7, 8], values), expected)
        # The rows of a day in another order: the same.
        self.assertEqual(build_data.personal_bests(ev, [5, 1, 0, 2, 4, 3, 8, 7, 6], values), expected)

    def test_which_files_count_as_the_scripts_own(self) -> None:
        # A file is only ever deleted when it begins the way the script begins the file of that name.
        cases = [
            ("333/world.json", '{"schema":2,"event":"333","region":"world","single":{"p":[0]', True),
            ("333/world.deep.json", '{"schema":2,"event":"333","region":"world","single":{"p":[0]', True),
            ("333/north-america.deep.json", '{"schema":2,"event":"333","region":"north-america","single":null', True),
            ("333/PL.deep.json", '{"schema":2,"event":"333","region":"PL","single":null', True),
            ("333/records.json", '{"schema":2,"event":"333","region":"records","single":null', True),
            ("333/everyone.single.json", '{"schema":2,"event":"333","kind":"single","countries":["Germany"]', True),
            ("333/everyone.average.json", '{"schema":2,"event":"333","kind":"average","countries":[]', True),
            ("333.json", '{"schema":1,"event":"333","single":null', True),
            # The files of the competitors: a file of profiles and one of rounds begin alike, and the file of the solves
            # of those rounds begins like a file of the statistics, which it is written as.
            ("persons/2009ZE.json", '{"schema":2,"persons":"2009ZE","rows":[["2009ZEMD01"', True),
            ("persons/2009ZE.history.json", '{"schema":2,"persons":"2009ZE.history","competitions":8,"ids":[', True),
            ("persons/2009ZE.solves.bin", '{"schema":2,"stats":"2009ZE.solves","columns":[{"name":"from"', True),
            ("stats/333.attempts.bin", '{"schema":2,"stats":"333.attempts","columns":[{"name":"a1"', True),
            ("persons/2009ZE.solves.bin", '{"schema":2,"persons":"2009ZE.solves","rows":[', False),
            ("persons/2009ZE.solves.bin", '{"schema":2,"stats":"2009ZE.history","columns":[', False),
            ("persons/2009ZE.solves.bin", '{"schema":2,"stats":"2010ZE.solves","columns":[', False),
            ("persons/2009ZE.solves.bin", '{"schema":2,"stats":"solves","columns":[', False),
            ("persons/2009ZE.history.json", '{"schema":2,"stats":"2009ZE.history","columns":[', False),
            ("persons/2009ZE.json", '{"schema":2,"persons":"2009ZE.history","competitions":8,"ids":[', False),
            ("333/world.deep.json", '{"schema":2,"event":"333","region":"world.deep","single":null', False),
            ("333/world.deep.json", '{"schema":2,"event":"333","region":"europe","single":null', False),
            ("333/world.deep.json", '{"schema":2,"event":"222","region":"world","single":null', False),
            ("333/world.json", '{"schema":2,"event":"333","region":"world.deep","single":null', False),
            ("333/everyone.single.json", '{"schema":2,"event":"333","kind":"average","countries":[]', False),
            ("333/everyone.single.json", '{"schema":2,"event":"222","kind":"single","countries":[]', False),
            ("333/everyone.single.json", '{"schema":2,"event":"333","region":"everyone.single","single":null', False),
            ("333/everyone.json", '{"schema":2,"event":"333","kind":"single","countries":[]', False),
            ("333/world.json", '{"schema":2,"event":"333","kind":"world","countries":[]', False),
            ("333/world.json", '{"schema": 2, "event": "333", "region": "world", "single": null}', False),
            ("333/world.json", '{"event":"333","region":"world","schema":2}', False),
            ("333/world.json", "", False),
            ("333/world.json", "[]", False),
        ]
        path = os.path.join(self.tmp, "probe.json")
        for relative, content, own in cases:
            with self.subTest(file=relative, content=content):
                with open(path, "w", encoding="utf-8") as handle:
                    handle.write(content)
                self.assertEqual(build_data.is_own_file(path, relative), own)
        self.assertFalse(build_data.is_own_file(os.path.join(self.tmp, "no-such-file.json"), "333/world.json"))

    def test_the_names_of_the_further_files(self) -> None:
        refused = ("333/everyone.both.json", "333/everyone.single.deep.json", "333/everyone..json", "333/everyone.Single.json",
                   "everyone.single.json", "333/world.deep.deep.json", "333/world.deeper.json", "333/world.DEEP.json",
                   "333/.deep.json", "333/WORLD.deep.json", "world.deep.json", "333/world.deep", "333/world.deep.json.tmp",
                   "333/sub/world.deep.json", "../333/everyone.single.json",
                   # The solves of everybody's rounds stand next to the files of the profiles, and only there.
                   "persons/2009ZE.solves.json", "persons/2009ZE.history.bin", "persons/find-ze.solves.bin",
                   "persons/2009ZE.bin", "persons/2009ze.solves.bin", "persons/2009ZEMD01.solves.bin", "333/2009ZE.solves.bin")
        for name in refused:
            with self.subTest(file=name), build_data.OutputFiles(self.out) as files:
                with self.assertRaises(SystemExit) as stop:
                    files.add_text(name, "{}")
                self.assertIn("Refusing to write", str(stop.exception))
        self.assertFalse(os.path.exists(self.out))
        accepted = ["333/world.deep.json", "333/PL.deep.json", "333/north-america.deep.json", "333/everyone.single.json",
                    "333bf/everyone.average.json", "persons/2009ZE.json", "persons/2009ZE.history.json",
                    "persons/2009ZE.solves.bin"]
        with build_data.OutputFiles(self.out) as files:
            for name in accepted:
                self.assertEqual(files.add_text(name, '{"ä":1}'), 8)        # bytes, not characters
            self.assertEqual(listing(self.out), sorted(name + ".tmp" for name in accepted))
            self.assertEqual(files.written, set(accepted))
        self.assertFalse(os.path.exists(self.out))      # nothing was swapped in: leaving the block takes it all away

    def test_an_attempt_is_written_by_its_distance_from_the_best_single(self) -> None:
        # No attempt, a DNF and a DNS are 0, 1 and 2. A solved attempt is 3 where it is the best single itself;
        # a hundredth above it is 5 and one below 4, a second above 203 and a second below 202.
        coded = stat_columns.coded
        self.assertEqual(list(coded([0, -1, -2, 500, 501, 499, 600, 400], [500] * 8)), [0, 1, 2, 3, 5, 4, 203, 202])
        # A row without a best single has a DNF, a DNS or nothing in its place, and a solve stands beside that too.
        self.assertEqual(list(coded([700, 700, 700], [-1, -2, 0])), [1405, 1407, 1403])
        for value, best in ((500, 500), (501, 500), (499, 500), (1, 2 ** 30 - 1), (2 ** 30 - 2, 0), (0, 500), (-1, 500), (-2, 0)):
            with self.subTest(value=value, best=best):
                self.assertEqual(attempt_of(coded([value], [best])[0], best), value)
        # A number of a file has 31 bits. The furthest that fit, above and below the best single ...
        data = stat_columns.encode("2009ZE.solves", 2, [("attempts", "i32", "planes", coded([2 ** 30 - 2, 2], [0, 2 ** 30]))])
        self.assertEqual(list(stat_columns.decode(data)["attempts"]), [2 ** 31 - 1, 2 ** 31 - 2])
        # ... and a hundredth further is no number of a file: encode() says so, and past 32 bits coded() does.
        for value, best in ((2 ** 30 - 1, 0), (1, 2 ** 30)):
            with self.subTest(value=value, best=best), self.assertRaises(OverflowError):
                stat_columns.encode("2009ZE.solves", 2, [("attempts", "i32", "planes", coded([value], [best]))])
        for value, best in ((2 ** 31 - 1, 0), (2 ** 31 - 1, -2), (1, 2 ** 31 + 1)):
            with self.subTest(value=value, best=best), self.assertRaises(OverflowError):
                coded([value], [best])

    def test_the_solves_follow_the_rounds_of_the_file_beside_them(self) -> None:
        # Three competitions; the index has the second before the first, and no line for the third. Abe was at
        # both: his rounds stand in the order of the index, and the one of an event that the site does not have is
        # left out. Bea's only competition is the one without a line, Dan has no row at all, and Zed no profile.
        abe, bea, cal, dan, zed, lone = "2020AAAA01", "2020AAAB01", "2020AAAC01", "2020AAAD01", "2020AAAZ01", "2020ABCD01"
        table = [       # competition, event, person, round type, format, best single, average, attempts
            ("One2020", "333", abe, "f", "a", 1000, 1100, [1000, 1050, 1100, 1150, 1200]),
            ("Gone2020", "333", bea, "1", "a", 900, 950, [900, 950, 960, 970, 980]),
            ("Two2020", "333", cal, "1", "a", -1, -1, [-1, -1]),
            ("Two2020", "333", abe, "1", "a", 1200, -1, [1200, -1, -1, -2]),
            ("One2020", "444", abe, "f", "1", 5000, 0, [5000]),
            ("One2020", "333", zed, "f", "a", 1300, 1400, [1300, 1400, 1500, 1600, 1700]),
            ("One2020", "222", cal, "f", "h", 400, 0, [500, -1, 450, 600, -2, 400, 420, -1, -2]),
            ("One2020", "222", abe, "1", "a", -5, 0, [700]),
        ]
        rounds = person_history.Rounds({"One2020": 0, "Two2020": 1, "Gone2020": 2})
        for comp, event, person, kind, held_as, best, average, _tried in table:
            rounds.add(comp, event, person, kind, "1", best, average, "", "", held_as)
        history = person_history.History(
            rounds, {"2020AA": [dan, cal, bea, abe], "2020AB": [lone]}, ["333", "222"], [1, 0],
            ["One2020", "Two2020", "Gone2020"], {row[0]: (row[3], row[2], row[1]) for row in ROUND_TYPES[1:]}, 2)
        ids = list(range(10, 10 + len(table)))          # results.id of the rows
        lines = [f"{value}\t{number}\t{result}\n" for result, row in zip(ids, table) for number, value in enumerate(row[-1], 1)]
        # Two lines that are no attempt of a row: one of a result that the table does not have, one without a number.
        lines += ["999\t1\t5\n", "888\t0\t10\n"]
        attempts = stat_columns.Attempts(lines, {"value": 0, "attempt_number": 1, "result_id": 2}, ids)
        # The same lines in another layout, which is read cell by cell: a column in front, the three in reverse
        # order, and CRLF.
        turned = ["x\t" + "\t".join(reversed(line.split())) + "\r\n" for line in lines]
        other = stat_columns.Attempts(turned, {"id": 0, "result_id": 1, "attempt_number": 2, "value": 3}, ids)
        # Read either way, a row has its first five attempts, with 0 where there is none. Cal's final has four
        # more, which are not kept: two solves and a DNF are counted, a DNS is not. The two lines of no row are
        # passed over.
        kept = [value for row in table for value in (row[-1] + [0] * 5)[:5]]
        for layout, read in (("the three columns of the export", attempts), ("another layout", other)):
            with self.subTest(layout=layout):
                self.assertEqual((list(read.values), read.more, read.skipped), (kept, {6: [2, 1]}, 2))
        # A best single of -5 stands for nothing: a failed check of the build, and "no result" in the text and here.
        self.assertEqual(len(history.problems), 1)
        self.assertIn("1 result(s) below -2 (DNS), which stands for nothing", history.problems[0])
        first, final = [kind[0] for kind in history.rounds].index("1"), [kind[0] for kind in history.rounds].index("f")
        self.assertEqual(person_history.unpack(history.texts[abe]), [
            0, 1, first * 2, 1, 1202, 1,                                    # the first competition of the index: Two2020
            1, 2, final * 2, 1, 1002, 1102, 32 + first * 2, 1, 2, 2])       # One2020: 3x3x3, then 2x2x2
        self.assertEqual(sorted(history.texts), [abe, cal])
        files = dict(history.solves(attempts))
        self.assertEqual(list(files), ["2020AA.solves", "2020AB.solves"])
        found = stat_columns.decode(files["2020AA.solves"])
        self.assertEqual(found["stats"], "2020AA.solves")
        self.assertEqual(list(found["from"]), [0, 3, 3, 5, 5])             # Abe has three rounds, Bea none, Cal two, Dan none
        self.assertEqual([list(found["attempts"][at:at + 5]) for at in range(0, len(found["attempts"]), 5)], [
            [3, 1, 1, 2, 0],                # Abe at Two2020: 12.00, two DNFs, a DNS and no fifth attempt
            [3, 103, 203, 303, 403],        # ... and at One2020: 10.00 and four solves, each half a second slower
            [1403, 0, 0, 0, 0],             # 7.00 beside a best single that is written as none
            [1, 1, 0, 0, 0],                # Cal's two DNFs
            [203, 1, 103, 403, 2]])         # his head-to-head final, beside the 4.00 of its sixth attempt
        self.assertEqual(list(found["apart"]), [0, 0, 0, 0, 1])
        self.assertEqual(found["more"], [[4, 5, 2]])        # the row of the file, with all nine attempts: 5 solved, 2 DNFs
        # The statistics take the same two counts for every row of the table. Cal's final is row 6 there.
        self.assertEqual([list(column) for column in attempts.counts()], [[5, 5, 0, 1, 1, 5, 5, 1], [0, 0, 2, 2, 0, 0, 2, 0]])
        # A file whose people all have no round has the same four columns, and nothing in three of them.
        head = json.loads(files["2020AB.solves"].partition(b"\n")[0])
        self.assertEqual((head["schema"], head["stats"]), (2, "2020AB.solves"))
        self.assertEqual([[column[part] for part in ("name", "type", "code", "count")] for column in head["columns"]],
                         [["from", "i32", "delta", 2], ["attempts", "i32", "planes", 0], ["apart", "u8", "plain", 0],
                          ["more", "json", "plain", 0]])
        found = stat_columns.decode(files["2020AB.solves"])
        self.assertEqual([list(found[column]) for column in ("from", "attempts", "apart", "more")], [[0, 0], [], [], []])
        # The reference rounds of the self-test: as the table has them, and with the ids of the rows another two
        # entries - whether it was a head-to-head final, and the id by which the build finds the attempts.
        plain = {sample["id"]: sample["rounds"] for sample in history.samples(1)}
        self.assertEqual(plain, {abe: [["One2020", "222", "1", 1, -5, 0, "", ""], ["One2020", "333", "f", 1, 1000, 1100, "", ""],
                                       ["Two2020", "333", "1", 1, 1200, -1, "", ""]],
                                 cal: [["One2020", "222", "f", 1, 400, 0, "", ""], ["Two2020", "333", "1", 1, -1, -1, "", ""]]})
        with_ids = {sample["id"]: sample["rounds"] for sample in history.samples(1, result_ids=ids)}
        self.assertEqual({wca_id: [row[8:] for row in mine] for wca_id, mine in with_ids.items()},
                         {abe: [[0, 17], [0, 10], [0, 13]], cal: [[1, 16], [0, 12]]})
        self.assertEqual({wca_id: [row[:8] for row in mine] for wca_id, mine in with_ids.items()}, plain)
        self.assertEqual(build_data.reference_rounds({"histories": history.samples(1, result_ids=ids)}), {10, 12, 13, 16, 17})
        self.assertEqual(build_data.reference_rounds({"histories": history.samples(1)}), set())
        self.assertEqual(build_data.reference_rounds({}), set())
        # A row with more attempts than five is rare, so up to two of the people are drawn from those whose text
        # lists such a row. Here that is Cal alone: one person drawn is Cal, whatever the seed.
        drawn = [[sample["id"] for sample in history.samples(seed, 1, more=attempts.more)] for seed in range(8)]
        self.assertEqual(drawn, [[cal]] * 8)
        # A row that no text lists draws nobody. Were Bea's row, Abe's of 4x4x4 and Zed's the ones with more
        # attempts, the draw would be the one without any.
        unlisted = {1: [1, 0], 4: [1, 0], 5: [1, 0]}
        self.assertEqual([history.samples(seed, 1, more=unlisted) for seed in range(8)],
                         [history.samples(seed, 1) for seed in range(8)])
        # Once the rows are let go of, the texts are all that is left: the files of the rounds are written from them.
        history.release()
        self.assertEqual((history.source, history.order, history.first), (None, None, None))
        self.assertEqual([name for name, _text in history.files()], ["2020AA.history", "2020AB.history"])

    def test_two_people_of_the_self_test_have_a_row_of_more_attempts(self) -> None:
        # Six people with one round each. The rounds of the third and of the fifth took more attempts than five.
        people = [f"2020AAA{letter}01" for letter in "ABCDEF"]
        rounds = person_history.Rounds({"One2020": 0})
        for person in people:
            rounds.add("One2020", "222", person, "f", "1", 400, 0, "", "", "h")
        history = person_history.History(rounds, {"2020AA": people}, ["222"], [0], ["One2020"],
                                         {row[0]: (row[3], row[2], row[1]) for row in ROUND_TYPES[1:]}, 2)
        more, owners = {2: [1, 0], 4: [0, 2]}, {people[2], people[4]}
        for seed in range(8):
            with self.subTest(seed=seed):
                # Of three people drawn two are these, and three it stays. One person drawn is one of the two.
                three = [sample["id"] for sample in history.samples(seed, 3, more=more)]
                self.assertEqual((len(three), owners & set(three)), (3, owners))
                one = [sample["id"] for sample in history.samples(seed, 1, more=more)]
                self.assertEqual(len(one), 1)
                self.assertIn(one[0], owners)

    def test_megabytes(self) -> None:
        show = build_data.megabytes
        self.assertEqual(show(390123456), "390 MB")
        self.assertEqual(show("390123456"), "390 MB")       # a number that arrives as text is a number all the same
        self.assertEqual(show(0), "0 MB")
        self.assertEqual(show(499999), "0 MB")
        self.assertEqual(show(500001), "1 MB")
        self.assertEqual(show(1.5e9), "1500 MB")
        for odd in (None, "", "big", "390 MB", [390123456], {"bytes": 390123456}, float("nan"), float("inf"), "nan",
                    "inf", "-inf", -1, "-5", 10 ** 400):
            with self.subTest(size=str(odd)[:20]):
                self.assertEqual(show(odd), "size unknown")

    def download(self, info: dict, bodies: list) -> tuple:
        """Run download_export() against a server that answers the requests for the file with `bodies`,
        one after the other. Returns (the path it gives back or the SystemExit that ended it, what it
        wrote to the log, the waits between its attempts)."""
        cache = os.path.join(self.tmp, "cache")
        answers = iter(bodies)
        waits = []

        def open_url(url, timeout, accept=None, attempts=4):
            body = next(answers)
            response = io.BytesIO(body)
            response.headers = {"Content-Length": str(len(body))}
            return response

        stream = io.StringIO()
        with mock.patch.object(build_data, "fetch_export_info", return_value=info), \
                mock.patch.object(build_data, "open_url", open_url), \
                mock.patch.object(build_data.time, "sleep", waits.append), contextlib.redirect_stdout(stream):
            try:
                outcome = build_data.download_export(cache)
            except SystemExit as stop:
                outcome = stop
        return outcome, stream.getvalue(), waits

    def test_the_announced_size_of_the_export_is_only_shown(self) -> None:
        # "tsv_filesize_bytes" of the WCA's answer goes into one line of the log and nowhere else, so
        # whatever stands there - or nothing at all - the download goes ahead.
        with open(self.export(), "rb") as handle:
            body = handle.read()
        info = {"tsv_url": "https://example.invalid/export.tsv.zip", "export_date": "2026-12-06T00:30:06Z",
                "export_version": "v2.0.2"}
        announced = [(390123456, "390 MB"), ("390123456", "390 MB"), (None, "size unknown"), ("", "size unknown"),
                     ("about 390 MB", "size unknown"), ([390123456], "size unknown"), ({"bytes": 390123456}, "size unknown"),
                     (-1, "size unknown"), (float("nan"), "size unknown")]
        for size, shown in announced + [("not in the answer at all", "size unknown")]:
            with self.subTest(size=str(size)):
                answer = dict(info) if size == "not in the answer at all" else {**info, "tsv_filesize_bytes": size}
                target, output, waits = self.download(answer, [body])
                self.assertIn(f"Downloading export of 2026-12-06T00:30:06Z (format v2.0.2, {shown})", output)
                self.assertEqual(os.path.basename(target), "WCA_export_20261206003006.tsv.zip")
                self.assertTrue(zipfile.is_zipfile(target))
                self.assertEqual(waits, [])
                os.remove(target)               # or the next round would find it in the cache

    def test_a_download_that_fails_is_tried_three_times(self) -> None:
        with open(self.export(), "rb") as handle:
            good = handle.read()
        bad = b"<html>Service unavailable</html>"
        info = {"tsv_url": "https://example.invalid/export.tsv.zip", "export_date": "2026-12-06T00:30:06Z"}
        # Never a zip archive. There is a wait after the first attempt and a longer one after the second;
        # after the third it is over at once - waiting once more would only delay the bad news.
        outcome, output, waits = self.download(info, [bad, bad, bad, good])
        self.assertIsInstance(outcome, SystemExit)
        self.assertEqual(str(outcome), "Could not download the export: the downloaded file is not a zip archive")
        self.assertEqual(waits, [5, 10])
        self.assertEqual(output.count("download failed (the downloaded file is not a zip archive)"), 3)
        self.assertEqual(output.count("; trying again"), 2)
        self.assertEqual(os.listdir(os.path.join(self.tmp, "cache")), [])
        # Good at the third attempt, at the second, at the first.
        for failures, expected in ((2, [5, 10]), (1, [5]), (0, [])):
            with self.subTest(failures=failures):
                outcome, output, waits = self.download(info, [bad] * failures + [good])
                self.assertEqual(os.path.basename(outcome), "WCA_export_20261206003006.tsv.zip")
                self.assertEqual(waits, expected)
                self.assertEqual(output.count("download failed"), failures)
                self.assertEqual(output.count("; trying again"), failures)
                self.assertEqual(os.listdir(os.path.join(self.tmp, "cache")), ["WCA_export_20261206003006.tsv.zip"])
                os.remove(outcome)

    def test_the_log_says_how_much_each_kind_of_file_takes(self) -> None:
        # With a name of 300,000 characters for AlphaOpen2010 every file that mentions that competition
        # is 0.3 MB larger: nine standard files (the six of 333 and three of 222), both deeper files
        # and the records files of 333 and 222. An everyone file mentions no competition. Of the
        # competition files two have the name: the file of that competition and the list of them all.
        tables = standard_tables()
        set_cells(tables, "competitions", "AlphaOpen2010", name="A" * 300000)
        export = self.export(tables)
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertNotIn("WARNING", output)
        self.assertIn("Wrote 35 files (4.5 MB)", output)
        self.assertIn("]   standard files (top 3): 15 with 2.7 MB\n", output)
        self.assertIn("]   deeper files (top 1000): 2 with 0.6 MB\n", output)
        self.assertIn("]   records files: 3 with 0.6 MB\n", output)
        self.assertIn("]   everyone files: 4 with 0.0 MB\n", output)
        self.assertIn("]   competition files, their index among them: 9 with 0.6 MB\n", output)
        # A kind that has no files is not mentioned.
        code, output = self.build(export, "--deep", 0, "--no-everyone")
        self.assertEqual(code, 0, output)
        self.assertIn("Wrote 29 files (3.9 MB)", output)
        self.assertIn("]   standard files (top 3): 15 with 2.7 MB\n", output)
        self.assertIn("]   competition files, their index among them: 9 with 0.6 MB\n", output)
        self.assertNotIn("deeper files", output)
        self.assertNotIn("everyone files", output)
        code, output = self.build(export, "--deep", 0, "--no-everyone", "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertIn("Wrote 20 files (3.3 MB)", output)
        self.assertIn("]   standard files (top 3): 15 with 2.7 MB\n", output)
        self.assertNotIn("deeper files", output)
        self.assertNotIn("everyone files", output)
        self.assertNotIn("competition files", output)
        # A build with everything has a line for each kind, in this order: the solves of everybody's rounds come
        # after the rounds, seven small files each.
        code, output = self.build(export, WITH_PERSONS, WITH_STATS)
        self.assertEqual(code, 0, output)
        lines = output.splitlines()
        sizes = lines[[number for number, line in enumerate(lines) if "] Wrote " in line][0] + 1:]
        self.assertEqual([line.partition("]   ")[2].partition(":")[0] for line in sizes if "]   " in line], [
            "standard files (top 3)", "deeper files (top 1000)", "records files", "everyone files",
            "competition files, their index among them",
            "files of the competitor profiles, the lists for looking up a name among them",
            "files of what the competitors did at their competitions, round by round",
            "files of the solves of those rounds", "files of the rows the statistics are worked out from"])
        self.assertIn("]   files of what the competitors did at their competitions, round by round: 7 with 0.0 MB\n", output)
        self.assertIn("]   files of the solves of those rounds: 7 with 0.0 MB\n", output)

    def test_a_warning_before_the_data_outgrows_the_site(self) -> None:
        # GitHub Pages takes a site of 1 GB at most; from 900 MB on the log says that the limit is near.
        self.assertEqual(build_data.SIZE_WARNING_BYTES, 900 * 10 ** 6)
        tables = standard_tables()
        set_cells(tables, "competitions", "AlphaOpen2010", name="A" * 300000)
        export = self.export(tables)
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertNotIn("WARNING", output)
        # Here the limit is put where this build is: at exactly the size of all its files there is no warning yet ...
        total = sum(os.path.getsize(os.path.join(self.out, *name.split("/"))) for name in FILES)
        self.assertEqual(listing(self.out), FILES)
        with mock.patch.object(build_data, "SIZE_WARNING_BYTES", total):
            code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertNotIn("WARNING", output)
        # ... and a single byte less brings it - a warning, not a failed check.
        with mock.patch.object(build_data, "SIZE_WARNING_BYTES", total - 1):
            code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertEqual(output.count("WARNING"), 1)
        self.assertIn("WARNING: this data takes 5 MB. A GitHub Pages site may be 1 GB at most, the page itself "
                      "included: build with a smaller --deep, with --deep 0, with --no-everyone, with --no-stats or with "
                      "--no-competitions before it gets there.", output)
        self.assertIn("have no results in this export yet", output.splitlines()[-1])    # the last line stays the last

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

        def samples(seed: int) -> dict:
            path = os.path.join(self.tmp, "f.json")
            code, output = self.build(export, "--selftest", 40, "--fixtures", path, "--seed", seed)
            self.assertEqual(code, 0, output)
            self.assertIn(f"(seed {seed}; --seed {seed} repeats exactly these)", output)
            drawn = read_json(path)
            self.assertEqual(drawn["seed"], seed)
            return {
                "rankings": [(s["event"], s["type"], s["region"], s["day"]) for s in drawn["rankings"]],
                "records": [(s["event"], s["type"], s["day"]) for s in drawn["records"]],
                "deepRankings": [(s["event"], s["type"], s["region"], s["day"], s["top"]) for s in drawn["deepRankings"]],
                "places": [(s["event"], s["type"], s["region"], s["day"], s["value"]) for s in drawn["places"]],
                "crossings": [(s["event"], s["type"], s["region"], s["value"]) for s in drawn["crossings"]],
            }

        first = samples(5)
        self.assertEqual(samples(5), first)
        other = samples(6)
        for section in first:
            self.assertNotEqual(other[section], first[section], section)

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

    def test_the_selftest_notices_a_fault_in_a_regional_table_and_in_the_records(self) -> None:
        # The WCA's ranks tables vouch for the rankings of the export day, not for any earlier day and not
        # for records.json; those are the self-test's business. First fault: every continental and national
        # table loses its first row (--skip-verify, so that nothing else can notice) - the table of the
        # longer lists, and the standard table that is made of what is left of it once more.
        real_sweep, real_record_rows = build_data.sweep, build_data.record_rows

        def faulty_sweep() -> tuple:
            whole = []      # the tables that were made of all rows of an event: the world's

            def sweep(export, ev, order, values, top_n) -> list:
                rows = real_sweep(export, ev, order, values, top_n)
                # All rows of the event, or the longer table of the world from which its standard table is made.
                if len(order) == len(ev) or any(order is table for table in whole):
                    whole.append(rows)
                    return rows
                return rows[1:]

            return sweep

        for options in ((), ("--deep", 0)):
            with self.subTest(options=options):
                with mock.patch.object(build_data, "sweep", faulty_sweep()):
                    code, output = self.build(self.export(), "--skip-verify", "--selftest", 150, "--seed", 3, *options)
                self.assert_nothing_written(code, output)
                failed = [line.split("CHECK FAILED: ", 1)[1] for line in output.splitlines() if "CHECK FAILED: " in line]
                rankings = [line for line in failed if not line.startswith("records of ")]
                self.assertGreater(len(rankings), 20, output)
                # (The log shows the first 40 failed checks: the samples of the standard size, which come first.)
                for line in rankings:
                    self.assertRegex(line, r"^(333|222|magic) (single|average) (europe|asia|north-america|DE|JP|PL|US) on "
                                           r"\d{4}-\d\d-\d\d: brute force has \[\(")
        # Second fault: the tables are right, but every country's first record is missing from records.json.
        with mock.patch.object(build_data, "record_rows", lambda ev, kept, values: real_record_rows(ev, kept, values)[1:]):
            code, output = self.build(self.export(), "--selftest", 150, "--seed", 3)
        self.assert_nothing_written(code, output)
        failed = [line.split("CHECK FAILED: ", 1)[1] for line in output.splitlines() if "CHECK FAILED: " in line]
        self.assertGreater(len(failed), 5, output)
        for line in failed:
            self.assertRegex(line, r"^records of (333|magic) (single|average) on \d{4}-\d\d-\d\d differ for \['")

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


class DualRounds(BuildCase):
    """Two rounds that are ranked together (scripts/dual_rounds.py): which they are, and what is made of them."""

    DAY = (datetime.date(2026, 5, 2) - datetime.date(1970, 1, 1)).days

    def rounds(self, rows: list) -> person_history.Rounds:
        """Rows (competition, round type, format, person, best, average) of one event as the loader keeps them."""
        rounds = person_history.Rounds({"Old2026": 0, "New2026": 1, "Other2026": 2})
        for comp, kind, held_as, person, best, average in rows:
            rounds.add(comp, "333", person, kind, "1", best, average, "", "", held_as)
        return rounds

    def find(self, rows: list) -> dual_rounds.Dual:
        types = {row[0]: (row[3], row[2], row[1]) for row in ROUND_TYPES[1:]}
        return dual_rounds.find(self.rounds(rows), types, [self.DAY - 40, self.DAY, self.DAY])

    def test_two_rounds_as_one_ranking(self) -> None:
        # By the average, then by the best single; a result that is none comes last; equal results share a place.
        places, earlier = dual_rounds.together(
            {"ann": (900, 1000), "bob": (800, 1100), "cy": (950, -1), "dee": (-1, -1), "eve": (700, 1200)},
            {"ann": (850, 1050), "bob": (790, 1100), "cy": (990, -1), "dee": (980, 1300), "fay": (700, 1200), "gus": (-1, -1)}, True)
        self.assertEqual(places, {"ann": 1, "bob": 2, "eve": 3, "fay": 3, "dee": 5, "cy": 6, "gus": 7})
        # Ann's and Cy's better result is that of the first round, and Eve has no other. Bob's two averages are
        # equal and the single decides; Dee had nothing in the first round.
        self.assertEqual(earlier, {"ann", "cy", "eve"})
        # Without an average the best single is all there is, and two results that are equal are the second round's.
        places, earlier = dual_rounds.together({"ann": (900, 1000), "bob": (800, 1500), "cy": (850, 0)},
                                               {"ann": (900, 2000), "bob": (-1, -1)}, False)
        self.assertEqual(places, {"bob": 1, "cy": 2, "ann": 3})
        self.assertEqual(earlier, {"bob", "cy"})

    def test_which_rounds_are_dual(self) -> None:
        four = [("New2026", "1", "a", name, 1000 + step, 1100 + step) for step, name in enumerate(("ann", "bob", "cy", "dee"))]
        # More people in the second round than could have advanced from the first (three of four at most).
        crowded = self.find(four + [("New2026", "f", "a", name, 1200, 1300) for name in ("ann", "bob", "cy", "dee")])
        self.assertEqual((crowded.pairs, crowded.finals, len(crowded.place), len(crowded.final)), (1, 1, 8, 8))
        self.assertEqual(crowded.spare, {4, 5, 6, 7})               # everybody was better in the first round
        self.assertEqual([crowded.place[row] for row in range(8)], [1, 2, 3, 4, 1, 2, 3, 4])
        # Somebody in the second round who had no successful result in the first, or no row at all.
        failed = self.find(four[:3] + [("New2026", "1", "a", "dee", -1, -1), ("New2026", "2", "a", "dee", 900, 950),
                                        ("New2026", "f", "a", "ann", 900, 990)])
        self.assertEqual((failed.pairs, failed.finals, failed.spare), (1, 0, {3}))
        self.assertEqual([failed.place[row] for row in range(5)], [2, 3, 4, 1, 1])
        self.assertNotIn(5, failed.place)                           # the final after the two is a round of its own
        late = self.find(four + [("New2026", "f", "a", "eve", 1200, 1300)])
        self.assertEqual((late.pairs, late.place[4], late.spare), (1, 5, set()))
        # Two usual rounds: three of four advanced, and all of them had a result.
        self.assertFalse(self.find(four + [("New2026", "f", "a", name, 1200, 1300) for name in ("ann", "bob", "cy")]))
        # Before April 2026 there were no dual rounds, and dual rounds are held in one format.
        self.assertFalse(self.find([("Old2026", *row[1:]) for row in four]
                                   + [("Old2026", "f", "a", name, 1200, 1300) for name in ("ann", "bob", "cy", "dee")]))
        self.assertFalse(self.find(four + [("New2026", "f", "m", name, 1200, 1300) for name in ("ann", "bob", "cy", "dee")]))
        # Each competition and each event on its own.
        both = self.find(four + [("Other2026", "f", "a", name, 1200, 1300) for name in ("ann", "bob", "cy", "dee")])
        self.assertFalse(both)

    def story(self) -> dict:
        """The standard story and a competition of May 2026: 3x3x3 with two dual rounds, a head-to-head final of
        2x2x2, and two usual rounds of magic."""
        tables = standard_tables()
        tables["formats"] = tables["formats"] + [["h", 0, "Head-to-Head", "single", "average", 0, 0]]
        tables["competitions"] = tables["competitions"] + [competition("ThetaDual2026", "Theta Dual 2026", "2026-05-02", "2026-05-03")]
        ann, bob = ("Ann Alfa", ANN, "Poland"), ("Bob Beta", BOB, "Germany")
        dee, eve = (r"Dee\tDelta", DEE, "Germany"), (r"Eve \\tEcho", EVE, "Germany")

        def row(result_id: int, pos: int, best: int, average: int, kind: str, event: str, who: tuple, held_as: str) -> list:
            return [result_id, pos, best, average, "ThetaDual2026", kind, event, who[0], who[1], held_as, "NULL", "NULL", who[2]]

        # Nobody comes near their best, so the rankings stay as they are. Eve had no result in the first round
        # and is in the final: only dual rounds allow that.
        tables["results"] = tables["results"] + [
            row(101, 1, 2000, 2300, "1", "333", ann, "a"), row(102, 2, 2100, 2400, "1", "333", bob, "a"),
            row(103, 3, 2200, 2500, "1", "333", dee, "a"), row(104, 4, -1, -1, "1", "333", eve, "a"),
            row(111, 1, 2050, 2250, "f", "333", eve, "a"), row(112, 2, 2100, 2350, "f", "333", ann, "a"),
            row(113, 3, 2000, 2400, "f", "333", bob, "a"),
            row(121, 1, 500, 0, "f", "222", ann, "h"),
            # Two usual rounds: of three people two went on, and both had a result.
            row(131, 1, 200, 0, "1", "magic", ann, "2"), row(132, 2, 220, 0, "1", "magic", dee, "2"),
            row(133, 3, 230, 0, "1", "magic", eve, "2"),
            row(141, 1, 205, 0, "2", "magic", ann, "2"), row(142, 2, 225, 0, "2", "magic", dee, "2"),
        ]
        solves = {101: [2000, 2300, 2300, 2300, 2400], 102: [2100, 2400, 2400, 2400, 2500], 103: [2200, 2500, 2500, 2500, 2600],
                  104: [-1, -1, -2, -2, -2], 111: [2050, 2250, 2250, 2250, 2300], 112: [2100, 2350, 2350, 2350, 2400],
                  113: [2000, 2400, 2400, 2400, 2500], 121: [600, -1, 700, 650, 620, 500, -1],
                  131: [200, 210], 132: [220, 230], 133: [230, 240], 141: [205, 215], 142: [225, 235]}
        tables["result_attempts"] = tables["result_attempts"] + [
            [value, number, result_id] for result_id, values in solves.items() for number, value in enumerate(values, 1)]
        return tables

    def build_story(self, *args) -> str:
        export = self.export(self.story(), metadata=dict(METADATA, export_date="2026-06-10 00:30:06 UTC"))
        code, output = self.build(export, *args)
        self.assertEqual(code, 0, output)
        self.assertIn("dual rounds: 1 pair(s) of rounds are ranked together, 1 of them with the final as the second round", output)
        return output

    def test_the_place_somebody_finished_in(self) -> None:
        # Eve's 22.50 of the final is the best average of the two rounds, Ann's 23.00 of the first round the
        # second best. Bob's two averages are equal, and Dee only took part in the first round.
        # The self-test works the sheet out a second time, from the lines of the table alone, and finds the same.
        output = self.build_story("--selftest", 60, "--seed", 1)
        self.assertIn("self-test psych sheets", output)
        self.assertNotIn("CHECK FAILED", output)
        sheet = read_json(self.out, "competitions", "ThetaDual2026.json")
        self.assertEqual([person[0] for person in sheet["persons"]], [ANN, BOB, DEE, EVE])
        self.assertEqual(sheet["events"][0]["id"], "333")
        self.assertEqual(sheet["events"][0]["f"], [2, 3, 4, 1])

    def test_the_rounds_of_everybody_and_their_medals(self) -> None:
        self.build_story(WITH_PERSONS)
        history = meta_of(self.out)["history"]
        usual = [row[0] for row in sorted(ROUND_TYPES[1:], key=lambda row: row[3])]
        # The first round as a round that a medal was won in, and the final as one that it was not.
        self.assertEqual(history["rounds"][len(usual):], [["1", "First round", 1], ["f", "Final", 0]])
        self.assertEqual([round_type[0] for round_type in history["rounds"][:len(usual)]], usual)
        position = read_json(self.out, "competitions", "index.json")["ids"].index("ThetaDual2026")
        found = {}
        for name in sorted(name for name in os.listdir(os.path.join(self.out, "persons")) if name.endswith(".history.json")):
            data = read_json(self.out, "persons", name)
            for wca_id, text in zip(data["ids"], data["rows"]):
                numbers, at, where = person_history.unpack(text), 0, 0
                while at < len(numbers):
                    where, count, at = where + numbers[at], numbers[at + 1], at + 2
                    for _round in range(count):
                        what, place, best = numbers[at:at + 3]
                        at += 6 if what & 1 else 4
                        if where == position and history["events"][what >> 5] == "333":
                            kind = history["rounds"][what >> 1 & 15]
                            found.setdefault(wca_id, []).append((kind[0], kind[2], place, best - 2))
        # Both rounds have the place of the two together; the medal goes with the better result.
        self.assertEqual(found, {
            ANN: [("1", 1, 2, 2000), ("f", 0, 2, 2100)],
            BOB: [("1", 0, 3, 2100), ("f", 1, 3, 2000)],
            DEE: [("1", 1, 4, 2200)],
            EVE: [("1", 0, 1, -1), ("f", 1, 1, 2050)],
        })
        # The solves of those rounds. Ann has six rounds in the story and five here, the head-to-head final of 2x2x2
        # after her two of 3x3x3: it is marked, its first five attempts are kept (6.00, a DNF, 7.00, 6.50 and 6.20,
        # written by their distance from the 5.00 of the sixth), and all seven are counted - five solved, two DNFs.
        solves = solves_of(self.out, ANN[:6])
        self.assertEqual(solves["from"], [0, 11])
        self.assertEqual(solves["apart"], [0] * 8 + [1, 0, 0])
        self.assertEqual(solves["more"], [[8, 5, 2]])
        self.assertEqual(solves["attempts"][8], [203, 1, 403, 303, 243])
        # Eve's first round here, after her four rounds of the story: two DNFs, and three attempts she did not start.
        solves = solves_of(self.out, EVE[:6])
        self.assertEqual((solves["attempts"][4], solves["apart"], solves["more"]), ([1, 1, 2, 2, 2], [0] * 7, []))

    @unittest.skipUnless(NODE, "node is not installed")
    def test_the_browser_code_reads_all_of_it(self) -> None:
        # The check of the deployment, on everything a build writes: the files of the statistics are counted and
        # unpacked, and the rounds of everybody are in order - the two of magic too - although the first round and
        # the final are listed a second time, after the second round. Their solves are read as well, those of the
        # head-to-head final with its seven attempts among them: the self-test gives all seven for it.
        fixtures = os.path.join(self.tmp, "fixtures.json")
        self.build_story(WITH_PERSONS, WITH_STATS, "--selftest", 60, "--seed", 1, "--fixtures", fixtures)
        final = [row for sample in read_json(fixtures)["histories"] for row in sample["rounds"] if row[8]]
        self.assertEqual(final, [["ThetaDual2026", "222", "f", 1, 500, 0, "", "", 1, [600, -1, 700, 650, 620, 500, -1]]])
        done = subprocess.run([NODE, CHECK_ENGINE, fixtures, self.out], capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("files of the statistics unpack with js/core/columns.js and hold 34 rows", done.stdout)
        self.assertIn("7 of 7 reference lists of rounds reproduced with js/core/history.js; the solves of 34 rounds read "
                      "from 7 files", done.stdout)
        # The attempts are in the files twice, by event for the statistics and by person next to the rounds, and
        # both give the same lines: three of Ann - her 2x2x2 without the head-to-head final either way - two each
        # of Dee, Eve and Fay, and one each of Bob, Cy and Gus.
        self.assertIn("12 lines of attempts of 7 competitors are the same in the files of the statistics and in the files of "
                      "their rounds\n", done.stdout)
        self.assertIn("all reproduced", done.stdout)

    def test_the_self_test_is_told_which_rows_have_more_attempts(self) -> None:
        # Up to two of the people whose rounds the self-test works out a second time are drawn from those with a
        # row of more attempts than five (History.samples). The build says which rows those are: here Ann's final
        # alone, with a solve and a DNF after its fifth attempt. Counted from 0 it is row 28 of the results table,
        # after the 21 rows of the standard story and seven of this one.
        with mock.patch.object(person_history.History, "samples", autospec=True,
                               side_effect=person_history.History.samples) as draw:
            self.build_story(WITH_PERSONS, "--selftest", 60, "--seed", 1)
        self.assertEqual(draw.call_count, 1)
        self.assertEqual(draw.call_args.kwargs.get("more"), {28: [1, 1]})

    def test_the_rows_of_the_statistics(self) -> None:
        output = self.build_story(WITH_STATS)
        self.assertIn("1 row(s) have more than 5 attempts, as head-to-head finals do", output)
        index = read_json(self.out, "stats", "index.json")

        def columns(name: str) -> dict:
            with open(os.path.join(self.out, "stats", name + ".bin"), "rb") as handle:
                return stat_columns.decode(handle.read())

        rounds = columns("333.rounds")
        self.assertEqual([index["rounds"][kind][0] for kind in rounds["round"]][-2:], ["1", "f"])
        self.assertEqual(list(rounds["roundDual"]), [0] * 9 + [1, 2])
        self.assertEqual(list(rounds["roundRows"])[-2:], [4, 3])
        # The place of the two rounds on the row with somebody's better result, none on their other row - which
        # comes last. People 0 to 3 of the competition are Ann, Bob, Dee and Eve.
        self.assertEqual(list(rounds["pos"])[-7:], [2, 4, 0, 0, 1, 3, 0])
        self.assertEqual(list(columns("333.person")["person"])[-7:], [0, 2, 1, 3, 3, 1, 0])
        self.assertEqual(list(columns("333.best")["best"])[-7:], [2000, 2200, 2100, -1, 2050, 2000, 2100])
        # A head-to-head final has as many attempts as its matches took: all seven are counted, five are kept.
        final = columns("222.rounds")
        self.assertEqual([index["formats"][held] for held in final["roundFormat"]], ["2", "2", "h"])
        self.assertEqual((list(final["solved"]), list(final["dnf"])), ([1, 2, 5], [1, 0, 2]))
        tried = columns("222.attempts")
        self.assertEqual([tried[f"a{slot}"][2] for slot in range(1, 6)], [203, 1, 403, 303, 243])      # 6.00, DNF, 7.00, 6.50, 6.20


class StatisticsFiles(BuildCase):
    """data/stats: the rows of the results table as the statistics of stats.html read them (scripts/stat_columns.py)."""

    def columns(self, name: str) -> dict:
        with open(os.path.join(self.out, "stats", name + ".bin"), "rb") as handle:
            return stat_columns.decode(handle.read())

    def build_story(self) -> dict:
        tables = standard_tables()
        tables["championships"] = [["id", "competition_id", "championship_type"], [1, "EpsilonOpen2011", "world"],
                                   [2, "EpsilonOpen2011", "PL"], [3, "NuOpen2011", "world"]]
        set_cells(tables, "competitions", "AlphaOpen2010", latitude_microdegrees=-33865143, longitude_microdegrees=151209900,
                  delegates="[{Ann Alfa}{mailto:ann@example.org}] [{Zed Zulu (祖鲁)}{mailto:zed@example.org}]",
                  organizers="[{Cube Club}{mailto:club@example.org}] [{Bob Beta}{mailto:bob@example.org}]")
        set_cells(tables, "competitions", "BetaCup2010", delegates="[{Zed Zulu (祖鲁)}{mailto:other@example.org}]")
        set_cells(tables, "competitions", "GammaOpen2010",
                  organizers="[{Bob Beta}{mailto:bob@example.org}] [{Zed Zulu (祖鲁)}{mailto:zed@example.org}] "
                             "[{Pat Parent}{mailto:pat@example.org}] [{Ann Alfa}{mailto:ann@example.org}]")
        code, output = self.build(self.export(tables), WITH_STATS)
        self.assertEqual(code, 0, output)
        self.assertIn("1 of the 5 organizers are taken for organizations, and 2 have been delegates", output)
        self.assertIn("statistics: 21 rows of 3 events, with their attempts (0 line(s) of the attempts table belong to no row)", output)
        return read_json(self.out, "stats", "index.json")

    def test_the_rows_of_an_event_come_by_last_day_round_and_place(self) -> None:
        index = self.build_story()
        self.assertEqual({key: index[key] for key in ("stats", "people", "competitions", "visits", "rows", "events", "attempts")},
                         {"stats": "index", "people": 7, "competitions": 8, "visits": 18, "rows": 21,
                          "events": [["333", 15], ["222", 2], ["magic", 4]], "attempts": True})
        self.assertEqual(index["schema"], build_data.SCHEMA_VERSION)
        self.assertEqual(read_json(self.out, "competitions", "index.json")["ids"], [
            "AlphaOpen2010", "BetaCup2010", "GammaOpen2010", "GammaTwin2010", "DeltaDays2011", "EpsilonOpen2011",
            "ZetaOpen2011", "EtaOpen2011"])
        # The round types that occur, in the order in which they are held (round_types.rank), and whether each is a final.
        self.assertEqual(index["rounds"], [["0", "Qualification round", 0], ["d", "First round", 0], ["1", "First round", 0],
                                           ["2", "Second round", 0], ["f", "Final", 1]])
        self.assertEqual(index["championships"], [[5, "PL"], [5, "world"]])
        rounds = self.columns("333.rounds")
        self.assertEqual(list(rounds["comp"]), [0, 1, 2, 3, 4, 5, 6, 7])
        self.assertEqual(list(rounds["compRows"]), [4, 2, 3, 1, 2, 1, 1, 1])
        self.assertEqual([index["rounds"][kind][0] for kind in rounds["round"]], ["d", "2", "0", "1", "1", "1", "f", "f", "1"])
        self.assertEqual(list(rounds["roundRows"]), [3, 1, 2, 3, 1, 2, 1, 1, 1])
        self.assertEqual({index["formats"][held] for held in rounds["roundFormat"]}, {"a"})
        self.assertEqual(list(rounds["pos"]), [1, 2, 3, 1, 1, 2, 1, 2, 3, 1, 1, 2, 1, 1, 1])
        self.assertEqual(list(rounds["ok"]), [3, 3, 3, 3, 3, 3, 1, 3, 3, 3, 3, 3, 3, 3, 0])
        # The solved attempts and the DNFs: Fay's 990 came with two DNFs, Bob's 980 with one, Cy's row is five of them.
        self.assertEqual(list(rounds["solved"]), [5, 5, 5, 5, 5, 5, 3, 5, 5, 5, 5, 5, 4, 5, 0])
        self.assertEqual(list(rounds["dnf"]), [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 5])
        self.assertEqual(list(rounds["roundDual"]), [0] * 9)        # no dual rounds before April 2026
        marks = [(row, index["markers"][single], index["markers"][average])
                 for row, single, average in zip(rounds["markRow"], rounds["markSingle"], rounds["markAverage"])]
        self.assertEqual(marks, [(0, "NR", "NR"), (2, "NR", "NR"), (3, "WR", "ER"), (5, "NAR", "NAR"), (6, "WR", ""), (7, "NR", "NR"),
                                 (9, "NR", "NR"), (10, "NR", ""), (12, "WR", "WR"), (13, "WR", "WR")])
        self.assertEqual(list(self.columns("333.best")["best"]),
                         [1000, 1100, 1300, 1000, 1000, 1000, 990, 1050, 1200, 1200, 995, 1000, 980, 980, -1])
        self.assertEqual(list(self.columns("333.average")["average"]),
                         [1200, 1300, 1500, 1200, 1200, 1250, -1, 1280, 1400, 1400, 1250, 1200, 1190, 1190, -1])
        # Whose row it is: the position among the people of the competition, who come in the order of people.bin.
        self.assertEqual(list(self.columns("333.person")["person"]), [0, 1, 2, 0, 0, 1, 2, 0, 1, 0, 1, 0, 1, 0, 0])
        # An attempt is 0 (none), 1 (DNF), 2 (DNS) or 3 plus its distance from the best of the row, folded to be small.
        best = self.columns("333.best")["best"]
        tried = self.columns("333.attempts")
        unfold = lambda coded, row: -coded if coded < 3 else best[row] + ((coded - 3) >> 1 ^ -((coded - 3) & 1))
        self.assertEqual([[unfold(tried[f"a{slot}"][row], row) for slot in range(1, 6)] for row in (0, 6, 12, 14)],
                         [SOLVES[12], SOLVES[23], SOLVES[41], SOLVES[61]])
        self.assertEqual([[self.columns("222.attempts")[f"a{slot}"][row] for slot in range(1, 6)] for row in (0, 1)],
                         [[3, 1, 0, 0, 0], [3, 43, 0, 0, 0]])       # Ann's 3.50 and a DNF, Gus's 3.00 and 3.20

    def test_who_was_where_who_delegated_and_who_organized(self) -> None:
        index = self.build_story()
        people = self.columns("people")
        self.assertEqual(people["ids"], ["".join((ANN, BOB, CY, DEE, EVE, FAY, GUS))])
        self.assertEqual(people["names"], ["Ann Alfa", "Bob Beta", "Cy Char", "Dee\tDelta", "Eve \\tEcho", "Fay Fox", "Gus\nGolf"])
        visits = self.columns("visits")
        self.assertEqual(list(visits["comp"]), [0, 1, 2, 3, 4, 5, 6, 7])
        self.assertEqual(list(visits["count"]), [3, 3, 3, 1, 2, 4, 1, 1])
        self.assertEqual(list(visits["person"]), [0, 1, 3, 0, 2, 6, 1, 4, 5, 4, 0, 3, 0, 1, 3, 5, 4, 2])
        self.assertEqual([index["countries"][country] for country in visits["country"]], [
            "Poland", "USA", "Germany", "Poland", "USA", "Japan", "Germany", "Germany", "Poland", "Germany", "Poland", "Germany",
            "Poland", "Germany", "Germany", "Poland", "Germany", "USA"])
        # Of the delegates the names are taken and nothing else; a name that one competitor has, and only one, is theirs.
        delegates = self.columns("delegates")
        self.assertEqual(delegates["names"], ["Ann Alfa", "Zed Zulu (祖鲁)"])
        self.assertEqual(list(delegates["person"]), [0, -1])
        self.assertEqual([list(delegates["comp"]), list(delegates["delegate"])], [[0, 0, 1], [0, 1, 1]])
        # The organizers in the same way: a club is nobody's name, Bob Beta is one competitor's. A cell without
        # the form of the export ("An Organiser") names nobody.
        organizers = self.columns("organizers")
        self.assertEqual(organizers["names"], ["Cube Club", "Bob Beta", "Zed Zulu (祖鲁)", "Pat Parent", "Ann Alfa"])
        self.assertEqual(list(organizers["person"]), [-1, 1, -1, -1, 0])
        self.assertEqual([list(organizers["comp"]), list(organizers["organizer"])], [[0, 0, 2, 2, 2, 2], [0, 1, 1, 2, 3, 4]])
        # Only the club is an organization: the others have the name of a competitor or of a delegate, or one that
        # reads like a person's. Two of them delegated, first the competition with the number 0.
        self.assertEqual(list(organizers["organization"]), [1, 0, 0, 0, 0])
        self.assertEqual(list(organizers["delegated"]), [-1, -1, 0, -1, 0])
        for name in ("delegates", "organizers"):
            with open(os.path.join(self.out, "stats", name + ".bin"), "rb") as handle:
                self.assertNotIn(b"example.org", zlib.decompressobj().decompress(handle.read().split(b"\n", 1)[1]))
        places = self.columns("places")
        self.assertEqual([list(places["latitude"])[:2], list(places["longitude"])[:2]], [[-33865143, 52000000], [151209900, 21000000]])

    def test_a_name_belongs_to_the_one_competitor_who_has_it_in_full(self) -> None:
        columns = stat_columns.Columns.__new__(stat_columns.Columns)
        columns.schema, columns.notes = 2, []
        columns.full_names = ["Ann Alfa", "Wei Wang", "Wei Wang (王伟)", "Wei Wang (王薇)", "Zed Zulu (祖鲁)", "Li Na (李娜)", "Li Na (李娜)",
                              "Jakub Kubica"]
        columns.names = [stat_columns.latin(name) for name in columns.full_names]
        columns.order = [1, 0, 2]               # the second competition was over first
        columns.delegates = [["Zed Zulu"], ["Ann Alfa", "Dee Legate"], []]
        columns.organizers = [["Zed Zulu (祖鲁)", "SveKub", "Wei Wang"], ["Wei Wang (王薇)", "Li Na (李娜)", "Li Na", "Pat Parent"],
                              ["Dee Legate", "Jakub Parent", "NTNUI", "Ann Alfa"]]
        holders = columns._holders({name for named in (columns.delegates, columns.organizers) for names in named for name in names})
        # The full name goes first: one Wei Wang has no local spelling, and the cell that has none means them.
        # Without a full name the name without the local spelling counts. Two people of one name are nobody.
        self.assertEqual(holders, {"Ann Alfa": 0, "Wei Wang": 1, "Wei Wang (王薇)": 3, "Zed Zulu (祖鲁)": 4, "Zed Zulu": 4,
                                   "Li Na (李娜)": -1, "Li Na": -1})
        delegates = stat_columns.decode(columns._named("delegates", "delegate", columns.delegates, holders))
        self.assertEqual((delegates["names"], list(delegates["person"])), (["Ann Alfa", "Dee Legate", "Zed Zulu"], [0, -1, 4]))
        self.assertEqual([list(delegates["comp"]), list(delegates["delegate"])], [[1, 1, 0], [0, 1, 2]])
        organizers = stat_columns.decode(columns._named("organizers", "organizer", columns.organizers, holders, columns._organizers))
        self.assertEqual(organizers["names"], ["Wei Wang (王薇)", "Li Na (李娜)", "Li Na", "Pat Parent", "Zed Zulu (祖鲁)", "SveKub", "Wei Wang",
                                               "Dee Legate", "Jakub Parent", "NTNUI", "Ann Alfa"])
        self.assertEqual(list(organizers["person"]), [3, -1, -1, -1, 4, -1, 1, -1, -1, -1, 0])
        # Zed Zulu delegated under the name without the local spelling: the same competitor. Dee Legate is a person
        # for having delegated, and those who share a name with competitors for that.
        self.assertEqual(list(organizers["delegated"]), [-1, -1, -1, -1, 0, -1, -1, 1, -1, -1, 1])
        self.assertEqual(list(organizers["organization"]), [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0])
        self.assertEqual(columns.notes, ["2 of the 11 organizers are taken for organizations, and 3 have been delegates"])

    def test_an_organization_is_told_from_a_person_by_the_name(self) -> None:
        known = {"jakub", "kowalski", "ashok", "kumar", "john", "milburn", "iii", "adrian", "the", "sandra", "de", "resat", "kaya"}
        for name in ("Speedcubing Australia", "SveKub", "Swisscubing", "Cubo Mágico Bahia", "Cubo Ma\u0301gico Bahia", "Rubik Klub Slovenija",
                     "JRCA関西支部", "美团魔方俱乐部", "Town of East Fremantle", "europe.cubing.net", "Tribox Inc.",
                     "Bandung Open 2015 Organizer", "Cubers@Amrita", "NTNUI", "The LOFT", "FIGHT Peru", "Kids America",
                     "Miri Rainbow Chorus Society", "Asociación Española de Speedcubing"):
            self.assertTrue(stat_columns.organization(name, known), name)
        # A word that is in a competitor's name tells nothing, and neither do capitals that could be a person's.
        for name in ("Jakub Kowalski", "Sandra de Geeter", "Pat Parent", "ASHOK KUMAR JAKKULA", "John Milburn III", "Adrian The",
                     "Joseph EGBOLUCHE", "Eisbell M. Joves M.", "Reuben Lang'at", "Dr. Kiran Saini", "杨畅", "Sundarakannan",
                     # An accent typed as a sign of its own does not end a word: "Reşat" has no "at", "Käthe" no "the".
                     "Reşat Kaya", "Res\u0327at Kaya", "Käthe Müller", "Ka\u0308the Mu\u0308ller", "Be\u0301at Dupont"):
            self.assertFalse(stat_columns.organization(name, known), name)
        self.assertTrue(stat_columns.organization("Jakub Kowalski", set()))         # were nobody called Jakub

    def test_the_files_are_counted_listed_and_left_out_on_request(self) -> None:
        self.build_story()
        names = [name for name in listing(self.out) if name.startswith("stats/")]
        self.assertEqual(names, sorted(
            ["stats/index.json", "stats/people.bin", "stats/visits.bin", "stats/delegates.bin", "stats/organizers.bin", "stats/places.bin"]
            + [f"stats/{event}.{part}.bin" for event in ("222", "333", "magic") for part in ("rounds", "person", "best", "average", "attempts")]))
        meta = read_json(self.out, "meta.json")
        self.assertEqual((meta["stats"]["files"], meta["stats"]["rows"]), (len(names), 21))
        self.assertEqual(meta["stats"]["bytes"], sum(os.path.getsize(os.path.join(self.out, *name.split("/"))) for name in names))
        self.assertTrue(set(names) <= set(read_json(self.out, "manifest.json")["files"]))
        # A build without them takes them away again, and is not taken for one that shrank.
        code, output = self.build(self.export(), "--previous-meta", os.path.join(self.out, "meta.json"))
        self.assertEqual(code, 0, output)
        self.assertEqual(listing(self.out), FILES)
        self.assertNotIn("stats", read_json(self.out, "meta.json"))


class CommandLine(BuildCase):
    """The script as the workflow starts it: a process of its own."""

    def start_script(self, *args) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-I", "-X", "utf8", SCRIPT, "--cache", os.path.join(self.tmp, "cache"),
                                 "--top", str(TOP), "--no-persons", "--no-stats", *args],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", cwd=self.tmp)

    def test_exit_codes(self) -> None:
        fixtures = os.path.join(self.tmp, "fixtures.json")
        refused = os.path.join(self.tmp, "refused")
        tables = standard_tables()
        tables["ranks_single"] = None
        blocked = os.path.join(self.tmp, "blocked")
        with open(blocked, "w", encoding="utf-8") as handle:
            handle.write("a file where the output folder is meant to be")
        story = self.export()
        # A build that succeeds, one that fails a check and one that cannot write, side by side.
        good = self.start_script("--zip", story, "--out", self.out, "--selftest", "30", "--fixtures", fixtures)
        bad = self.start_script("--zip", self.export(tables, name="broken.zip"), "--out", refused)
        stuck = self.start_script("--zip", story, "--out", blocked)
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
        # What cannot be written ends in one line on the error stream, not in a traceback.
        stdout, stderr = stuck.communicate()
        self.assertEqual(stuck.returncode, 1, stdout + stderr)
        self.assertEqual(len(stderr.splitlines()), 1, stderr)
        self.assertTrue(stderr.startswith(f"Cannot write {os.path.join(blocked, '333', 'world.json')}: "), stderr)
        self.assertTrue(stderr.rstrip().endswith(f"Nothing was changed in {blocked}."), stderr)
        self.assertTrue(os.path.isfile(blocked))

    def test_a_further_file_that_cannot_be_written_or_replaced(self) -> None:
        # As in test_exit_codes, for a deeper file and for an everyone file: a folder that has the name
        # of the temporary file is in the way. Exit code 1 and one line on the error stream, no traceback.
        export = self.export()
        running = {}
        for file in ("333/world.deep.json", "333/everyone.average.json"):
            out = os.path.join(self.tmp, file.replace("/", "-"))
            os.makedirs(os.path.join(out, *(file + ".tmp").split("/")))
            running[file] = (out, self.start_script("--zip", export, "--out", out))
        for file, (out, process) in running.items():
            with self.subTest(file=file):
                stdout, stderr = process.communicate()
                self.assertEqual(process.returncode, 1, stdout + stderr)
                self.assertEqual(len(stderr.splitlines()), 1, stderr)
                self.assertTrue(stderr.startswith(f"Cannot write {os.path.join(out, *file.split('/'))}: "), stderr)
                self.assertTrue(stderr.rstrip().endswith(f"Nothing was changed in {out}."), stderr)
                self.assertNotIn("Traceback", stdout + stderr)
                self.assertNotIn("Wrote ", stdout)
                self.assertEqual(listing(out), [])              # no other temporary file is left either
        # The same while the new files are swapped in: the previous version of a file is set aside as
        # <file>.old.tmp, and here a folder has that name. The files replaced before it are put back.
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        for file in ("333/europe.deep.json", "magic/everyone.single.json"):
            with self.subTest(file=file):
                obstacle = os.path.join(self.out, *(file + ".old.tmp").split("/"))
                os.makedirs(obstacle)
                process = self.start_script("--zip", export, "--out", self.out)
                stdout, stderr = process.communicate()
                self.assertEqual(process.returncode, 1, stdout + stderr)
                self.assertEqual(len(stderr.splitlines()), 1, stderr)
                self.assertTrue(stderr.startswith(f"Cannot replace {os.path.join(self.out, *file.split('/'))}: "), stderr)
                self.assertTrue(stderr.rstrip().endswith(f"Nothing was changed in {self.out}."), stderr)
                self.assertNotIn("Traceback", stdout + stderr)
                self.assertIn("already replaced were put back, so the folder is as it was before this run", stdout)
                os.rmdir(obstacle)
                self.assertEqual(snapshot(self.out), before)

    def test_a_deep_that_is_too_small_ends_with_a_message(self) -> None:
        # --top is 3 here. A --deep that is no larger is a mistake in the command line: said in one
        # line, with exit code 2 and before any work is done - not with a traceback half an hour later.
        export = self.export()
        refused = os.path.join(self.tmp, "refused")
        running = {deep: self.start_script("--zip", export, "--out", refused, "--deep", deep) for deep in ("3", "1", "-5")}
        for deep, process in running.items():
            with self.subTest(deep=deep):
                stdout, stderr = process.communicate()
                self.assertEqual(process.returncode, 2, stdout + stderr)
                self.assertEqual(stdout, "")
                self.assertIn(f"error: --deep has to be larger than --top (got --deep {deep} and --top 3", stderr)
                self.assertNotIn("Traceback", stderr)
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


def run_named(names: list) -> tuple:
    """Run the tests of these names (Class.test_method), in the process that was started for them.

    Returns (how many were run, how many were skipped, whether all others passed, the report).
    """
    stream = io.StringIO()
    suite = unittest.defaultTestLoader.loadTestsFromNames(names, sys.modules[__name__])
    result = unittest.TextTestRunner(stream=stream).run(suite)
    return result.testsRun, len(result.skipped), result.wasSuccessful(), stream.getvalue()


def main() -> None:
    """Without arguments: all tests, spread over several processes.

    Nearly all of the time goes into waiting for the file system - the tests write, replace and remove
    some thousand small files - and several processes can wait side by side. No test depends on
    another one: each has a temporary folder of its own. With any argument (the name of a class or a
    test, -v, -k PATTERN ...) this is the usual command line of unittest, in one process.
    """
    jobs = min(8, os.cpu_count() or 1)
    if len(sys.argv) > 1 or jobs < 2:
        unittest.main()
        return
    names = [f"{name}.{test}" for name, item in sorted(globals().items())
             if isinstance(item, type) and issubclass(item, unittest.TestCase)
             for test in unittest.defaultTestLoader.getTestCaseNames(item)]
    started = time.perf_counter()
    with concurrent.futures.ProcessPoolExecutor(jobs) as pool:
        parts = list(pool.map(run_named, [names[first::jobs] for first in range(jobs)]))
    seconds = time.perf_counter() - started
    ran = sum(part[0] for part in parts)
    skipped = sum(part[1] for part in parts)
    failed = [report for _ran, _skipped, passed, report in parts if not passed]
    for report in failed:
        sys.stderr.write(report + "\n")
    sys.stderr.write(f"{'-' * 70}\nRan {ran} tests in {seconds:.3f}s ({jobs} processes)\n\n")
    if failed or ran != len(names):
        sys.stderr.write(f"FAILED ({len(failed)} of the processes report failures, see above; "
                         f"{ran} of {len(names)} tests were run)\n")
        sys.exit(1)
    sys.stderr.write("OK" + (f" (skipped={skipped})" if skipped else "") + "\n")


if __name__ == "__main__":
    main()
