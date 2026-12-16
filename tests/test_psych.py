"""Tests for the competition files - the psych sheets of the past - that need neither the real WCA export nor the network.

    python -X utf8 tests/test_psych.py                  all tests, spread over several processes (a few seconds)
    python -X utf8 tests/test_psych.py -v               all tests in one process, a line for each
    python -X utf8 tests/test_psych.py Refused          one class or one test (with any argument this is the
                                                        usual command line of unittest, see main)

scripts/psych_sheets.py makes the competition files and scripts/build_data.py writes them. As in
tests/test_build.py, whose helpers are used here, the tests build miniature exports and run the script
on them; a few call a function directly. What has to come out was worked out BY HAND from the story
below and is written down as plain literals. The files are read back with a few lines of independent
code (sheet_in), and one test holds a few hundred sheets of a made-up export against the plainest
computation there is (plain_sheet). Where node is installed, tests/check_engine.mjs is run as well.

What a sheet says about each person on it (scripts/psych_sheets.py has the definitions):
  s, sr    the best single they had at competitions that were over before this one began, and the world
           rank of it at that moment; 0 and 0 when there is none
  a, ar    the same for the average
  f        the place they finished in at this competition; 0 when the export does not say

The story (January 2012; single / average; the rankings are built as a top 3)
------------------------------------------------------------------------------
  Opener2012    01-07 .. 01-08   in Kraków, Poland
                  333, first round: Ben 13.00 / 15.00 (1st), Ada 15.00 / 17.00 (2nd)
                  333, final:       Ada 14.00 / 16.00 (1st), Ben 14.50 / 16.50 (2nd)
  Midway2012    01-08            in the USA
                  333: Eli 13.20 / 15.20 (1st), Ada 13.50 / 15.50 (2nd), Cat 13.80 / DNF (3rd)
                  222: Cat 4.00
  Closer2012    01-09 .. 01-10   333: Ben 12.50 / 14.50 (1st), Fin 13.50 / 15.50 (2nd), Ada 16.00 / 18.00 (3rd),
                                      Cat and Dan nothing but DNF (both 4th)
  Rounds2012    01-14            in several countries of Europe at once (the country id for that is XE)
                  333: Ada   13.40 / 15.40 in the first round (5th), DNF in the second round (6th)
                       Ben   12.40 / 14.40 in the final, where the export gives his place as 0
                       Cat   13.90 / DNF in the first round (9th), DNF in the B final (2nd there)
                       Dan   DNF in the B final (3rd), the only round he has a row in
                       Eli   13.30 / 15.30 in the first round (4th), DNF in the second (place: NULL)
                       Fin   three rows in the final: 13.60 / 15.60 (7th), 13.55 / 15.55 (8th), 13.70 / DNF (11th)
                  222: Cat 3.90 (1st), Eli 4.10 (2nd; this row says he stood for Germany), Ada and Ben DNF
                       (their places are an empty cell and -1)
                  555: Eli (for Belgium, says this row) and Gil, both DNF
  Wide2012      01-20 .. 01-25   333: Ada 10.00 / 12.00 (1st), Dan DNF (2nd)
  Zebra2012     01-21 .. 01-22   333: Dan DNF
  apple2012     01-21 .. 01-22   333: Dan DNF;  magic: Cat 2.00
  Aaa2012       01-21 .. 01-23   333: Ada 13.30 / 15.30
  OnlyFive2012  01-28            555: Gil DNF
  Empty2012     01-29            no result rows
  (Ada and Eli represent Poland, Ben Germany, Cat the USA, Dan Japan, Fin Ukraine)

What that exercises:
  * "before" is strict. Opener2012 ends on the day Midway2012 takes place, so nobody has anything on
    the sheets of Midway2012; Closer2012 begins a day later and sees both. Wide2012 lasts until 01-25:
    on the sheet of Aaa2012, which begins on 01-21, Ada stands with 13.40 and not with the 10.00 she
    is about to get. A competition's own results never count either: Opener2012 has two rounds and a
    sheet without a single value.
  * Who is on a sheet: everybody with a row. Dan never finishes a solve and is on five sheets. Gil only
    has rows in 555, where nobody ever succeeded: the site has no such event, Gil is in no file and
    OnlyFive2012 has none.
  * Ranks count everybody. Eli is not at Closer2012, and Ada is 3rd there because of him. At Rounds2012
    Ada and Fin share the 3rd place with 13.50 and Cat is 5th behind them. A result of the same day
    that is no improvement changes nothing (Fin at Rounds2012, afterwards).
  * The place somebody finished in is that of their LAST round, which round_types.rank tells: Ben's
    final at Opener2012 has a smaller id than his first round and stands before it in the file; Ada's
    second round at Rounds2012 (type "2", rank 50) is later than her first (type "d", rank 20) although
    it is a DNF, has the smaller id and comes first. A B final is a consolation round (Cat: 9th, not
    2nd) unless it is all somebody has (Dan: 3rd). Of Fin's three rows in one round the one with the
    greatest id counts, which is neither the first nor the last in the file. A place of 0, NULL, an
    empty cell or -1 is "not known".
  * The country is the one a person's rows at that competition name. Eli's name Poland twice and
    Germany once at Rounds2012: Germany comes first by code point. The row for Belgium is one of 555
    and counts for nothing; the persons table (Poland) is not asked.
  * The name is the one of the persons table - "Ben Behr", the row with sub_id 1, although an older row
    comes first there and every result row calls him Benjamin.
  * Order: the people of a file by WCA id, its events in the order of the site (333, 222, magic - the
    row of 222 comes first in the file for Midway2012), the competitions of the index by first day, last
    day and id: Zebra2012 before apple2012 ("Z" comes before "a"), Aaa2012 after both (it ends later).
  * A city with a letter outside ASCII, one with an escaped tab and one with blanks around it; a host
    "country" that nobody represents; "USA" sorts before "Ukraine".
"""

from __future__ import annotations

import array
import concurrent.futures
import copy
import datetime
import io
import json
import os
import random
import shutil
import subprocess
import sys
import time
import unittest
import zipfile
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))

sys.dont_write_bytecode = True
# Python finds test_build.py next to this file by itself unless it runs in isolated mode (python -I).
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import test_build as base  # noqa: E402  (the helpers and the first story; it puts scripts/ on the path)

build_data = base.build_data
psych_sheets = build_data.psych_sheets
day_of, read_json, listing, snapshot, set_cells, without = (base.day_of, base.read_json, base.listing, base.snapshot,
                                                            base.set_cells, base.without)
TOP, NODE, ROOT, SCRIPT, CHECK_ENGINE = base.TOP, base.NODE, base.ROOT, base.SCRIPT, base.CHECK_ENGINE

# --------------------------------------------------------------------------
# The miniature export
# --------------------------------------------------------------------------

ADA, BEN, CAT, DAN, ELI, FIN, GIL = ("2008ADAM01", "2008BEHR01", "2009CATO01", "2009DANE01", "2010ELIS01",
                                     "2011FINN01", "2012GILL01")

METADATA = dict(base.METADATA, export_date="2012-02-01 00:30:06 UTC")

COUNTRIES = [
    ["id", "iso2", "name", "continent_id"],
    ["Belgium", "BE", "Belgium", "_Europe"],
    ["Germany", "DE", "Germany", "_Europe"],
    ["Japan", "JP", "Japan", "_Asia"],
    ["Poland", "PL", "Poland", "_Europe"],
    ["USA", "US", "United States", "_North America"],
    ["Ukraine", "UA", "Ukraine", "_Europe"],
    ["XE", "XE", "Multiple Countries (Europe)", "_Europe"],     # where a competition can be, not whom anybody stands for
]
EVENTS = [
    ["id", "format", "name", "rank"],
    ["222", "time", "2x2x2 Cube", 20],
    ["333", "time", "3x3x3 Cube", 10],
    ["555", "time", "5x5x5 Cube", 40],              # nobody ever has a successful result in it
    ["magic", "time", "Magic", 997],
]


def held(comp_id: str, name: str, city: str, country: str, start: str, end: str) -> list:
    """A row of the competitions table; `city` is the cell as the export has it, escapes and all."""
    row = base.competition(comp_id, name, start, end)
    row[base.COMPETITION_COLUMNS.index("city_name")] = city
    row[base.COMPETITION_COLUMNS.index("country_id")] = country
    return row


# In the order of the export, which is not the order of the days.
COMPETITIONS = [
    base.COMPETITION_COLUMNS,
    held("Aaa2012", "Aaa 2012", "Sometown", "Poland", "2012-01-21", "2012-01-23"),
    held("apple2012", "apple 2012", "Sometown", "USA", "2012-01-21", "2012-01-22"),
    held("Closer2012", "Closer 2012", "Sometown", "Poland", "2012-01-09", "2012-01-10"),
    held("Empty2012", "Empty 2012", "Sometown", "Poland", "2012-01-29", "2012-01-29"),
    held("Midway2012", "Midway 2012", r"Tab\tTown", "USA", "2012-01-08", "2012-01-08"),         # an escaped tab
    held("OnlyFive2012", "Only Five 2012", "Sometown", "Poland", "2012-01-28", "2012-01-28"),
    held("Opener2012", "Opener 2012", "Kraków", "Poland", "2012-01-07", "2012-01-08"),
    held("Rounds2012", "Rounds 2012", " Spaceville ", "XE", "2012-01-14", "2012-01-14"),        # blanks around it
    held("Wide2012", "Wide 2012", "Sometown", "Poland", "2012-01-20", "2012-01-25"),
    held("Zebra2012", "Zebra 2012", "Sometown", "Ukraine", "2012-01-21", "2012-01-22"),
]
PERSONS = [
    ["name", "gender", "wca_id", "sub_id", "country_id"],
    ["Ada Adam", "f", ADA, 1, "Poland"],
    ["Benjamin Behr", "m", BEN, 2, "Germany"],      # his former name, listed first on purpose
    ["Ben Behr", "m", BEN, 1, "Germany"],
    ["Cat Cato", "f", CAT, 1, "USA"],
    ["Dan Dane", "m", DAN, 1, "Japan"],
    ["Eli Elis", "m", ELI, 1, "Poland"],
    ["Fin Finn", "m", FIN, 1, "Ukraine"],
    ["Gil Gill", "m", GIL, 1, "Poland"],
]
RESULT_COLUMNS = ["id", "pos", "best", "average", "competition_id", "round_type_id", "event_id", "person_name",
                  "person_id", "format_id", "regional_single_record", "regional_average_record", "person_country_id"]
RESULTS = [
    RESULT_COLUMNS,
    # Opener2012. Ben's final has a smaller id than his first round and comes before it.
    [100, 2, 1450, 1650, "Opener2012", "f", "333", "Benjamin Behr", BEN, "a", "NULL", "NULL", "Germany"],
    [101, 2, 1500, 1700, "Opener2012", "1", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [102, 1, 1300, 1500, "Opener2012", "1", "333", "Benjamin Behr", BEN, "a", "NULL", "NULL", "Germany"],
    [103, 1, 1400, 1600, "Opener2012", "f", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    # Midway2012. The row of 222 comes first.
    [114, 1, 400, 0, "Midway2012", "f", "222", "Cat Cato", CAT, "2", "NULL", "NULL", "USA"],
    [111, 2, 1350, 1550, "Midway2012", "f", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [112, 3, 1380, -1, "Midway2012", "f", "333", "Cat Cato", CAT, "a", "NULL", "NULL", "USA"],
    [113, 1, 1320, 1520, "Midway2012", "f", "333", "Eli Elis", ELI, "a", "NULL", "NULL", "Poland"],
    # Closer2012
    [121, 3, 1600, 1800, "Closer2012", "f", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [122, 1, 1250, 1450, "Closer2012", "f", "333", "Benjamin Behr", BEN, "a", "NULL", "NULL", "Germany"],
    [123, 4, -1, -1, "Closer2012", "f", "333", "Cat Cato", CAT, "a", "NULL", "NULL", "USA"],
    [124, 4, -1, -1, "Closer2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"],
    [125, 2, 1350, 1550, "Closer2012", "f", "333", "Fin Finn", FIN, "a", "NULL", "NULL", "Ukraine"],
    # Rounds2012. Ada's second round has the smaller id and comes first; Fin's newest row stands in the middle.
    [131, 6, -1, -1, "Rounds2012", "2", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [135, 5, 1340, 1540, "Rounds2012", "d", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [136, 0, 1240, 1440, "Rounds2012", "f", "333", "Benjamin Behr", BEN, "a", "NULL", "NULL", "Germany"],
    [132, 9, 1390, -1, "Rounds2012", "1", "333", "Cat Cato", CAT, "a", "NULL", "NULL", "USA"],
    [139, 2, -1, -1, "Rounds2012", "b", "333", "Cat Cato", CAT, "a", "NULL", "NULL", "USA"],
    [133, 3, -1, -1, "Rounds2012", "b", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"],
    [134, 4, 1330, 1530, "Rounds2012", "d", "333", "Eli Elis", ELI, "a", "NULL", "NULL", "Poland"],
    [137, "NULL", -1, -1, "Rounds2012", "2", "333", "Eli Elis", ELI, "a", "NULL", "NULL", "Poland"],
    [140, 7, 1360, 1560, "Rounds2012", "f", "333", "Fin Finn", FIN, "a", "NULL", "NULL", "Ukraine"],
    [160, 8, 1355, 1555, "Rounds2012", "f", "333", "Fin Finn", FIN, "a", "NULL", "NULL", "Ukraine"],
    [150, 11, 1370, -1, "Rounds2012", "f", "333", "Fin Finn", FIN, "a", "NULL", "NULL", "Ukraine"],
    [142, "", -1, 0, "Rounds2012", "f", "222", "Ada Adam", ADA, "2", "NULL", "NULL", "Poland"],
    [143, -1, -1, 0, "Rounds2012", "f", "222", "Benjamin Behr", BEN, "2", "NULL", "NULL", "Germany"],
    [144, 1, 390, 0, "Rounds2012", "f", "222", "Cat Cato", CAT, "2", "NULL", "NULL", "USA"],
    [145, 2, 410, 0, "Rounds2012", "f", "222", "Eli Elis", ELI, "2", "NULL", "NULL", "Germany"],
    [138, 1, -1, -1, "Rounds2012", "f", "555", "Eli Elis", ELI, "a", "NULL", "NULL", "Belgium"],
    [141, 1, -1, -1, "Rounds2012", "f", "555", "Gil Gill", GIL, "a", "NULL", "NULL", "Poland"],
    # The four competitions that overlap, and the one that only has 555.
    [171, 1, 1000, 1200, "Wide2012", "f", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [172, 2, -1, -1, "Wide2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"],
    [181, 1, -1, -1, "Zebra2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"],
    [191, 1, -1, -1, "apple2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"],
    [192, 1, 200, 0, "apple2012", "f", "magic", "Cat Cato", CAT, "2", "NULL", "NULL", "USA"],
    [201, 1, 1330, 1530, "Aaa2012", "f", "333", "Ada Adam", ADA, "a", "NULL", "NULL", "Poland"],
    [211, 1, -1, -1, "OnlyFive2012", "f", "555", "Gil Gill", GIL, "a", "NULL", "NULL", "Poland"],
]


def attempts_of(results: list) -> list:
    """A result_attempts table that fits: five solves for every result with an average - the single, three
    around the average, one far behind - which is what the build wants to see for the averages it keeps."""
    return [["value", "attempt_number", "result_id"]] + [
        [value, number, row[0]]
        for row in results[1:] if row[3] > 0
        for number, value in enumerate((row[2], row[3] - 10, row[3], row[3] + 10, row[3] + 300), 1)]


def story_tables() -> dict:
    """A fresh copy of the tables above, {table name: [header, row, ...]}, for a test to change.

    There are no ranks tables: the story is built with --skip-verify. The result_attempts table is
    made of the results when the export is written (see write_story).
    """
    tables = {"continents": base.CONTINENTS, "countries": COUNTRIES, "events": EVENTS, "formats": base.FORMATS,
              "round_types": base.ROUND_TYPES, "competitions": COMPETITIONS, "persons": PERSONS, "results": RESULTS}
    return {name: [list(row) for row in rows] for name, rows in tables.items()}


def write_story(path: str, tables: dict | None = None, **options) -> str:
    tables = dict(story_tables() if tables is None else tables)
    if "result_attempts" not in tables:
        tables["result_attempts"] = attempts_of(tables["results"])
    options.setdefault("metadata", METADATA)
    return base.write_export(path, tables, **options)


def rename(tables: dict, old: str, new: str) -> None:
    """Give a competition another id, in the competitions table and in its result rows."""
    set_cells(tables, "competitions", old, id=new)
    for row in tables["results"][1:]:
        if row[4] == old:
            row[4] = new


def dump(payload) -> str:
    """JSON the way the data files have it: no blanks, letters as they are."""
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def read_text(*path: str) -> str:
    with open(os.path.join(*path), encoding="utf-8", newline="") as handle:
        return handle.read()


def story_folder() -> dict:
    """The folder of the competition files as the story has it, {file name: content}: what snapshot() has to find."""
    folder = {f"{file['id']}.json": dump(file).encode("utf-8") for file in STORY_FILES}
    folder["index.json"] = dump(INDEX).encode("utf-8")
    return folder


# --------------------------------------------------------------------------
# Reading the files back, and working a sheet out once more (independent of the script)
# --------------------------------------------------------------------------

def sheet_in(file: dict, event_id: str) -> dict:
    """One sheet of a competition file, read the plain way:
    {WCA id: (best single, its rank, best average, its rank, place finished)}."""
    block = next(block for block in file["events"] if block["id"] == event_id)
    return {file["persons"][who][0]: (block["s"][i], block["sr"][i], block["a"][i], block["ar"][i], block["f"][i])
            for i, who in enumerate(block["p"])}


def plain_sheet(tables: dict, comp_id: str, event_id: str) -> dict:
    """The same sheet from the tables of a miniature export, by the definitions and nothing else.

    Every result row is looked at for every person, and a rank is counted by going through everybody.
    """
    header = tables["competitions"][0]
    days = {row[0]: tuple(day_of("-".join(f"{row[header.index(part)]:02d}" for part in parts))
                          for parts in (("year", "month", "day"), ("end_year", "end_month", "end_day")))
            for row in tables["competitions"][1:]}
    rank_of = {row[0]: row[3] for row in tables["round_types"][1:]}
    rows = [dict(zip(tables["results"][0], row)) for row in tables["results"][1:]]
    start = days[comp_id][0]
    bests = {}      # kind -> {person: the smallest successful value of a competition that was over by then}
    for kind, column in (("single", "best"), ("average", "average")):
        found = bests[kind] = {}
        for row in rows:
            if row["event_id"] == event_id and days[row["competition_id"]][1] < start and row[column] > 0:
                found[row["person_id"]] = min(row[column], found.get(row["person_id"], row[column]))
    sheet = {}
    here = [row for row in rows if row["competition_id"] == comp_id and row["event_id"] == event_id]
    for person in {row["person_id"] for row in here}:
        mine = [row for row in here if row["person_id"] == person]
        rounds = [row for row in mine if row["round_type_id"] != "b"] or mine
        last = max(rounds, key=lambda row: (rank_of[row["round_type_id"]], row["id"]))
        place = last["pos"] if isinstance(last["pos"], int) and last["pos"] > 0 else 0
        entry = []
        for kind in ("single", "average"):
            value = bests[kind].get(person, 0)
            entry += [value, 1 + sum(1 for other in bests[kind].values() if other < value) if value else 0]
        sheet[person] = tuple(entry + [place])
    return sheet


# --------------------------------------------------------------------------
# What has to come out (written by hand, see the story at the top)
# --------------------------------------------------------------------------

# The competition files of the story, each as its file has to be.
OPENER = {
    "schema": 2, "id": "Opener2012", "name": "Opener 2012", "city": "Kraków", "country": "Poland", "countryName": "Poland",
    "start": day_of("2012-01-07"), "end": day_of("2012-01-08"),
    "countries": ["Germany", "Poland"],
    "persons": [[ADA, "Ada Adam", 1], [BEN, "Ben Behr", 0]],
    # Two rounds, and nothing of them on the sheet. Each finished where the final put them.
    "events": [{"id": "333", "p": [0, 1], "s": [0, 0], "sr": [0, 0], "a": [0, 0], "ar": [0, 0], "f": [1, 2]}],
}
MIDWAY = {
    "schema": 2, "id": "Midway2012", "name": "Midway 2012", "city": "Tab\tTown", "country": "USA",
    "countryName": "United States", "start": day_of("2012-01-08"), "end": day_of("2012-01-08"),
    "countries": ["Poland", "USA"],
    "persons": [[ADA, "Ada Adam", 0], [CAT, "Cat Cato", 1], [ELI, "Eli Elis", 0]],
    # Opener2012 is not over before this day: Ada has nothing yet.
    "events": [{"id": "333", "p": [0, 1, 2], "s": [0, 0, 0], "sr": [0, 0, 0], "a": [0, 0, 0], "ar": [0, 0, 0], "f": [2, 3, 1]},
               {"id": "222", "p": [1], "s": [0], "sr": [0], "a": [0], "ar": [0], "f": [1]}],
}
CLOSER = {
    "schema": 2, "id": "Closer2012", "name": "Closer 2012", "city": "Sometown", "country": "Poland", "countryName": "Poland",
    "start": day_of("2012-01-09"), "end": day_of("2012-01-10"),
    "countries": ["Germany", "Japan", "Poland", "USA", "Ukraine"],
    "persons": [[ADA, "Ada Adam", 2], [BEN, "Ben Behr", 0], [CAT, "Cat Cato", 3], [DAN, "Dan Dane", 1],
                [FIN, "Fin Finn", 4]],
    # Singles so far: Ben 13.00, Eli 13.20 (he is not here), Ada 13.50, Cat 13.80. Averages: Ben 15.00,
    # Eli 15.20, Ada 15.50; Cat has none. Dan and Fin have nothing at all.
    "events": [{"id": "333", "p": [0, 1, 2, 3, 4], "s": [1350, 1300, 1380, 0, 0], "sr": [3, 1, 4, 0, 0],
                "a": [1550, 1500, 0, 0, 0], "ar": [3, 1, 0, 0, 0], "f": [3, 1, 4, 4, 2]}],
}
ROUNDS = {
    "schema": 2, "id": "Rounds2012", "name": "Rounds 2012", "city": " Spaceville ", "country": "XE",
    "countryName": "Multiple Countries (Europe)", "start": day_of("2012-01-14"), "end": day_of("2012-01-14"),
    "countries": ["Germany", "Japan", "Poland", "USA", "Ukraine"],
    "persons": [[ADA, "Ada Adam", 2], [BEN, "Ben Behr", 0], [CAT, "Cat Cato", 3], [DAN, "Dan Dane", 1],
                [ELI, "Eli Elis", 0], [FIN, "Fin Finn", 4]],
    # Singles so far: Ben 12.50, Eli 13.20, Ada and Fin 13.50, Cat 13.80. Averages: Ben 14.50, Eli 15.20,
    # Ada and Fin 15.50. In 222 only Cat has a result (4.00).
    "events": [{"id": "333", "p": [0, 1, 2, 3, 4, 5], "s": [1350, 1250, 1380, 0, 1320, 1350], "sr": [3, 1, 5, 0, 2, 3],
                "a": [1550, 1450, 0, 0, 1520, 1550], "ar": [3, 1, 0, 0, 2, 3], "f": [6, 0, 9, 3, 0, 8]},
               {"id": "222", "p": [0, 1, 2, 4], "s": [0, 0, 400, 0], "sr": [0, 0, 1, 0], "a": [0, 0, 0, 0],
                "ar": [0, 0, 0, 0], "f": [0, 0, 1, 2]}],
}
WIDE = {
    "schema": 2, "id": "Wide2012", "name": "Wide 2012", "city": "Sometown", "country": "Poland", "countryName": "Poland",
    "start": day_of("2012-01-20"), "end": day_of("2012-01-25"),
    "countries": ["Japan", "Poland"],
    "persons": [[ADA, "Ada Adam", 1], [DAN, "Dan Dane", 0]],
    # Singles so far: Ben 12.40, Eli 13.20, Ada 13.40, Fin 13.50, Cat 13.80. Averages: Ben 14.40, Eli 15.20, Ada 15.40.
    "events": [{"id": "333", "p": [0, 1], "s": [1340, 0], "sr": [3, 0], "a": [1540, 0], "ar": [3, 0], "f": [1, 2]}],
}
ZEBRA = {
    "schema": 2, "id": "Zebra2012", "name": "Zebra 2012", "city": "Sometown", "country": "Ukraine", "countryName": "Ukraine",
    "start": day_of("2012-01-21"), "end": day_of("2012-01-22"),
    "countries": ["Japan"],
    "persons": [[DAN, "Dan Dane", 0]],
    "events": [{"id": "333", "p": [0], "s": [0], "sr": [0], "a": [0], "ar": [0], "f": [1]}],
}
APPLE = {
    "schema": 2, "id": "apple2012", "name": "apple 2012", "city": "Sometown", "country": "USA",
    "countryName": "United States", "start": day_of("2012-01-21"), "end": day_of("2012-01-22"),
    "countries": ["Japan", "USA"],
    "persons": [[CAT, "Cat Cato", 1], [DAN, "Dan Dane", 0]],
    "events": [{"id": "333", "p": [1], "s": [0], "sr": [0], "a": [0], "ar": [0], "f": [1]},
               {"id": "magic", "p": [0], "s": [0], "sr": [0], "a": [0], "ar": [0], "f": [1]}],
}
AAA = {
    "schema": 2, "id": "Aaa2012", "name": "Aaa 2012", "city": "Sometown", "country": "Poland", "countryName": "Poland",
    "start": day_of("2012-01-21"), "end": day_of("2012-01-23"),
    "countries": ["Poland"],
    "persons": [[ADA, "Ada Adam", 0]],
    # Wide2012 is still running: what Ada has is what she had before it.
    "events": [{"id": "333", "p": [0], "s": [1340], "sr": [3], "a": [1540], "ar": [3], "f": [1]}],
}
# In the order of the index: by first day, last day and id.
STORY_FILES = [OPENER, MIDWAY, CLOSER, ROUNDS, WIDE, ZEBRA, APPLE, AAA]
INDEX = {
    "schema": 2,
    "events": ["333", "222", "magic"],
    "countries": ["Poland", "USA", "Ukraine", "XE"],
    "countryNames": ["Poland", "United States", "Ukraine", "Multiple Countries (Europe)"],
    "ids": ["Opener2012", "Midway2012", "Closer2012", "Rounds2012", "Wide2012", "Zebra2012", "apple2012", "Aaa2012"],
    "names": ["Opener 2012", "Midway 2012", "Closer 2012", "Rounds 2012", "Wide 2012", "Zebra 2012", "apple 2012",
              "Aaa 2012"],
    "cities": ["Kraków", "Tab\tTown", "Sometown", " Spaceville ", "Sometown", "Sometown", "Sometown", "Sometown"],
    "country": [0, 1, 0, 3, 0, 2, 1, 0],
    "start": [day_of(day) for day in ("2012-01-07", "2012-01-08", "2012-01-09", "2012-01-14", "2012-01-20",
                                      "2012-01-21", "2012-01-21", "2012-01-21")],
    "end": [day_of(day) for day in ("2012-01-08", "2012-01-08", "2012-01-10", "2012-01-14", "2012-01-25",
                                    "2012-01-22", "2012-01-22", "2012-01-23")],
    "ev": [1, 3, 1, 3, 1, 1, 5, 1],                 # 1 stands for 333, 2 for 222, 4 for magic
    "people": [2, 3, 5, 6, 2, 1, 2, 1],
}
# What meta.json says about them: 8 files, 2 + 4 + 5 + 10 + 2 + 1 + 2 + 1 people on the 11 sheets, 22 people in the files.
TOTALS = {"count": 8, "entries": 27, "people": 22}
# As a folder lists them: capital letters come before small ones.
COMPETITION_FILES = [f"competitions/{name}.json" for name in (
    "Aaa2012", "Closer2012", "Midway2012", "Opener2012", "Rounds2012", "Wide2012", "Zebra2012", "apple2012", "index")]


class PsychCase(base.BuildCase):
    """A temporary folder per test and the usual way to build the story of this file."""

    def export(self, tables: dict | None = None, name: str = "export.zip", **options) -> str:
        return write_story(os.path.join(self.tmp, name), tables, **options)

    def build(self, export: str, *args, out: str | None = None) -> tuple[int, str]:
        return super().build(export, "--skip-verify", *args, out=out)

    def file(self, comp_id: str, out: str | None = None) -> dict:
        return read_json(out or self.out, "competitions", comp_id + ".json")

    def competition_files(self, out: str | None = None) -> dict:
        """{file name: content} of everything in the folder of the competition files."""
        return snapshot(os.path.join(out or self.out, "competitions"))


class Story(unittest.TestCase):
    """One build of the story, looked at from every side."""

    maxDiff = None

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = base.temporary_folder()
        cls.addClassCleanup(base.remove_folder, cls.tmp)
        cls.out = os.path.join(cls.tmp, "data")
        cls.fixtures = os.path.join(cls.tmp, "fixtures.json")
        cls.zip = write_story(os.path.join(cls.tmp, "export.zip"))
        # 40 samples ask for 13 sheets, and there are 11: the self-test works out every one of them.
        cls.code, cls.output = base.run_build(
            "--zip", cls.zip, "--out", cls.out, "--cache", os.path.join(cls.tmp, "cache"), "--top", TOP,
            "--skip-verify", "--selftest", 40, "--seed", 11, "--fixtures", cls.fixtures)

    def file(self, comp_id: str) -> dict:
        return read_json(self.out, "competitions", comp_id + ".json")

    def sheet(self, comp_id: str, event_id: str) -> dict:
        return sheet_in(self.file(comp_id), event_id)

    def test_build_succeeds(self) -> None:
        self.assertEqual(self.code, 0, self.output)
        self.assertNotIn("CHECK FAILED", self.output)
        self.assertNotIn("WARNING", self.output)
        self.assertIn("psych sheets: 11 at the 8 competitions that have results, with 27 entries on them\n", self.output)
        self.assertIn("Encoding and checking the 8 competition files and their index\n", self.output)
        self.assertIn("  self-test psych sheets 11, and the events of every competition (0 problem(s) in total)\n",
                      self.output)
        self.assertIn(", 11 psych sheets\n", self.output)
        self.assertIn("  competition files, their index among them: 9 with 0.0 MB\n", self.output)

    def test_the_files_that_are_written(self) -> None:
        # One per competition with a row in an event of the site, and the list of them. OnlyFive2012 has
        # rows in 555 alone and Empty2012 none at all.
        self.assertEqual([name for name in listing(self.out) if name.startswith("competitions/")], COMPETITION_FILES)
        # With them the folders of the three events and the two files about the build: nothing else.
        self.assertEqual(sorted({name.split("/")[0] for name in listing(self.out)}),
                         ["222", "333", "competitions", "magic", "manifest.json", "meta.json"])

    def test_every_competition_file(self) -> None:
        for expected in STORY_FILES:
            with self.subTest(competition=expected["id"]):
                self.assertEqual(self.file(expected["id"]), expected)
                # ... to the letter: the order of the keys, no blanks, letters as they are.
                self.assertEqual(read_text(self.out, "competitions", expected["id"] + ".json"), dump(expected))

    def test_the_list_of_competitions(self) -> None:
        self.assertEqual(read_json(self.out, "competitions", "index.json"), INDEX)
        self.assertEqual(read_text(self.out, "competitions", "index.json"), dump(INDEX))

    def test_the_days_are_counted_from_1970(self) -> None:
        # 2012-01-01 is 42 years with 10 leap days after 1970-01-01, i.e. day 15340.
        self.assertEqual((self.file("Opener2012")["start"], self.file("Opener2012")["end"]), (15346, 15347))
        self.assertEqual((self.file("Wide2012")["start"], self.file("Wide2012")["end"]), (15359, 15364))
        index = read_json(self.out, "competitions", "index.json")
        self.assertEqual(index["start"], [15346, 15347, 15348, 15353, 15359, 15360, 15360, 15360])
        self.assertEqual(index["end"], [15347, 15347, 15349, 15353, 15364, 15361, 15361, 15362])

    # -- the definitions, one by one -------------------------------------------
    def test_before_means_over_before_the_first_day(self) -> None:
        # Opener2012 ends on 01-08 and Midway2012 takes place on 01-08: not over BEFORE it began.
        self.assertEqual(self.sheet("Midway2012", "333"), {ADA: (0, 0, 0, 0, 2), CAT: (0, 0, 0, 0, 3), ELI: (0, 0, 0, 0, 1)})
        # Closer2012 begins on 01-09: both count. Ada's best is the 13.50 of Midway2012, Ben's the 13.00
        # of the first round of Opener2012.
        self.assertEqual(self.sheet("Closer2012", "333")[ADA][:4], (1350, 3, 1550, 3))
        self.assertEqual(self.sheet("Closer2012", "333")[BEN][:4], (1300, 1, 1500, 1))

    def test_a_competition_that_is_still_running_does_not_count(self) -> None:
        # Wide2012 began on 01-20 and ends on 01-25. Aaa2012 begins on 01-21: Ada's 10.00 / 12.00 is not hers yet.
        self.assertEqual(self.sheet("Aaa2012", "333"), {ADA: (1340, 3, 1540, 3, 1)})
        # ... and it will not be one day into Wide2012 either, on its own sheet.
        self.assertEqual(self.sheet("Wide2012", "333")[ADA], (1340, 3, 1540, 3, 1))

    def test_the_results_of_the_competition_itself_never_count(self) -> None:
        # Both rounds of Opener2012 are over when its final begins, and still: a sheet is what people had
        # when they arrived.
        self.assertEqual(self.sheet("Opener2012", "333"), {ADA: (0, 0, 0, 0, 1), BEN: (0, 0, 0, 0, 2)})
        # Ada's first round at Rounds2012 (13.40) is not on its sheet, but on the next one.
        self.assertEqual(self.sheet("Rounds2012", "333")[ADA][0], 1350)
        self.assertEqual(self.sheet("Wide2012", "333")[ADA][0], 1340)

    def test_somebody_without_any_success_is_on_the_sheet(self) -> None:
        # Dan has a row full of DNF at five competitions and nothing else, ever.
        for comp_id, place in (("Closer2012", 4), ("Rounds2012", 3), ("Wide2012", 2), ("Zebra2012", 1), ("apple2012", 1)):
            with self.subTest(competition=comp_id):
                self.assertEqual(self.sheet(comp_id, "333")[DAN], (0, 0, 0, 0, place))
        # Ada and Ben in 222 at Rounds2012: a DNF there and no result before.
        self.assertEqual(sorted(self.sheet("Rounds2012", "222")), [ADA, BEN, CAT, ELI])

    def test_no_value_exactly_where_there_is_no_rank(self) -> None:
        entries = 0
        for expected in STORY_FILES:
            for block in self.file(expected["id"])["events"]:
                for value, rank in list(zip(block["s"], block["sr"])) + list(zip(block["a"], block["ar"])):
                    self.assertEqual(value == 0, rank == 0, (expected["id"], block["id"], value, rank))
                    entries += 1
        self.assertEqual(entries, 2 * 27)
        # Cat has a single and no average: one pair with numbers, one with zeros.
        self.assertEqual(self.sheet("Closer2012", "333")[CAT], (1380, 4, 0, 0, 4))

    def test_people_with_equal_bests_share_a_rank(self) -> None:
        sheet = self.sheet("Rounds2012", "333")
        # 13.50 / 15.50 twice: both are 3rd, and Cat comes 5th - four people are faster than her.
        self.assertEqual((sheet[ADA][:4], sheet[FIN][:4]), ((1350, 3, 1550, 3), (1350, 3, 1550, 3)))
        self.assertEqual(sheet[CAT][:2], (1380, 5))

    def test_the_rank_counts_people_who_are_not_there(self) -> None:
        # Eli (13.20 / 15.20) is not at Closer2012, and Ada is 3rd because of him.
        self.assertNotIn(ELI, [person[0] for person in self.file("Closer2012")["persons"]])
        self.assertEqual(self.sheet("Closer2012", "333")[ADA][:4], (1350, 3, 1550, 3))
        self.assertEqual(self.sheet("Closer2012", "333")[CAT][:2], (1380, 4))
        # Neither Ben nor Eli is at Wide2012 or at Aaa2012.
        self.assertEqual(self.sheet("Wide2012", "333")[ADA][1], 3)
        self.assertEqual(self.sheet("Aaa2012", "333")[ADA][3], 3)

    def test_the_last_round_says_where_somebody_finished(self) -> None:
        # Ben at Opener2012: 1st in the first round (id 102), 2nd in the final (id 100, earlier in the file).
        self.assertEqual(self.sheet("Opener2012", "333")[BEN][4], 2)
        self.assertEqual(self.sheet("Opener2012", "333")[ADA][4], 1)
        # Ada at Rounds2012: 5th in the round of type "d" (rank 20), 6th in the one of type "2" (rank 50).
        self.assertEqual(self.sheet("Rounds2012", "333")[ADA][4], 6)

    def test_a_b_final_only_counts_for_somebody_who_has_nothing_else(self) -> None:
        # Cat: 9th in the first round, then 2nd in the B final - whose type has the greater rank (39 against 29).
        self.assertEqual(self.sheet("Rounds2012", "333")[CAT][4], 9)
        # Dan: the B final is his only row, so its place is his.
        self.assertEqual(self.sheet("Rounds2012", "333")[DAN][4], 3)

    def test_the_newest_of_several_rows_in_one_round(self) -> None:
        # Fin has the ids 140, 160 and 150 in the final, with the places 7, 8 and 11.
        self.assertEqual(self.sheet("Rounds2012", "333")[FIN][4], 8)

    def test_a_place_that_is_missing_or_not_positive(self) -> None:
        self.assertEqual(self.sheet("Rounds2012", "333")[BEN][4], 0)        # pos 0
        # Eli's last round has NULL: the place of his first round (4th) does not stand in for it.
        self.assertEqual(self.sheet("Rounds2012", "333")[ELI][4], 0)
        self.assertEqual(self.sheet("Rounds2012", "222")[ADA][4], 0)        # an empty cell
        self.assertEqual(self.sheet("Rounds2012", "222")[BEN][4], 0)        # pos -1

    def test_the_country_somebody_stood_for(self) -> None:
        def countries(comp_id: str) -> dict:
            file = self.file(comp_id)
            return {person_id: file["countries"][country] for person_id, _name, country in file["persons"]}

        self.assertEqual(countries("Midway2012"), {ADA: "Poland", CAT: "USA", ELI: "Poland"})
        # Eli's rows at Rounds2012 say Poland, Poland and Germany (and Belgium, in an event without sheets).
        self.assertEqual(countries("Rounds2012"), {ADA: "Poland", BEN: "Germany", CAT: "USA", DAN: "Japan",
                                                   ELI: "Germany", FIN: "Ukraine"})
        self.assertIn("NOTE: 1 time(s) the rows of one person at one competition name more than one country: "
                      "2010ELIS01 at Rounds2012 (Germany / Poland). The file of the competition has the first of them\n",
                      self.output)
        # A file lists the countries of its people and no other, in the order of their ids.
        self.assertEqual(self.file("Rounds2012")["countries"], ["Germany", "Japan", "Poland", "USA", "Ukraine"])
        self.assertEqual(self.file("Wide2012")["countries"], ["Japan", "Poland"])

    def test_names_are_those_of_the_persons_table(self) -> None:
        # Every result row calls him Benjamin, and so does the first of his rows in the persons table.
        for comp_id in ("Opener2012", "Closer2012", "Rounds2012"):
            self.assertIn([BEN, "Ben Behr"], [person[:2] for person in self.file(comp_id)["persons"]])
        # The ranking files have the same name for him.
        self.assertIn([BEN, "Ben Behr"], [person[:2] for person in read_json(self.out, "333", "world.json")["persons"]])
        self.assertNotIn("Benjamin", "".join(read_text(self.out, *name.split("/")) for name in listing(self.out)))

    def test_the_order_of_people_events_and_competitions(self) -> None:
        for expected in STORY_FILES:
            file = self.file(expected["id"])
            ids = [person[0] for person in file["persons"]]
            self.assertEqual(ids, sorted(ids))
            self.assertEqual(file["countries"], sorted(file["countries"]))
            for block in file["events"]:
                self.assertEqual(block["p"], sorted(block["p"]))
        # 333 before 222 before magic, as meta.json orders the events (by events.rank) - not by id, and
        # not as the rows come.
        self.assertEqual([event["id"] for event in read_json(self.out, "meta.json")["events"]], ["333", "222", "magic"])
        self.assertEqual([block["id"] for block in self.file("Midway2012")["events"]], ["333", "222"])
        self.assertEqual([block["id"] for block in self.file("apple2012")["events"]], ["333", "magic"])
        # First day, last day, id: three competitions begin on 01-21. Zebra2012 and apple2012 end on the
        # same day ("Z" comes before "a"), Aaa2012 a day later.
        self.assertEqual(read_json(self.out, "competitions", "index.json")["ids"][4:],
                         ["Wide2012", "Zebra2012", "apple2012", "Aaa2012"])

    def test_events_and_people_in_the_list(self) -> None:
        index = read_json(self.out, "competitions", "index.json")
        for position, comp_id in enumerate(index["ids"]):
            file = self.file(comp_id)
            with self.subTest(competition=comp_id):
                self.assertEqual(index["ev"][position], sum(2 ** index["events"].index(block["id"]) for block in file["events"]))
                self.assertEqual(index["people"][position], len(file["persons"]))
        self.assertEqual(index["ev"][index["ids"].index("apple2012")], 1 + 4)      # 333 and magic
        self.assertEqual(index["ev"][index["ids"].index("Rounds2012")], 1 + 2)     # 333 and 222, not 555

    def test_an_event_without_any_success_has_no_sheets(self) -> None:
        # 555 is in the events table, and three rows are in it - all DNF. The site has no such event.
        self.assertEqual(read_json(self.out, "competitions", "index.json")["events"], ["333", "222", "magic"])
        self.assertIn("NOTE: 3 result row(s) are on no sheet: nobody has a successful result in ['555'] yet, so the "
                      "site does not have such an event\n", self.output)
        self.assertFalse(os.path.exists(os.path.join(self.out, "competitions", "OnlyFive2012.json")))
        self.assertFalse(os.path.exists(os.path.join(self.out, "555")))
        everything = "".join(read_text(self.out, *name.split("/")) for name in COMPETITION_FILES)
        self.assertNotIn(GIL, everything)
        self.assertNotIn("Belgium", everything)
        self.assertNotIn("OnlyFive2012", everything)
        self.assertNotIn("Empty2012", everything)

    def test_where_a_competition_took_place(self) -> None:
        self.assertEqual(self.file("Opener2012")["city"], "Kraków")
        self.assertEqual(self.file("Midway2012")["city"], "Tab\tTown")             # the escape of the export, decoded
        self.assertEqual(self.file("Rounds2012")["city"], " Spaceville ")           # as it is
        self.assertEqual((self.file("Midway2012")["country"], self.file("Midway2012")["countryName"]),
                         ("USA", "United States"))
        # Nobody stands for XE, so meta.json does not know it. The file and the list name it themselves.
        self.assertEqual((self.file("Rounds2012")["country"], self.file("Rounds2012")["countryName"]),
                         ("XE", "Multiple Countries (Europe)"))
        self.assertNotIn("XE", read_json(self.out, "meta.json")["countries"])
        index = read_json(self.out, "competitions", "index.json")
        self.assertEqual(dict(zip(index["countries"], index["countryNames"])),
                         {"Poland": "Poland", "USA": "United States", "Ukraine": "Ukraine",
                          "XE": "Multiple Countries (Europe)"})
        # "USA" before "Ukraine": by code point, where every capital letter comes before every small one.
        self.assertEqual(index["countries"], ["Poland", "USA", "Ukraine", "XE"])

    # -- around the files ------------------------------------------------------
    def test_meta_announces_the_files(self) -> None:
        meta = read_json(self.out, "meta.json")
        self.assertEqual(list(meta)[-1], "competitions")
        size = sum(os.path.getsize(os.path.join(self.out, *name.split("/"))) for name in COMPETITION_FILES)
        self.assertEqual(meta["competitions"], dict(TOTALS, bytes=size))
        # Every file of the build but manifest.json. 333 has 11 files (the world, two continents and four
        # countries, a deeper file for the world - where Cat's 13.80 was 4th on its day -, the records and
        # two everyone files), 222 has 7 and magic 5; then these 9 and meta.json itself.
        self.assertEqual(meta["totals"]["files"], len(listing(self.out)) - 1)
        self.assertEqual(meta["totals"]["files"], 11 + 7 + 5 + 9 + 1)
        # "competitions" of the totals is an older number: the competitions with result rows, whether
        # they get a file or not (OnlyFive2012).
        self.assertEqual(meta["totals"]["competitions"], 9)

    def test_the_manifest_lists_the_files(self) -> None:
        manifest = read_json(self.out, "manifest.json")
        self.assertEqual(manifest["files"], sorted(listing(self.out)))
        self.assertEqual([name for name in manifest["files"] if name.startswith("competitions/")], COMPETITION_FILES)
        self.assertNotIn("obsolete", manifest)

    def test_the_reference_sheets(self) -> None:
        fixtures = read_json(self.fixtures)
        self.assertEqual(list(fixtures)[-1], "sheets")
        found = {(sample["competition"], sample["event"]): sample for sample in fixtures["sheets"]}
        self.assertEqual(len(found), len(fixtures["sheets"]))
        expected = {(file["id"], block["id"]): file for file in STORY_FILES for block in file["events"]}
        self.assertEqual(sorted(found), sorted(expected))
        self.assertEqual(len(found), 11)
        for (comp_id, event_id), file in expected.items():
            with self.subTest(competition=comp_id, event=event_id):
                sample = found[(comp_id, event_id)]
                self.assertEqual(list(sample), ["competition", "event", "start", "rows"])
                self.assertEqual(sample["start"], file["start"])
                # A row is [WCA id, single, its rank, average, its rank, place finished], ascending by WCA id.
                self.assertEqual(sample["rows"], [[person_id, *entry] for person_id, entry
                                                  in sorted(sheet_in(file, event_id).items())])
        # Two of them spelled out.
        self.assertEqual(found[("Closer2012", "333")]["rows"], [
            [ADA, 1350, 3, 1550, 3, 3], [BEN, 1300, 1, 1500, 1, 1], [CAT, 1380, 4, 0, 0, 4], [DAN, 0, 0, 0, 0, 4],
            [FIN, 0, 0, 0, 0, 2]])
        self.assertEqual(found[("Rounds2012", "222")]["rows"], [
            [ADA, 0, 0, 0, 0, 0], [BEN, 0, 0, 0, 0, 0], [CAT, 400, 1, 0, 0, 1], [ELI, 0, 0, 0, 0, 2]])

    def test_the_plain_computation_agrees(self) -> None:
        # plain_sheet is what ManyCompetitions relies on; here it is held against the literals.
        tables = story_tables()
        for file in STORY_FILES:
            for block in file["events"]:
                self.assertEqual(plain_sheet(tables, file["id"], block["id"]), sheet_in(file, block["id"]),
                                 (file["id"], block["id"]))

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_accepts_the_data(self) -> None:
        done = subprocess.run([NODE, CHECK_ENGINE, self.fixtures, self.out], capture_output=True, text=True,
                              encoding="utf-8", cwd=ROOT)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("8 competition files and the list of them are well-formed and agree with each other, with "
                      "meta.json and with manifest.json", done.stdout)
        self.assertIn("11 of 11 reference psych sheets reproduced with js/core/psych.js", done.stdout)

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_notices_what_is_wrong_with_the_files(self) -> None:
        def closer(file: dict) -> None:
            file["events"][0]["sr"][0] = 2          # well-formed still: Ben 1st, Ada 2nd, Cat 4th

        def place(file: dict) -> None:
            file["events"][0]["f"][4] = 3

        def people(index: dict) -> None:
            index["people"][2] = 4

        def events(index: dict) -> None:
            index["ev"][1] = 1

        def city(index: dict) -> None:
            index["cities"][0] = "Krakow"

        def unordered(file: dict) -> None:
            file["persons"].reverse()

        changes = {
            "a rank": ("Closer2012", closer, "the psych sheet of 333 at Closer2012"),
            "a place": ("Closer2012", place, "the psych sheet of 333 at Closer2012"),
            "people": ("index", people, "competitions/Closer2012.json has 5 people, the list of competitions says 4"),
            "events": ("index", events, "competitions/Midway2012.json has sheets for 333,222, the list of competitions says 333"),
            "city": ("index", city, 'competitions/Opener2012.json has the city "Kraków", the list of competitions says "Krakow"'),
            "order": ("Closer2012", unordered, "competitions/Closer2012.json"),
        }
        running = {}
        for name, (comp_id, change, _message) in changes.items():
            data = os.path.join(self.tmp, "changed " + name)
            shutil.copytree(self.out, data)
            path = os.path.join(data, "competitions", comp_id + ".json")
            payload = read_json(path)
            change(payload)
            with open(path, "w", encoding="utf-8", newline="\n") as handle:
                handle.write(dump(payload))
            running[name] = subprocess.Popen([NODE, CHECK_ENGINE, self.fixtures, data], stdout=subprocess.PIPE,
                                             stderr=subprocess.PIPE, text=True, encoding="utf-8", cwd=ROOT)
        for name, process in running.items():
            with self.subTest(change=name):
                stdout, stderr = process.communicate()
                self.assertEqual(process.returncode, 1, stdout + stderr)
                self.assertIn(changes[name][2], stderr)

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_wants_reference_sheets_for_competition_files(self) -> None:
        fixtures = read_json(self.fixtures)
        del fixtures["sheets"]
        path = os.path.join(self.tmp, "no-sheets.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(fixtures, handle)
        done = subprocess.run([NODE, CHECK_ENGINE, path, self.out], capture_output=True, text=True, encoding="utf-8",
                              cwd=ROOT)
        self.assertEqual(done.returncode, 1, done.stdout + done.stderr)
        self.assertIn("the fixtures file contains no reference psych sheets although the data has competition files",
                      done.stderr)


class FirstStory(unittest.TestCase):
    """The competition files of the story of tests/test_build.py: two years, a change of country, a retired event."""

    maxDiff = None
    ANN, BOB, CY, DEE, EVE, FAY, GUS = base.ANN, base.BOB, base.CY, base.DEE, base.EVE, base.FAY, base.GUS
    # What the files of that story have in common: every competition was held in Sometown, Poland.
    PLACE = {"schema": 2, "city": "Sometown", "country": "Poland", "countryName": "Poland"}
    NOTHING = {"s": [0], "sr": [0], "a": [0], "ar": [0]}
    # id -> (name, first day, last day, countries, persons, events)
    FILES = {
        "AlphaOpen2010": (
            "Alpha Open 2010", "2010-03-06", "2010-03-07", ["Germany", "Poland", "USA"],
            [[ANN, "Ann Alfa", 1], [BOB, "Bob Beta", 2], [DEE, "Dee\tDelta", 0]],      # Bob stood for the USA then
            [{"id": "333", "p": [0, 1, 2], "s": [0, 0, 0], "sr": [0, 0, 0], "a": [0, 0, 0], "ar": [0, 0, 0], "f": [1, 2, 3]},
             {"id": "222", "p": [0], **NOTHING, "f": [1]}]),
        "BetaCup2010": (
            # On the second day of AlphaOpen2010: nothing counts yet.
            "Beta Cup 2010", "2010-03-07", "2010-03-07", ["Japan", "Poland", "USA"],
            [[ANN, "Ann Alfa", 1], [CY, "Cy Char", 2], [GUS, "Gus\nGolf", 0]],
            [{"id": "333", "p": [0, 1], "s": [0, 0], "sr": [0, 0], "a": [0, 0], "ar": [0, 0], "f": [1, 2]},
             {"id": "222", "p": [2], **NOTHING, "f": [1]}]),
        "GammaOpen2010": (
            # Bob now stands for Germany, and his best is still the 11.00 / 13.00 he got for the USA: 3rd behind
            # Ann and Cy (10.00 / 12.00 and 10.00 / 12.50). Eve and Fay are new.
            "Gamma \\ Open\t2010", "2010-06-30", "2010-07-01", ["Germany", "Poland"],
            [[BOB, "Bob Beta", 0], [EVE, "Eve \\tEcho", 0], [FAY, "Fay Fox", 1]],
            [{"id": "333", "p": [0, 1, 2], "s": [1100, 0, 0], "sr": [3, 0, 0], "a": [1300, 0, 0], "ar": [3, 0, 0],
              "f": [2, 3, 1]}]),
        "GammaTwin2010": (
            # The same two days as GammaOpen2010: what Eve does there is not on this sheet, and the other way round.
            "Gamma Twin 2010", "2010-06-30", "2010-07-01", ["Germany"],
            [[EVE, "Eve \\tEcho", 0]],
            [{"id": "333", "p": [0], **NOTHING, "f": [1]}]),
        "DeltaDays2011": (
            # Singles so far: Fay 9.90, Ann and Cy 10.00, Bob 10.50, Eve 12.00, Dee 13.00. Averages: Ann 12.00,
            # Cy 12.50, Bob 12.80, Eve 14.00, Dee 15.00.
            "Delta Days 2011", "2010-12-31", "2011-01-02", ["Germany", "Poland"],
            [[ANN, "Ann Alfa", 1], [DEE, "Dee\tDelta", 0]],
            [{"id": "333", "p": [0, 1], "s": [1000, 1300], "sr": [2, 6], "a": [1200, 1500], "ar": [1, 5], "f": [2, 1]}]),
        "EpsilonOpen2011": (
            # Dee has 9.95 / 12.50 by now: Bob's 10.50 / 12.80 is 5th and 4th. Magic is held for the first time.
            "Epsilon Open 2011", "2011-05-14", "2011-05-14", ["Germany", "Poland"],
            [[ANN, "Ann Alfa", 1], [BOB, "Bob Beta", 0], [DEE, "Dee\tDelta", 0], [FAY, "Fay Fox", 1]],
            [{"id": "333", "p": [1], "s": [1050], "sr": [5], "a": [1280], "ar": [4], "f": [1]},
             {"id": "magic", "p": [0, 2, 3], "s": [0, 0, 0], "sr": [0, 0, 0], "a": [0, 0, 0], "ar": [0, 0, 0],
              "f": [1, 3, 1]}]),
        "ZetaOpen2011": (
            # Eve's 12.00 / 14.00 is the slowest of six singles and of five averages (Fay has none).
            "Zeta Open 2011", "2011-05-28", "2011-05-28", ["Germany"],
            [[EVE, "Eve \\tEcho", 0]],
            [{"id": "333", "p": [0], "s": [1200], "sr": [6], "a": [1400], "ar": [5], "f": [1]},
             {"id": "magic", "p": [0], **NOTHING, "f": [1]}]),
        "EtaOpen2011": (
            # Cy gets a DNF here. Before it: Bob and Eve 9.80, Fay 9.90, Dee 9.95, then Ann and he with 10.00;
            # averages Bob and Eve 11.90, Ann 12.00, then Dee and he with 12.50.
            "Eta Open 2011", "2011-06-01", "2011-06-01", ["USA"],
            [[CY, "Cy Char", 0]],
            [{"id": "333", "p": [0], "s": [1000], "sr": [5], "a": [1250], "ar": [4], "f": [1]}]),
    }

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = base.temporary_folder()
        cls.addClassCleanup(base.remove_folder, cls.tmp)
        cls.out = os.path.join(cls.tmp, "data")
        export = base.write_export(os.path.join(cls.tmp, "export.zip"), base.standard_tables())
        cls.code, cls.output = base.run_build("--zip", export, "--out", cls.out, "--cache", os.path.join(cls.tmp, "cache"),
                                              "--top", TOP, "--selftest", 30, "--seed", 5)

    def test_build_succeeds(self) -> None:
        self.assertEqual(self.code, 0, self.output)
        self.assertIn("psych sheets: 12 at the 8 competitions that have results, with 20 entries on them\n", self.output)
        self.assertIn("  self-test psych sheets 10, and the events of every competition (0 problem(s) in total)\n",
                      self.output)
        self.assertNotIn("NOTE: ", self.output)

    def test_every_competition_file(self) -> None:
        for comp_id, (name, start, end, countries, persons, events) in self.FILES.items():
            with self.subTest(competition=comp_id):
                expected = {"schema": 2, "id": comp_id, "name": name, "city": "Sometown", "country": "Poland",
                            "countryName": "Poland", "start": day_of(start), "end": day_of(end), "countries": countries,
                            "persons": persons, "events": events}
                self.assertEqual(read_json(self.out, "competitions", comp_id + ".json"), expected)
                self.assertEqual(read_text(self.out, "competitions", comp_id + ".json"), dump(expected))

    def test_the_list_of_competitions(self) -> None:
        self.assertEqual(read_json(self.out, "competitions", "index.json"), {
            "schema": 2,
            "events": ["333", "222", "magic"],
            "countries": ["Poland"],
            "countryNames": ["Poland"],
            "ids": list(self.FILES),
            "names": [file[0] for file in self.FILES.values()],
            "cities": ["Sometown"] * 8,
            "country": [0] * 8,
            "start": [14674, 14675, 14790, 14790, 14974, 15108, 15122, 15126],
            "end": [14675, 14675, 14791, 14791, 14976, 15108, 15122, 15126],
            "ev": [3, 3, 1, 1, 1, 5, 5, 1],
            "people": [3, 3, 3, 1, 2, 4, 1, 1],
        })
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 8, "entries": 20, "people": 18})

    def test_a_result_for_another_country_counts(self) -> None:
        # At AlphaOpen2010 Bob stood for the USA, at GammaOpen2010 he stands for Germany. A person's best
        # is theirs whatever country they had it for.
        alpha, gamma = (read_json(self.out, "competitions", name + ".json") for name in ("AlphaOpen2010", "GammaOpen2010"))
        self.assertEqual(alpha["countries"][alpha["persons"][1][2]], "USA")
        self.assertEqual(gamma["countries"][gamma["persons"][0][2]], "Germany")
        self.assertEqual(sheet_in(gamma, "333")[self.BOB], (1100, 3, 1300, 3, 2))

    def test_two_competitions_on_the_same_days(self) -> None:
        # Eve gets 12.00 / 14.00 at both. Neither is over before the other begins.
        for comp_id, place in (("GammaOpen2010", 3), ("GammaTwin2010", 1)):
            self.assertEqual(sheet_in(read_json(self.out, "competitions", comp_id + ".json"), "333")[self.EVE],
                             (0, 0, 0, 0, place))

    def test_an_event_without_averages(self) -> None:
        # Every list is there all the same, with zeros.
        for comp_id in ("EpsilonOpen2011", "ZetaOpen2011"):
            block = read_json(self.out, "competitions", comp_id + ".json")["events"][1]
            self.assertEqual(list(block), ["id", "p", "s", "sr", "a", "ar", "f"])
            self.assertEqual((block["id"], set(block["a"]), set(block["ar"])), ("magic", {0}, {0}))

    def test_names_with_escapes(self) -> None:
        # The names of the persons and competitions tables, decoded as in every other file.
        gamma = read_json(self.out, "competitions", "GammaOpen2010.json")
        self.assertEqual(gamma["name"], "Gamma \\ Open\t2010")
        self.assertEqual(gamma["persons"][1][1], "Eve \\tEcho")
        self.assertEqual(read_json(self.out, "competitions", "BetaCup2010.json")["persons"][2][1], "Gus\nGolf")
        world = read_json(self.out, "333", "world.json")
        self.assertIn([self.EVE, "Eve \\tEcho"], [person[:2] for person in world["persons"]])


class Definitions(PsychCase):
    """The story with a detail changed: what a day more or less does, and what must make no difference."""

    def test_a_competition_that_ended_the_day_before_counts(self) -> None:
        # Opener2012 as a competition of one day, 01-07: over before Midway2012 (01-08) begins.
        tables = story_tables()
        set_cells(tables, "competitions", "Opener2012", end_day=7)
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        # Ada's best of Opener2012 is the 14.00 / 16.00 of its final; Ben (13.00 / 15.00) is ahead of her.
        self.assertEqual(sheet_in(self.file("Midway2012"), "333"),
                         {ADA: (1400, 2, 1600, 2, 2), CAT: (0, 0, 0, 0, 3), ELI: (0, 0, 0, 0, 1)})
        self.assertEqual(self.file("Opener2012"), dict(OPENER, end=day_of("2012-01-07")))
        # The later competitions saw Opener2012 before and see it now.
        for expected in (CLOSER, ROUNDS, WIDE, ZEBRA, APPLE, AAA):
            self.assertEqual(self.file(expected["id"]), expected)

    def test_a_competition_that_ends_on_the_first_day_does_not_count(self) -> None:
        # Closer2012 begins a day earlier, on 01-08: the day on which Opener2012 and Midway2012 end.
        tables = story_tables()
        set_cells(tables, "competitions", "Closer2012", day=8)
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(sheet_in(self.file("Closer2012"), "333"),
                         {ADA: (0, 0, 0, 0, 3), BEN: (0, 0, 0, 0, 1), CAT: (0, 0, 0, 0, 4), DAN: (0, 0, 0, 0, 4),
                          FIN: (0, 0, 0, 0, 2)})
        # It still comes after Midway2012 in the list: the same first day, a later last day.
        self.assertEqual(read_json(self.out, "competitions", "index.json")["ids"], INDEX["ids"])
        self.assertEqual(self.file("Rounds2012"), ROUNDS)

    def test_the_last_day_of_the_other_competition_is_what_counts(self) -> None:
        # Wide2012 ends on 01-20, the day it began: now it is over before Aaa2012 (from 01-21), and Ada
        # arrives there with 10.00 / 12.00 - the best single and the best average there is.
        tables = story_tables()
        set_cells(tables, "competitions", "Wide2012", end_day=20)
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(sheet_in(self.file("Aaa2012"), "333"), {ADA: (1000, 1, 1200, 1, 1)})
        # Wide2012 itself is as it was, but for its last day.
        self.assertEqual(self.file("Wide2012"), dict(WIDE, end=day_of("2012-01-20")))

    def test_a_better_result_moves_the_others_down(self) -> None:
        # Dan gets a result at last: 12.00 at Midway2012, without an average. He is 1st on every later
        # sheet, everybody else is one place further down in the singles and where they were in the averages.
        tables = story_tables()
        tables["results"].append([115, 1, 1200, -1, "Midway2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"])
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertEqual(sheet_in(self.file("Closer2012"), "333"),
                         {ADA: (1350, 4, 1550, 3, 3), BEN: (1300, 2, 1500, 1, 1), CAT: (1380, 5, 0, 0, 4),
                          DAN: (1200, 1, 0, 0, 4), FIN: (0, 0, 0, 0, 2)})
        self.assertEqual(sheet_in(self.file("Rounds2012"), "333"),
                         {ADA: (1350, 4, 1550, 3, 6), BEN: (1250, 2, 1450, 1, 0), CAT: (1380, 6, 0, 0, 9),
                          DAN: (1200, 1, 0, 0, 3), ELI: (1320, 3, 1520, 2, 0), FIN: (1350, 4, 1550, 3, 8)})
        self.assertEqual(sheet_in(self.file("Zebra2012"), "333"), {DAN: (1200, 1, 0, 0, 1)})
        # He is on the sheet of Midway2012 now, with nothing.
        self.assertEqual(sheet_in(self.file("Midway2012"), "333")[DAN], (0, 0, 0, 0, 1))

    def test_the_order_of_the_rows_makes_no_difference(self) -> None:
        code, output = self.build(self.export(), "--selftest", 40, "--seed", 11, "--fixtures",
                                  os.path.join(self.tmp, "fixtures.json"))
        self.assertEqual(code, 0, output)
        expected = self.competition_files()
        sheets = read_json(self.tmp, "fixtures.json")["sheets"]
        rng = random.Random(3)
        orders = {"reversed": lambda rows: rows.reverse(), "shuffled": rng.shuffle, "shuffled again": rng.shuffle,
                  "by id": lambda rows: rows.sort(key=lambda row: str(row[0]))}
        for name, reorder in orders.items():
            with self.subTest(order=name):
                tables = story_tables()
                for table in ("results", "competitions", "persons", "countries", "events", "round_types"):
                    rows = tables[table][1:]
                    reorder(rows)
                    tables[table][1:] = rows
                out = os.path.join(self.tmp, name)
                fixtures = os.path.join(self.tmp, name + ".json")
                code, output = self.build(self.export(tables, name + ".zip"), "--selftest", 40, "--seed", 11,
                                          "--fixtures", fixtures, out=out)
                self.assertEqual(code, 0, output)
                self.assertEqual(self.competition_files(out), expected)
                self.assertEqual(expected, story_folder())
                self.assertEqual(base.meta_of(out), base.meta_of(self.out))
                self.assertEqual(sorted(read_json(fixtures)["sheets"], key=repr), sorted(sheets, key=repr))

    def test_the_order_of_the_columns_makes_no_difference(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        tables = story_tables()
        for table in ("results", "competitions"):
            tables[table] = [list(reversed(row)) + ["one more"] for row in tables[table]]
        tables["result_attempts"] = attempts_of(story_tables()["results"])
        out = os.path.join(self.tmp, "other")
        code, output = self.build(self.export(tables, "other.zip"), "--selftest", 40, out=out)
        self.assertEqual(code, 0, output)
        self.assertEqual(self.competition_files(out), self.competition_files())

    def test_two_builds_differ_in_nothing_but_the_time(self) -> None:
        export = self.export()
        first, second = os.path.join(self.tmp, "first"), os.path.join(self.tmp, "second")
        for out in (first, second):
            code, output = self.build(export, out=out)
            self.assertEqual(code, 0, output)
        one, two = snapshot(first), snapshot(second)
        self.assertEqual(sorted(one), sorted(two))
        for name in one:
            if name != "meta.json":
                self.assertEqual(one[name], two[name], name)
        metas = [read_json(out, "meta.json") for out in (first, second)]
        for meta in metas:
            del meta["generatedAt"]
        self.assertEqual(metas[0], metas[1])

    def test_no_other_option_changes_the_competition_files(self) -> None:
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        expected = self.competition_files()
        for number, options in enumerate((("--deep", 0, "--no-everyone"), ("--regions", "world"), ("--top", 1),
                                          ("--top", 50, "--deep", 60), ("--regions", "continents", "--deep", 0))):
            with self.subTest(options=options):
                out = os.path.join(self.tmp, f"other{number}")
                code, output = self.build(export, *options, out=out)
                self.assertEqual(code, 0, output)
                self.assertEqual(self.competition_files(out), expected)
                self.assertEqual(base.meta_of(out)["competitions"], TOTALS)


class Refused(PsychCase):
    """A competition id is the name of a file. One that cannot be that on every system is a failed check."""

    def refused(self, tables: dict, line: str, *left_out: str) -> None:
        """Build twice: nothing is written; with --allow-mismatch everything but the files of `left_out` is."""
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn(f"CHECK FAILED: {line}\n", output)
        self.assertEqual(output.count("CHECK FAILED"), 1, output)
        self.assertIn("Nothing was written because a check failed", output)
        code, output = self.build(export, "--allow-mismatch", "--selftest", 40, "--seed", 11)
        self.assertEqual(code, 1, output)
        self.assertEqual(output.count("CHECK FAILED"), 1, output)
        kept = [name for name in COMPETITION_FILES if name[len("competitions/"):-len(".json")] not in left_out]
        self.assertEqual([name for name in listing(self.out) if name.startswith("competitions/")], kept)
        index = read_json(self.out, "competitions", "index.json")
        self.assertEqual(index["ids"], [comp_id for comp_id in INDEX["ids"] if comp_id not in left_out])
        manifest = read_json(self.out, "manifest.json")
        self.assertEqual([name for name in manifest["files"] if name.startswith("competitions/")], kept)

    def test_an_id_with_other_characters(self) -> None:
        tables = story_tables()
        rename(tables, "Opener2012", "Opener_2012")
        self.refused(tables, "1 competition(s) with results get no file because their id is not made of ASCII letters "
                             "and digits only (the id is the name of the file), e.g. ['Opener_2012']", "Opener2012")
        # Its results count for the competitions after it as they did: Ben's 13.00 is still what he has
        # at Closer2012.
        self.assertEqual(self.file("Closer2012"), CLOSER)
        self.assertEqual(self.file("Rounds2012"), ROUNDS)
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 7, "entries": 25, "people": 20})
        self.assertEqual(read_json(self.out, "meta.json")["totals"]["competitions"], 9)

    def test_what_is_not_a_letter_or_a_digit(self) -> None:
        for bad in ("Zebra 2012", "Zebra-2012", "Zebra.2012", "Zebra2012.", "Zebra/2012", "Zebra\\2012", "..", "Zèbre2012",
                    "Зебра2012", "Zebra2012 "):
            with self.subTest(id=bad):
                tables = story_tables()
                rename(tables, "Zebra2012", bad)
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("get no file because their id is not made of ASCII letters and digits only (the id is the "
                              f"name of the file), e.g. [{bad!r}]\n", output)
                self.assertEqual(output.count("CHECK FAILED"), 1, output)

    def test_a_name_that_windows_reserves_for_a_device(self) -> None:
        for bad in ("nul", "CON", "Prn", "aux", "COM1", "com9", "LPT1", "Lpt9"):
            with self.subTest(id=bad):
                tables = story_tables()
                rename(tables, "Zebra2012", bad)
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 competition(s) with results get no file because their id is a name that "
                              f"Windows reserves for a device, e.g. ['{bad}']\n", output)
                self.assertEqual(output.count("CHECK FAILED"), 1, output)
        # A name that merely begins like one is a name like any other.
        for number, fine in enumerate(("COM10", "Console2012", "nul2012", "Aux1")):
            with self.subTest(id=fine):
                tables = story_tables()
                rename(tables, "Zebra2012", fine)
                out = os.path.join(self.tmp, f"fine{number}")
                code, output = self.build(self.export(tables), out=out)
                self.assertEqual(code, 0, output)
                self.assertEqual(self.file(fine, out), dict(ZEBRA, id=fine))

    def test_a_device_name_gets_no_file(self) -> None:
        tables = story_tables()
        rename(tables, "Zebra2012", "nul")
        self.refused(tables, "1 competition(s) with results get no file because their id is a name that Windows reserves "
                             "for a device, e.g. ['nul']", "Zebra2012")

    def test_the_name_of_the_list_itself(self) -> None:
        for bad in ("index", "Index", "INDEX"):
            with self.subTest(id=bad):
                tables = story_tables()
                rename(tables, "Zebra2012", bad)
                code, output = self.build(self.export(tables))
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 competition(s) with results get no file because their id is the name of "
                              f"the list of competitions (competitions/index.json), e.g. ['{bad}']\n", output)
        tables = story_tables()
        rename(tables, "Zebra2012", "index")
        self.refused(tables, "1 competition(s) with results get no file because their id is the name of the list of "
                             "competitions (competitions/index.json), e.g. ['index']", "Zebra2012")
        self.assertEqual(read_json(self.out, "competitions", "index.json")["schema"], 2)
        self.assertNotIn("id", read_json(self.out, "competitions", "index.json"))

    def twin(self, tables: dict, event_id: str = "333") -> None:
        """A second competition whose id is that of Opener2012 in small letters, with a row of Dan's."""
        tables["competitions"].append(held("opener2012", "opener 2012", "Sometown", "Poland", "2012-01-07", "2012-01-07"))
        tables["results"].append([301, 1, -1, -1, "opener2012", "f", event_id, "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"])

    def test_two_ids_that_differ_only_in_the_case_of_their_letters(self) -> None:
        tables = story_tables()
        self.twin(tables)
        # Neither of the two gets a file: which one a system that ignores case would keep is a matter of luck.
        self.refused(tables, "2 competition(s) with results get no file because their ids differ only in the case of "
                             "their letters, and not every file system can hold both files, e.g. "
                             "['Opener2012', 'opener2012']", "Opener2012")
        self.assertEqual(self.file("Closer2012"), CLOSER)
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 7, "entries": 25, "people": 20})

    def test_a_twin_that_gets_no_file_anyway(self) -> None:
        # Without a result row, or with rows in an event without sheets, the other id needs no file:
        # nothing can clash.
        for name, event_id in (("no rows", None), ("rows of 555", "555")):
            with self.subTest(twin=name):
                tables = story_tables()
                self.twin(tables, event_id or "333")
                if event_id is None:
                    tables["results"].pop()
                out = os.path.join(self.tmp, name)
                code, output = self.build(self.export(tables), out=out)
                self.assertEqual(code, 0, output)
                self.assertNotIn("CHECK FAILED", output)
                self.assertEqual(self.file("Opener2012", out), OPENER)
                self.assertEqual(read_json(out, "competitions", "index.json")["ids"], INDEX["ids"])

    def test_a_bad_id_without_a_sheet_is_nobodys_loss(self) -> None:
        tables = story_tables()
        rename(tables, "OnlyFive2012", "Only Five")        # rows in 555 alone
        rename(tables, "Empty2012", "nul")                 # no rows
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        self.assertEqual(read_json(self.out, "competitions", "index.json"), INDEX)

    def test_every_reason_has_its_line(self) -> None:
        tables = story_tables()
        rename(tables, "Opener2012", "Opener_2012")
        rename(tables, "Zebra2012", "nul")
        rename(tables, "apple2012", "INDEX")
        tables["competitions"].append(held("aaa2012", "aaa 2012", "Sometown", "Poland", "2012-01-30", "2012-01-30"))
        tables["results"].append([301, 1, -1, -1, "aaa2012", "f", "333", "Dan Dane", DAN, "a", "NULL", "NULL", "Japan"])
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        lines = [line.split("CHECK FAILED: ")[1] for line in output.splitlines() if "CHECK FAILED" in line]
        self.assertEqual(lines, [
            "1 competition(s) with results get no file because their id is not made of ASCII letters and digits only "
            "(the id is the name of the file), e.g. ['Opener_2012']",
            "1 competition(s) with results get no file because their id is a name that Windows reserves for a device, "
            "e.g. ['nul']",
            "1 competition(s) with results get no file because their id is the name of the list of competitions "
            "(competitions/index.json), e.g. ['INDEX']",
            "2 competition(s) with results get no file because their ids differ only in the case of their letters, and "
            "not every file system can hold both files, e.g. ['Aaa2012', 'aaa2012']",
        ])
        # The self-test knows which competitions have no file on purpose.
        code, output = self.build(export, "--allow-mismatch", "--selftest", 40)
        self.assertEqual(code, 1, output)
        self.assertEqual(output.count("CHECK FAILED"), 4, output)
        self.assertEqual([name for name in listing(self.out) if name.startswith("competitions/")],
                         [f"competitions/{name}.json" for name in ("Closer2012", "Midway2012", "Rounds2012", "Wide2012",
                                                                   "index")])
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 4, "entries": 21, "people": 16})
        # The rankings name a competition inside a file and never as one: without competition files
        # there is nothing wrong with this export.
        out = os.path.join(self.tmp, "rankings only")
        code, output = self.build(export, "--no-competitions", out=out)
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)


class Holes(PsychCase):
    """What the export may lack: every hole in a competition file is a failed check, and none is filled with a guess."""

    def failed(self, tables: dict, *lines: str) -> str:
        """Nothing is written, for exactly these reasons; without competition files there is no reason at all.
        Returns the path of the export."""
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        for line in lines:
            self.assertIn(f"CHECK FAILED: {line}\n", output)
        self.assertEqual(output.count("CHECK FAILED"), len(lines), output)
        other = os.path.join(self.tmp, "without")
        code, output = self.build(export, "--no-competitions", out=other)
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        return export

    def test_rows_of_a_competition_that_the_table_does_not_have(self) -> None:
        # Dan's DNF at Zebra2012 is in no ranking, and it is a sheet of its own.
        tables = story_tables()
        without(tables, "competitions", lambda row: row["id"] != "Zebra2012")
        export = self.failed(tables, "1 result row(s) of 1 competition(s) are on no psych sheet because the competition is "
                                     "missing from the competitions table, e.g. ['Zebra2012']")
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(read_json(self.out, "competitions", "index.json")["ids"],
                         [comp_id for comp_id in INDEX["ids"] if comp_id != "Zebra2012"])

    def test_rows_of_a_competition_without_a_usable_date(self) -> None:
        tables = story_tables()
        set_cells(tables, "competitions", "Rounds2012", end_day=13)        # it ends before it begins
        # 11 rows in 333 and 4 in 222; the two of 555 would be on no sheet anyway. Seven of them are
        # successful results of 333 and two of 222, which is what the rankings lose.
        export = self.export(tables)
        code, output = self.build(export)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: 15 result row(s) of 1 competition(s) are on no psych sheet because the competition "
                      "has no usable date, e.g. ['Rounds2012']\n", output)
        self.assertIn("CHECK FAILED: 9 successful result(s) of 1 competition(s) were left out because the competition "
                      "has no usable date, e.g. Rounds2012 (end date 2012-1-13, before the start date 2012-1-14)", output)
        self.assertEqual(output.count("CHECK FAILED"), 2, output)

    def test_rows_without_a_sheet_of_a_competition_without_a_row(self) -> None:
        # OnlyFive2012 has one row, in 555: no sheet is lost with it.
        tables = story_tables()
        without(tables, "competitions", lambda row: row["id"] != "OnlyFive2012")
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)
        self.assertEqual(self.competition_files(), story_folder())

    def test_a_round_type_that_the_table_does_not_have(self) -> None:
        # Ada and Eli have a first round (type "d") and a second (type "2") at Rounds2012. Without the
        # rank of "2" nobody can tell which of the two came last. Both rows of that type are DNF: the
        # rankings do not miss it.
        tables = story_tables()
        without(tables, "round_types", lambda row: row["id"] != "2")
        export = self.failed(tables, "2 time(s) somebody has several rows in one event of a competition and one of a round "
                                     "type that is missing from the round_types table, e.g. ['2']: the place they "
                                     "finished in is that of their last round, and the rank of the round type says "
                                     "which one that is")
        # Written all the same, such a round counts as the first of all: the other one decides.
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(self.file("Rounds2012")["events"][0]["f"], [5, 0, 9, 3, 4, 8])

    def test_a_round_type_that_nobody_has_to_be_placed_by(self) -> None:
        # The B final: Cat has another row next to it (a guess, though the B final never counts then), Dan
        # has no other row - nothing to choose, nothing to report.
        tables = story_tables()
        without(tables, "round_types", lambda row: row["id"] != "b")
        export = self.failed(tables, "1 time(s) somebody has several rows in one event of a competition and one of a round "
                                     "type that is missing from the round_types table, e.g. ['b']: the place they "
                                     "finished in is that of their last round, and the rank of the round type says "
                                     "which one that is")
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(self.file("Rounds2012"), ROUNDS)
        # Without the second rounds of Rounds2012 and without the table's row for "d", Ada and Eli each have
        # one row left there, of a type nobody knows the rank of - and nothing to choose between. Only the
        # rankings mind: two successful results of that type.
        tables = story_tables()
        without(tables, "round_types", lambda row: row["id"] != "d")
        without(tables, "results", lambda row: row["id"] not in (131, 137))
        code, output = self.build(self.export(tables, "single-rows.zip"), "--allow-mismatch",
                                  out=os.path.join(self.tmp, "single rows"))
        self.assertEqual(code, 1, output)
        self.assertEqual(output.count("CHECK FAILED"), 1, output)
        self.assertIn("CHECK FAILED: 2 successful result(s) have a round type that is missing from the round_types table",
                      output)

    def test_somebody_the_persons_table_does_not_have(self) -> None:
        # Dan is in no ranking, so no ranking misses his name. Five competition files do.
        tables = story_tables()
        without(tables, "persons", lambda row: row["wca_id"] != DAN)
        set_cells(tables, "results", "181", person_name="Daniel Dane")
        set_cells(tables, "results", "191", person_name=r"Danny\tDane")
        export = self.failed(tables, "the persons table lacks 1 of the 6 people in the competition files, e.g. "
                                     "['2009DANE01']: they would be shown under the name of one of their results")
        # Written all the same, he has the name of his newest result (the greatest id), decoded like a name
        # of the persons table - in every file, also where the row calls him something else.
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        for comp_id, position in (("Closer2012", 3), ("Rounds2012", 3), ("Wide2012", 1), ("Zebra2012", 0), ("apple2012", 1)):
            self.assertEqual(self.file(comp_id)["persons"][position], [DAN, "Danny\tDane", STORY_FILES[
                INDEX["ids"].index(comp_id)]["persons"][position][2]])
        # ... whatever the order of the rows.
        tables["results"][1:] = tables["results"][:0:-1]
        other = os.path.join(self.tmp, "reversed")
        code, output = self.build(self.export(tables, "reversed.zip"), "--allow-mismatch", out=other)
        self.assertEqual(code, 1, output)
        self.assertEqual(self.competition_files(other), self.competition_files())

    def test_somebody_without_a_row_who_is_in_no_file(self) -> None:
        tables = story_tables()
        without(tables, "persons", lambda row: row["wca_id"] != GIL)       # only ever in 555
        code, output = self.build(self.export(tables))
        self.assertEqual(code, 0, output)
        self.assertNotIn("CHECK FAILED", output)

    def test_a_host_country_that_the_countries_table_does_not_have(self) -> None:
        for name, change in (("no row", lambda tables: without(tables, "countries", lambda row: row["id"] != "XE")),
                             ("no name", lambda tables: set_cells(tables, "countries", "XE", name=""))):
            with self.subTest(table=name):
                tables = story_tables()
                change(tables)
                self.out = os.path.join(self.tmp, name, "data")
                export = self.export(tables, name + ".zip")
                code, output = self.build(export)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: 1 competition(s) took place in 1 country id(s) that the countries table has "
                              "no name for, e.g. ['XE']: the id would stand in for the name\n", output)
                self.assertEqual(output.count("CHECK FAILED"), 1, output)
                # Written all the same, the id stands where the name belongs - there is always something to show.
                code, output = self.build(export, "--allow-mismatch")
                self.assertEqual(code, 1, output)
                self.assertEqual(self.file("Rounds2012"), dict(ROUNDS, countryName="XE"))
                self.assertEqual(read_json(self.out, "competitions", "index.json"),
                                 dict(INDEX, countryNames=["Poland", "United States", "Ukraine", "XE"]))

    def test_a_country_somebody_stood_for_that_the_table_does_not_have(self) -> None:
        # Dan stands for Japan on five sheets and has no successful result: the rankings never hear of Japan.
        tables = story_tables()
        without(tables, "countries", lambda row: row["id"] != "Japan")
        export = self.failed(tables, "5 time(s) somebody in a competition file stands for one of 1 country id(s) that are "
                                     "missing from the countries table, e.g. ['Japan']: a psych sheet could not tell "
                                     "which country that is")
        code, output = self.build(export, "--allow-mismatch")
        self.assertEqual(code, 1, output)
        self.assertEqual(self.file("Closer2012"), CLOSER)

    def test_columns_that_only_the_competition_files_need(self) -> None:
        for table, column in (("results", "pos"), ("competitions", "city_name"), ("competitions", "country_id")):
            with self.subTest(table=table, column=column):
                tables = story_tables()
                position = tables[table][0].index(column)
                tables["result_attempts"] = attempts_of(tables["results"])
                for row in tables[table]:
                    del row[position]
                export = self.export(tables, f"{table}-{column}.zip")
                self.out = os.path.join(self.tmp, f"{table} {column}", "data")
                code, output = self.build(export)
                self.assertEqual(code, 1, output)
                self.assertIn(f"Table '{table}' is missing column(s) ['{column}']; found [", output)
                self.assertNotIn("Traceback", output)
                self.assertFalse(os.path.exists(self.out))
                # A build without the competition files never asks for the column.
                code, output = self.build(export, "--no-competitions")
                self.assertEqual(code, 0, output)

    def test_an_event_called_like_the_folder(self) -> None:
        tables = story_tables()
        tables["events"].append(["competitions", "time", "A strange event", 500])
        tables["results"].append([401, 1, 500, 0, "Opener2012", "f", "competitions", "Ada Adam", ADA, "2", "NULL", "NULL",
                                  "Poland"])
        export = self.export(tables)
        for options in ((), ("--no-competitions",)):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assertEqual(code, 1, output)
                self.assertIn("The export has an event with the id 'competitions'. That is the name of the folder of the "
                              "competition files, so this script cannot build such an event.", output)
                self.assertFalse(os.path.exists(self.out))


class WithoutThem(PsychCase):
    """--no-competitions: none of it, and everything else as it is with them."""

    def test_the_rest_of_the_build_is_the_same(self) -> None:
        export = self.export()
        outs = [os.path.join(self.tmp, name) for name in ("with", "without")]
        fixtures = [os.path.join(self.tmp, name) for name in ("with.json", "without.json")]
        code, output = self.build(export, "--selftest", 40, "--seed", 11, "--fixtures", fixtures[0], out=outs[0])
        self.assertEqual(code, 0, output)
        code, output = self.build(export, "--no-competitions", "--selftest", 40, "--seed", 11, "--fixtures", fixtures[1],
                                  out=outs[1])
        self.assertEqual(code, 0, output)
        for words in ("psych sheets", "competition files", "Encoding and checking", "on no sheet", "more than one country"):
            self.assertNotIn(words, output)
        one, two = snapshot(outs[0]), snapshot(outs[1])
        self.assertEqual(sorted(two), [name for name in sorted(one) if not name.startswith("competitions/")])
        self.assertEqual(len(one) - len(two), 9)
        for name, content in two.items():
            if name not in ("meta.json", "manifest.json"):
                self.assertEqual(content, one[name], name)
        # meta.json: no "competitions", nine files fewer - and not a letter more or less.
        with_them, without_them = (read_json(out, "meta.json") for out in outs)
        expected = copy.deepcopy(with_them)
        del expected["competitions"]
        expected["totals"]["files"] -= 9
        expected["generatedAt"] = without_them["generatedAt"]
        self.assertEqual(dump(without_them), dump(expected))
        self.assertEqual(read_json(outs[1], "manifest.json"),
                         {"schema": 2, "files": [name for name in read_json(outs[0], "manifest.json")["files"]
                                                 if not name.startswith("competitions/")]})
        # The reference file: no "sheets", and the samples of every other kind are the ones they were.
        first, second = read_json(fixtures[0]), read_json(fixtures[1])
        self.assertNotIn("sheets", second)
        del first["sheets"]
        self.assertEqual(first, second)

    def test_the_two_columns_are_not_read(self) -> None:
        # Not even an export without the places of the results and of the competitions is a problem then.
        tables = story_tables()
        tables["result_attempts"] = attempts_of(tables["results"])
        for table, column in (("results", "pos"), ("competitions", "city_name"), ("competitions", "country_id")):
            position = tables[table][0].index(column)
            for row in tables[table]:
                del row[position]
        code, output = self.build(self.export(tables), "--no-competitions")
        self.assertEqual(code, 0, output)
        other = os.path.join(self.tmp, "whole")
        code, output = self.build(self.export(name="whole.zip"), "--no-competitions", out=other)
        self.assertEqual(code, 0, output)
        one, two = snapshot(self.out), snapshot(other)
        del one["meta.json"], two["meta.json"]
        self.assertEqual(one, two)

    @unittest.skipUnless(NODE, "node is not installed")
    def test_check_engine_says_what_it_did_not_look_at(self) -> None:
        export = self.export()
        fixtures = [os.path.join(self.tmp, name) for name in ("with.json", "without.json")]
        code, output = self.build(export, "--selftest", 40, "--seed", 11, "--fixtures", fixtures[0],
                                  out=os.path.join(self.tmp, "with"))
        self.assertEqual(code, 0, output)
        code, output = self.build(export, "--no-competitions", "--selftest", 40, "--seed", 11, "--fixtures", fixtures[1])
        self.assertEqual(code, 0, output)
        nothing = "This data has no competition files (meta.json does not announce any): nothing of them was checked"
        for path, line in ((fixtures[1], nothing + "\n"),
                           (fixtures[0], nothing + ", and the 11 reference psych sheets of the fixtures file were skipped\n")):
            done = subprocess.run([NODE, CHECK_ENGINE, path, self.out], capture_output=True, text=True, encoding="utf-8",
                                  cwd=ROOT)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertIn(line, done.stdout)
            self.assertNotIn("reproduced with js/core/psych.js", done.stdout)


class OutdatedFiles(PsychCase):
    """Files of competitions that are gone are removed like every outdated file of the script - and nothing else is."""

    def put(self, name: str, content: bytes) -> str:
        path = os.path.join(self.out, "competitions", name)
        with open(path, "wb") as handle:
            handle.write(content)
        return path

    def test_the_file_of_a_competition_that_is_gone(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        # Two files of somebody else's in the folder. The second one even begins the way a competition
        # file does; no build has listed it, so no build touches it.
        self.put("notes.txt", b"mine")
        self.put("Mine2012.json", b'{"schema":2,"id":"Mine2012","mine":true}')
        tables = story_tables()
        rename(tables, "Zebra2012", "Zulu2012")
        code, output = self.build(self.export(tables, "renamed.zip"))
        self.assertEqual(code, 0, output)
        self.assertIn("] removed 1 outdated file(s)\n", output)
        self.assertNotIn("SMALLER THAN", output)
        self.assertEqual(sorted(self.competition_files()), sorted(
            ["Aaa2012.json", "Closer2012.json", "Midway2012.json", "Mine2012.json", "Opener2012.json", "Rounds2012.json",
             "Wide2012.json", "Zulu2012.json", "apple2012.json", "index.json", "notes.txt"]))
        self.assertEqual(self.competition_files()["notes.txt"], b"mine")
        self.assertEqual(self.file("Zulu2012"), dict(ZEBRA, id="Zulu2012"))
        manifest = read_json(self.out, "manifest.json")
        self.assertEqual(list(manifest), ["schema", "files"])
        self.assertEqual([name for name in manifest["files"] if name.startswith("competitions/")],
                         [name.replace("Zebra", "Zulu") for name in COMPETITION_FILES])
        self.assert_no_temporary_files()

    def test_a_listed_file_that_is_not_one_of_ours(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        # Somebody put files of their own where two competition files were: one that is something else
        # altogether, and one that is about another competition than its name says.
        notes = self.put("Zebra2012.json", b'{"notes":"mine"}')
        other = self.put("apple2012.json", dump(ZEBRA).encode("utf-8"))
        tables = story_tables()
        rename(tables, "Zebra2012", "Zulu2012")
        rename(tables, "apple2012", "apricot2012")
        code, output = self.build(self.export(tables, "renamed.zip"))
        self.assertEqual(code, 0, output)
        for path in (notes, other):
            self.assertIn(f"NOTE: {path} is listed by the previous build but does not look like one of its files; "
                          "left alone\n", output)
        self.assertNotIn("outdated file(s)", output)
        files = self.competition_files()
        self.assertEqual((files["Zebra2012.json"], files["apple2012.json"]), (b'{"notes":"mine"}', dump(ZEBRA).encode("utf-8")))
        self.assertEqual(self.file("apricot2012"), dict(APPLE, id="apricot2012"))

    def test_switching_the_files_off_removes_them(self) -> None:
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertIn("] removed 9 outdated file(s)\n", output)
        self.assertNotIn("the previous build", output)         # a build without them is not one that shrank
        self.assertFalse(os.path.exists(os.path.join(self.out, "competitions")))
        self.assertNotIn("obsolete", read_json(self.out, "manifest.json"))
        # ... and back, and off once more with a file of somebody else's in the folder: that one stays,
        # and the folder with it.
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertNotIn("the previous build", output)
        self.assertEqual(self.competition_files(), story_folder())
        self.put("notes.txt", b"mine")
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertIn("] removed 9 outdated file(s)\n", output)
        self.assertEqual(self.competition_files(), {"notes.txt": b"mine"})

    def test_a_list_that_is_not_ours_stays(self) -> None:
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        path = self.put("index.json", b'{"schema":2,"ids":["mine"]}')
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertIn(f"NOTE: {path} is listed by the previous build but does not look like one of its files; left alone\n",
                      output)
        self.assertIn("] removed 8 outdated file(s)\n", output)
        self.assertEqual(self.competition_files(), {"index.json": b'{"schema":2,"ids":["mine"]}'})

    def test_what_a_run_that_was_killed_left_behind(self) -> None:
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        # The names this script gives its temporary files, for a competition that exists and for one that
        # does not, and a temporary file of somebody else's.
        for name in ("Opener2012.json.tmp", "Opener2012.json.old.tmp", "Gone2012.json.tmp", "index.json.old.tmp"):
            self.put(name, b"half a file")
        self.put("mine.tmp", b"mine")
        # Names the script gives a temporary file in the folder of an event - a ranking of a region, a
        # deeper file, an everyone file - and never in this one, where every file is called after a
        # competition: here they are somebody else's as well.
        others = ("north-america.json.tmp", "world.deep.json.old.tmp", "everyone.single.json.tmp", "PL.deep.json.tmp")
        for name in others:
            self.put(name, b"mine")
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        self.assertEqual(self.competition_files(), dict(story_folder(), **{name: b"mine" for name in ("mine.tmp",) + others}))

    def test_a_listed_name_that_no_competition_file_has(self) -> None:
        # manifest.json is a file like any other: somebody can have written names into it. In this folder
        # only a name made of letters and digits is ever taken for a file of the script, whatever the
        # file says about itself - not the name of a ranking of a region, of a deeper file or of an
        # everyone file, which the script writes into the folder of an event and nowhere else.
        export = self.export()
        code, output = self.build(export)
        self.assertEqual(code, 0, output)
        names = ("north-america.json", "world.deep.json", "everyone.single.json", "Zebra-2012.json")
        content = {name: dump({"schema": 2, "id": name[:-len(".json")], "mine": True}).encode("utf-8") for name in names}
        for name in names:
            self.put(name, content[name])
        manifest = read_json(self.out, "manifest.json")
        manifest["files"] += [f"competitions/{name}" for name in names]
        with open(os.path.join(self.out, "manifest.json"), "w", encoding="utf-8") as handle:
            json.dump(manifest, handle)
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertIn("] removed 9 outdated file(s)\n", output)
        self.assertNotIn("left alone", output)          # they are not even looked at
        self.assertEqual(self.competition_files(), content)
        self.assertEqual(list(read_json(self.out, "manifest.json")), ["schema", "files"])


class SmallerThanBefore(PsychCase):
    """The comparison with the previous build: fewer competition files or fewer entries on their sheets need --allow-shrink."""

    def test_the_first_build_with_competition_files(self) -> None:
        # What is online was built before there were such files: its meta.json says nothing about them.
        export = self.export()
        code, output = self.build(export, "--no-competitions")
        self.assertEqual(code, 0, output)
        self.assertNotIn("competitions", read_json(self.out, "meta.json"))
        previous = os.path.join(self.tmp, "online-meta.json")
        shutil.copyfile(os.path.join(self.out, "meta.json"), previous)
        for options in ((), ("--previous-meta", previous, "--out", os.path.join(self.tmp, "elsewhere"))):
            with self.subTest(options=options):
                code, output = self.build(export, *options)
                self.assertEqual(code, 0, output)
                self.assertNotIn("SMALLER THAN THE PREVIOUS BUILD", output)
                self.assertNotIn("the previous build", output)
        self.assertEqual(self.competition_files(), story_folder())
        self.assertEqual(self.competition_files(os.path.join(self.tmp, "elsewhere")), story_folder())

    def test_fewer_competition_files(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # Zebra2012 loses its one row - a DNF, which no ranking and no everyone file ever saw.
        tables = story_tables()
        without(tables, "results", lambda row: row["id"] != 181)
        smaller = self.export(tables, "smaller.zip")
        code, output = self.build(smaller)
        self.assertEqual(code, 1, output)
        self.assertIn(f"SMALLER THAN THE PREVIOUS BUILD ({os.path.join(self.out, 'meta.json')}): 7 competition files, "
                      "the previous build had 8\n", output)
        self.assertEqual(output.count("SMALLER THAN THE PREVIOUS BUILD"), 1, output)
        self.assertIn("Nothing was written because this build is over 10 % smaller than the previous one "
                      "(use --allow-shrink if that is expected).", output)
        self.assertEqual(snapshot(self.out), before)
        # The same refusal for a build into another folder that is told what is online.
        elsewhere = os.path.join(self.tmp, "elsewhere")
        code, output = self.build(smaller, "--previous-meta", os.path.join(self.out, "meta.json"), out=elsewhere)
        self.assertEqual(code, 1, output)
        self.assertIn("7 competition files, the previous build had 8\n", output)
        self.assertFalse(os.path.exists(elsewhere))
        # On purpose, then.
        code, output = self.build(smaller, "--allow-shrink")
        self.assertEqual(code, 0, output)
        self.assertIn("7 competition files, the previous build had 8\n", output)
        self.assertIn("] removed 1 outdated file(s)\n", output)
        self.assertNotIn("Zebra2012.json", self.competition_files())
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 7, "entries": 26, "people": 21})

    def test_fewer_entries_on_the_sheets(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        # Three rows full of DNF go: Cat's and Dan's at Closer2012, Dan's at Rounds2012. Every competition
        # keeps its file, and the 27 entries are 24 - under nine tenths.
        tables = story_tables()
        without(tables, "results", lambda row: row["id"] not in (123, 124, 133))
        code, output = self.build(self.export(tables, "smaller.zip"))
        self.assertEqual(code, 1, output)
        self.assertIn("): 24 entries on the sheets of the competition files, the previous build had 27\n", output)
        self.assertEqual(output.count("SMALLER THAN THE PREVIOUS BUILD"), 1, output)
        self.assertEqual(snapshot(self.out), before)
        # With two rows gone there are 25 entries: not under nine tenths, and nothing to say.
        tables = story_tables()
        without(tables, "results", lambda row: row["id"] not in (123, 124))
        code, output = self.build(self.export(tables, "hardly-smaller.zip"))
        self.assertEqual(code, 0, output)
        self.assertNotIn("SMALLER THAN THE PREVIOUS BUILD", output)
        self.assertEqual(base.meta_of(self.out)["competitions"], {"count": 8, "entries": 25, "people": 20})


class Unwritable(PsychCase):
    """A competition file that cannot be written ends the build with one line, and the folder stays as it was."""

    def refused(self, output: str, comp_id: str, reason: str) -> None:
        path = os.path.join(self.out, "competitions", comp_id + ".json")
        lines = [line for line in output.splitlines() if "Cannot write" in line]
        self.assertEqual(lines, [f"Cannot write {path}: {reason}. Nothing was changed in {self.out}."])
        self.assertNotIn("Traceback", output)
        self.assertNotIn("Wrote ", output)
        self.assert_no_temporary_files()

    def test_a_file_where_the_folder_belongs(self) -> None:
        os.makedirs(self.out)
        with open(os.path.join(self.out, "competitions"), "w", encoding="utf-8") as handle:
            handle.write("not a folder")
        code, output = self.build(self.export())
        self.assertEqual(code, 1, output)
        lines = [line for line in output.splitlines() if "Cannot write" in line]
        self.assertEqual(len(lines), 1, output)
        # The first competition file there is: the one of the first competition.
        self.assertTrue(lines[0].startswith(f"Cannot write {os.path.join(self.out, 'competitions', 'Opener2012.json')}: "))
        self.assertTrue(lines[0].endswith(f". Nothing was changed in {self.out}."))
        self.assertNotIn("Traceback", output)
        self.assertEqual(snapshot(self.out), {"competitions": b"not a folder"})

    def test_a_folder_where_a_file_belongs(self) -> None:
        os.makedirs(os.path.join(self.out, "competitions", "Closer2012.json"))
        code, output = self.build(self.export())
        self.assertEqual(code, 1, output)
        self.refused(output, "Closer2012", "something that is not a file is in the way")
        self.assertEqual(snapshot(self.out), {"competitions/Closer2012.json/": None})

    def test_a_disk_that_is_full(self) -> None:
        real = build_data.dump_text

        def full(path: str, text: str) -> int:
            if path.endswith(os.path.join("competitions", "Rounds2012.json.tmp")):
                raise OSError(28, "No space left on device")
            return real(path, text)

        with mock.patch.object(build_data, "dump_text", full):
            code, output = self.build(self.export())
        self.assertEqual(code, 1, output)
        self.refused(output, "Rounds2012", "[Errno 28] No space left on device")
        self.assertFalse(os.path.exists(self.out))

    def test_the_list_cannot_be_written(self) -> None:
        code, output = self.build(self.export())
        self.assertEqual(code, 0, output)
        before = snapshot(self.out)
        real = build_data.dump_text

        def full(path: str, text: str) -> int:
            if path.endswith(os.path.join("competitions", "index.json.tmp")):
                raise OSError(28, "No space left on device")
            return real(path, text)

        tables = story_tables()
        rename(tables, "Zebra2012", "Zulu2012")
        with mock.patch.object(build_data, "dump_text", full):
            code, output = self.build(self.export(tables, "renamed.zip"))
        self.assertEqual(code, 1, output)
        self.refused(output, "index", "[Errno 28] No space left on device")
        self.assertEqual(snapshot(self.out), before)


class OwnChecks(PsychCase):
    """The build reads its competition files back before it writes them, and the self-test works the sheets out
    a second time. Here a mistake is planted in what the build encodes, to see that each of the two notices."""

    def spoiled(self, method: str, spoil, *args) -> tuple[int, str]:
        """Build the story while `method` of the sheets returns what spoil() made of its result."""
        real = getattr(psych_sheets.Sheets, method)

        def wrapper(sheets, *arguments):
            payload = real(sheets, *arguments)
            spoil(payload)
            return payload

        with mock.patch.object(psych_sheets.Sheets, method, wrapper):
            return self.build(self.export(), *args)

    def test_a_competition_file_that_is_not_what_it_should_be(self) -> None:
        def no_column(file: dict) -> None:
            del file["events"][0]["ar"]

        def no_rank(file: dict) -> None:
            file["events"][0]["sr"][0] = 0

        def equal_ranks(file: dict) -> None:
            file["events"][0]["sr"][0] = 1

        def another_city(file: dict) -> None:
            file["city"] = "Elsewhere"

        def another_day(file: dict) -> None:
            file["start"] -= 1

        def no_name(file: dict) -> None:
            file["countryName"] = ""

        def unsorted(file: dict) -> None:
            file["persons"][0], file["persons"][1] = file["persons"][1], file["persons"][0]

        cases = {
            no_column: "a column of event '333' is missing or not a list",
            no_rank: "event '333' has a single without a rank or a rank without a single",
            equal_ranks: "the ranks of the singles of event '333' contradict each other: (1300, 1) and (1350, 1) (value, rank)",
            another_city: "it says ('Closer2012', 'Closer 2012', 'Elsewhere', 'Poland', 15348, 15349), the competitions "
                          "table ('Closer2012', 'Closer 2012', 'Sometown', 'Poland', 15348, 15349) (id, name, city, "
                          "country, first day, last day)",
            another_day: "it says ('Closer2012', 'Closer 2012', 'Sometown', 'Poland', 15347, 15349), the competitions "
                         "table ('Closer2012', 'Closer 2012', 'Sometown', 'Poland', 15348, 15349) (id, name, city, "
                         "country, first day, last day)",
            no_name: "the name of the country is missing",
            unsorted: "the persons are not in ascending order, or one is listed twice: '2008ADAM01' follows '2008BEHR01'",
        }
        for spoil, message in cases.items():
            with self.subTest(mistake=spoil.__name__):
                code, output = self.spoiled("file", lambda file: spoil(file) if file["id"] == "Closer2012" else None)
                self.assert_nothing_written(code, output)
                self.assertIn(f"CHECK FAILED: competitions/Closer2012.json is not what a competition file should be: "
                              f"{message}\n", output)
                self.assertEqual(output.count("CHECK FAILED"), 1, output)

    def test_events_in_another_order_than_the_sites(self) -> None:
        code, output = self.spoiled("file", lambda file: file["events"].reverse())
        self.assert_nothing_written(code, output)
        for comp_id, events in (("Midway2012", "['222', '333']"), ("Rounds2012", "['222', '333']"),
                                ("apple2012", "['magic', '333']")):
            self.assertIn(f"CHECK FAILED: competitions/{comp_id}.json is not what a competition file should be: its events "
                          f"{events} are not events of the site in the site's order\n", output)
        self.assertEqual(output.count("CHECK FAILED"), 3, output)

    def test_a_list_that_does_not_fit_the_files(self) -> None:
        def people(index: dict) -> None:
            index["people"][2] += 1

        def events(index: dict) -> None:
            index["ev"][1] = 1

        def host(index: dict) -> None:
            index["country"][2] = 1

        def order(index: dict) -> None:
            index["ids"][0], index["ids"][1] = index["ids"][1], index["ids"][0]

        def site(index: dict) -> None:
            index["events"] = index["events"][::-1]

        def names(index: dict) -> None:
            index["countryNames"][3] = ""

        about = "competitions/{}.json is not what a competition file should be: the list of competitions says ('{}', "
        the_list = "competitions/index.json is not what the list of competitions should be: "
        cases = {
            people: about.format("Closer2012", "Closer2012"),
            events: about.format("Midway2012", "Midway2012"),
            host: about.format("Closer2012", "Closer2012"),
            order: the_list + "it lists 8 competitions, and there are 8 files: not the same ones in the same order\n",
            site: the_list + "it has the events ['magic', '222', '333'], the site has ['333', '222', 'magic']\n",
            names: the_list + '"countryNames" does not give every country a name\n',
        }
        for spoil, message in cases.items():
            with self.subTest(mistake=spoil.__name__):
                code, output = self.spoiled("index", spoil)
                self.assert_nothing_written(code, output)
                self.assertIn("CHECK FAILED: " + message, output)
                self.assertEqual(output.count("CHECK FAILED"), 1, output)

    def test_numbers_for_meta_that_are_not_those_of_the_files(self) -> None:
        with mock.patch.object(psych_sheets.Sheets, "entries", new_callable=mock.PropertyMock, return_value=28):
            code, output = self.build(self.export())
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the competition files hold (8, 27, 22) competitions, entries and people; meta.json "
                      "would say (8, 28, 22)\n", output)
        self.assertEqual(output.count("CHECK FAILED"), 1, output)

    def test_the_self_test_notices_a_rank_that_is_wrong(self) -> None:
        # Every rank of a single in 333 is one too high: each file is as well-formed as before.
        real = psych_sheets.Sheets.rank_event

        def rank_event(sheets, position, *columns) -> None:
            real(sheets, position, *columns)
            if position == 0:
                for entry, rank in enumerate(sheets.single_rank):
                    if rank:
                        sheets.single_rank[entry] = rank + 1

        export = self.export()
        with mock.patch.object(psych_sheets.Sheets, "rank_event", rank_event):
            code, output = self.build(export, out=os.path.join(self.tmp, "unnoticed"))
            self.assertEqual(code, 0, output)
            self.assertEqual(self.file("Closer2012", os.path.join(self.tmp, "unnoticed"))["events"][0]["sr"], [4, 2, 5, 0, 0])
            code, output = self.build(export, "--selftest", 40, "--seed", 11)
        self.assert_nothing_written(code, output)
        self.assertIn(
            "CHECK FAILED: the sheet of 333 at Closer2012: brute force has [['2008ADAM01', 1350, 3, 1550, 3, 3, 'Poland'], "
            "['2008BEHR01', 1300, 1, 1500, 1, 1, 'Germany'], ['2009CATO01', 1380, 4, 0, 0, 4, 'USA']], the file gives "
            "[['2008ADAM01', 1350, 4, 1550, 3, 3, 'Poland'], ['2008BEHR01', 1300, 2, 1500, 1, 1, 'Germany'], "
            "['2009CATO01', 1380, 5, 0, 0, 4, 'USA']] (person, single, its rank, average, its rank, place finished, "
            "country)\n", output)
        # The four sheets of 333 on which somebody has a single: Closer2012, Rounds2012, Wide2012 and Aaa2012.
        self.assertEqual(output.count("CHECK FAILED: the sheet of 333 at "), 4, output)
        self.assertEqual(output.count("CHECK FAILED"), 4, output)

    def test_the_self_test_notices_a_wrong_place_and_a_wrong_country(self) -> None:
        def places(file: dict) -> None:
            if file["id"] == "Rounds2012":
                finished = file["events"][0]["f"]
                finished[0], finished[5] = finished[5], finished[0]

        def country(file: dict) -> None:
            if file["id"] == "Rounds2012":
                file["persons"][4][2] = 2          # Eli for Poland, as everywhere else

        code, output = self.spoiled("file", places, "--selftest", 40, "--seed", 11)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the sheet of 333 at Rounds2012: brute force has [['2008ADAM01', 1350, 3, 1550, 3, 6, "
                      "'Poland'], ['2011FINN01', 1350, 3, 1550, 3, 8, 'Ukraine']], the file gives [['2008ADAM01', 1350, 3, "
                      "1550, 3, 8, 'Poland'], ['2011FINN01', 1350, 3, 1550, 3, 6, 'Ukraine']] (person, ", output)
        self.assertEqual(output.count("CHECK FAILED"), 1, output)
        code, output = self.spoiled("file", country, "--selftest", 40, "--seed", 11)
        self.assert_nothing_written(code, output)
        self.assertIn("CHECK FAILED: the sheet of 333 at Rounds2012: brute force has [['2010ELIS01', 1320, 2, 1520, 2, 0, "
                      "'Germany']], the file gives [['2010ELIS01', 1320, 2, 1520, 2, 0, 'Poland']] (person, ", output)
        self.assertIn("CHECK FAILED: the sheet of 222 at Rounds2012: brute force has [['2010ELIS01', 0, 0, 0, 0, 2, "
                      "'Germany']], the file gives [['2010ELIS01', 0, 0, 0, 0, 2, 'Poland']] (person, ", output)
        self.assertEqual(output.count("CHECK FAILED"), 2, output)

    def test_the_self_test_looks_at_the_events_of_every_competition(self) -> None:
        # apple2012 without its sheet of magic, in its file and in the list alike: Cat is gone with it, and
        # so is the country she stood for. The files agree with each other.
        def file(payload: dict) -> None:
            if payload["id"] == "apple2012":
                payload.update(countries=["Japan"], persons=[[DAN, "Dan Dane", 0]],
                               events=[dict(payload["events"][0], p=[0])])

        def index(payload: dict) -> None:
            payload["ev"][6], payload["people"][6] = 1, 1

        real_file, real_index = psych_sheets.Sheets.file, psych_sheets.Sheets.index

        def spoiled_file(sheets, *arguments) -> dict:
            payload = real_file(sheets, *arguments)
            file(payload)
            return payload

        def spoiled_index(sheets, *arguments) -> dict:
            payload = real_index(sheets, *arguments)
            index(payload)
            return payload

        with mock.patch.object(psych_sheets.Sheets, "file", spoiled_file), \
                mock.patch.object(psych_sheets.Sheets, "index", spoiled_index):
            code, output = self.build(self.export(), "--selftest", 40, "--seed", 11)
        self.assert_nothing_written(code, output)
        lines = [line.split("CHECK FAILED: ")[1] for line in output.splitlines() if "CHECK FAILED" in line]
        self.assertEqual(lines, [
            "the competition files hold (8, 26, 21) competitions, entries and people; meta.json would say (8, 27, 22)",
            "the sheet of magic at apple2012: brute force has [['2009CATO01', 0, 0, 0, 0, 1, 'USA']], the file gives [] "
            "(person, single, its rank, average, its rank, place finished, country)",
            "the list of competitions names other events than the results table has rows for at 1 competition(s), "
            "e.g. ['apple2012']",
        ])

    def test_the_seed_says_which_sheets(self) -> None:
        export = self.export()
        drawn = {}
        for seed, samples in ((1, 18), (1, 18), (2, 18), (3, 18), (1, 24), (1, 33), (1, 3)):
            fixtures = os.path.join(self.tmp, "fixtures.json")
            code, output = self.build(export, "--selftest", samples, "--seed", seed, "--fixtures", fixtures)
            self.assertEqual(code, 0, output)
            sheets = [(sample["competition"], sample["event"]) for sample in read_json(fixtures)["sheets"]]
            self.assertEqual(len(set(sheets)), len(sheets))
            if (seed, samples) in drawn:
                self.assertEqual(sheets, drawn[(seed, samples)])
            drawn[(seed, samples)] = sheets
        # A third of the samples, six at least, and never more than there are (11).
        self.assertEqual({key: len(sheets) for key, sheets in drawn.items()},
                         {(1, 18): 6, (2, 18): 6, (3, 18): 6, (1, 24): 8, (1, 33): 11, (1, 3): 6})
        self.assertGreater(len({tuple(drawn[(seed, 18)]) for seed in (1, 2, 3)}), 1)


class Pieces(unittest.TestCase):
    """Functions of scripts/psych_sheets.py, called directly."""

    maxDiff = None

    def test_which_ids_can_be_the_name_of_a_file(self) -> None:
        for comp_id, reason in (
                ("WC2015", None), ("a", None), ("0", None), ("Opener2012", None), ("COM10", None), ("LPT", None),
                ("Nully", None), ("indexes", None), ("Index2012", None), ("CONSOLE", None),
                ("", "letters"), ("Open 2012", "letters"), ("Open_2012", "letters"), ("Open-2012", "letters"),
                ("Zèbre", "letters"), ("Зебра", "letters"), ("Open２０１２", "letters"), ("a/b", "letters"),
                ("a.json", "letters"), ("abc\n", "letters"), (" abc", "letters"), ("nul.", "letters"),
                ("con", "device"), ("PRN", "device"), ("Aux", "device"), ("nul", "device"), ("NUL", "device"),
                ("COM1", "device"), ("com9", "device"), ("LPT1", "device"), ("lpt9", "device"),
                ("index", "index"), ("INDEX", "index"), ("Index", "index")):
            self.assertEqual(psych_sheets.refusal(comp_id), reason, repr(comp_id))
        # Every reason has its words for the log.
        self.assertEqual(list(psych_sheets.REFUSALS), ["letters", "device", "index", "case"])

    def test_reading_a_competition_file_back(self) -> None:
        competition = psych_sheets.prepare_competition(copy.deepcopy(ROUNDS), 2)
        self.assertEqual((competition.id, competition.name, competition.city, competition.country, competition.country_name,
                          competition.start, competition.end),
                         ("Rounds2012", "Rounds 2012", " Spaceville ", "XE", "Multiple Countries (Europe)", 15353, 15353))
        self.assertEqual(competition.countries, ["Germany", "Japan", "Poland", "USA", "Ukraine"])
        self.assertEqual(competition.persons, [(ADA, "Ada Adam", "Poland"), (BEN, "Ben Behr", "Germany"),
                                               (CAT, "Cat Cato", "USA"), (DAN, "Dan Dane", "Japan"),
                                               (ELI, "Eli Elis", "Germany"), (FIN, "Fin Finn", "Ukraine")])
        self.assertEqual((competition.events, competition.entries), (["333", "222"], 10))
        self.assertEqual(psych_sheets.sheet_rows(competition, "222"), [
            [ADA, 0, 0, 0, 0, 0], [BEN, 0, 0, 0, 0, 0], [CAT, 400, 1, 0, 0, 1], [ELI, 0, 0, 0, 0, 2]])
        self.assertEqual(psych_sheets.sheet_rows(competition, "333", True)[4], [ELI, 1320, 2, 1520, 2, 0, "Germany"])
        for file in STORY_FILES:
            self.assertEqual(psych_sheets.prepare_competition(copy.deepcopy(file), 2).id, file["id"])

    def test_what_can_be_wrong_with_a_competition_file(self) -> None:
        def put(*path_and_value):
            """A change: put the last argument where the ones before it lead."""
            *path, key, value = path_and_value

            def change(raw: dict) -> None:
                target = raw
                for step in path:
                    target = target[step]
                target[key] = value
            return change

        def drop(*path):
            *path, key = path

            def change(raw: dict) -> None:
                target = raw
                for step in path:
                    target = target[step]
                del target[key]
            return change

        def shorter(raw: dict) -> None:
            for key in ("p", "s", "sr", "a", "ar", "f"):
                del raw["events"][0][key][-1]

        def empty(raw: dict) -> None:
            for key in ("p", "s", "sr", "a", "ar", "f"):
                raw["events"][1][key] = []

        numbers = "of event '333' is not a list of whole numbers from 0 to 2147483647"
        cases = [
            (put("schema", 3), "it has schema 3, not 2"),
            (put("schema", "2"), "it has schema '2', not 2"),
            (put("schema", True), "it has schema True, not 2"),
            (put("schema", 2.0), "it has schema 2.0, not 2"),
            (drop("schema"), "it has schema None, not 2"),
            (put("id", "Rounds 2012"), "it has no usable competition id ('Rounds 2012')"),
            (put("id", "nul"), "it has no usable competition id ('nul')"),
            (put("id", "Index"), "it has no usable competition id ('Index')"),
            (put("id", 2012), "it has no usable competition id (2012)"),
            (drop("name"), '"name" is missing'),
            (put("city", None), '"city" is missing'),
            (put("country", 7), '"country" is missing'),
            (put("countryName", ""), "the name of the country is missing"),
            (drop("countryName"), "the name of the country is missing"),
            (put("start", 15353.0), "its first and last day are 15353.0 and 15353"),
            (put("start", "15353"), "its first and last day are '15353' and 15353"),
            (put("start", True), "its first and last day are True and 15353"),
            (put("start", -100000000), "its first and last day are -100000000 and 15353"),
            (put("end", 100000001), "its first and last day are 15353 and 100000001"),
            (put("end", 15352), "it ends before it begins"),
            (put("countries", "Poland"), '"countries" is not a list of country ids'),
            (put("countries", 0, 5), '"countries" is not a list of country ids'),
            (put("countries", ["Germany", "Japan", "Poland", "Ukraine", "USA"]),
             '"countries" is not in ascending order, or lists a country twice'),
            (put("countries", 1, "Germany"), '"countries" is not in ascending order, or lists a country twice'),
            (put("persons", []), "nobody took part"),
            (put("persons", None), "nobody took part"),
            (put("persons", 0, [ADA, "Ada Adam"]), "person 0 is not an id, a name and a country"),
            (put("persons", 0, 0, ""), "person 0 has no id"),
            (put("persons", 1, 0, ADA),
             "the persons are not in ascending order, or one is listed twice: '2008ADAM01' follows '2008ADAM01'"),
            (put("persons", 4, 0, "2009AAAA01"),
             "the persons are not in ascending order, or one is listed twice: '2009AAAA01' follows '2009DANE01'"),
            (put("persons", 0, 1, None), "person '2008ADAM01' has no name"),
            (put("persons", 0, 2, 5), "person '2008ADAM01' points at an unknown country"),
            (put("persons", 0, 2, -1), "person '2008ADAM01' points at an unknown country"),
            (put("persons", 0, 2, True), "person '2008ADAM01' points at an unknown country"),
            (put("persons", 0, 2, 2.0), "person '2008ADAM01' points at an unknown country"),
            (put("persons", 3, 2, 0), "nobody stands for country 'Japan'"),
            (put("events", []), "no event was held"),
            (put("events", 0, []), "event 0 is not a block of columns"),
            (drop("events", 1, "id"), "event 1 has no id"),
            (put("events", 1, "id", "333"), "event '333' is listed twice"),
            (drop("events", 0, "sr"), "a column of event '333' is missing or not a list"),
            (put("events", 0, "f", None), "a column of event '333' is missing or not a list"),
            (empty, "nobody is on the sheet of event '222'"),
            (drop("events", 0, "f", 5), "the columns of event '333' have [6, 6, 6, 6, 6, 5] entries"),
            (put("events", 0, "p", 5, 6), "an entry of event '333' points at an unknown person"),
            (put("events", 0, "p", 0, -1), "an entry of event '333' points at an unknown person"),
            (put("events", 0, "p", 2, 2.0), "an entry of event '333' points at an unknown person"),
            (put("events", 0, "p", 2, True), "an entry of event '333' points at an unknown person"),
            (put("events", 0, "p", 1, 0), "the people of event '333' are not in ascending order"),
            (put("events", 0, "p", 1, 2), "the people of event '333' are not in ascending order"),
            (put("events", 0, "s", 3, -1), f'"s" {numbers}'),
            (put("events", 0, "s", 0, 2147483648), f'"s" {numbers}'),
            (put("events", 0, "sr", 0, 3.0), f'"sr" {numbers}'),
            (put("events", 0, "a", 0, "1550"), f'"a" {numbers}'),
            (put("events", 0, "ar", 0, None), f'"ar" {numbers}'),
            (put("events", 0, "f", 0, True), f'"f" {numbers}'),
            (put("events", 0, "sr", 0, 0), "event '333' has a single without a rank or a rank without a single"),
            (put("events", 0, "s", 3, 1500), "event '333' has a single without a rank or a rank without a single"),
            (put("events", 0, "a", 3, 1600), "event '333' has an average without a rank or a rank without an average"),
            (put("events", 0, "ar", 2, 4), "event '333' has an average without a rank or a rank without an average"),
            # Ada and Fin have the same single: the same rank, then. And Cat, behind the four of them, cannot be 4th.
            (put("events", 0, "sr", 5, 4),
             "the ranks of the singles of event '333' contradict each other: (1350, 3) and (1350, 4) (value, rank)"),
            (put("events", 0, "sr", 2, 4),
             "the ranks of the singles of event '333' contradict each other: (1350, 3) and (1380, 4) (value, rank)"),
            (put("events", 0, "ar", 4, 1),
             "the ranks of the averages of event '333' contradict each other: (1450, 1) and (1520, 1) (value, rank)"),
            (shorter, "person '2011FINN01' is on no sheet"),
        ]
        for number, (change, message) in enumerate(cases):
            with self.subTest(case=number, message=message):
                raw = copy.deepcopy(ROUNDS)
                change(raw)
                with self.assertRaises(ValueError) as caught:
                    psych_sheets.prepare_competition(raw, 2)
                self.assertEqual(str(caught.exception), message)
        for raw in ([], None, "Rounds2012", 5):
            with self.assertRaises(ValueError) as caught:
                psych_sheets.prepare_competition(raw, 2)
            self.assertEqual(str(caught.exception), "it is not a JSON object")
        # The largest numbers there can be are fine.
        raw = copy.deepcopy(ZEBRA)
        raw.update(start=-99999999, end=100000000)
        raw["events"][0].update(s=[2147483647], sr=[2147483647], f=[2147483647])
        self.assertEqual(psych_sheets.prepare_competition(raw, 2).sheets["333"][1:3], ([2147483647], [2147483647]))

    def test_reading_the_list_of_competitions_back(self) -> None:
        index = psych_sheets.prepare_index(copy.deepcopy(INDEX), 2)
        self.assertEqual((index.events, index.countries, index.country_names),
                         (["333", "222", "magic"], ["Poland", "USA", "Ukraine", "XE"],
                          ["Poland", "United States", "Ukraine", "Multiple Countries (Europe)"]))
        self.assertEqual(index.competitions[0], ("Opener2012", "Opener 2012", "Kraków", "Poland", "Poland", 15346, 15347, 2,
                                                 ["333"]))
        self.assertEqual(index.competitions[3], ("Rounds2012", "Rounds 2012", " Spaceville ", "XE",
                                                 "Multiple Countries (Europe)", 15353, 15353, 6, ["333", "222"]))
        self.assertEqual(index.competitions[6], ("apple2012", "apple 2012", "Sometown", "USA", "United States", 15360, 15361,
                                                 2, ["333", "magic"]))
        self.assertEqual([line[0] for line in index.competitions], INDEX["ids"])

    def test_what_can_be_wrong_with_the_list_of_competitions(self) -> None:
        def put(key: str, position: int, value):
            def change(raw: dict) -> None:
                raw[key][position] = value
            return change

        def whole(key: str, value):
            def change(raw: dict) -> None:
                raw[key] = value
            return change

        def one_less(raw: dict) -> None:
            del raw["names"][-1]

        cases = [
            (whole("schema", 1), "it has schema 1, not 2"),
            (whole("schema", "2"), "it has schema '2', not 2"),
            (whole("ev", None), '"ev" is missing or not a list'),
            (whole("countryNames", "Poland"), '"countryNames" is missing or not a list'),
            (whole("events", "333"), '"events" is missing or not a list'),
            (one_less, '"names" has 7 entries for 8 competitions'),
            (whole("events", ["333", "222", "333"]), '"events" is not a list of event ids, or lists one twice'),
            (put("events", 0, ""), '"events" is not a list of event ids, or lists one twice'),
            (put("events", 0, 333), '"events" is not a list of event ids, or lists one twice'),
            (whole("countries", ["Poland", "Ukraine", "USA", "XE"]),
             '"countries" is not in ascending order, or lists a country twice'),
            (put("countries", 0, None), '"countries" is not a list of country ids'),
            (whole("countryNames", ["Poland", "United States", "Ukraine"]),
             '"countryNames" does not give every country a name'),
            (put("countryNames", 3, ""), '"countryNames" does not give every country a name'),
            (put("countryNames", 3, None), '"countryNames" does not give every country a name'),
            (put("ids", 0, "Opener_2012"), "entry 0 has no usable competition id ('Opener_2012')"),
            (put("ids", 5, "aux"), "entry 5 has no usable competition id ('aux')"),
            (put("ids", 5, "index"), "entry 5 has no usable competition id ('index')"),
            (put("ids", 5, None), "entry 5 has no usable competition id (None)"),
            (put("ids", 1, "opener2012"), "competition 'opener2012' is listed twice, or another id differs from it only in "
                                          "the case of its letters"),
            (put("ids", 6, "Zebra2012"), "competition 'Zebra2012' is listed twice, or another id differs from it only in "
                                         "the case of its letters"),
            (put("names", 0, None), "competition 'Opener2012' has no name or no city"),
            (put("cities", 0, 5), "competition 'Opener2012' has no name or no city"),
            (put("country", 0, 4), "competition 'Opener2012' points at an unknown country"),
            (put("country", 0, -1), "competition 'Opener2012' points at an unknown country"),
            (put("country", 0, True), "competition 'Opener2012' points at an unknown country"),
            (put("start", 0, "15346"), "competition 'Opener2012' has the first and last day '15346' and 15347"),
            (put("start", 0, -100000000), "competition 'Opener2012' has the first and last day -100000000 and 15347"),
            (put("end", 0, 15345), "competition 'Opener2012' has the first and last day 15346 and 15345"),
            (put("end", 7, 100000001), "competition 'Aaa2012' has the first and last day 15360 and 100000001"),
            # The same days as Opener2012 now, and "M" comes before "O".
            (put("start", 1, 15346), "the competitions are not in order: 'Midway2012' follows 'Opener2012'"),
            (put("end", 5, 15362), "the competitions are not in order: 'apple2012' follows 'Zebra2012'"),
            (put("start", 3, 15400), "competition 'Rounds2012' has the first and last day 15400 and 15353"),
            (put("ev", 0, 0), "competition 'Opener2012' has no valid list of events"),
            (put("ev", 0, 8), "competition 'Opener2012' has no valid list of events"),
            (put("ev", 0, True), "competition 'Opener2012' has no valid list of events"),
            (put("ev", 0, 1.0), "competition 'Opener2012' has no valid list of events"),
            (put("people", 0, 0), "competition 'Opener2012' has an invalid number of people"),
            (put("people", 0, 2.0), "competition 'Opener2012' has an invalid number of people"),
            (put("country", 3, 0), "country 'XE' has no competition"),
        ]
        for number, (change, message) in enumerate(cases):
            with self.subTest(case=number, message=message):
                raw = copy.deepcopy(INDEX)
                change(raw)
                with self.assertRaises(ValueError) as caught:
                    psych_sheets.prepare_index(raw, 2)
                self.assertEqual(str(caught.exception), message)
        with self.assertRaises(ValueError) as caught:
            psych_sheets.prepare_index([], 2)
        self.assertEqual(str(caught.exception), "it is not a JSON object")
        # Seven is all three events (1 + 2 + 4), and a list without any competition is a list.
        raw = copy.deepcopy(INDEX)
        raw["ev"][0] = 7
        self.assertEqual(psych_sheets.prepare_index(raw, 2).competitions[0][8], ["333", "222", "magic"])
        empty = dict(INDEX, countries=[], countryNames=[], **{key: [] for key in ("ids", "names", "cities", "country",
                                                                                 "start", "end", "ev", "people")})
        self.assertEqual(psych_sheets.prepare_index(empty, 2).competitions, [])

    def test_ranks_that_cannot_both_be_right(self) -> None:
        for values, ranks, expected in (
                ([], [], None),
                ([0, 0], [0, 0], None),
                ([100], [7], None),
                ([100, 100], [1, 1], None),
                ([100, 100], [1, 2], ((100, 1), (100, 2))),
                ([100, 200], [1, 2], None),
                ([100, 200], [5, 9], None),                     # others stand between them, and before them
                ([200, 100], [2, 1], None),                     # in any order
                ([100, 200], [1, 1], ((100, 1), (200, 1))),
                ([100, 200], [2, 1], ((100, 2), (200, 1))),
                ([100, 100, 200], [1, 1, 3], None),
                ([100, 100, 200], [1, 1, 2], ((100, 1), (200, 2))),     # two people are ahead of the third
                ([100, 200, 300], [1, 3, 3], ((200, 3), (300, 3))),
                ([100, 200, 200, 300], [4, 5, 5, 7], None),
                ([100, 200, 200, 300], [4, 5, 5, 6], ((200, 5), (300, 6))),
                ([0, 100, 0, 200], [0, 1, 0, 2], None)):        # somebody without a result is in nobody's way
            self.assertEqual(psych_sheets.contradiction(values, ranks), expected, (values, ranks))

    def test_holding_the_files_against_each_other(self) -> None:
        texts = [dump(file) for file in STORY_FILES]
        expected = [(file["id"], file["name"], file["city"], file["country"], file["start"], file["end"])
                    for file in STORY_FILES]

        def check(**changed) -> list:
            return psych_sheets.check_files(2, changed.get("events", INDEX["events"]), changed.get("index", dump(INDEX)),
                                            changed.get("texts", texts), changed.get("expected", expected),
                                            changed.get("totals", (8, 27, 22)))

        the_list = "competitions/index.json is not what the list of competitions should be: "
        a_file = "competitions/{}.json is not what a competition file should be: "
        self.assertEqual(check(), [])
        for totals in ((7, 27, 22), (8, 28, 22), (8, 27, 21)):
            self.assertEqual(check(totals=totals), [f"the competition files hold (8, 27, 22) competitions, entries and "
                                                    f"people; meta.json would say {totals}"])
        # The site has its events in another order, or lacks one that a file has.
        self.assertEqual(check(events=["333", "magic", "222"]), [
            the_list + "it has the events ['333', '222', 'magic'], the site has ['333', 'magic', '222']"])
        self.assertEqual(check(events=["333", "222"]), [
            the_list + "it has the events ['333', '222', 'magic'], the site has ['333', '222']",
            a_file.format("apple2012") + "its events ['333', 'magic'] are not events of the site in the site's order"])
        # A file that is no JSON, and one with its two sheets the other way round.
        broken = check(texts=texts[:2] + ["{"] + texts[3:])
        self.assertEqual(len(broken), 1)
        self.assertTrue(broken[0].startswith(a_file.format("Closer2012")), broken)
        midway = copy.deepcopy(MIDWAY)
        midway["events"].reverse()
        self.assertEqual(check(texts=[texts[0], dump(midway)] + texts[2:]), [
            a_file.format("Midway2012") + "its events ['222', '333'] are not events of the site in the site's order"])
        # The competitions table says something else about one of them.
        other = list(expected)
        other[5] = ("Zebra2012", "Zebra 2012", "Sometown", "Poland", 15360, 15361)
        self.assertEqual(check(expected=other), [
            a_file.format("Zebra2012") + "it says ('Zebra2012', 'Zebra 2012', 'Sometown', 'Ukraine', 15360, 15361), the "
            "competitions table ('Zebra2012', 'Zebra 2012', 'Sometown', 'Poland', 15360, 15361) (id, name, city, country, "
            "first day, last day)"])
        # A list with one competition less than there are files.
        shorter = dict(INDEX, **{key: INDEX[key][:7] for key in ("ids", "names", "cities", "country", "start", "end", "ev",
                                                                 "people")})
        self.assertEqual(check(index=dump(shorter)), [
            the_list + "it lists 7 competitions, and there are 8 files: not the same ones in the same order"])
        self.assertEqual(check(index="[]"), [the_list + "it is not a JSON object"])
        # A list that says something else about a competition than its file (the last one: the list stays in order).
        for key, value in (("names", "Another name"), ("cities", "Sometown "), ("start", 15361), ("end", 15363),
                           ("people", 2), ("ev", 3)):
            changed = copy.deepcopy(INDEX)
            changed[key][7] = value
            found = check(index=dump(changed))
            self.assertEqual(len(found), 1, (key, found))
            self.assertTrue(found[0].startswith(a_file.format("Aaa2012") + "the list of competitions says ('Aaa2012', "),
                            found)

    def test_what_the_self_test_says_about_the_list(self) -> None:
        index = psych_sheets.prepare_index(copy.deepcopy(INDEX), 2)
        files = {file["id"]: file for file in STORY_FILES}
        held_events = {file["id"]: {block["id"] for block in file["events"]} for file in STORY_FILES}

        def differences(held: dict, refused=()) -> list:
            return psych_sheets.differences([], {}, held, index, lambda comp_id: psych_sheets.prepare_competition(
                copy.deepcopy(files[comp_id]), 2), set(refused))

        self.assertEqual(differences(held_events), [])
        # A competition with result rows that the list does not have - unless it has no file on purpose.
        more = dict(held_events, Lost2012={"333"}, AlsoLost2012={"222"})
        self.assertEqual(differences(more), ["2 competition(s) with results are missing from the list of competitions, "
                                             "e.g. ['AlsoLost2012', 'Lost2012']"])
        self.assertEqual(differences(more, ["Lost2012", "AlsoLost2012"]), [])
        # One that the list has and the results do not.
        fewer = {comp_id: events for comp_id, events in held_events.items() if comp_id != "Zebra2012"}
        self.assertEqual(differences(fewer), ["the list of competitions has 1 competition(s) without any result row, "
                                              "e.g. ['Zebra2012']"])
        # Other events than the rows are in.
        self.assertEqual(differences(dict(held_events, Midway2012={"333"}, apple2012={"333", "222", "magic"})), [
            "the list of competitions names other events than the results table has rows for at 2 competition(s), "
            "e.g. ['Midway2012', 'apple2012']"])
        # A sheet that the file does not have at all, and one with other numbers.
        truth = {("Zebra2012", "222"): [[DAN, 0, 0, 0, 0, 1, "Japan"]],
                 ("Zebra2012", "333"): [[DAN, 0, 0, 0, 0, 2, "Japan"]]}
        self.assertEqual(psych_sheets.differences(list(truth), truth, held_events, index, lambda comp_id:
                                                  psych_sheets.prepare_competition(copy.deepcopy(files[comp_id]), 2), set()), [
            "the sheet of 222 at Zebra2012: brute force has [['2009DANE01', 0, 0, 0, 0, 1, 'Japan']], the file gives [] "
            "(person, single, its rank, average, its rank, place finished, country)",
            "the sheet of 333 at Zebra2012: brute force has [['2009DANE01', 0, 0, 0, 0, 2, 'Japan']], the file gives "
            "[['2009DANE01', 0, 0, 0, 0, 1, 'Japan']] (person, single, its rank, average, its rank, place finished, country)"])

    def test_the_slow_way_reads_nothing_but_lines(self) -> None:
        # The reference of the self-test, on the lines of the story in a column order of its own.
        order = ["person_country_id", "pos", "id", "event_id", "best", "person_id", "average", "round_type_id",
                 "competition_id", "unused", "format_id"]
        column = {name: position for position, name in enumerate(order)}
        lines = ["\t".join(str(dict(zip(RESULT_COLUMNS, row)).get(name, "-")) for name in order) + "\r\n"
                 for row in RESULTS[1:]]
        lines.insert(3, "a line that is too short\n")
        dates = {row[0]: (day_of(f"2012-01-{row[16]:02d}"), day_of(f"2012-01-{row[19]:02d}")) for row in COMPETITIONS[1:]}
        round_rank = {row[0]: row[3] for row in base.ROUND_TYPES[1:]}
        wanted = [("Rounds2012", "333"), ("Rounds2012", "222"), ("Aaa2012", "333")]
        for name, rows in (("as they are", lines), ("reversed", lines[::-1])):
            with self.subTest(lines=name):
                sheets, held_events = psych_sheets.brute_force_sheets(iter(rows), column, wanted, ["333", "222", "magic"],
                                                                      dates, round_rank)
                self.assertEqual(sheets, {
                    ("Rounds2012", "333"): [[ADA, 1350, 3, 1550, 3, 6, "Poland"], [BEN, 1250, 1, 1450, 1, 0, "Germany"],
                                            [CAT, 1380, 5, 0, 0, 9, "USA"], [DAN, 0, 0, 0, 0, 3, "Japan"],
                                            [ELI, 1320, 2, 1520, 2, 0, "Germany"], [FIN, 1350, 3, 1550, 3, 8, "Ukraine"]],
                    ("Rounds2012", "222"): [[ADA, 0, 0, 0, 0, 0, "Poland"], [BEN, 0, 0, 0, 0, 0, "Germany"],
                                            [CAT, 400, 1, 0, 0, 1, "USA"], [ELI, 0, 0, 0, 0, 2, "Germany"]],
                    ("Aaa2012", "333"): [[ADA, 1340, 3, 1540, 3, 1, "Poland"]]})
                # Every competition and the events of the site it has rows in: not 555, and so not OnlyFive2012.
                self.assertEqual(held_events, {file["id"]: {block["id"] for block in file["events"]} for file in STORY_FILES})
        # A competition without usable dates is left out: its rows are nobody's "before" and on no sheet.
        del dates["Midway2012"]
        sheets, held_events = psych_sheets.brute_force_sheets(iter(lines), column, [("Closer2012", "333")],
                                                              ["333", "222", "magic"], dates, round_rank)
        self.assertEqual(sheets[("Closer2012", "333")][0], [ADA, 1400, 2, 1600, 2, 3, "Poland"])
        self.assertNotIn("Midway2012", held_events)

    def test_the_rows_are_kept_as_columns_of_numbers(self) -> None:
        # Seven million rows of the real export: as lists of Python objects they would not fit into
        # the memory of the machine that builds the site every day.
        rows = psych_sheets.ResultRows({"Here2012": 0}, {ADA})
        rows.add("Here2012", "333", ADA, "Poland", "f", "3", "7", "Ada Adam")
        rows.add("Here2012", "333", BEN, "Germany", "f", "NULL", "8", "Benjamin Behr")
        rows.add("Nowhere2012", "333", BEN, "Germany", "f", "1", "9", "Benjamin Behr")
        rows.add("Nowhere2012", "555", BEN, "Germany", "f", "1", "10", "Benjamin Behr")
        self.assertEqual(len(rows), 2)
        for name in ("event", "person", "country", "round", "place", "result", "run_competition", "run_from"):
            self.assertIsInstance(getattr(rows, name), array.array, name)
        self.assertEqual((list(rows.place), list(rows.result)), ([3, 0], [7, 8]))
        self.assertEqual(rows.undated, {("Nowhere2012", "333"): 1, ("Nowhere2012", "555"): 1})
        # Ben is not in the persons table: the name of his newest row is kept for him - of a row that counts.
        self.assertEqual(rows.result_names, {BEN: (8, "Benjamin Behr")})
        sheets = psych_sheets.Sheets(rows, ["333"], ["Here2012"], [15340], [15341], {"f": 99}, {ADA: 0})
        for name in ("person_from", "person", "country", "block_from", "block_event", "block_start", "entry_from", "who",
                     "rival", "place", "single", "single_rank", "average", "average_rank"):
            self.assertIsInstance(getattr(sheets, name), array.array, name)
        self.assertEqual((sheets.count, sheets.blocks, sheets.entries, sheets.people), (1, 1, 2, 2))
        self.assertEqual((sheets.ids(), sheets.people_ids(), sheets.people_countries()),
                         (["Here2012"], {ADA, BEN}, {"Poland": 1, "Germany": 1}))
        self.assertEqual(sheets.undated, {"Nowhere2012": 1})

    def test_the_self_test_knows_a_competition_that_began_on_the_last_day_of_another(self) -> None:
        # Twelve competitions of one day each, one after the other, then Long2012, which lasts two days,
        # and Late2012 on the second of them. Long2012 is still running on the day Late2012 begins - its
        # results do not count there -, so the sheet of Late2012 is one "that began while another was
        # still running", and the only one: the fourth draw, whose turn that is, takes it whatever the
        # seed. No earlier draw can have taken it: it is none of the twelve largest sheets, none of the
        # first twelve competitions and no competition of several days.
        ids = [f"Day{number:02d}Year2012" for number in range(12)] + ["Long2012", "Late2012"]
        first = day_of("2012-01-01")
        start = [first + number for number in range(12)] + [first + 20, first + 21]
        end = start[:12] + [first + 21, first + 21]
        rows = psych_sheets.ResultRows({comp_id: number for number, comp_id in enumerate(ids)}, {ADA, BEN})
        for number, comp_id in enumerate(ids):
            rows.add(comp_id, "333", ADA, "Poland", "f", "1", str(2 * number), "Ada Adam")
            if comp_id != "Late2012":
                rows.add(comp_id, "333", BEN, "Germany", "f", "2", str(2 * number + 1), "Ben Behr")

        def fourth_draws() -> list:
            sheets = psych_sheets.Sheets(rows, ["333"], ids, start, end, {"f": 99}, {})
            self.assertEqual((sheets.ids(), sheets.blocks, sheets.entries), (ids, 14, 27))
            return [sheets.samples(random.Random(seed), 4, set(), set())[3] for seed in range(10)]

        self.assertEqual(fourth_draws(), [("Late2012", "333")] * 10)
        # A day later Late2012 begins after everything else is over: no sheet is of that kind any
        # more, and the turn takes any sheet - another one from seed to seed.
        start[13] = end[13] = first + 22
        self.assertGreater(len(set(fourth_draws())), 3)


def made_up_export(seed: int) -> dict:
    """The tables of an export that nobody worked out by hand: 40 competitions on days that overlap, 16 people,
    one, two or three rounds of 333, 222 and magic with every kind of row - on a grid of values, so that
    bests are shared all the time."""
    rng = random.Random(seed)
    countries = ["Germany", "Poland", "USA", "Ukraine"]
    people = [f"2010PERS{number + 1:02d}" for number in range(16)]
    tables = story_tables()
    tables["persons"] = [PERSONS[0]] + [[f"Person {number}", "f", person_id, 1, countries[number % 4]]
                                        for number, person_id in enumerate(people)]
    tables["competitions"] = [base.COMPETITION_COLUMNS]
    tables["results"] = [RESULT_COLUMNS]
    result_ids = list(range(1000, 6000))
    rng.shuffle(result_ids)
    for number in range(40):
        first = datetime.date(2012, 1, 1) + datetime.timedelta(days=rng.randrange(24))
        last = first + datetime.timedelta(days=rng.choice((0, 0, 1, 1, 2, 6)))
        comp_id = f"MadeUp{number:02d}Year2012"
        tables["competitions"].append(held(comp_id, f"Made Up {number}", "Sometown", rng.choice(countries),
                                           first.isoformat(), last.isoformat()))
        for event_id, with_average, chance in (("333", True, 0.9), ("222", False, 0.5), ("magic", False, 0.4)):
            if rng.random() >= chance:
                continue
            for person in rng.sample(range(16), rng.randrange(1, 10)):
                for round_type in rng.choice((["f"], ["f"], ["1", "f"], ["d", "2", "f"], ["1", "b"], ["b"], ["f", "f"])):
                    best = -1 if rng.random() < 0.3 else 900 + 10 * rng.randrange(40)
                    average = 0
                    if with_average:
                        average = -1 if best < 0 or rng.random() < 0.2 else best + 100 + 10 * rng.randrange(20)
                    tables["results"].append([
                        result_ids.pop(), rng.choice((0, 1, 2, 3, 4, 5, 6, 7, "NULL")), best, average, comp_id, round_type,
                        event_id, f"Person {person}", people[person], "a" if with_average else "2", "NULL", "NULL",
                        countries[person % 4]])
    rows = tables["results"][1:]
    rng.shuffle(rows)
    tables["results"][1:] = rows
    return tables


class ManyCompetitions(PsychCase):
    """Made-up exports with a few hundred sheets, held against plain_sheet()."""

    def test_every_sheet_against_the_plain_computation(self) -> None:
        for seed in (1, 2, 3):
            with self.subTest(seed=seed):
                tables = made_up_export(seed)
                out = os.path.join(self.tmp, f"data{seed}")
                code, output = self.build(self.export(tables, f"made-up-{seed}.zip"), "--selftest", 300, "--seed", seed,
                                          out=out)
                self.assertEqual(code, 0, output)
                self.assertNotIn("CHECK FAILED", output)
                index = read_json(out, "competitions", "index.json")
                sheets = entries = 0
                for comp_id in index["ids"]:
                    file = read_json(out, "competitions", comp_id + ".json")
                    for block in file["events"]:
                        self.assertEqual(sheet_in(file, block["id"]), plain_sheet(tables, comp_id, block["id"]),
                                         (seed, comp_id, block["id"]))
                        sheets += 1
                        entries += len(block["p"])
                # A file for every competition with a row in an event of the site, and for no other.
                self.assertEqual(sorted(index["ids"]),
                                 sorted({row[4] for row in tables["results"][1:] if row[6] in index["events"]}))
                self.assertGreater(sheets, 50)
                self.assertGreater(entries, 300)
                self.assertEqual(base.meta_of(out)["competitions"]["entries"], entries)
                # A third of 300 samples are more sheets than there are: the self-test worked out every one of them.
                self.assertLessEqual(sheets, 100)
                self.assertIn(f"  self-test psych sheets {sheets}, and the events of every competition (0 problem(s) "
                              "in total)\n", output)

    def test_the_self_test_draws_every_kind_of_sheet(self) -> None:
        tables = made_up_export(1)
        with zipfile.ZipFile(self.export(tables)) as zf:
            export, _log = base.log_of(build_data.Export, zf, True)
            events = sorted(export.rows, key=lambda event_id: export.events[event_id]["rank"])
            sheets, _log = base.log_of(build_data.competition_sheets, export, events)
        self.assertEqual(events, ["333", "222", "magic"])
        header = tables["competitions"][0]
        days = {row[0]: tuple(day_of("-".join(f"{row[header.index(part)]:02d}" for part in parts))
                              for parts in (("year", "month", "day"), ("end_year", "end_month", "end_day")))
                for row in tables["competitions"][1:]}
        on_sheet = {}       # (competition, event) -> the people on that sheet
        for row in tables["results"][1:]:
            on_sheet.setdefault((row[4], row[6]), set()).add(row[8])
        sizes = sorted((len(people) for people in on_sheet.values()), reverse=True)
        ids = sheets.ids()

        def overlaps(comp_id: str, event_id: str) -> bool:
            return any(event == event_id and days[other][0] < days[comp_id][0] <= days[other][1]
                       for other, event in on_sheet)

        kinds = [
            lambda comp_id, event_id: len(on_sheet[(comp_id, event_id)]) >= sizes[11],      # one of the largest
            lambda comp_id, event_id: comp_id in ids[:12],                                  # one of the first
            lambda comp_id, event_id: days[comp_id][1] > days[comp_id][0],                  # several days
            overlaps,                                                                       # another one still running
            lambda comp_id, event_id: event_id == "magic",                                  # a retired event
            lambda comp_id, event_id: event_id in ("222", "magic"),                         # no averages
            lambda comp_id, event_id: comp_id in ids[-12:],                                 # one of the newest
            lambda comp_id, event_id: len(on_sheet[(comp_id, event_id)]) <= 2,              # a very small one
            lambda comp_id, event_id: True,                                                 # any
        ]
        for seed in range(5):
            picked = sheets.samples(random.Random(seed), 18, {"magic"}, {"222", "magic"})
            self.assertEqual(len(set(picked)), 18)
            for number, (comp_id, event_id) in enumerate(picked):
                self.assertIn((comp_id, event_id), on_sheet)
                self.assertTrue(kinds[number % 9](comp_id, event_id), (seed, number, comp_id, event_id))
            self.assertEqual(sheets.samples(random.Random(seed), 18, {"magic"}, {"222", "magic"}), picked)
        # Asked for more than there are, it gives every sheet once; asked for none, none.
        everything = sheets.samples(random.Random(0), 10 ** 6, {"magic"}, {"222", "magic"})
        self.assertEqual((len(everything), set(everything)), (len(on_sheet), set(on_sheet)))
        self.assertEqual(sheets.samples(random.Random(0), 0, set(), set()), [])
        # Without retired events or events without averages, those turns draw any sheet.
        self.assertEqual(len(set(sheets.samples(random.Random(0), 18, set(), set()))), 18)

    def test_the_build_tells_the_self_test_about_the_events(self) -> None:
        # Which events are retired and which have no averages is for the build to say. The sheets of
        # its self-test, in the order in which they were drawn, are the ones samples() gives when it
        # hears that magic is retired and that neither 222 nor magic has averages ...
        export_path = self.export(made_up_export(1))
        with zipfile.ZipFile(export_path) as zf:
            export, _log = base.log_of(build_data.Export, zf, True)
            events = sorted(export.rows, key=lambda event_id: export.events[event_id]["rank"])
            sheets, _log = base.log_of(build_data.competition_sheets, export, events)
        fixtures = os.path.join(self.tmp, "fixtures.json")
        told_apart = {"retired": 0, "without averages": 0}
        for seed in (1, 2, 3):
            code, output = self.build(export_path, "--selftest", 54, "--seed", seed, "--fixtures", fixtures)
            self.assertEqual(code, 0, output)
            drawn = [(sample["competition"], sample["event"]) for sample in read_json(fixtures)["sheets"]]
            self.assertEqual(len(drawn), 18)
            self.assertEqual(drawn, sheets.samples(random.Random(f"{seed} sheets"), 18, {"magic"}, {"222", "magic"}), seed)
            self.assertEqual((drawn[4][1], drawn[13][1]), ("magic", "magic"), seed)
            self.assertTrue({drawn[5][1], drawn[14][1]} <= {"222", "magic"}, seed)
            told_apart["retired"] += drawn != sheets.samples(random.Random(f"{seed} sheets"), 18, set(), {"222", "magic"})
            told_apart["without averages"] += drawn != sheets.samples(random.Random(f"{seed} sheets"), 18, {"magic"}, set())
        # ... and not the ones it would draw without knowing the one or the other.
        self.assertGreater(min(told_apart.values()), 0, told_apart)


class OwnFolder(PsychCase):
    """scripts/build_data.py finds scripts/psych_sheets.py wherever it is started from."""

    def test_the_script_in_isolated_mode(self) -> None:
        # python -I leaves the folder of the script off the path, and the environment out of it: -B
        # keeps this test from leaving compiled files next to the script.
        export = self.export()
        done = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", SCRIPT, "--zip", export, "--out", self.out,
                               "--cache", os.path.join(self.tmp, "cache"), "--top", str(TOP), "--skip-verify",
                               "--selftest", "40", "--seed", "11"],
                              capture_output=True, text=True, encoding="utf-8", cwd=self.tmp)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(done.stderr, "")
        self.assertIn("self-test psych sheets 11, and the events of every competition (0 problem(s) in total)", done.stdout)
        self.assertEqual(self.competition_files(), story_folder())

    def test_these_tests_in_isolated_mode(self) -> None:
        done = subprocess.run([sys.executable, "-I", "-B", os.path.abspath(__file__),
                               "Pieces.test_which_ids_can_be_the_name_of_a_file"],
                              capture_output=True, text=True, encoding="utf-8", cwd=self.tmp)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("Ran 1 test", done.stderr)


def run_named(names: list) -> tuple:
    """Run the tests of these names (Class.test_method), in the process that was started for them.

    Returns (how many were run, how many were skipped, whether all others passed, the report).
    """
    stream = io.StringIO()
    suite = unittest.defaultTestLoader.loadTestsFromNames(names, sys.modules[__name__])
    result = unittest.TextTestRunner(stream=stream).run(suite)
    return result.testsRun, len(result.skipped), result.wasSuccessful(), stream.getvalue()


def main() -> None:
    """Without arguments: all tests, spread over several processes, as tests/test_build.py does it.

    With any argument (the name of a class or a test, -v, -k PATTERN ...) this is the usual command
    line of unittest, in one process.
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
