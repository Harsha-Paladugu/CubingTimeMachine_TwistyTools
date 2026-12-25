#!/usr/bin/env python3
"""Build the static data files for the Cubing Time Machine site.

Reads the official WCA results export (the TSV flavour published at
https://www.worldcubeassociation.org/export/results) and writes compact JSON
files into ./data. With those files a browser can reconstruct the top-N
ranking (single and average) of every WCA event as of ANY date - for the
world, for every continent and for every country - plus the record holders
of every region on that date, and it can tell which place any result at all
would have taken on that date. A further set of files says for every
competition who took part and what they had achieved before it began: the
psych sheet of the time.

Only the Python standard library is used (Python 3.9+).

Usage
-----
    python scripts/build_data.py                  # download the latest export, build ./data
    python scripts/build_data.py --zip FILE.zip   # use an export zip you already have
    python scripts/build_data.py --deep 0 --no-everyone --no-competitions --no-persons
                                                  # the standard files and the records only: a tenth of the size
    python scripts/build_data.py --selftest 120   # additionally brute-force check 120 random samples
    python scripts/build_data.py --fixtures F.json --selftest 120
                                                  # ...and save those checks for tests/check_engine.mjs

Date semantics
--------------
The export does not say on which day of a competition a result was achieved,
so a result counts from the LAST day of its competition. "Ranking as of day D"
therefore means: every competition that had finished by the end of day D.

Regions
-------
A result belongs to the country its owner represented when it was set
(results.person_country_id) and to that country's continent. The ranking of a
region lists everybody with their best result set while representing that
region - the definition the WCA uses for its own regional rankings and
records. Somebody who changed country can therefore appear in two national
rankings.

Places
------
The place somebody finished a round in is results.pos - except in dual rounds.
Since April 2026 the first two rounds of an event may be ranked together, by
the better of everybody's two results, which the export does not mark and its
places do not show. scripts/dual_rounds.py recognises such rounds and gives
their rows the place of the two together: the competition files, everybody's
rounds and the rows of the statistics all take their places from there.

Why the output is small (and still exact)
-----------------------------------------
A person's ranking position with a given personal best can only get worse as
time passes (other people only ever improve). So if somebody is inside the
top N on day D, the personal best they hold on day D was already inside the
top N on the day it was set. It is therefore enough to keep every result that
  (a) improved its owner's personal best, and
  (b) ranked inside the top N at the end of the day it was set.
Everything else can never appear in any historical top N and is dropped. For
any day D the site then takes, per person, the latest kept result up to D and
ranks those: the people who truly are in the top N get exactly their true
values, and everybody else provably ranks outside of it. The same argument
holds inside every region, so each region gets its own small file.

Longer lists, and the place of any result
-----------------------------------------
The argument holds for every list size, and the files come in two of them.
The standard files are built for the top N (--top, 100 unless given): they
are small and all that a list of up to N places needs. The deeper files are
built the same way for the top M (--deep, 1000 unless given) and serve every
list size up to M. A deeper file repeats the rows of the standard file of its
region rather than adding to them, so that one file is enough for a list; a
region gets one only if its top M has rows that its top N does not have (a
country with sixty competitors has no use for one). --deep 0 builds without
them.

What no list of the best can tell is where a result would have stood that is
not on it. That takes everybody's personal best of the day, and the everyone
files hold exactly that: per event and kind every improvement of everybody's
best, as bare numbers - days and values, grouped by country, no names and no
competitions (encode_everyone has the layout). The place of a result on a day
is one more than the number of people whose best had beaten it by then, and
the days on which one more person beat it say until when it would have been
the record, in the top 10, in the top 100. --no-everyone builds without these
files.

Psych sheets of the past
------------------------
A psych sheet lists the people of a competition by what they had achieved
before it. The competition files hold one for every event of every
competition there has been: who took part, the best single and the best
average each of them had on the day before the competition began, the world
ranks of those two at that moment, and the place the person then finished in.
The export has no registration lists, so "who took part" is read from the
results. scripts/psych_sheets.py makes these files and says exactly what
counts; --no-competitions builds without them.

Output
------
    data/meta.json                      events, regions, countries, dates, and which of the files
                                        below there are
    data/manifest.json                  the list of files of this build (and, until they are gone, of
                                        the files of earlier builds that it no longer has)
    data/<event>/world.json             the world top N through time
    data/<event>/<continent>.json       e.g. europe.json, north-america.json
    data/<event>/<ISO2>.json            e.g. US.json, PL.json
    data/<event>/<region>.deep.json     the top M of a region, where that is more than its top N:
                                        e.g. world.deep.json, PL.deep.json (the layout is the same)
    data/<event>/records.json           every result that set or tied a national record
                                        (continental and world records are a subset)
    data/<event>/everyone.single.json   every improvement of everybody's personal best, without names
    data/<event>/everyone.average.json  the same for averages, for the events that have them
    data/competitions/index.json        the competitions that have a file: name, city, country, days,
                                        events held, number of people
    data/competitions/<id>.json         one competition: who took part in which event, with the bests
                                        and world ranks they had before it began
    data/persons/...                    the competitor profiles (scripts/person_profiles.py describes
                                        them) and what everybody did at their competitions, round by
                                        round with every solve (scripts/person_history.py)
    data/stats/...                      the rows of the results table, column by column, for the
                                        statistics that are worked out in the browser for any day
                                        (scripts/stat_columns.py describes them)

Use an output directory that is reserved for this data. Every file is written
under a temporary name first and all of them are swapped in at the very end
(meta.json and manifest.json last), so a run that fails leaves the previous
data as it was - also when it fails during that swap: the files already
replaced are put back. A file that cannot be written or replaced (in use for
too long, write-protected, something else in its place) ends the run with one
line that names it and says so. Files of an earlier run that are no longer
needed are removed, as are temporary files of a run that was killed; nothing
else in the directory is touched.

The log ends with how much each kind of file takes. A GitHub Pages site may
be 1 GB at most, so from 900 MB on the log warns that the data is getting
close: --deep with a smaller number, --deep 0, --no-everyone, --no-stats,
--no-competitions and --no-persons make it smaller.

Checks
------
The script double-checks itself and writes nothing when a check fails:
  * the rankings for the export date must equal the WCA's own ranks_single /
    ranks_average tables (world, continent and country ranks): the top N as
    the standard files give it, the top M as the deeper files give it and,
    from the everyone files, the best and the ranks of every single person
    in those tables; a missing table counts as a failure unless
    --skip-verify is given, and so does a regional comparison that finds
    nobody to compare;
  * every everyone file is read back from its text, the way the page reads
    it: it must be well-formed, and every row of every standard and deeper
    file must be one of its entries - the same person, country, day and
    value;
  * no successful result may be lost because its competition is missing from
    the competitions table or has no usable date (an end before the start
    counts as unusable);
  * nothing is made up for a row that another table lacks: the event and the
    round type of every successful result, its country (with a usable ISO
    code and a continent) and everybody a ranking lists, in a standard or
    in a deeper file, must be in the events, round_types, countries,
    continents and persons tables;
  * every kept average, of a standard or a deeper file, must come with its
    complete list of solves;
  * every competition file and the index of them are read back from their
    text, the way the page reads them: they must be well-formed, agree with
    each other and say about each competition what the competitions table
    says;
  * the competition files must not have a hole either, or a guess in its
    place: a result row whose competition has no usable row in the
    competitions table, a competition whose id cannot be the name of a file
    on every system, a round type, a person or a country that its table
    lacks;
  * --selftest compares random historical dates and regions against a
    brute-force pass over all results: rankings of the standard size, the
    record holders, rankings of larger sizes up to M and, answered from the
    text of the everyone files, the places of results and the days on which
    they were beaten; psych sheets are put together a second time from the
    lines of the results table and compared with the text of the competition
    files (the seed changes every day and is printed, so a failure can be
    repeated with --seed).
--allow-mismatch writes the data in spite of a failed check (the exit code
stays 1). Two things have no such override: a build without any event or
ranking row is never written, and a build with over 10 % fewer events,
ranking rows, files, entries in the everyone files, competition files or
entries on their sheets than the previous one (--previous-meta, by default
the meta.json already in the output directory) needs --allow-shrink. Only
numbers that mean the same are compared, see shrunk_against: a build with
other options than the previous one is not taken for one that shrank.
"""

from __future__ import annotations

import argparse
import array
import bisect
import collections
import datetime as dt
import http.client
import io
import json
import os
import random
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile

# The competition files have a module of their own, next to this script. Python looks there by
# itself unless it runs in isolated mode (python -I), which leaves the folder of the script out.
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import psych_sheets     # noqa: E402 (it can only be found after the lines above)
import person_profiles  # noqa: E402
import person_history   # noqa: E402
import stat_columns     # noqa: E402
import dual_rounds      # noqa: E402

API_URL = "https://www.worldcubeassociation.org/api/v0/export/public"
USER_AGENT = "cubing-time-machine-data-builder/2.0"
SUPPORTED_MAJOR = "2"          # export_format_version major this script understands
SCHEMA_VERSION = 2             # version of the JSON files this script writes
RETIRED_RANK = 900             # events.rank >= this means "no longer an official event"
PENDING_WINDOW = 30            # days before the export in which a finished competition may still lack its results
MAX_SHRINK_PERCENT = 10        # a build that much smaller than the previous one needs --allow-shrink
MAX_LATE_COMPETITIONS = 200    # as many competitions may be newer than the ranks tables (see late_competitions)
MAX_ATTEMPT_NUMBER = 100       # result_attempts.attempt_number beyond this is not believed
SIZE_WARNING_BYTES = 900 * 10 ** 6     # a GitHub Pages site may be 1 GB at most; from here on the log says so
CROSSING_DAYS_SAVED = 1200     # how many crossing days a --fixtures file lists per sample (enough for a top 1,000)
EPOCH_ORDINAL = dt.date(1970, 1, 1).toordinal()
WORLD = "world"
KINDS = ("single", "average")

# The names this script uses in its cache folder. Nothing else is ever pruned from it.
CACHED_EXPORT = re.compile(r"WCA_export_(\d{14}|latest)\.tsv\.zip(\.part)?", re.ASCII)
# The files this script writes into the output folder: meta.json, manifest.json, <event>/<region>.json,
# <event>/<region>.deep.json, <event>/records.json, <event>/everyone.<kind>.json, competitions/index.json,
# competitions/<competition id>.json and the files of the competitors in persons/ (see
# scripts/person_profiles.py and scripts/person_history.py; all of them for a moment also as
# <name>.tmp and <name>.old.tmp). Nothing
# else is ever written there, and nothing else is ever deleted there (except <event>.json, the layout
# of the first version of this script). The folder "competitions" (psych_sheets.FOLDER) is not the
# folder of an event, and neither is "persons": main() refuses an export that has an event of such a name.
GENERATED_FILE = re.compile(r"(meta|manifest)\.json"
                            r"|(?!competitions/)[0-9a-z]+/([A-Z]{2}|[a-z0-9]+(-[a-z0-9]+)*)(\.deep)?\.json"
                            r"|(?!competitions/)[0-9a-z]+/everyone\.(single|average)\.json"
                            r"|competitions/[0-9A-Za-z]+\.json"
                            r"|persons/([0-9]{4}[A-Z]{2}(\.history)?|find-[0-9a-z_]{2}|ids)\.json"
                            r"|persons/[0-9]{4}[A-Z]{2}\.solves\.bin"
                            r"|(?!competitions/)[0-9a-z]+/(owners|fast)\.(single|average)\.json"
                            r"|stats/(index\.json|[0-9a-z]+(\.[a-z]+)?\.bin)")
LEGACY_FILE = re.compile(r"[0-9a-z]+\.json")
# Waits between the attempts to replace or remove a file that is in use (see patiently).
REPLACE_WAITS = (0.05, 0.1, 0.2, 0.4, 0.8, 1.6)

T_START = time.time()


def log(message: str = "") -> None:
    print(f"[{time.time() - T_START:6.1f}s] {message}" if message else "", flush=True)


def day_number(year: int, month: int, day: int) -> int:
    """Days since 1970-01-01 (the unit used for every date in the output)."""
    return dt.date(year, month, day).toordinal() - EPOCH_ORDINAL


def iso_day(day: int) -> str:
    return dt.date.fromordinal(day + EPOCH_ORDINAL).isoformat()


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def to_int(text: str) -> int:
    """An integer column that may hold NULL or be empty."""
    try:
        return int(text)
    except ValueError:
        return 0


TSV_ESCAPES = {"t": "\t", "n": "\n", "r": "\r", "0": "\0", "b": "\b", "Z": "\x1a", "\\": "\\"}


def unescape_tsv(text: str) -> str:
    """Decode the backslash escapes of the TSV export: a tab inside a field is written as \\t,
    a line break as \\n and a backslash as two backslashes.

    The text is read ONCE from left to right, so backslash-backslash-t comes out as a backslash
    followed by the letter t and not as a tab. A sequence that is no known escape is kept as it is.
    """
    if "\\" not in text:
        return text
    return re.sub(r"\\(.)", lambda match: TSV_ESCAPES.get(match.group(1), match.group(0)), text)


# --------------------------------------------------------------------------
# Getting the export
# --------------------------------------------------------------------------

def open_url(url: str, timeout: int, accept: str | None = None, attempts: int = 4):
    """urlopen with a few retries (the export is fetched unattended, once a day)."""
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout)
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code < 500 and error.code != 429:
                break                                   # a client error will not go away by retrying
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as error:
            last_error = error
        if attempt < attempts:
            wait = 5 * attempt
            log(f"  request failed ({last_error}); trying again in {wait}s")
            time.sleep(wait)
    raise SystemExit(f"Could not fetch {url}: {last_error}")


def fetch_export_info() -> dict:
    with open_url(API_URL, 60, "application/json") as response:
        info = json.load(response)
    if not isinstance(info, dict) or not info.get("tsv_url"):
        raise SystemExit(f"Unexpected answer from {API_URL}: no 'tsv_url' in {str(info)[:200]}")
    return info


def megabytes(size) -> str:
    """A number of bytes as the log shows it ("390 MB"); "size unknown" for anything that is no usable number.

    The figure comes from the WCA's answer and is only shown to whoever reads the log, so whatever
    stands there - nothing, a text, a list - must not stop the build.
    """
    try:
        size = float(size)
    except (TypeError, ValueError, OverflowError):
        return "size unknown"
    if not 0 <= size < float("inf"):        # also catches "nan", which compares as false with everything
        return "size unknown"
    return f"{size / 1e6:.0f} MB"


def download_export(cache_dir: str) -> str:
    """Download the newest TSV export into cache_dir (re-using a cached copy) and return its path."""
    info = fetch_export_info()
    url = info["tsv_url"]
    # A dated export is cached under its time stamp. Without a complete one the file is called
    # "latest" and fetched again on every run, because nothing says whether a cached copy is current.
    stamp = re.sub(r"[^0-9]", "", str(info.get("export_date", "")))[:14]
    if len(stamp) != 14:
        stamp = "latest"
    os.makedirs(cache_dir, exist_ok=True)
    target = os.path.join(cache_dir, f"WCA_export_{stamp}.tsv.zip")

    if stamp != "latest" and os.path.exists(target) and zipfile.is_zipfile(target):
        log(f"Using cached export {target}")
        return target

    log(f"Downloading export of {info.get('export_date')} "
        f"(format {info.get('export_version')}, {megabytes(info.get('tsv_filesize_bytes'))})")
    partial = target + ".part"
    last_error = "unknown error"
    for attempt in range(1, 4):
        done = 0
        next_report = 0
        try:
            with open_url(url, 120) as response, open(partial, "wb") as out:
                total = int(response.headers.get("Content-Length") or 0)
                while True:
                    chunk = response.read(1 << 20)
                    if not chunk:
                        break
                    out.write(chunk)
                    done += len(chunk)
                    if done >= next_report:
                        next_report = done + 50 * (1 << 20)
                        log(f"  {done / 1e6:7.0f} MB" + (f" of {total / 1e6:.0f} MB" if total else ""))
            if total and done != total:
                raise OSError(f"got {done} of {total} bytes")
            if not zipfile.is_zipfile(partial):
                raise OSError("the downloaded file is not a zip archive")
            break
        except (OSError, urllib.error.URLError, http.client.HTTPException) as error:
            last_error = str(error)
            log(f"  download failed ({last_error})" + ("; trying again" if attempt < 3 else ""))
            if attempt < 3:                             # after the last attempt a wait would only delay the error
                time.sleep(5 * attempt)
    else:
        try:
            os.remove(partial)
        except OSError:
            pass
        raise SystemExit(f"Could not download the export: {last_error}")
    os.replace(partial, target)

    # Keep only the newest export in the cache. Only files named the way this function names them
    # are removed: the folder may hold other things, also other exports somebody put there.
    for name in os.listdir(cache_dir):
        path = os.path.join(cache_dir, name)
        if path != target and CACHED_EXPORT.fullmatch(name) and os.path.isfile(path):
            try:
                os.remove(path)
            except OSError:
                pass
    return target


# --------------------------------------------------------------------------
# Reading the export
# --------------------------------------------------------------------------

def find_member(zf: zipfile.ZipFile, table: str) -> str | None:
    wanted = f"wca_export_{table}.tsv"
    for info in zf.infolist():
        if info.filename.lower().rsplit("/", 1)[-1] == wanted:
            return info.filename
    return None


def open_table(zf: zipfile.ZipFile, table: str):
    """Return (text stream, {column name: index}) for one table of the export."""
    member = find_member(zf, table)
    if member is None:
        raise SystemExit(f"The export has no '{table}' table (WCA_export_{table}.tsv)")
    # newline="\n": never split a row on a stray carriage return inside a field.
    text = io.TextIOWrapper(zf.open(member), encoding="utf-8", newline="\n")
    header = text.readline().rstrip("\r\n").split("\t")
    return text, {name: index for index, name in enumerate(header)}


def columns(index: dict, table: str, *names: str) -> list[int]:
    missing = [name for name in names if name not in index]
    if missing:
        raise SystemExit(f"Table '{table}' is missing column(s) {missing}; found {sorted(index)}. "
                         "The export format may have changed.")
    return [index[name] for name in names]


def read_small_table(zf: zipfile.ZipFile, table: str, *names: str) -> list[list[str]]:
    text, index = open_table(zf, table)
    cols = columns(index, table, *names)
    with text:
        rows = []
        for line in text:
            fields = line.rstrip("\r\n").split("\t")
            if len(fields) <= max(cols):
                continue                                # blank or truncated line
            rows.append([fields[c] for c in cols])
        return rows


def read_metadata(zf: zipfile.ZipFile) -> dict:
    for info in zf.infolist():
        if info.filename.lower().rsplit("/", 1)[-1] == "metadata.json":
            return json.loads(zf.read(info).decode("utf-8"))
    return {}


def parse_export_date(raw: str) -> dt.datetime | None:
    raw = (raw or "").strip()
    for candidate in (raw, raw.replace(" UTC", "+00:00").replace(" ", "T", 1), raw.replace("Z", "+00:00")):
        try:
            parsed = dt.datetime.fromisoformat(candidate)
        except ValueError:
            continue
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc)
    return None


class EventRows:
    """Column-wise storage of every successful result of one event."""

    __slots__ = ("person", "best", "avg", "rid", "comp", "eday", "rr", "ctry", "rs", "ra", "solves")

    def __init__(self) -> None:
        self.person = array.array("i")   # index into person_ids
        self.best = array.array("q")     # best single of the round (<= 0: none)
        self.avg = array.array("q")      # average of the round (<= 0: none)
        self.rid = array.array("q")      # results.id
        self.comp = array.array("i")     # index into the competition lists
        self.eday = array.array("i")     # last day of that competition
        self.rr = array.array("h")       # round_types.rank (chronological order of rounds)
        self.ctry = array.array("h")     # index into country_ids (country represented in this result)
        self.rs = array.array("h")       # index into markers: regional_single_record
        self.ra = array.array("h")       # index into markers: regional_average_record
        self.solves = array.array("b")   # solves the format of the round asks for (0: unknown)

    def __len__(self) -> int:
        return len(self.person)


class Export:
    """Everything the builder needs from the export, loaded into memory."""

    def __init__(self, zf: zipfile.ZipFile, with_competitions: bool = False, with_history: bool = False,
                 with_stats: bool = False) -> None:
        """`with_competitions` also sets aside what only the competition files need: where every
        competition took place and every row of the results table, successful or not. `with_history`
        sets every row aside once more, with its results: what somebody did round by round. It keeps
        results.id of every row too: the solves of a round are found by it. `with_stats` does both for
        the files of the statistics.
        """
        self.with_history = with_history
        self.with_stats = with_stats
        self.result_ids = None      # results.id of the rows of round_rows, once the psych sheets are made
        self.zf = zf
        self.metadata = read_metadata(zf)
        version = str(self.metadata.get("export_format_version", "")).lstrip("vV")
        if version and version.split(".")[0] != SUPPORTED_MAJOR:
            raise SystemExit(f"Export format version {version} is not supported by this script "
                             f"(it understands {SUPPORTED_MAJOR}.x). Please update scripts/build_data.py.")
        if not version:
            log("WARNING: the export has no metadata.json; assuming format 2.x")

        self.problems = []          # what the loaders found wrong; main() treats each entry as a failed check
        self._load_reference_tables()
        self._load_competitions(with_competitions)
        self._load_persons()
        # Who took part where (see scripts/psych_sheets.py); None in a build without competition
        # files. competition_sheets() turns the rows into sheets and lets go of them.
        self.taking_part = psych_sheets.ResultRows(self.comp_index, self.current_name) if with_competitions else None
        # Every round of everybody (see scripts/person_history.py); None in a build without those files.
        # The competition files need them too: where somebody finished in dual rounds takes the results.
        self.round_rows = (person_history.Rounds(self.comp_index)
                           if with_history or with_stats or with_competitions else None)
        self._load_results()
        # Dual rounds are ranked together (scripts/dual_rounds.py): from here on a row of theirs has the
        # place of the two rounds, in the competition files, in the rounds of everybody and in the statistics.
        self.dual = dual_rounds.Dual()
        if self.round_rows is not None:
            self.dual = self.round_rows.dual = dual_rounds.find(self.round_rows, self.round_types, self.comp_start)
            # Both lists were given every row of the table, so a row has the same number in each.
            if self.taking_part is not None and len(self.taking_part) != len(self.round_rows):
                raise SystemExit("The two lists of the rows of the results table differ in length: the places of "
                                 "dual rounds cannot be given to their rows. Nothing was written.")
            dual_rounds.rank_together(self.dual, self.round_rows, self.taking_part)
            if self.dual:
                log(f"dual rounds: {self.dual.pairs:,} pair(s) of rounds are ranked together, "
                    f"{self.dual.finals:,} of them with the final as the second round")

    # -- small tables ------------------------------------------------------
    def _load_reference_tables(self) -> None:
        self.events = {}            # id -> dict(name, format, rank)
        for event_id, fmt, name, rank in read_small_table(self.zf, "events", "id", "format", "name", "rank"):
            self.events[event_id] = {"name": name, "format": fmt, "rank": int(rank)}

        self.round_rank = {}        # round_type_id -> rank
        self.round_types = {}       # round_type_id -> (rank, name, 1 for a final and 0 for any other round)
        text, index = open_table(self.zf, "round_types")
        t_id, t_rank = columns(index, "round_types", "id", "rank")
        # What a round is called and whether medals are won in it: only the list of somebody's
        # competitions says so, and an export without the two columns can be built all the same - a
        # round then goes by its id, and none counts as a final.
        t_name, t_final = index.get("name"), index.get("final")
        if t_name is None or t_final is None:
            log("WARNING: the round_types table has no 'name' or no 'final' column; rounds go by their ids and "
                "none counts as a final")
        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= max(t_id, t_rank):
                    continue                            # blank or truncated line
                self.round_rank[f[t_id]] = int(f[t_rank])
                named = t_name is not None and t_final is not None and len(f) > max(t_name, t_final)
                self.round_types[f[t_id]] = (int(f[t_rank]), unescape_tsv(f[t_name]) if named else f[t_id],
                                             int(named and to_int(f[t_final]) != 0))

        self.countries = {}         # id -> [name, iso2, continent_id]
        for country_id, iso2, name, continent in read_small_table(
                self.zf, "countries", "id", "iso2", "name", "continent_id"):
            self.countries[country_id] = [name, iso2, continent]

        self.continents = {}        # id -> name
        for continent_id, name in read_small_table(self.zf, "continents", "id", "name"):
            self.continents[continent_id] = name

        # How many solves a round of each format has (5 for an average of 5, 3 for a mean of 3).
        # Only used to tell whether the list of solves of a kept average is complete.
        self.solve_count = {}       # format_id -> expected_solve_count
        if find_member(self.zf, "formats") is None:
            log("WARNING: the export has no formats table; an average then needs 3 or 5 solves to count as complete")
        else:
            for format_id, count in read_small_table(self.zf, "formats", "id", "expected_solve_count"):
                self.solve_count[format_id] = max(0, min(to_int(count), MAX_ATTEMPT_NUMBER))

    def _load_competitions(self, with_places: bool = False) -> None:
        text, index = open_table(self.zf, "competitions")
        c_id, c_name, c_y, c_m, c_d, c_em, c_ed = columns(
            index, "competitions", "id", "name", "year", "month", "day", "end_month", "end_day")
        # Where a competition took place: only the competition files say so, and only a build that
        # has them needs the two columns.
        c_city, c_country = columns(index, "competitions", "city_name", "country_id") if with_places else (0, 0)
        c_delegates = index.get("delegates") if with_places else None       # only the statistics name them,
        c_organizers = index.get("organizers") if with_places else None     # and the organizers
        c_latitude = index.get("latitude_microdegrees") if with_places else None
        c_longitude = index.get("longitude_microdegrees") if with_places else None
        c_ey = index.get("end_year")
        # Only the count of competitions that still wait for their results looks at this column, so
        # an export without it can be built all the same: nothing counts as cancelled then.
        c_cancelled = index.get("cancelled")
        if c_cancelled is None:
            log("WARNING: the competitions table has no 'cancelled' column; no competition counts as cancelled")
        need = max(c_id, c_name, c_y, c_m, c_d, c_em, c_ed, c_ey or 0, c_cancelled or 0, c_city, c_country)
        self.comp_index = {}
        self.comp_ids, self.comp_names, self.comp_start, self.comp_end = [], [], [], []
        self.comp_cancelled = []
        self.comp_cities, self.comp_countries = [], []      # city_name and country_id; empty unless with_places
        self.comp_delegates = []                            # the cell that names the delegates, in the same way
        self.comp_organizers = []                           # and the one that names the organizers
        self.comp_places = []                               # (latitude, longitude) in millionths of a degree
        self.comp_undated = {}      # id -> the date that cannot be used; these competitions are left out
        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= need:
                    continue
                try:
                    year, month, day = int(f[c_y]), int(f[c_m]), int(f[c_d])
                    start = day_number(year, month, day)
                except (ValueError, OverflowError):     # placeholder dates such as 0000-00-00
                    self.comp_undated[f[c_id]] = f"start date {f[c_y][:8]}-{f[c_m][:4]}-{f[c_d][:4]}"
                    continue
                try:
                    end_month, end_day = int(f[c_em]), int(f[c_ed])
                    if c_ey is not None:
                        end_year = int(f[c_ey])
                    else:  # very old exports: a competition never lasts a year
                        end_year = year + (1 if end_month < month else 0)
                    end = day_number(end_year, end_month, end_day)
                except (ValueError, OverflowError):
                    end = None
                if end is None or end < start:
                    # Deliberately no fallback to the start day: a result counts from the LAST day of
                    # its competition, so a guessed end would put the results on the wrong day. An end
                    # before the start is no better than no end: one of the two dates is wrong.
                    shown = "-".join(f[c][:8] for c in (c_ey, c_em, c_ed) if c is not None)
                    self.comp_undated[f[c_id]] = f"end date {shown}" + (
                        "" if end is None else f", before the start date {f[c_y][:8]}-{f[c_m][:4]}-{f[c_d][:4]}")
                    continue
                self.comp_index[f[c_id]] = len(self.comp_ids)
                self.comp_ids.append(f[c_id])
                self.comp_names.append(unescape_tsv(f[c_name]))
                self.comp_start.append(start)
                self.comp_end.append(end)
                if with_places:
                    self.comp_cities.append(unescape_tsv(f[c_city]))
                    self.comp_countries.append(f[c_country])
                    self.comp_delegates.append(f[c_delegates] if c_delegates is not None and c_delegates < len(f) else "")
                    self.comp_organizers.append(f[c_organizers] if c_organizers is not None and c_organizers < len(f) else "")
                    self.comp_places.append(tuple(
                        to_int(f[c]) if c is not None and c < len(f) else 0 for c in (c_latitude, c_longitude)))
                # Cancelled means a number other than 0 in that column; NULL or an empty cell do not.
                self.comp_cancelled.append(c_cancelled is not None and to_int(f[c_cancelled]) != 0)
        log(f"competitions: {len(self.comp_ids):,}"
            + (f" (plus {len(self.comp_undated)} without a usable date)" if self.comp_undated else ""))

    def _load_persons(self) -> None:
        text, index = open_table(self.zf, "persons")
        p_id, p_sub, p_name, p_country = columns(index, "persons", "wca_id", "sub_id", "name", "country_id")
        need = max(p_id, p_sub, p_name, p_country)
        self.current_name = {}      # wca_id -> current name (sub_id 1)
        self.current_country = {}   # wca_id -> current country id (sub_id 1)
        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= need:
                    continue
                if f[p_sub] == "1" or f[p_id] not in self.current_name:
                    self.current_name[f[p_id]] = unescape_tsv(f[p_name])
                    self.current_country[f[p_id]] = f[p_country]
        log(f"persons: {len(self.current_name):,}")

    # -- the big one -------------------------------------------------------
    def _load_results(self) -> None:
        text, index = open_table(self.zf, "results")
        (r_id, r_best, r_avg, r_comp, r_round, r_event, r_pname, r_pid, r_country,
         r_rs, r_ra, r_format) = columns(index, "results", "id", "best", "average", "competition_id",
                                         "round_type_id", "event_id", "person_name", "person_id",
                                         "person_country_id", "regional_single_record",
                                         "regional_average_record", "format_id")
        # The place somebody finished in is a column that only the competition files and the rounds of everybody read.
        collect = self.taking_part.add if self.taking_part is not None else None
        keep = self.round_rows.add if self.round_rows is not None else None     # ... and the rounds of everybody
        r_pos = columns(index, "results", "pos")[0] if collect is not None or keep is not None else 0
        need = max(r_id, r_best, r_avg, r_comp, r_round, r_event, r_pname, r_pid, r_country, r_rs, r_ra, r_format,
                   r_pos)

        self.rows = {}              # event_id -> EventRows
        # event_id -> (person, competition) of its rows without a successful result, as two arrays side by
        # side: a competition counts for somebody with any row. Only for the people of person_index.
        self.unsuccessful = {}
        self.person_index = {}
        self.person_ids = []
        self.fallback_name = {}     # for ids missing from the persons table
        self.country_index = {}
        self.country_ids = []
        self.marker_index = {"": 0, "NULL": 0}
        self.markers = [""]
        self.total_results = 0
        self.last_result_day = 0
        self.result_comps = set()   # ids of the competitions that have at least one result row
        dropped = {}                # competition id -> successful results that cannot be dated
        unknown_rounds = {}         # round type missing from the round_types table -> successful results of it
        failed = {}                 # event_id -> ([WCA id], competitions) of the rows without a successful result
        malformed = 0

        rows = self.rows
        person_index, person_ids = self.person_index, self.person_ids
        country_index, country_ids = self.country_index, self.country_ids
        marker_index, markers = self.marker_index, self.markers
        comp_index, comp_end = self.comp_index, self.comp_end
        round_rank = self.round_rank
        solve_count = self.solve_count
        current_name = self.current_name
        result_comps = self.result_comps
        last_comp = None
        total = 0

        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= need:
                    malformed += 1
                    continue
                total += 1
                comp_id = f[r_comp]
                if comp_id != last_comp:        # the rows of a competition mostly follow each other
                    result_comps.add(comp_id)
                    last_comp = comp_id
                if collect is not None:         # every row: who has one took part, successful or not
                    collect(comp_id, f[r_event], f[r_pid], f[r_country], f[r_round], f[r_pos], f[r_id], f[r_pname])
                best = int(f[r_best])
                avg = int(f[r_avg])
                if keep is not None:            # every row again, this time with what was achieved
                    keep(comp_id, f[r_event], f[r_pid], f[r_round], f[r_pos], best, avg, f[r_rs], f[r_ra], f[r_format])
                comp = comp_index.get(comp_id)
                if best <= 0 and avg <= 0:
                    if comp is not None:        # no result to rank, but somebody was at a competition
                        noted = failed.get(f[r_event])
                        if noted is None:
                            noted = failed[f[r_event]] = ([], array.array("i"))
                        noted[0].append(f[r_pid])
                        noted[1].append(comp)
                    continue
                if comp is None:
                    dropped[comp_id] = dropped.get(comp_id, 0) + 1
                    continue
                ev = rows.get(f[r_event])
                if ev is None:
                    ev = rows[f[r_event]] = EventRows()

                pid = f[r_pid]
                person = person_index.get(pid)
                if person is None:
                    person = person_index[pid] = len(person_ids)
                    person_ids.append(pid)
                    if pid not in current_name:
                        self.fallback_name[pid] = unescape_tsv(f[r_pname])

                cid = f[r_country]
                country = country_index.get(cid)
                if country is None:
                    country = country_index[cid] = len(country_ids)
                    country_ids.append(cid)

                rs = marker_index.get(f[r_rs])
                if rs is None:
                    rs = marker_index[f[r_rs]] = len(markers)
                    markers.append(f[r_rs])
                ra = marker_index.get(f[r_ra])
                if ra is None:
                    ra = marker_index[f[r_ra]] = len(markers)
                    markers.append(f[r_ra])

                rr = round_rank.get(f[r_round])
                if rr is None:                  # a failed check, see below; until then such a round comes first
                    unknown_rounds[f[r_round]] = unknown_rounds.get(f[r_round], 0) + 1
                    rr = 0

                ev.person.append(person)
                ev.best.append(best)
                ev.avg.append(avg)
                ev.rid.append(int(f[r_id]))
                ev.comp.append(comp)
                ev.eday.append(comp_end[comp])
                ev.rr.append(rr)
                ev.ctry.append(country)
                ev.rs.append(rs)
                ev.ra.append(ra)
                ev.solves.append(solve_count.get(f[r_format], 0))

        self.total_results = total
        for ev in rows.values():
            if len(ev):
                self.last_result_day = max(self.last_result_day, max(ev.eday))
        # Whose rows those without a successful result are is only known here: somebody gets their number with
        # their first successful result, which may come after such a row. Whoever has none has no number.
        for event_id, (owners, comps) in failed.items():
            people, places = array.array("i"), array.array("i")
            for pid, comp in zip(owners, comps):
                person = person_index.get(pid)
                if person is not None:
                    people.append(person)
                    places.append(comp)
            self.unsuccessful[event_id] = (people, places)
        del failed
        if malformed:
            log(f"WARNING: skipped {malformed} malformed line(s) of the results table")
        # Results that cannot be dated are missing from every ranking between their day and the day
        # their owner did better, and no other check would notice. So this fails the build.
        unknown = sorted(comp_id for comp_id in dropped if comp_id not in self.comp_undated)
        undated = sorted(comp_id for comp_id in dropped if comp_id in self.comp_undated)
        if unknown:
            self.problems.append(
                f"{sum(dropped[c] for c in unknown):,} successful result(s) of {len(unknown)} competition(s) were "
                f"left out because the competition is missing from the competitions table, e.g. {unknown[:5]}")
        if undated:
            examples = ", ".join(f"{comp_id} ({self.comp_undated[comp_id]})" for comp_id in undated[:5])
            self.problems.append(
                f"{sum(dropped[c] for c in undated):,} successful result(s) of {len(undated)} competition(s) were "
                f"left out because the competition has no usable date, e.g. {examples}. A competition with a "
                "valid start date but an invalid end date is left out too rather than dated by its first day, "
                "and so is one whose end date lies before its start date: a result counts from the last day "
                "of its competition")
        # A row that is missing from the events or the round_types table would be made up for by a
        # guess - an event published under its id as a retired one, a round that counts as the first
        # of its competition - and again no other check would notice.
        no_event = sorted(event_id for event_id in rows if event_id not in self.events)
        if no_event:
            self.problems.append(
                f"{sum(len(rows[e]) for e in no_event):,} successful result(s) belong to {len(no_event)} event(s) "
                f"that are missing from the events table, e.g. {no_event[:5]}: the name, the format and the rank "
                "of such an event would be guesses")
        if unknown_rounds:
            self.problems.append(
                f"{sum(unknown_rounds.values()):,} successful result(s) have a round type that is missing from the "
                f"round_types table, e.g. {sorted(unknown_rounds)[:5]}: its rank says which of two equal results "
                "of one day comes first")
        kept = sum(len(ev) for ev in rows.values())
        log(f"results: {total:,} rows, {kept:,} with a successful single or average, "
            f"{len(person_ids):,} people, {len(rows)} events")

    def person_name(self, person: int) -> str:
        pid = self.person_ids[person]
        return self.current_name.get(pid) or self.fallback_name.get(pid) or pid

    def results_per_country(self) -> collections.Counter:
        """country index -> successful results set for that country (only asked for when a check has failed)."""
        counts = collections.Counter()
        for ev in self.rows.values():
            counts.update(ev.ctry)
        return counts


class Regions:
    """Which regions exist, and which of them a result row belongs to.

    Region keys double as file names: "world", a continent slug such as
    "north-america", or the ISO 3166 code of a country such as "PL".
    """

    def __init__(self, export: Export) -> None:
        self.continents = {}                # continent id -> (key, name), continents that have results
        self.country_key = []               # country index -> key or None
        self.country_continent = []         # country index -> continent key or None
        self.key_of_country_id = {}         # country id -> key
        self.continent_of_country_id = {}   # country id -> continent key
        self.members = {}                   # region key -> set of country indexes (not for WORLD)
        self.problems = []                  # holes in the two tables; main() treats each entry as a failed check
        unlisted, no_code, no_continent = [], [], []    # country indexes
        taken = {WORLD}
        for index, country_id in enumerate(export.country_ids):
            info = export.countries.get(country_id)
            key = None
            continent_key = None
            if info is None:
                unlisted.append(index)
            else:
                iso2 = info[1].strip().upper()
                if re.fullmatch(r"[A-Z]{2}", iso2) and iso2 not in taken:
                    key = iso2
                    taken.add(key)
                else:
                    no_code.append(index)
                continent_name = export.continents.get(info[2], "")
                continent_key = slugify(continent_name) or None
                if continent_key:
                    self.continents[info[2]] = (continent_key, continent_name)
                else:
                    no_continent.append(index)
            self.country_key.append(key)
            self.country_continent.append(continent_key)
            if key:
                self.key_of_country_id[country_id] = key
                self.members[key] = {index}
            if continent_key:
                self.members.setdefault(continent_key, set()).add(index)
        # A country without a row, a usable code or a continent would lose its national or its
        # continental rankings without another word: the comparison with the WCA's ranks goes region by
        # region and has nothing to say about a region that is not there. So every hole fails the build.
        if unlisted or no_code or no_continent:
            results = export.results_per_country()
            ids = export.country_ids

            def count(indexes: list) -> str:
                return f"{sum(results[index] for index in indexes):,} successful result(s) were set for {len(indexes)}"

            if unlisted:
                self.problems.append(
                    f"{count(unlisted)} country id(s) that are missing from the countries table, e.g. "
                    f"{[ids[index] for index in unlisted[:5]]}: they would count for the world rankings only")
            if no_code:
                examples = ", ".join(f"{ids[index]} ('{export.countries[ids[index]][1]}')" for index in no_code[:5])
                self.problems.append(
                    f"{count(no_code)} country(ies) without a usable ISO code (two letters that no other country "
                    f"has), e.g. {examples}: no national ranking would be built for them")
            if no_continent:
                examples = ", ".join(f"{ids[index]} ('{export.countries[ids[index]][2]}')" for index in no_continent[:5])
                self.problems.append(
                    f"{count(no_continent)} country(ies) whose continent is not in the continents table or has no "
                    f"name there, e.g. {examples}: no continental ranking would list them")
        # Every country of the countries table (also those nobody has competed for yet): the check
        # against the WCA's ranks tables needs the continent of each person's current country.
        known = self.continent_keys()
        for country_id, info in export.countries.items():
            continent_key = slugify(export.continents.get(info[2], ""))
            if continent_key in known:
                self.continent_of_country_id[country_id] = continent_key
        clash = {key for key, _name in self.continents.values()} & set(self.key_of_country_id.values())
        if clash or any(key == WORLD for key, _name in self.continents.values()):
            raise SystemExit(f"Region keys are not unique: {sorted(clash)}")

    def continent_keys(self) -> set:
        return {key for key, _name in self.continents.values()}

    def level(self, key: str) -> str:
        if key == WORLD:
            return "world"
        return "continent" if key in self.continent_keys() else "country"

    def split(self, ev: EventRows, order: list[int], which: str) -> dict:
        """The chronological rows of one event, per region key."""
        by_region = {WORLD: order}
        if which == "world":
            return by_region
        country_key, country_continent = self.country_key, self.country_continent
        ctry = ev.ctry
        for row in order:
            country = ctry[row]
            key = country_continent[country]
            if key is not None:
                rows = by_region.get(key)
                if rows is None:
                    rows = by_region[key] = []
                rows.append(row)
            if which == "all":
                key = country_key[country]
                if key is not None:
                    rows = by_region.get(key)
                    if rows is None:
                        rows = by_region[key] = []
                    rows.append(row)
        return by_region


# --------------------------------------------------------------------------
# The sweep: find every result that was ever inside the top N
# --------------------------------------------------------------------------

def chronological_order(ev: EventRows) -> list[int]:
    """Row numbers sorted by the last day of their competition (stable)."""
    return sorted(range(len(ev)), key=ev.eday.__getitem__)


def sweep(export: Export, ev: EventRows, order: list[int], values: array.array, top_n: int) -> list[int]:
    """Return the rows (chronological) that improved a personal best AND were top-N on that day.

    `order` holds the rows to look at (all rows of the event, or those of one region),
    sorted by the last day of their competition.
    """
    person, eday, comp, rr, rid = ev.person, ev.eday, ev.comp, ev.rr, ev.rid
    comp_start, person_ids = export.comp_start, export.person_ids

    pb = {}             # person -> personal best so far
    top = {}            # person -> personal best, for everybody currently ranked <= top_n
    threshold = None    # value at position top_n (None while fewer than top_n people have a result)
    kept = []

    def flush(cand: dict) -> None:
        nonlocal top, threshold
        day_rows = []
        for p, row in cand.items():
            v = values[row]
            pb[p] = v
            # The threshold only ever gets stricter, so anything beyond the old one is out for good.
            if threshold is None or v <= threshold:
                top[p] = v
                day_rows.append(row)
        if not day_rows:
            return
        if len(top) >= top_n:
            threshold = sorted(top.values())[top_n - 1]
            if len(top) > top_n:
                top = {p: v for p, v in top.items() if v <= threshold}
            day_rows = [row for row in day_rows if values[row] <= threshold]
        day_rows.sort(key=lambda row: (values[row], person_ids[person[row]]))
        kept.extend(day_rows)

    current_day = None
    cand = {}           # person -> row holding their best improvement of the current day
    for row in order:
        v = values[row]
        if v <= 0:
            continue
        d = eday[row]
        if d != current_day:
            if cand:
                flush(cand)
                cand = {}
            current_day = d
        p = person[row]
        old = pb.get(p)
        if old is not None and v >= old:
            continue        # not a personal best
        other = cand.get(p)
        if other is None:
            cand[p] = row
        else:
            ov = values[other]
            # Same day, same person: best value wins; on equal values the earlier round is shown.
            if v < ov or (v == ov and (comp_start[comp[row]], rr[row], rid[row]) <
                          (comp_start[comp[other]], rr[other], rid[other])):
                cand[p] = row
    if cand:
        flush(cand)
    return kept


def ranking_from_kept(ev: EventRows, kept: list[int], values: array.array, day: int, top_n: int):
    """The algorithm the website runs: rebuild the top N of `day` from the kept rows only.

    Returns [(rank, person, value, row), ...] ordered by rank.
    """
    person, eday = ev.person, ev.eday
    latest = {}
    for row in kept:
        if eday[row] > day:
            break
        latest[person[row]] = row       # later rows are always improvements
    ordered = sorted(latest.values(), key=values.__getitem__)
    out = []
    rank = 0
    previous = None
    for position, row in enumerate(ordered, 1):
        v = values[row]
        if v != previous:
            rank = position
            previous = v
        if rank > top_n:
            break
        out.append((rank, person[row], v, row))
    return out


def brute_force_ranking(export: Export, ev: EventRows, values: array.array, day: int, top_n: int,
                        members: set | None = None):
    """Reference implementation: look at every result up to `day`, no pruning involved.

    `members` restricts the results to those set for one of these country indexes.
    """
    person, eday, comp, rr, rid, ctry = ev.person, ev.eday, ev.comp, ev.rr, ev.rid, ev.ctry
    comp_start = export.comp_start
    best = {}           # person -> (value, end day, start day, round rank, result id, row)
    for row in range(len(ev)):
        if eday[row] > day:
            continue
        v = values[row]
        if v <= 0:
            continue
        if members is not None and ctry[row] not in members:
            continue
        key = (v, eday[row], comp_start[comp[row]], rr[row], rid[row], row)
        p = person[row]
        current = best.get(p)
        if current is None or key < current:
            best[p] = key
    ordered = sorted(best.items(), key=lambda item: item[1][0])
    out = []
    rank = 0
    previous = None
    for position, (p, key) in enumerate(ordered, 1):
        if key[0] != previous:
            rank = position
            previous = key[0]
        if rank > top_n:
            break
        out.append((rank, p, key[0], key[5]))
    return out


# --------------------------------------------------------------------------
# Records: the results that set or tied the best of a region
# --------------------------------------------------------------------------

def record_rows(ev: EventRows, kept: list[int], values: array.array) -> list[int]:
    """From the kept rows of ONE region: those that set or tied the region's best at the end of their day."""
    eday = ev.eday
    out = []
    best = None
    i = 0
    n = len(kept)
    while i < n:
        day = eday[kept[i]]
        j = i
        day_min = values[kept[i]]
        while j < n and eday[kept[j]] == day:
            if values[kept[j]] < day_min:
                day_min = values[kept[j]]
            j += 1
        if best is None or day_min <= best:
            out.extend(row for row in kept[i:j] if values[row] == day_min)
            best = day_min
        i = j
    return out


def records_from_rows(export: Export, regions: Regions, ev: EventRows, rows: list[int], values: array.array,
                      day: int) -> dict:
    """What the website does with records.json: the best value and its holders per region as of `day`.

    `rows` is the union of all national record rows, sorted by day. Returns {region key: (value, {person})}.
    """
    eday, ctry, person = ev.eday, ev.ctry, ev.person
    state = {}          # region key -> [value, set(person)]
    i = 0
    n = len(rows)
    while i < n and eday[rows[i]] <= day:
        d = eday[rows[i]]
        j = i
        day_min = {}    # region key -> best value of this day
        while j < n and eday[rows[j]] == d:
            row = rows[j]
            v = values[row]
            country = ctry[row]
            for key in (WORLD, regions.country_continent[country], regions.country_key[country]):
                if key is not None and (key not in day_min or v < day_min[key]):
                    day_min[key] = v
            j += 1
        for row in rows[i:j]:
            v = values[row]
            country = ctry[row]
            for key in (WORLD, regions.country_continent[country], regions.country_key[country]):
                if key is None or v != day_min[key]:
                    continue
                current = state.get(key)
                if current is None or v < current[0]:
                    state[key] = [v, {person[row]}]
                elif v == current[0]:
                    current[1].add(person[row])
        i = j
    return {key: (value, holders) for key, (value, holders) in state.items()}


def brute_force_records(regions: Regions, ev: EventRows, values: array.array, day: int) -> dict:
    """Reference implementation of records_from_rows: every result up to `day` is looked at."""
    eday, ctry, person = ev.eday, ev.ctry, ev.person
    state = {}
    country_continent, country_key = regions.country_continent, regions.country_key
    for row in range(len(ev)):
        if eday[row] > day:
            continue
        v = values[row]
        if v <= 0:
            continue
        country = ctry[row]
        for key in (WORLD, country_continent[country], country_key[country]):
            if key is None:
                continue
            current = state.get(key)
            if current is None or v < current[0]:
                state[key] = [v, {person[row]}]
            elif v == current[0]:
                current[1].add(person[row])
    return {key: (value, holders) for key, (value, holders) in state.items()}


# --------------------------------------------------------------------------
# Everybody's personal bests: what the place of ANY result on any day follows from
# --------------------------------------------------------------------------

def personal_bests(ev: EventRows, order: list[int], values: array.array) -> dict:
    """Every result that improved somebody's best for the country they represented.

    Returns {(person, country): [day, value, day, value, ...]}: per person and country (indexes as
    in EventRows) the improvements in chronological order - at most one per day (the best of that
    day), each strictly better than the one before. `order` holds all rows of the event, sorted by
    the last day of their competition; in which order the rows of one day come makes no difference.
    """
    person, eday, ctry = ev.person, ev.eday, ev.ctry
    segments = {}
    for row in order:
        v = values[row]
        if v <= 0:
            continue
        key = (person[row], ctry[row])
        entries = segments.get(key)
        if entries is None:
            segments[key] = [eday[row], v]
        elif v < entries[-1]:
            if entries[-2] == eday[row]:
                entries[-1] = v         # better once more on the same day: the day keeps its best
            else:
                entries.append(eday[row])
                entries.append(v)
    return segments


class Everyone:
    """One everyone file: its text exactly as it is written, and whose bests it holds.

    The file itself names nobody. `owners` says per segment whose it is (an index into
    Export.person_ids) so that the checks can tell; `countries` are the country ids of the file,
    `people` and `rows` count its distinct people and its entries.
    """

    __slots__ = ("text", "owners", "countries", "people", "rows")

    def __init__(self, text: str, owners: array.array, countries: list, people: int, rows: int) -> None:
        self.text = text
        self.owners = owners
        self.countries = countries
        self.people = people
        self.rows = rows


def encode_everyone(export: Export, event_id: str, kind: str, segments: dict) -> Everyone:
    """data/<event>/everyone.<kind>.json for the outcome of personal_bests().

    A segment is one person's improvements for one country. The file lists the countries by their
    id and, inside a country, the segments by their first entry (day, then value) and then by the
    WCA id of the person: an order that owes nothing to the order of the rows in the export, so
    the same export always gives the same file. Days and values are written as differences:
      "d"  first entry of the first segment of a country: the day number; first entry of any other
           segment: the days since the first entry of the segment before it; any other entry: the
           days since the entry before it
      "v"  first entry of a segment: the value; any other entry: by how much it improved
      "same"  for everybody with more than one segment (people who changed country): the positions
           of their segments, counted through the whole file from 0
    """
    person_ids, country_ids = export.person_ids, export.country_ids
    keys = sorted(segments, key=lambda key: (country_ids[key[1]], segments[key][0], segments[key][1],
                                             person_ids[key[0]]))
    countries, counts, n, d, v = [], [], [], [], []
    owners = array.array("i")
    positions = {}          # person -> the positions of their segments
    current = None          # the country the segments at hand belong to
    previous_first = 0
    for position, key in enumerate(keys):
        person, country = key
        entries = segments[key]
        if country != current:
            current = country
            countries.append(country_ids[country])
            counts.append(0)
            previous_first = 0          # so that the first segment of a country starts with the day number itself
        counts[-1] += 1
        n.append(len(entries) // 2)
        d.append(entries[0] - previous_first)
        v.append(entries[1])
        previous_first = entries[0]
        for i in range(2, len(entries), 2):
            d.append(entries[i] - entries[i - 2])
            v.append(entries[i - 1] - entries[i + 1])
        owners.append(person)
        positions.setdefault(person, []).append(position)
    # is_own_file() recognises the file by its first three keys, in this order.
    payload = {"schema": SCHEMA_VERSION, "event": event_id, "kind": kind, "countries": countries, "counts": counts,
               "n": n, "d": d, "v": v, "same": sorted(where for where in positions.values() if len(where) > 1)}
    return Everyone(encode_json(payload), owners, countries, len(positions), len(d))


# What follows reads an everyone file the way the page does (js/core/lookup.js has the same functions
# under the names prepareEveryone, membersOf, placeOf and crossingDays). The checks take what they
# compare from the text of the file through these functions, never from the lists it was made of.

class EveryoneData:
    """An everyone file, decoded (see prepare_everyone)."""

    __slots__ = ("event", "kind", "countries", "segments", "entries", "people", "country", "start", "person",
                 "day", "value")


def prepare_everyone(raw) -> EveryoneData:
    """Decode a parsed everyone file and make sure it is what encode_everyone() describes.

    Raises ValueError with the reason when anything about it is unexpected. The result has
      event, kind, countries     as in the file
      segments, entries, people  three counts
      country[s]                 the country of segment s, an index into countries
      start[s]                   where the entries of segment s begin (one more element marks the end)
      person[s]                  whose segment s is: the position of that person's first segment
      day[i], value[i]           entry i in full, no longer as a difference
    """
    def whole(name: str) -> list:
        numbers = raw.get(name)
        if not isinstance(numbers, list) or any(type(number) is not int for number in numbers):
            raise ValueError(f'"{name}" is not a list of whole numbers')
        return numbers

    if not isinstance(raw, dict):
        raise ValueError("it is not a JSON object")
    if raw.get("schema") != SCHEMA_VERSION:
        raise ValueError(f'it has schema {raw.get("schema")!r}, not {SCHEMA_VERSION}')
    if not isinstance(raw.get("event"), str) or raw.get("kind") not in KINDS:
        raise ValueError('it does not say for which event and kind ("single" or "average") it is')
    countries = raw.get("countries")
    if not isinstance(countries, list) or any(not isinstance(country, str) for country in countries):
        raise ValueError('"countries" is not a list of country ids')
    if any(a >= b for a, b in zip(countries, countries[1:])):
        raise ValueError('"countries" is not in ascending order')
    counts, n, d, v = whole("counts"), whole("n"), whole("d"), whole("v")
    if len(counts) != len(countries) or any(count < 1 for count in counts):
        raise ValueError('"counts" does not give every country at least one segment')
    if sum(counts) != len(n):
        raise ValueError(f'"counts" adds up to {sum(counts)} segments, "n" has {len(n)}')
    if any(size < 1 for size in n):
        raise ValueError('"n" has a segment without entries')
    if not sum(n) == len(d) == len(v):
        raise ValueError(f'"n" adds up to {sum(n)} entries, "d" has {len(d)} and "v" has {len(v)}')

    data = EveryoneData()
    data.event, data.kind, data.countries = raw["event"], raw["kind"], countries
    data.segments, data.entries = len(n), len(d)
    country, start, day, value = [], [], [], []
    position = 0
    segment = 0
    for index, count in enumerate(counts):
        first_day = first_value = 0     # of the segment before, inside this country
        for number in range(count):
            # The first segment of a country starts with the day number itself: nothing is added to it.
            current_day, current_value = first_day + d[position], v[position]
            if current_value < 1:
                raise ValueError(f"segment {segment} starts with the value {current_value}")
            if number and (d[position] < 0 or (d[position] == 0 and current_value < first_value)):
                raise ValueError(f"segment {segment} comes before the one in front of it (they are ordered by "
                                 "the day and the value of their first entry)")
            first_day, first_value = current_day, current_value
            country.append(index)
            start.append(position)
            day.append(current_day)
            value.append(current_value)
            for i in range(position + 1, position + n[segment]):
                if d[i] < 1 or not 1 <= v[i] < current_value:
                    raise ValueError(f'entry {i} is no improvement on a later day ("d" {d[i]}, "v" {v[i]})')
                current_day += d[i]
                current_value -= v[i]
                day.append(current_day)
                value.append(current_value)
            position += n[segment]
            segment += 1
    start.append(position)

    same = raw.get("same")
    if not isinstance(same, list):
        raise ValueError('"same" is not a list')
    person = list(range(data.segments))
    joined = bytearray(data.segments)
    people = data.segments
    previous = -1
    for group in same:
        if (not isinstance(group, list) or len(group) < 2 or any(type(where) is not int for where in group)
                or any(a >= b for a, b in zip(group, group[1:])) or not previous < group[0]
                or group[-1] >= data.segments):
            raise ValueError(f'"same" has the entry {str(group)[:60]}: it should list two or more segment positions '
                             "in ascending order, and the entries should be ordered by their first position")
        previous = group[0]
        if any(joined[where] for where in group) or len({country[where] for where in group}) != len(group):
            raise ValueError(f'"same" has the entry {str(group)[:60]}: a segment belongs to one person, and a '
                             "person has one segment per country")
        for where in group:
            joined[where] = 1
            person[where] = group[0]
        people -= len(group) - 1
    data.people = people
    data.country, data.start, data.person, data.day, data.value = country, start, person, day, value
    return data


def region_keys_of_country(countries: dict, country_id: str) -> list:
    """The regions a country counts for, read from meta.json "countries" (regionKeysOfCountry in js/core/stats.js)."""
    keys = [WORLD]
    info = countries.get(country_id)
    if info:
        keys += [key for key in (info[2], info[1]) if key]
    return keys


def members_of(data: EveryoneData, countries: dict, region: str) -> list:
    """Which countries of an everyone file belong to a region: one flag per entry of data.countries.

    For the world every country counts, whether meta.json "countries" knows it or not.
    """
    if region == WORLD:
        return [True] * len(data.countries)
    return [region in region_keys_of_country(countries, country_id) for country_id in data.countries]


def place_of(data: EveryoneData, members: list, day: int, value: int) -> tuple:
    """Where `value` would have stood in a region at the end of `day`: (better, equal, total).

    Counted are the people with at least one entry up to that day for a country of the region;
    their best is the smallest value among those entries. The place of `value` is better + 1.
    """
    country, start, person, days, values = data.country, data.start, data.person, data.day, data.value
    best = {}           # person -> best for the region up to `day`
    for segment in range(data.segments):
        first = start[segment]
        if not members[country[segment]] or days[first] > day:
            continue
        # Each entry of a segment is better than the one before, so the last one up to `day` is the best.
        found = values[bisect.bisect_right(days, day, first, start[segment + 1]) - 1]
        who = person[segment]
        if found < best.get(who, found + 1):
            best[who] = found
    better = sum(1 for found in best.values() if found < value)
    equal = sum(1 for found in best.values() if found == value)
    return better, equal, len(best)


def crossing_days(data: EveryoneData, members: list, value: int) -> list:
    """Per person who ever was better than `value` in a region: the first day they were. Ascending.

    The place of `value` on day D is therefore 1 + the number of these days up to D.
    """
    country, start, person, days, values = data.country, data.start, data.person, data.day, data.value
    first_day = {}      # person -> the first day with a best below `value`
    for segment in range(data.segments):
        if not members[country[segment]]:
            continue
        for i in range(start[segment], start[segment + 1]):
            if values[i] < value:       # the values of a segment only fall: the first one below is the day
                who = person[segment]
                if days[i] < first_day.get(who, days[i] + 1):
                    first_day[who] = days[i]
                break
    return sorted(first_day.values())


def brute_force_bests(ev: EventRows, values: array.array, day: int, members: set | None = None) -> dict:
    """Reference for place_of(): {person: best} from every result up to `day`, nothing else involved.

    `members` restricts the results to those set for one of these country indexes.
    """
    person, eday, ctry = ev.person, ev.eday, ev.ctry
    best = {}
    for row in range(len(ev)):
        v = values[row]
        if v <= 0 or eday[row] > day or (members is not None and ctry[row] not in members):
            continue
        p = person[row]
        if v < best.get(p, v + 1):
            best[p] = v
    return best


def brute_force_crossings(ev: EventRows, values: array.array, value: int, members: set | None = None) -> list:
    """Reference for crossing_days(): per person the day of their first result below `value`, ascending."""
    person, eday, ctry = ev.person, ev.eday, ev.ctry
    first_day = {}
    for row in range(len(ev)):
        if not 0 < values[row] < value or (members is not None and ctry[row] not in members):
            continue
        p = person[row]
        if eday[row] < first_day.get(p, eday[row] + 1):
            first_day[p] = eday[row]
    return sorted(first_day.values())


def result_range(ev: EventRows, values: array.array, members: set | None = None) -> tuple:
    """(best, worst) of all successful results of a region; (0, 0) when it has none."""
    ctry = ev.ctry
    found = [values[row] for row in range(len(ev))
             if values[row] > 0 and (members is None or ctry[row] in members)]
    return (min(found), max(found)) if found else (0, 0)


# --------------------------------------------------------------------------
# Attempts (the individual solves behind each kept average)
# --------------------------------------------------------------------------

def load_attempts(zf: zipfile.ZipFile, wanted_ids: set[int]) -> tuple[dict[int, list[int]], int]:
    """Return ({result id: [attempt values in order]}, number of unusable rows) for the wanted results.

    A row is unusable when it does not consist of numbers, numbers its attempt outside
    1..MAX_ATTEMPT_NUMBER or contradicts an earlier row for the same attempt. Rows that are simply
    not there are the business of check_attempts().
    """
    if not wanted_ids or find_member(zf, "result_attempts") is None:
        if wanted_ids:
            log("WARNING: the export has no result_attempts table; averages will not list their solves")
        return {}, 0
    text, index = open_table(zf, "result_attempts")
    a_value, a_number, a_result = columns(index, "result_attempts", "value", "attempt_number", "result_id")
    wanted = {str(i) for i in wanted_ids}
    found = {}
    unusable = 0

    def take(value: str, number: str, result: str) -> None:
        nonlocal unusable
        try:
            value, number = int(value), int(number)
        except ValueError:
            unusable += 1
            return
        by_number = found.setdefault(int(result), {})
        if not 1 <= number <= MAX_ATTEMPT_NUMBER or by_number.setdefault(number, value) != value:
            unusable += 1

    # The fast path needs result_id to be the last of exactly three columns; any other header takes
    # the general path. Line ends are stripped with rstrip, so both paths read LF and CRLF files,
    # with or without a final line break.
    fast = (a_value, a_number, a_result) == (0, 1, 2) and len(index) == 3
    with text:
        if fast:        # result_id is the last column: test it without splitting the whole line
            for line in text:
                if line[line.rfind("\t") + 1:].rstrip("\r\n") in wanted:
                    f = line.rstrip("\r\n").split("\t")
                    if len(f) == 3:
                        take(f[0], f[1], f[2])
                    else:
                        unusable += 1
        else:
            need = max(a_value, a_number, a_result)
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) > need and f[a_result] in wanted:
                    take(f[a_value], f[a_number], f[a_result])
    attempts = {}
    for result_id, by_number in found.items():
        last = max(by_number, default=0)
        attempts[result_id] = [by_number.get(n, 0) for n in range(1, last + 1)]
    return attempts, unusable


def check_attempts(expected: dict[int, int], attempts: dict[int, list[int]], unusable: int) -> list[str]:
    """Every kept average must come with its complete list of solves: the site shows them.

    `expected` maps the result id of each kept average to the number of solves its round format asks
    for (0 when the export does not say; an average is then taken to have 3 or 5). A list is complete
    when it has exactly that many entries - one more would be a solve of something else - and none
    of them is 0, the value that stands for "no attempt" and fills the gaps of a list.
    """
    missing, incomplete = [], []
    for result_id, count in expected.items():
        solves = attempts.get(result_id)
        if not solves:
            missing.append(result_id)
        elif 0 in solves or (len(solves) != count if count else len(solves) not in (3, 5)):
            incomplete.append(result_id)
    problems = []
    if missing:
        problems.append(f"{len(missing):,} of {len(expected):,} kept averages have no solves in the result_attempts "
                        f"table, e.g. result id(s) {sorted(missing)[:5]}")
    if incomplete:
        result_id = min(incomplete)
        problems.append(f"{len(incomplete):,} of {len(expected):,} kept averages have an incomplete or overlong "
                        f"list of solves, e.g. result {result_id}: {attempts[result_id][:8]} where "
                        f"{expected[result_id] or '3 or 5'} solves are expected")
    if unusable:
        problems.append(f"{unusable} row(s) of the result_attempts table that belong to a kept average or a "
                        "self-test sample cannot be used: not numbers, an impossible attempt number, or two "
                        "different values for the same attempt")
    return problems


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------

def check_everyone(export: Export, kept: dict, deeper: dict, everyone: dict) -> tuple[list[str], dict]:
    """Hold every everyone file against what the build knows, reading it from its text.

    Each file has to decode (see prepare_everyone), its "same" lists must join exactly the segments
    of one and the same person, and every row of every standard and deeper file of its event and
    kind must be one of its entries: the same person, country, day and value.

    Returns (problems, standings). `standings` maps (event, kind) to the bests the file ends with,
    as three parallel arrays with one element per segment: person, country (indexes as in
    EventRows) and value. verify_against_wca_ranks() compares them with the WCA's tables. A file
    that does not decode has None there.
    """
    problems = []
    standings = {}
    listed = {}         # (event, kind) -> every row that some ranking file lists
    for rows_by_key in (kept, deeper):
        for (event_id, kind, _region), rows in rows_by_key.items():
            listed.setdefault((event_id, kind), set()).update(rows)
    width = len(export.country_ids)
    for (event_id, kind), item in sorted(everyone.items()):
        name = f"{event_id}/everyone.{kind}.json"
        standings[(event_id, kind)] = None
        owners = item.owners
        try:
            data = prepare_everyone(json.loads(item.text))
            if (data.event, data.kind, data.segments) != (event_id, kind, len(owners)):
                raise ValueError(f"it is for {data.event} {data.kind} and has {data.segments} segments, expected "
                                 f"were {event_id} {kind} and {len(owners)}")
            unknown = [country_id for country_id in data.countries if country_id not in export.country_index]
            if unknown:
                raise ValueError(f"nobody has a result for the countries {unknown[:5]}")
        except ValueError as error:
            problems.append(f"{name} is not what an everyone file should be: {error}")
            continue
        # Segments that the file joins must be one person's, and one person's segments must be joined.
        leader = {}         # person -> the position "same" gives all segments of that person
        split = sum(1 for segment in range(data.segments)
                    if leader.setdefault(owners[segment], data.person[segment]) != data.person[segment])
        if split or len(leader) != data.people:
            problems.append(f'{name}: "same" does not say which segments belong to the same person '
                            f"({len(leader):,} people have results, the file makes it {data.people:,}; "
                            f"{split:,} segment(s) are not joined with the others of their owner)")
            continue
        # A row of a ranking file is an entry when the segment of its person and country has its day
        # with its value. Each row is looked up in its segment: listing all entries first would mean
        # millions of small objects for a large event, and that is what takes the time here.
        countries = [export.country_index[country_id] for country_id in data.countries]
        where = array.array("i", [countries[index] for index in data.country])      # segment -> country as in EventRows
        segment_of = {owners[segment] * width + where[segment]: segment for segment in range(data.segments)}
        ev = export.rows[event_id]
        values = ev.best if kind == "single" else ev.avg
        person, ctry, eday = ev.person, ev.ctry, ev.eday
        start, days, bests = data.start, data.day, data.value
        missing = []
        for row in listed.get((event_id, kind), ()):
            segment = segment_of.get(person[row] * width + ctry[row])
            if segment is not None:
                i = bisect.bisect_left(days, eday[row], start[segment], start[segment + 1])
                if i < start[segment + 1] and days[i] == eday[row] and bests[i] == values[row]:
                    continue
            missing.append(row)
        if missing:
            shown = sorted((iso_day(eday[row]), export.person_ids[person[row]], values[row],
                            export.country_ids[ctry[row]]) for row in missing)[:3]
            problems.append(f"{name}: {len(missing):,} row(s) of the ranking files of {event_id} {kind} are not "
                            f"among its entries, e.g. {shown} (day, person, value, country)")
        standings[(event_id, kind)] = (
            owners, where, array.array("q", [bests[start[segment + 1] - 1] for segment in range(data.segments)]))
    return problems, standings


class ExpectedRanks:
    """What the WCA's ranks table should say about everybody, from the bests an everyone file ends with.

    `standing` is one value of the second answer of check_everyone(). row(person) gives
    (best, world rank, continent key, continent rank, country key, country rank): the two keys are
    those of the person's CURRENT country (None where it has none) and the rank next to each is
    the place of the best the person holds FOR that region, 0 without one - the way the WCA fills
    the continent_rank and country_rank columns.
    """

    def __init__(self, export: Export, regions: Regions, standing: tuple) -> None:
        self.export = export
        self.regions = regions
        self.world = {}             # person -> best for whatever country
        self.by_region = {}         # continent or country key -> {person: best for that region}
        country_continent, country_key = regions.country_continent, regions.country_key
        world, by_region = self.world, self.by_region
        for person, country, best in zip(*standing):
            if best < world.get(person, best + 1):
                world[person] = best
            for key in (country_continent[country], country_key[country]):
                if key is not None:
                    bests = by_region.get(key)
                    if bests is None:
                        bests = by_region[key] = {}
                    if best < bests.get(person, best + 1):
                        bests[person] = best
        self.everybody = sorted(world.values())
        self.ordered = {key: sorted(bests.values()) for key, bests in by_region.items()}

    def row(self, person: int) -> tuple:
        best = self.world[person]
        home = self.export.current_country.get(self.export.person_ids[person])
        row = [best, bisect.bisect_left(self.everybody, best) + 1]      # as many people are strictly better, plus one
        for key in (self.regions.continent_of_country_id.get(home), self.regions.key_of_country_id.get(home)):
            there = self.by_region[key].get(person) if key in self.by_region else None
            row += [key, 0 if there is None else bisect.bisect_left(self.ordered[key], there) + 1]
        return tuple(row)


def verify_against_wca_ranks(export: Export, regions: Regions, kept: dict, top_n: int, which: str,
                             deeper: dict | None = None, deep_n: int = 0, standings: dict | None = None,
                             without: set | None = None) -> list[str]:
    """Compare what this build says about the export date with the WCA's own ranks_* tables.

    With `without` (indexes of competitions, see late_competitions) the tables are held against
    this build minus the results of those competitions: everybody's best and ranks only, because
    the lists of the ranking files cannot leave a competition out.

    Up to three things are held against each table:
      * the top N that follows from the rows of the standard files;
      * with deeper files, the top M (`deep_n`) that follows from their rows - for a region
        without a deeper file from the rows of its standard file, which serve that size as well;
      * with everyone files (`standings`, see check_everyone), every row of the table: everybody's
        best and their world, continent and country rank.
    World ranks are compared with their values. Continent and country ranks are compared for
    everybody whose CURRENT country lies in that region - that is how the WCA fills those columns.
    A table that is missing is a failed check: without it nothing vouches for the rankings. The same
    goes for a table without the continent and country ranks when regional rankings are built, and
    for regional rankings of which not one place could be held against the table (the log says how
    many places were).
    A region whose shorter list already differs is not reported again for the longer ones.
    """
    problems = []
    continent_keys = regions.continent_keys()
    depth = max(top_n, deep_n)
    deeper = deeper or {}
    for kind, table in (("single", "ranks_single"), ("average", "ranks_average")):
        if find_member(export.zf, table) is None:
            problems.append(f"the export has no {table} table, so the {kind} rankings cannot be compared with "
                            "the WCA's own (--skip-verify builds without this comparison)")
            continue
        before = len(problems)
        world = {}          # event -> set((rank, wca_id, value)), down to the longest list that is built
        regional = {}       # (event, region key) -> set((rank, wca_id)), likewise
        everybody = {}      # event -> the whole table in five columns: person, best, world, continent and country rank
        strangers = []      # ids of the table that no result row has (in `everybody` they are -1, -2, ...)
        text, index = open_table(export.zf, table)
        k_best, k_person, k_event, k_rank = columns(index, table, "best", "person_id", "event_id", "world_rank")
        k_continent, k_country = index.get("continent_rank"), index.get("country_rank")
        check_regions = which != "world" and k_continent is not None and k_country is not None
        if which != "world" and not check_regions:
            problems.append(f"the {table} table has no continent_rank / country_rank column, so the continental "
                            f"and national {kind} rankings cannot be compared with the WCA's own")
        need = max(k_best, k_person, k_event, k_rank, k_continent or 0, k_country or 0)
        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= need:
                    continue
                rank = to_int(f[k_rank])
                if 0 < rank <= depth:
                    world.setdefault(f[k_event], set()).add((rank, f[k_person], int(f[k_best])))
                if standings is not None:
                    cells = everybody.get(f[k_event])
                    if cells is None:
                        cells = everybody[f[k_event]] = (array.array("i"), array.array("q"), array.array("i"),
                                                         array.array("i"), array.array("i"))
                    person = export.person_index.get(f[k_person])
                    if person is None:
                        strangers.append(f[k_person])
                        person = -len(strangers)
                    cells[0].append(person)
                    cells[1].append(to_int(f[k_best]))
                    cells[2].append(rank)
                    cells[3].append(to_int(f[k_continent]) if check_regions else 0)
                    cells[4].append(to_int(f[k_country]) if check_regions else 0)
                if not check_regions:
                    continue
                home = export.current_country.get(f[k_person])
                rank = to_int(f[k_continent])
                key = regions.continent_of_country_id.get(home)
                if key and 0 < rank <= depth:
                    regional.setdefault((f[k_event], key), set()).add((rank, f[k_person]))
                rank = to_int(f[k_country])
                key = regions.key_of_country_id.get(home)
                if key and which == "all" and 0 < rank <= depth:
                    regional.setdefault((f[k_event], key), set()).add((rank, f[k_person]))

        def upto(rows: set, size: int) -> set:
            return {row for row in rows if row[0] <= size}

        def listed(rows_by_key: dict, event_id: str, key: str, size: int) -> set:
            """The top `size` of a region on the export date as the rows give it, in the form of the WCA's table."""
            ev = export.rows.get(event_id)
            if ev is None:
                return set()
            values = ev.best if kind == "single" else ev.avg
            rows = rows_by_key.get((event_id, kind, key)) or kept.get((event_id, kind, key), [])
            ranking = ranking_from_kept(ev, rows, values, 10 ** 9, size)
            if key == WORLD:
                return {(rank, export.person_ids[person], value) for rank, person, value, _row in ranking}
            mine = set()
            for rank, person, _value, _row in ranking:
                wca_id = export.person_ids[person]
                home = export.current_country.get(wca_id)
                here = (regions.continent_of_country_id.get(home) if key in continent_keys
                        else regions.key_of_country_id.get(home))
                if here == key:         # the WCA lists a person only under their current region
                    mine.add((rank, wca_id))
            return mine

        differs = set()     # (event, region key) of the lists that have been reported

        def compare(event_id: str, key: str, mine: set, theirs: set, size: str = "") -> int:
            """Hold one list of this build against the WCA's; returns how many places this build's list has."""
            if mine != theirs:
                differs.add((event_id, key))
                problems.append(f"{event_id} {kind} {key}{size}: {len(mine - theirs)} row(s) only in this build "
                                f"{sorted(mine - theirs)[:5]}, {len(theirs - mine)} only in the WCA table "
                                f"{sorted(theirs - mine)[:5]}")
            return len(mine)

        # ---- the top N of the standard files ----
        shallow = {event_id: upto(rows, top_n) for event_id, rows in world.items()}
        if not any(shallow.values()) and any(k == kind for (_e, k, _r) in kept):
            problems.append(f"the {table} table of the export is empty (nobody with a world rank up to {top_n}), "
                            f"so the {kind} rankings cannot be compared with the WCA's own")
            continue
        world_events = {e for (e, k, r) in kept if k == kind and r == WORLD}
        region_lists = {(e, r) for (e, k, r) in kept if k == kind and r != WORLD}
        events = [] if without else sorted({event_id for event_id, rows in shallow.items() if rows} | world_events)
        for event_id in events:
            compare(event_id, WORLD, listed(kept, event_id, WORLD, top_n), shallow.get(event_id, set()))
        checked_regions = 0
        places = 0          # places of this build's regional rankings that were held against the WCA's
        if check_regions and not without:
            keys = {pair for pair, rows in regional.items() if upto(rows, top_n)} | region_lists
            for event_id, key in sorted(keys):
                places += compare(event_id, key, listed(kept, event_id, key, top_n),
                                  upto(regional.get((event_id, key), set()), top_n))
                checked_regions += 1
            if not places and any(k == kind for (_e, k, _r) in kept):
                # Two empty sides are equal, too. That is what a countries or a persons table without
                # its rows looks like from here: no region, or nobody whose current country is known.
                problems.append(
                    f"the continental and national {kind} rankings could not be compared with the {table} table: "
                    + ("there are none" if not checked_regions else
                       f"none of the {checked_regions} lists anybody under the country the persons table gives them"))
        failed = len(problems) - before
        if not without:
            log(f"checked {kind} rankings against {table}: {len(events)} world"
                + (f", {checked_regions} continental and national ({places:,} places)" if check_regions else "")
                + f" - {'OK' if not failed else f'{failed} MISMATCH(ES)'}")

        # ---- the top M of the deeper files ----
        if deep_n and not without:
            before = len(problems)
            events = sorted(set(world) | world_events)
            for event_id in events:
                if (event_id, WORLD) not in differs:
                    compare(event_id, WORLD, listed(deeper, event_id, WORLD, deep_n), world.get(event_id, set()),
                            f", top {deep_n}")
            keys = sorted(set(regional) | region_lists) if check_regions else []
            places = 0
            for event_id, key in keys:
                if (event_id, key) not in differs:
                    places += compare(event_id, key, listed(deeper, event_id, key, deep_n),
                                      regional.get((event_id, key), set()), f", top {deep_n}")
            failed = len(problems) - before
            # No second look for a comparison of nobody: a longer list holds the people of the shorter
            # one and more, so there are places here whenever there were some above - unless every
            # such list differed there, and then it has been reported.
            log(f"checked {kind} rankings of the top {deep_n} against {table}: {len(events)} world"
                + (f", {len(keys)} continental and national ({places:,} places)" if check_regions else "")
                + f" - {'OK' if not failed else f'{failed} MISMATCH(ES)'}")

        # ---- everybody: the complete lists that follow from the everyone files ----
        if standings is not None:
            before = len(problems)
            compared = 0
            unread = 0
            events = sorted(set(everybody) | {e for (e, k) in standings if k == kind})
            for event_id in events:
                standing = standings.get((event_id, kind), ((), (), ()))
                if standing is None:
                    unread += 1
                    continue            # the file does not decode, and check_everyone() has said so
                if without:
                    standing = standing_without(export, event_id, kind, standing, without)
                expected = ExpectedRanks(export, regions, standing)
                waiting = set(expected.world)       # the people of the file whom the table has not mentioned yet
                reported = {key for (e, key) in differs if e == event_id}
                wrong, only_theirs = [], []
                for person, best, world_rank, continent_rank, country_rank in zip(
                        *everybody.get(event_id, ((), (), (), (), ()))):
                    if person not in waiting:       # nobody the file knows, or a second row for the same person
                        only_theirs.append(export.person_ids[person] if person >= 0 else strangers[-person - 1])
                        continue
                    waiting.discard(person)
                    compared += 1
                    mine = expected.row(person)
                    same = WORLD in reported or (best == mine[0] and world_rank == mine[1])
                    if check_regions and mine[2] and mine[2] not in reported:
                        same = same and continent_rank == mine[3]
                    if check_regions and which == "all" and mine[4] and mine[4] not in reported:
                        same = same and country_rank == mine[5]
                    if not same:
                        wrong.append((export.person_ids[person], (best, world_rank, continent_rank, country_rank),
                                      (mine[0], mine[1], mine[3], mine[5])))
                only_mine = sorted(export.person_ids[person] for person in waiting)
                if wrong or only_theirs or only_mine:
                    problems.append(
                        f"{event_id} {kind}, everybody: {len(wrong):,} row(s) of the WCA table differ from the "
                        f"everyone file {sorted(wrong)[:3]} (person, then best / world / continent / country rank "
                        f"there and here), {len(only_theirs):,} person(s) only in the WCA table "
                        f"{sorted(only_theirs)[:5]}, {len(only_mine):,} only in the everyone file {only_mine[:5]}")
            failed = len(problems) - before
            log(f"checked everybody's {kind} bests against {table}"
                + (f", without {len(without)} competition(s) the table lacks" if without else "")
                + f": {compared:,} people in {len(events) - unread} event(s)"
                + (f" ({unread} left out: the everyone file cannot be read)" if unread else "")
                + f" - {'OK' if not failed else f'{failed} MISMATCH(ES)'}")
    return problems


def late_competitions(export: Export, standings: dict) -> set:
    """The competitions whose results the ranks tables of this export do not have yet.

    The WCA works out its ranks tables some time after results are posted, and an export that is
    made in between has the new results without their ranks. Then nobody is worse here than in
    the tables, and whoever is better has the better results from the competitions in question.

    Returns the indexes of the competitions at which somebody has a result that beats the best the
    table gives them (any result, for somebody the table does not list in that event): the fewest
    competitions the tables can be missing. Whether that is all there is to the difference is for
    verify_against_wca_ranks(..., without=...) to say. The answer is empty when the tables do not
    simply lag: nobody is better here, a table knows a better result or a person that this build
    does not (no missing competition explains that), a table or an everyone file is missing, or
    more than MAX_LATE_COMPETITIONS competitions would have to be missing.
    """
    late = set()
    for kind, table in (("single", "ranks_single"), ("average", "ranks_average")):
        if find_member(export.zf, table) is None:
            return set()
        theirs = {}         # event -> {person: the best the table gives them}
        text, index = open_table(export.zf, table)
        k_best, k_person, k_event = columns(index, table, "best", "person_id", "event_id")
        need = max(k_best, k_person, k_event)
        with text:
            for line in text:
                f = line.rstrip("\r\n").split("\t")
                if len(f) <= need:
                    continue
                person = export.person_index.get(f[k_person])
                if person is None:
                    return set()                    # somebody this build has no result for
                theirs.setdefault(f[k_event], {})[person] = to_int(f[k_best])
        for event_id in sorted(set(theirs) | {e for (e, k) in standings if k == kind}):
            standing = standings.get((event_id, kind))
            if standing is None:
                return set()                        # no everyone file to go by
            mine = {}
            for person, _country, best in zip(*standing):
                if best < mine.get(person, best + 1):
                    mine[person] = best
            table_bests = theirs.get(event_id, {})
            if any(best < mine.get(person, 0) or person not in mine for person, best in table_bests.items()):
                return set()                        # the table is ahead of this build somewhere
            beaten = {person: table_bests.get(person) for person, best in mine.items()
                      if best != table_bests.get(person)}
            if not beaten:
                continue
            ev = export.rows[event_id]
            values = ev.best if kind == "single" else ev.avg
            people, comps = ev.person, ev.comp
            for row in range(len(ev)):
                person = people[row]
                if person in beaten and values[row] > 0 and (beaten[person] is None or values[row] < beaten[person]):
                    late.add(comps[row])
    return late if len(late) <= MAX_LATE_COMPETITIONS else set()


def standing_without(export: Export, event_id: str, kind: str, standing: tuple, without: set) -> tuple:
    """A standing of check_everyone() as it would be had the competitions `without` not been held.

    Only the bests of the people who took part in one of those competitions are worked out anew,
    from the rows of the event; everybody else keeps what the everyone file says, so that it is
    still the file that is held against the WCA's table.
    """
    ev = export.rows[event_id]
    values = ev.best if kind == "single" else ev.avg
    people, countries, comps = ev.person, ev.ctry, ev.comp
    width = len(export.country_ids)
    touched = {people[row] * width + countries[row] for row in range(len(ev))
               if comps[row] in without and values[row] > 0}
    if not touched:
        return standing
    left = {}           # person and country -> their best at the other competitions
    for row in range(len(ev)):
        key = people[row] * width + countries[row]
        if key in touched and comps[row] not in without and 0 < values[row] < left.get(key, values[row] + 1):
            left[key] = values[row]
    owners, where, bests = array.array("i"), array.array("i"), array.array("q")
    for person, country, best in zip(*standing):
        key = person * width + country
        if key in touched:
            best = left.get(key)
            if best is None:
                continue                            # all their results in this event are from those competitions
        owners.append(person)
        where.append(country)
        bests.append(best)
    return owners, where, bests


def check_people(export: Export, kept: dict, deeper: dict) -> list[str]:
    """Everybody a ranking lists, in a standard or in a deeper file, must have a row in the persons table.

    Without one a person would be shown under the name of their first result, and for somebody
    without a current country the WCA's regional ranks cannot be compared: both sides leave them out.
    The everyone files name nobody, so somebody who is in those only is worth a line in the log.
    """
    if not export.fallback_name:
        return []
    listed = set()      # person indexes
    for rows_by_key in (kept, deeper):
        for (event_id, _kind, _region), rows in rows_by_key.items():
            person = export.rows[event_id].person
            listed.update(person[row] for row in rows)
    missing = sorted(pid for pid in (export.person_ids[p] for p in listed) if pid in export.fallback_name)
    if not missing:
        log(f"WARNING: the persons table lacks {len(export.fallback_name):,} of the people who have results; "
            "none of them is in a ranking")
        return []
    return [f"the persons table lacks {len(missing):,} of the {len(listed):,} people in the rankings, e.g. "
            f"{missing[:5]}: they would be shown under the name of their first result, and the WCA's regional "
            "ranks cannot be compared for somebody without a current country"]


def pick_day(rng: random.Random, ev: EventRows, rows: list[int], last_day: int) -> int:
    """A day on which to test the table made of `rows` (chronological).

    A mistake shows where a table changes, so most draws are a day on which it changes or the day
    before one; the rest are the two ends of the period and days spread evenly over all of it.
    """
    if not rows:
        return last_day
    first = ev.eday[rows[0]]
    roll = rng.random()
    if roll < 0.06:
        return first                                    # the very first day of the table
    if roll < 0.10:
        return first - 1                                # the day before: must be empty
    if roll < 0.18:
        return last_day                                 # the export date
    if roll < 0.45:
        return ev.eday[rng.choice(rows)]                # a day on which the table changes
    if roll < 0.65:
        return ev.eday[rng.choice(rows)] - 1            # the day before such a change
    return rng.randint(first, last_day)                 # any day


def run_selftest(export: Export, regions: Regions, kept: dict, records: dict, top_n: int, samples: int,
                 seed: int, last_day: int, deeper: dict | None = None, deep_n: int = 0,
                 everyone: dict | None = None, countries: dict | None = None, competitions: tuple | None = None):
    """Compare the data against brute force on random samples.

    `samples` rankings of the standard size for random (event, kind, region, day) combinations and
    the record holders of every region on a few days; with deeper files a fifth as many rankings
    of a larger size; with everyone files the places and crossing days of selftest_lookups(); with
    competition files (`competitions`: the sheets, the text of every file and the text of their
    index) the psych sheets of selftest_sheets().

    Returns (problems, reference): `reference` holds what the brute-force passes found, in the form
    fixtures_payload() needs to write the --fixtures file.
    """
    rng = random.Random(seed)
    problems = []
    reference = {"rankings": [], "records": [], "deepRankings": [], "places": [], "crossings": []}
    keys = sorted(kept)
    if not keys or samples <= 0:
        return problems, reference

    world_keys = [key for key in keys if key[2] == WORLD]
    region_keys = [key for key in keys if key[2] != WORLD]
    plan = list(world_keys)                         # every event and kind once for the world ...
    while len(plan) < samples:                      # ... then mostly continents and countries
        pool = region_keys if region_keys and rng.random() < 0.85 else world_keys
        plan.append(rng.choice(pool))
    if len(plan) > samples:
        plan = rng.sample(plan, samples)

    def identify(ev: EventRows, ranking: list) -> list:
        # The result id tells the rounds of a competition apart: it decides which solves and which
        # record marker the site shows next to a value.
        return sorted((rank, export.person_ids[p], v, export.comp_ids[ev.comp[row]], ev.rid[row])
                      for rank, p, v, row in ranking)

    for number, (event_id, kind, region) in enumerate(plan, 1):
        ev = export.rows[event_id]
        values = ev.best if kind == "single" else ev.avg
        rows = kept[(event_id, kind, region)]
        day = pick_day(rng, ev, rows, last_day)
        members = None if region == WORLD else regions.members[region]
        truth = brute_force_ranking(export, ev, values, day, top_n, members)
        mine = ranking_from_kept(ev, rows, values, day, top_n)
        want = identify(ev, truth)
        got = identify(ev, mine)
        if want != got:
            diff_want = [x for x in want if x not in got][:3]
            diff_got = [x for x in got if x not in want][:3]
            problems.append(f"{event_id} {kind} {region} on {iso_day(day)}: brute force has {diff_want}, "
                            f"pruned data gives {diff_got} (rank, person, value, competition, result id)")
        reference["rankings"].append((event_id, kind, region, day, [(rank, row) for rank, _p, _v, row in truth]))
        if number % 20 == 0 or number == len(plan):
            log(f"  self-test rankings {number}/{len(plan)} ({len(problems)} problem(s))")

    # Record holders of every region on a few random days.
    record_keys = sorted(records)
    for number in range(1, max(4, samples // 12) + 1 if record_keys else 1):
        event_id, kind = rng.choice(record_keys)
        ev = export.rows[event_id]
        values = ev.best if kind == "single" else ev.avg
        rows = records[(event_id, kind)]
        day = pick_day(rng, ev, rows, last_day)
        truth = brute_force_records(regions, ev, values, day)
        mine = records_from_rows(export, regions, ev, rows, values, day)
        if truth != mine:
            wrong = sorted(key for key in set(truth) | set(mine) if truth.get(key) != mine.get(key))
            problems.append(f"records of {event_id} {kind} on {iso_day(day)} differ for {wrong[:6]}")
        reference["records"].append({
            "event": event_id,
            "type": kind,
            "day": day,
            "date": iso_day(day),
            "best": {key: [value, sorted(export.person_ids[p] for p in holders)]
                     for key, (value, holders) in sorted(truth.items())},
        })
    log(f"  self-test records {len(reference['records'])} day(s) ({len(problems)} problem(s) in total)")

    # Rankings of a larger size, rebuilt from the rows of the deeper files. This part and the next
    # draw from generators of their own: what a seed stands for in one part does not depend on how
    # many random numbers the parts before it happened to use.
    if deep_n:
        rng = random.Random(f"{seed} deeper")
        deeper = deeper or {}
        with_file = [key for key in keys if key in deeper]
        # The first one is the longest list there is: the world at the full size on the export
        # date. After that the regions take turns, so that every seed tests each kind of them: a
        # continent, a country that has a deeper file, the world again and a region without a
        # deeper file - it has to serve the larger sizes from its standard file.
        turns = ([key for key in with_file if regions.level(key[2]) == "continent"],
                 [key for key in with_file if regions.level(key[2]) == "country"],
                 [key for key in with_file if key[2] == WORLD] or world_keys,
                 [key for key in keys if key not in deeper])
        for number in range(1, max(2, samples // 5) + 1):
            key = rng.choice(turns[2] if number == 1 else (turns[(number - 2) % 4] or with_file or keys))
            event_id, kind, region = key
            ev = export.rows[event_id]
            values = ev.best if kind == "single" else ev.avg
            rows = deeper.get(key) or kept[key]
            # Four in ten have the full size M, some the smallest size the standard files do not
            # serve (N + 1), the others any size in between.
            roll = rng.random()
            size = deep_n if number == 1 or roll < 0.4 else top_n + 1 if roll < 0.55 else rng.randint(top_n + 1, deep_n)
            day = last_day if number == 1 else pick_day(rng, ev, rows, last_day)
            members = None if region == WORLD else regions.members[region]
            truth = brute_force_ranking(export, ev, values, day, size, members)
            mine = ranking_from_kept(ev, rows, values, day, size)
            want = identify(ev, truth)
            got = identify(ev, mine)
            if want != got:
                diff_want = sorted(set(want) - set(got))[:3]
                diff_got = sorted(set(got) - set(want))[:3]
                problems.append(f"{event_id} {kind} {region} on {iso_day(day)}, top {size}: brute force has "
                                f"{diff_want}, the rows of the deeper list give {diff_got} (rank, person, value, "
                                "competition, result id)")
            reference["deepRankings"].append((event_id, kind, region, day, size,
                                              [(rank, row) for rank, _p, _v, row in truth]))
        log(f"  self-test rankings of a larger size {len(reference['deepRankings'])} "
            f"({len(problems)} problem(s) in total)")

    if everyone:
        problems += selftest_lookups(export, regions, kept, deeper or {}, everyone, countries or {}, samples, seed,
                                     last_day, reference)
        log(f"  self-test places {len(reference['places'])} and crossing days {len(reference['crossings'])} "
            f"({len(problems)} problem(s) in total)")

    if competitions is not None:
        sheets, texts, index_text = competitions
        without_average = {event_id for event_id in sheets.events if (event_id, "average", WORLD) not in kept}
        sheet_problems, reference["sheets"] = selftest_sheets(export, sheets, texts, index_text, without_average,
                                                              samples, seed)
        problems += sheet_problems
        log(f"  self-test psych sheets {len(reference['sheets'])}, and the events of every competition "
            f"({len(problems)} problem(s) in total)")
    return problems, reference


def selftest_lookups(export: Export, regions: Regions, kept: dict, deeper: dict, everyone: dict, countries: dict,
                     samples: int, seed: int, last_day: int, reference: dict) -> list[str]:
    """The part of the self-test that looks things up in the everyone files.

    For max(4, samples // 2) combinations of event, kind, region and day it asks for the place of
    seven values, and for max(2, samples // 6) combinations of event, kind and region for the
    crossing days of six; the world, the continents and the countries take turns. The values are
    a mix: results that occur in the region (so that places are shared), their neighbours, one
    better than everything the region ever saw and one worse.
    The answers are read from the text of the files with the functions the page has as well, and
    compared with a pass over all results. What brute force found is added to `reference`.
    """
    rng = random.Random(f"{seed} lookups")
    problems = []
    keys = sorted(key for key in kept if key[:2] in everyone)
    world_keys = [key for key in keys if key[2] == WORLD]
    if not world_keys:
        return problems
    # The regions take turns, so that every seed asks about each kind of them: the world, a
    # continent (several countries, and people who count for it with more than one segment) and
    # countries - each as likely as any other, so most of them small. A build without national
    # or continental rankings asks about the next larger kind of region instead.
    continent_keys = [key for key in keys if regions.level(key[2]) == "continent"] or world_keys
    country_keys = [key for key in keys if regions.level(key[2]) == "country"] or continent_keys
    turns = (world_keys, continent_keys, country_keys, country_keys)
    plan = []           # (key, what to ask)
    for number in range(max(4, samples // 2)):
        if number < 2:  # the world on the first day of an event, and on the export date
            plan.append((rng.choice(world_keys), "first day" if number == 0 else "last day"))
        else:           # then a continent, two countries, the world, a continent ...
            plan.append((rng.choice(turns[(number - 1) % 4]), "a day"))
    for number in range(max(2, samples // 6)):
        plan.append((rng.choice(turns[number % 4]), "crossings"))
    # File after file, so that only one of them is held decoded at a time (the sort is stable:
    # within a file the questions stay in the order they were drawn).
    plan.sort(key=lambda item: item[0][:2])

    def some_result(ev: EventRows, values: array.array, members: set | None, otherwise: int) -> int:
        for _ in range(200):
            row = rng.randrange(len(ev))
            if values[row] > 0 and (members is None or ev.ctry[row] in members):
                return values[row]
        return otherwise

    current, data = None, None
    for key, what in plan:
        event_id, kind, region = key
        if key[:2] != current:
            current = key[:2]
            try:
                data = prepare_everyone(json.loads(everyone[current].text))
            except ValueError:
                data = None             # check_everyone() has reported this file
        if data is None:
            continue
        ev = export.rows[event_id]
        values = ev.best if kind == "single" else ev.avg
        rows = deeper.get(key) or kept[key]
        members = None if region == WORLD else regions.members[region]
        flags = members_of(data, countries, region)
        lowest, highest = result_range(ev, values, members)
        if what == "crossings":
            near = values[rng.choice(rows)]         # a result that once stood high in the region
            for value in (lowest, highest + 1, max(1, near - 1), near, near + 1,
                          some_result(ev, values, members, near)):
                truth = brute_force_crossings(ev, values, value, members)
                mine = crossing_days(data, flags, value)
                if mine != truth:
                    where = next((i for i, (a, b) in enumerate(zip(mine, truth)) if a != b), min(len(mine), len(truth)))
                    problems.append(f"{event_id} {kind} {region}: {len(truth):,} people were better than {value} at "
                                    f"some time by brute force, {len(mine):,} by the everyone file; the lists of "
                                    f"their first days differ from position {where} on")
                reference["crossings"].append({"event": event_id, "type": kind, "region": region, "value": value,
                                               "count": len(truth), "days": truth[:CROSSING_DAYS_SAVED]})
            continue
        day = ev.eday[rows[0]] if what == "first day" else last_day if what == "last day" else pick_day(rng, ev, rows, last_day)
        ordered = sorted(brute_force_bests(ev, values, day, members).values())
        # Two values people hold on that day (the more people share one, the likelier it is drawn)
        # and the best of the day; before the first result of the region any value will do.
        near, other = (rng.choice(ordered) if ordered else rng.randint(lowest, highest) for _ in range(2))
        for value in (max(1, lowest - 1), highest + 1, max(1, near - 1), near, near + 1, other,
                      ordered[0] if ordered else lowest):
            better = bisect.bisect_left(ordered, value)
            truth = (better, bisect.bisect_right(ordered, value) - better, len(ordered))
            mine = place_of(data, flags, day, value)
            if mine != truth:
                problems.append(f"{event_id} {kind} {region} on {iso_day(day)}: for the value {value} brute force "
                                f"counts {truth}, the everyone file gives {mine} (better, equal, everybody)")
            reference["places"].append({"event": event_id, "type": kind, "region": region, "day": day,
                                        "date": iso_day(day), "value": value, "better": truth[0], "equal": truth[1],
                                        "total": truth[2]})
    return problems


def selftest_sheets(export: Export, sheets: psych_sheets.Sheets, texts: list, index_text: str, without_average: set,
                    samples: int, seed: int) -> tuple[list[str], list]:
    """The part of the self-test that puts psych sheets together a second time.

    max(6, samples // 3) sheets - Sheets.samples() says which kinds take turns - are worked out
    from nothing but the lines of the results table (psych_sheets.brute_force_sheets) and compared
    with what the text of their competition files says. The same pass over the table tells which
    events every competition has rows in; that is compared with the whole index.

    Returns (problems, what brute force found, in the form of the --fixtures file): a sheet there
    is {"competition", "event", "start", "rows"}, a row [WCA id, best single before the
    competition, its world rank, best average, its world rank, place finished], ascending by WCA
    id. "start" is the first day of the competition; the sheet looks back from the day before.
    """
    rng = random.Random(f"{seed} sheets")
    retired = {event_id for event_id in sheets.events
               if export.events.get(event_id, {}).get("rank", 10 ** 6) >= RETIRED_RANK}
    # Dual rounds are rare and their places are worked out here, not read: a sheet of theirs is always among the samples.
    rounds, dual = export.round_rows, set()
    if export.dual and rounds is not None:
        dual = {(export.comp_ids[rounds.comp[row]], rounds.event_ids[rounds.event[row]]) for row in export.dual.place}
    wanted = sheets.samples(rng, max(6, samples // 3), retired, without_average, dual)
    dates = {comp_id: (export.comp_start[comp], export.comp_end[comp]) for comp_id, comp in export.comp_index.items()}
    text, column = open_table(export.zf, "results")
    with text:
        truth, held = psych_sheets.brute_force_sheets(text, column, wanted, sheets.events, dates, export.round_rank)
    position = {comp_id: k for k, comp_id in enumerate(sheets.ids())}

    def competition_of(comp_id: str) -> psych_sheets.Competition:
        return psych_sheets.prepare_competition(json.loads(texts[position[comp_id]]), SCHEMA_VERSION)

    try:
        index = psych_sheets.prepare_index(json.loads(index_text), SCHEMA_VERSION)
        refused = {comp_id for ids in sheets.refused.values() for comp_id in ids}
        problems = psych_sheets.differences(wanted, truth, held, index, competition_of, refused)
    except ValueError as error:
        # The check of the files has said what is wrong with the file; this says what follows from it.
        problems = [f"the psych sheets of the self-test cannot be read from the competition files: {error}"]
    reference = [{"competition": comp_id, "event": event_id, "start": dates[comp_id][0],
                  "rows": [row[:6] for row in truth[(comp_id, event_id)]]} for comp_id, event_id in wanted]
    return problems, reference


def reference_averages(export: Export, reference: dict) -> set[int]:
    """Result ids of the averages among the self-test's reference rows (their solves go into the fixtures)."""
    return {export.rows[sample[0]].rid[row]
            for sample in reference["rankings"] + reference["deepRankings"] if sample[1] == "average"
            for _rank, row in sample[-1]}


def reference_rounds(reference: dict) -> set[int]:
    """Result ids of the rounds among the self-test's reference rows (their attempts go into the fixtures)."""
    return {row[9] for sample in reference.get("histories", ()) for row in sample["rounds"] if len(row) > 9}


def fixtures_payload(export: Export, reference: dict, attempts: dict, top_n: int, seed: int, deep_n: int = 0) -> dict:
    """The --fixtures file: the brute-force answers of the self-test, for tests/check_engine.mjs.

    A ranking row is [rank, WCA id, value, competition id, country id, record marker, solves]. The
    marker is "" when the result carries none; solves are listed for the rows of an average ranking
    and null for the rows of a single ranking, as in the data files. "deepRankings" are rankings
    of a larger size, each with its size as "top"; "places" and "crossings" are what the lookup in
    the everyone files has to answer (see selftest_lookups). "sheets" are psych sheets (see
    selftest_sheets); the key is only there for a build with competition files. "profiles" and
    "histories" are what Profiles.samples() and History.samples() say they are; a round of
    "histories" that comes with the id of its result gets all of its attempts in place of the id, in
    their order ([] where the attempts table has none).
    """
    def rows_of(event_id: str, kind: str, ranking: list) -> list:
        ev = export.rows[event_id]
        values, marks = (ev.best, ev.rs) if kind == "single" else (ev.avg, ev.ra)
        return [[rank, export.person_ids[ev.person[row]], values[row], export.comp_ids[ev.comp[row]],
                 export.country_ids[ev.ctry[row]], export.markers[marks[row]],
                 attempts.get(ev.rid[row], []) if kind == "average" else None]
                for rank, row in ranking]

    rankings = [{"event": event_id, "type": kind, "region": region, "day": day, "date": iso_day(day),
                 "rows": rows_of(event_id, kind, ranking)}
                for event_id, kind, region, day, ranking in reference["rankings"]]
    deep_rankings = [{"event": event_id, "type": kind, "region": region, "day": day, "date": iso_day(day),
                      "top": size, "rows": rows_of(event_id, kind, ranking)}
                     for event_id, kind, region, day, size, ranking in reference["deepRankings"]]
    payload = {"topN": top_n, "maxTopN": deep_n or top_n, "seed": seed, "rankings": rankings,
               "records": reference["records"], "deepRankings": deep_rankings, "places": reference["places"],
               "crossings": reference["crossings"]}
    if "sheets" in reference:
        payload["sheets"] = reference["sheets"]
    if "profiles" in reference:
        payload["profiles"] = reference["profiles"]
    if "histories" in reference:
        payload["histories"] = [{**sample, "rounds": [row[:9] + [attempts.get(row[9], [])] if len(row) > 9 else row
                                                      for row in sample["rounds"]]}
                                for sample in reference["histories"]]
    return payload


# --------------------------------------------------------------------------
# Writing the site data
# --------------------------------------------------------------------------

def encode_json(payload) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def dump_text(path: str, text: str) -> int:
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    return len(text.encode("utf-8"))


def dump_json(path: str, payload) -> int:
    return dump_text(path, encode_json(payload))


def dump_bytes(path: str, data: bytes) -> int:
    with open(path, "wb") as handle:
        handle.write(data)
    return len(data)


def patiently(action, *args):
    """Call action(*args) with a little patience.

    On Windows a file cannot be replaced or removed while another program has it open - a local web
    server answering a request, a virus scanner. That shows up as PermissionError and is over in a moment.
    """
    for wait in REPLACE_WAITS:
        try:
            return action(*args)
        except PermissionError:
            time.sleep(wait)
    return action(*args)


def replace_file(source: str, target: str) -> None:
    """os.replace with a little patience (see patiently)."""
    patiently(os.replace, source, target)


def remove_quietly(path: str) -> None:
    """Remove a file that may or may not be there; if that does not work it simply stays."""
    try:
        os.remove(path)
    except OSError:
        pass


def keep_copy(path: str, copy: str) -> None:
    """Keep the present version of a file under a second name, from where it can be put back.

    As a hard link where that is possible: nothing is read or written then, which counts with a few
    thousand files that a virus scanner looks at whenever one is opened. As a real copy on a file
    system without hard links (FAT) and for a write-protected file, whose second name Windows would
    refuse to remove again.
    """
    if os.path.lexists(copy):           # left behind by a run that was killed
        os.remove(copy)
    if os.access(path, os.W_OK):
        try:
            os.link(path, copy)
            return
        except OSError:
            pass
    patiently(shutil.copyfile, path, copy)


def write_json(path: str, payload) -> int:
    """Write one JSON file in a single step: under a temporary name first, then moved into place."""
    temporary = path + ".tmp"
    try:
        size = dump_json(temporary, payload)
        replace_file(temporary, path)
    except BaseException:
        remove_quietly(temporary)
        raise
    return size


class OutputFiles:
    """The files of one build.

    add() writes a file next to its final place as <name>.tmp; commit() swaps all of them in, in the
    order they were added. A run that fails before commit() therefore leaves the previous data as
    it was, and so does one that fails in the middle of it: the files already swapped in get their
    previous version back. Leaving the `with` block removes whatever temporary file is still around.
    """

    def __init__(self, out_dir: str) -> None:
        self.out_dir = out_dir
        self.written = set()                    # relative paths with forward slashes, e.g. "333/world.json"
        self.waiting = collections.deque()      # (temporary path, final path) of files not yet swapped in
        self.new_folders = []                   # folders this run created

    def __enter__(self) -> OutputFiles:
        return self

    def __exit__(self, *_exc) -> None:
        self.discard()

    def add(self, relative: str, payload) -> int:
        """Write one file under its temporary name; returns its size in bytes."""
        return self.write(relative, dump_json, payload)

    def add_text(self, relative: str, text: str) -> int:
        """The same for a file whose JSON text is at hand already (the everyone and the competition files)."""
        return self.write(relative, dump_text, text)

    def add_bytes(self, relative: str, data: bytes) -> int:
        """The same for a file that is no text (the columns of the statistics, and the solves of everybody's rounds)."""
        return self.write(relative, dump_bytes, data)

    def write(self, relative: str, dump, content) -> int:
        """Make room for one file of the build and write it with dump(temporary name, content).

        Every file of a build comes through here, whatever its kind: a name this script does not
        give its files is refused, and a file that cannot be written ends the run with one line.
        """
        if not GENERATED_FILE.fullmatch(relative):
            raise SystemExit(f"Refusing to write '{relative}': this script only writes meta.json, manifest.json, "
                             "<event>/<region>.json, <event>/<region>.deep.json, <event>/everyone.<kind>.json, "
                             "competitions/<id>.json and the files of stats/, with event ids made of digits and lower-case letters and "
                             "competition ids made of ASCII letters and digits. The export may have changed.")
        path = os.path.join(self.out_dir, *relative.split("/"))
        if os.path.lexists(path) and not os.path.isfile(path):
            raise SystemExit(f"Cannot write {path}: something that is not a file is in the way. "
                             f"Nothing was changed in {self.out_dir}.")
        try:
            for folder in (self.out_dir, os.path.dirname(path)):
                if not os.path.isdir(folder):
                    os.makedirs(folder)
                    self.new_folders.append(folder)
            self.waiting.append((path + ".tmp", path))
            self.written.add(relative)
            return dump(path + ".tmp", content)
        except OSError as error:
            # A file where a folder belongs, a folder called <name>.tmp, a full disk ... No file has been
            # swapped in yet, and leaving the `with` block removes the temporary ones.
            raise SystemExit(f"Cannot write {path}: {error}. Nothing was changed in {self.out_dir}.")

    def commit(self) -> None:
        """Swap every file in. The caller adds meta.json and manifest.json last, so they are replaced last.

        Until all of them are in place, the previous version of each file stays next to it as
        <name>.old.tmp (see keep_copy), to undo the swap should one file refuse to be replaced.
        """
        undo = []       # (path, where its previous version is or None for a new file) of the files already swapped in
        kept = []       # every previous version that was set aside
        try:
            while self.waiting:
                temporary, path = self.waiting[0]
                previous = None
                if os.path.isfile(path):
                    previous = path + ".old.tmp"
                    kept.append(previous)
                    keep_copy(path, previous)
                replace_file(temporary, path)
                undo.append((path, previous))
                self.waiting.popleft()
        except BaseException as error:
            restored = self.roll_back(undo)
            if isinstance(error, OSError):      # a file that stays in use or is write-protected, something in the way
                raise SystemExit(f"Cannot replace {self.waiting[0][1]}: {error}. " + (
                    f"Nothing was changed in {self.out_dir}." if restored else
                    f"{self.out_dir} now holds files of two builds: run the build again."))
            raise
        finally:
            for previous in kept:       # no longer needed, one way or the other; what resists, the next run removes
                remove_quietly(previous)
        self.new_folders.clear()

    def roll_back(self, undo: list) -> bool:
        """Give the files commit() has already replaced their previous version back, the last one first.

        Returns whether that worked for all of them.
        """
        total = len(undo)
        try:
            while undo:
                path, previous = undo[-1]
                if previous is None:
                    patiently(os.remove, path)
                else:
                    replace_file(previous, path)
                undo.pop()
        except OSError as error:
            log(f"WARNING: could not put the previous {undo[-1][0]} back ({error})")
        finally:
            if undo:
                log(f"WARNING: stopped while replacing the files in {self.out_dir}: it now holds files of two "
                    "builds. Run the build again.")
            else:
                log(f"NOTE: stopped while replacing the files in {self.out_dir}; "
                    + (f"the {total} already replaced were put back, so" if total else "none had been replaced yet, so")
                    + " the folder is as it was before this run.")
        return not undo

    def discard(self) -> None:
        """Remove what a failed run would leave behind: temporary files and the still empty folders it made."""
        while self.waiting:
            remove_quietly(self.waiting.popleft()[0])
        while self.new_folders:
            try:
                os.rmdir(self.new_folders.pop())
            except OSError:
                pass


def build_file(export: Export, event_id: str, region: str, rows_by_kind: dict, attempts: dict | None) -> dict:
    """The payload of one data file: a table per kind plus the people and competitions they mention."""
    ev = export.rows[event_id]
    persons, comps, countries = {}, {}, {}      # global index -> local index (insertion ordered)
    # is_own_file() recognises a generated file by these first three keys, in this order.
    payload = {"schema": SCHEMA_VERSION, "event": event_id, "region": region}
    for kind in ("single", "average"):
        rows = rows_by_kind.get(kind) or []
        if not rows:
            payload[kind] = None
            continue
        values = ev.best if kind == "single" else ev.avg
        marks = ev.rs if kind == "single" else ev.ra
        table = {"p": [], "v": [], "c": [], "k": [], "m": []}
        if kind == "average" and attempts is not None:
            table["a"] = []
        for row in rows:
            table["p"].append(persons.setdefault(ev.person[row], len(persons)))
            table["v"].append(values[row])
            table["c"].append(comps.setdefault(ev.comp[row], len(comps)))
            table["k"].append(countries.setdefault(ev.ctry[row], len(countries)))
            table["m"].append(marks[row])
            if "a" in table:
                table["a"].append(attempts.get(ev.rid[row], []))
        payload[kind] = table
    payload["markers"] = export.markers
    payload["countries"] = [export.country_ids[c] for c in countries]
    payload["persons"] = [[export.person_ids[p], export.person_name(p)] for p in persons]
    payload["comps"] = [[export.comp_ids[c], export.comp_names[c], export.comp_start[c], export.comp_end[c]]
                        for c in comps]
    return payload


def previous_files(out_dir: str) -> list[str]:
    """Relative paths of the files earlier runs of this script wrote into out_dir.

    Read from the manifest.json of the previous run: its own files ("files") and those of still
    earlier runs that it set out to remove ("obsolete" - one of them may have been in use at that
    moment and still be there). The answer is not trusted: stale_files() looks at every name before
    anything is deleted.
    """
    try:
        with open(os.path.join(out_dir, "manifest.json"), encoding="utf-8") as handle:
            manifest = json.load(handle)
        files = manifest.get("files") if isinstance(manifest, dict) else None
        if isinstance(files, list):
            obsolete = manifest.get("obsolete")
            return [name for name in files + (obsolete if isinstance(obsolete, list) else [])
                    if isinstance(name, str)]
    except (OSError, ValueError, RecursionError):
        pass
    try:        # the first version of this script wrote data/<event>.json and no manifest
        with open(os.path.join(out_dir, "meta.json"), encoding="utf-8") as handle:
            old = json.load(handle)
        if isinstance(old, dict) and old.get("schema") == 1 and isinstance(old.get("events"), list):
            return [f"{event['id']}.json" for event in old["events"]
                    if isinstance(event, dict) and isinstance(event.get("id"), str)]
    except (OSError, ValueError, RecursionError):
        pass
    return []


def is_own_file(path: str, relative: str) -> bool:
    """True when the file begins the way this script begins the file of that name.

    build_file() starts <event>/<region>.json and <event>/<region>.deep.json with
    {"schema":2,"event":"<event>","region":"<region>", encode_everyone() starts
    <event>/everyone.<kind>.json with {"schema":2,"event":"<event>","kind":"<kind>", the competition
    files (scripts/psych_sheets.py) start with {"schema":2,"id":"<competition id>", and their index
    with {"schema":2,"events":[ and the first version of the script started <event>.json with
    {"schema":1,"event":"<event>",
    """
    event, _slash, name = relative.rpartition(".")[0].rpartition("/")
    if not event:
        start = f'"event":"{name}",'
    elif event == stat_columns.FOLDER:              # scripts/stat_columns.py: its .bin files begin with a line of JSON
        start = f'"stats":"{name}",'
    elif event == psych_sheets.FOLDER:
        start = '"events":[' if name == psych_sheets.INDEX_NAME else f'"id":"{name}",'
    elif event == person_profiles.FOLDER:           # the solves of everybody's rounds are written like the statistics
        start = f'"stats":"{name}",' if relative.endswith(stat_columns.ENDING) else f'"persons":"{name}",'
    elif name.startswith(("everyone.", "owners.", "fast.")):
        start = f'"event":"{event}","kind":"{name.partition(".")[2]}",'
    else:
        region = name[:-len(".deep")] if name.endswith(".deep") else name
        start = f'"event":"{event}","region":"{region}",'
    try:
        with open(path, "rb") as handle:
            head = handle.read(200).decode("utf-8", "replace")
    except OSError:
        return False
    return re.match(r'\{"schema":\d+,' + re.escape(start), head) is not None


def leads_elsewhere(folder: str) -> bool:
    """True when `folder`, a path below an out_dir that os.path.realpath has resolved, is a link to another place."""
    return os.path.normcase(os.path.realpath(folder)) != os.path.normcase(folder)


def stale_files(out_dir: str, before: list[str], written: set) -> list[str]:
    """The files earlier runs wrote that this run did not write again: the ones to delete. Nothing else ever is.

    `before` comes from the previous manifest, which is just a file somebody could have edited. A
    name is only accepted when
      * it has the form of a file this script generates, so it cannot lead out of out_dir,
      * it is no other spelling of a file of this run (file systems may ignore case),
      * a regular file of that name exists, in a folder that really lies inside out_dir (no link
        leading elsewhere), and
      * that file begins the way this script begins the file of that name.
    """
    stale = []
    root = os.path.realpath(out_dir)
    current = {name.lower() for name in written}
    for relative in dict.fromkeys(before):      # every name once, in the order of the list
        if relative.lower() in current or not (GENERATED_FILE.fullmatch(relative) or LEGACY_FILE.fullmatch(relative)):
            continue
        path = os.path.join(root, *relative.split("/"))
        if not os.path.isfile(path) or leads_elsewhere(os.path.dirname(path)):
            continue
        if not is_own_file(path, relative):
            log(f"NOTE: {path} is listed by the previous build but does not look like one of its files; left alone")
            continue
        stale.append(relative)
    return stale


def remove_stale_files(out_dir: str, stale: list[str]) -> list[str]:
    """Delete the files stale_files() picked, and the folders that are empty without them.

    Returns the files that are still there. One that is in use at this moment gets a little
    patience (see patiently); should that not be enough, nothing is lost: manifest.json goes on
    listing the file as obsolete, so the next run tries again.
    """
    left = []
    root = os.path.realpath(out_dir)
    patient = True      # until one file has used up all of the patience: the others then get one attempt each
    for relative in stale:
        path = os.path.join(root, *relative.split("/"))
        try:
            if patient:
                patiently(os.remove, path)
            else:
                os.remove(path)
        except OSError as error:
            patient = False
            left.append(relative)
            log(f"WARNING: could not remove the outdated file {path} ({error}); the next build tries again")
            continue
        if os.path.dirname(path) != root:
            try:
                os.rmdir(os.path.dirname(path))     # only succeeds when the folder is empty
            except OSError:
                pass
    if len(left) < len(stale):
        log(f"removed {len(stale) - len(left)} outdated file(s)")
    return left


def remove_leftover_temporaries(out_dir: str, names) -> None:
    """Remove the temporary files that a run which was killed left in the folders of `names`.

    They are called <name>.tmp (a new file on its way in) and <name>.old.tmp (a previous version kept
    during the swap). `names` are the files of this build and what the previous manifest lists - the
    latter is not trusted, see stale_files(). Only the names this script gives its own temporary
    files are looked for, and only in folders that really lie inside out_dir. Every run of this
    script overwrites such a file without asking, so nothing of anybody else's can be lost here.
    """
    root = os.path.realpath(out_dir)
    for folder in sorted({name.rpartition("/")[0] for name in names if GENERATED_FILE.fullmatch(name)}):
        path = os.path.join(root, folder) if folder else root
        if leads_elsewhere(path):
            continue
        try:
            entries = os.listdir(path)
        except OSError:
            continue
        for entry in entries:
            relative = f"{folder}/{entry}" if folder else entry
            if any(relative.endswith(ending) and GENERATED_FILE.fullmatch(relative[:-len(ending)])
                   for ending in (".old.tmp", ".tmp")) and os.path.isfile(os.path.join(path, entry)):
                remove_quietly(os.path.join(path, entry))


def build_size(kept: dict, deeper: dict, records: dict, everyone: dict | None, top_n: int, deep_n: int,
               levels: str, sheets: psych_sheets.Sheets | None = None) -> dict:
    """How big this build is, in the numbers read_previous_meta() takes from an earlier meta.json.

    `everyone` is None for a build without everyone files (--no-everyone), `deep_n` is 0 for one
    without deeper files (--deep 0): "everyone" and "maxTopN" say so, because a number that is zero
    by choice is another thing than one that has shrunk to zero. `sheets` is None for a build
    without competition files (--no-competitions), and so are its two numbers then.
    """
    return {
        "events": len({event_id for event_id, _kind, _region in kept}),
        "keptRows": sum(len(rows) for (_event_id, _kind, region), rows in kept.items() if region == WORLD),
        "regionRows": sum(len(rows) for rows in kept.values()),
        # The files every build has: one per event and region, one per event that has records, and
        # meta.json. The deeper, the everyone and the competition files come on top of these
        # ("totals.files" of meta.json counts them all); what they hold is compared by other numbers.
        "files": (len({(event_id, region) for event_id, _kind, region in kept})
                  + len({event_id for event_id, _kind in records}) + 1),
        "deepRows": sum(len(rows) for rows in deeper.values()),
        "everyoneRows": sum(item.rows for item in (everyone or {}).values()),
        "everyone": everyone is not None,
        "competitions": None if sheets is None else sheets.count,
        "competitionEntries": None if sheets is None else sheets.entries,
        "topN": top_n,
        "maxTopN": deep_n or top_n,
        "regionLevels": levels,
    }


def read_previous_meta(path: str) -> dict | None:
    """The size of an earlier build, taken from its meta.json: the numbers of build_size().

    The file only serves a plausibility check and is not trusted: whatever is wrong with it means
    "no comparison" (None, with a note in the log), never a crash. A file that lacks only some of
    the further numbers - those for all regions together ("regionRows", "files", "regionLevels"),
    those of the deeper files ("maxTopN", "deepRows"), of the everyone files ("everyoneRows") or of
    the competition files ("competitions", "competitionEntries") - has None in their place;
    shrunk_against() then compares the others. The meta.json of a build by an earlier version of
    this script, which knew none of these files, is such a file.
    """
    def count(value):
        return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None

    try:
        with open(path, encoding="utf-8") as handle:
            meta = json.load(handle)
    except (OSError, ValueError, RecursionError) as error:
        log(f"NOTE: {path} cannot be read ({type(error).__name__}); this build is not compared with the previous one")
        return None
    if not isinstance(meta, dict):
        meta = {}
    events, totals, levels = meta.get("events"), meta.get("totals"), meta.get("regionLevels")
    if not isinstance(totals, dict):
        totals = {}
    size = {
        "events": len(events) if isinstance(events, list) else None,
        "keptRows": count(totals.get("keptRows")),
        "topN": count(meta.get("topN")),
    }
    if None in size.values():
        log(f"NOTE: {path} does not look like a meta.json of this script; this build is not compared with "
            "the previous one")
        return None
    size["regionRows"] = count(totals.get("regionRows"))
    block = meta.get("competitions")
    if not isinstance(block, dict):
        block = {}
    size["competitions"] = count(block.get("count"))
    size["competitionEntries"] = count(block.get("entries"))
    # "totals.files" counts every file of that build. Compared are the files every build has (see
    # build_size), so the deeper and the everyone files its events announce are taken off again,
    # and so are the competition files with their index.
    files = count(totals.get("files"))
    further = sum(len(event[key]) for event in events if isinstance(event, dict)
                  for key in ("deep", "everyone") if isinstance(event.get(key), dict))
    if size["competitions"] is not None:
        further += size["competitions"] + 1
    block = meta.get("persons")        # ... and the files of the competitor profiles
    if isinstance(block, dict):
        further += sum(count(block.get(key)) or 0 for key in ("files", "lists", "identities", "fast"))
    for key in ("history", "stats"):   # ... those of what everybody did round by round, and of the statistics
        block = meta.get(key)
        if isinstance(block, dict):
            further += count(block.get("files")) or 0
            if key == "history" and isinstance(block.get("solves"), dict):     # ... and of the solves of these rounds
                further += count(block["solves"].get("files")) or 0
    size["files"] = files - further if files is not None and files >= further else None
    size["regionLevels"] = levels if isinstance(levels, str) and levels in ("all", "continents", "world") else None
    size["maxTopN"] = count(meta.get("maxTopN"))
    size["deepRows"] = count(totals.get("deepRows"))
    size["everyoneRows"] = count(totals.get("everyoneRows"))
    return size


def shrunk_against(previous: dict, size: dict) -> list[str]:
    """What this build has over MAX_SHRINK_PERCENT less of than the previous one.

    `size` is what build_size() says about this build, `previous` what read_previous_meta() found
    out about the other one. A number is only compared with one that means the same:
      * the events always;
      * the world's rows between two builds of the same top N;
      * the rows and the files of all regions together if the two were also built for the same
        regions (--regions) - a lost continent or country shows there, the world's numbers do not
        change with it. The files are those every build has: deeper, everyone and competition
        files are counted on neither side, so that a build with them can follow one without and
        the other way round;
      * the rows of the deeper files if, on top of that, both builds have such files for the same
        top M (--deep);
      * the entries of the everyone files whenever both builds have such files. They depend on
        neither the size of the lists nor the regions, and no other number follows the results
        table as closely: everybody's first result is an entry, whatever place it took;
      * the competition files and the entries on their sheets whenever both builds have such
        files. They depend on no option either, and they follow what the rankings never see: the
        rows without a successful result, and the competitions table.
    Where the previous build had no deeper, no everyone or no competition files, or this one is
    made without them (--deep 0, --no-everyone, --no-competitions), there is nothing of that kind
    to compare.
    """
    def less(key: str) -> bool:
        return size[key] * 100 < previous[key] * (100 - MAX_SHRINK_PERCENT)

    out = []
    if less("events"):
        out.append(f"{size['events']} event(s), the previous build had {previous['events']}")
    if previous["topN"] != size["topN"]:
        log(f"NOTE: the previous build was a top {previous['topN']}, this one is a top {size['topN']}; "
            "their numbers of rows and files are not compared")
    else:
        if less("keptRows"):
            out.append(f"{size['keptRows']:,} world ranking rows, the previous build had {previous['keptRows']:,}")
        if None in (previous["regionRows"], previous["files"], previous["regionLevels"]):
            log("NOTE: the previous build does not say how many ranking rows and files it had for all regions "
                "together; those numbers are not compared")
        elif previous["regionLevels"] != size["regionLevels"]:
            log(f"NOTE: the previous build was made with --regions {previous['regionLevels']}, this one with "
                f"--regions {size['regionLevels']}; their numbers of rows and files for all regions together are "
                "not compared")
        else:
            if less("regionRows"):
                out.append(f"{size['regionRows']:,} ranking rows for all regions together, the previous build had "
                           f"{previous['regionRows']:,}")
            if less("files"):
                out.append(f"{size['files']:,} files, the previous build had {previous['files']:,} (not counting "
                           "deeper, everyone and competition files)")
            # The previous build had deeper files if it says for which top M and with how many rows,
            # and this one has some if its --deep says so.
            if previous["deepRows"] and (previous["maxTopN"] or 0) > previous["topN"] and size["maxTopN"] > size["topN"]:
                if previous["maxTopN"] != size["maxTopN"]:
                    log(f"NOTE: the deeper files of the previous build were made for the top {previous['maxTopN']}, "
                        f"those of this one are for the top {size['maxTopN']}; their numbers of rows are not compared")
                elif less("deepRows"):
                    out.append(f"{size['deepRows']:,} rows in the deeper files, the previous build had "
                               f"{previous['deepRows']:,}")
    if previous["everyoneRows"] and size["everyone"] and less("everyoneRows"):
        out.append(f"{size['everyoneRows']:,} entries in the everyone files, the previous build had "
                   f"{previous['everyoneRows']:,}")
    if previous["competitions"] is not None and size["competitions"] is not None:
        if less("competitions"):
            out.append(f"{size['competitions']:,} competition files, the previous build had "
                       f"{previous['competitions']:,}")
        if previous["competitionEntries"] is not None and less("competitionEntries"):
            out.append(f"{size['competitionEntries']:,} entries on the sheets of the competition files, the previous "
                       f"build had {previous['competitionEntries']:,}")
    return out


def pending_competitions(export: Export, last_day: int) -> dict | None:
    """Competitions that are over but whose results are not in the export yet (meta.json "pending").

    Counted are competitions that are not cancelled, have no result row at all and ended in the
    PENDING_WINDOW days up to and including `last_day`. From the earliest of those end days on the
    rankings are provisional: they change once the results arrive. Older competitions without
    results rarely get any, and competitions that end after `last_day` do not matter yet.

    "days" lists [end day, competitions that ended on it] in ascending order: the page counts from
    it how many results were still missing on the day it shows.
    """
    days = [export.comp_end[index] for comp_id, index in export.comp_index.items()
            if last_day - PENDING_WINDOW <= export.comp_end[index] <= last_day
            and not export.comp_cancelled[index] and comp_id not in export.result_comps]
    if not days:
        return None
    per_day = collections.Counter(days)
    return {"competitions": len(days), "fromDay": min(days), "toDay": max(days),
            "days": [[day, per_day[day]] for day in sorted(per_day)]}


def competition_sheets(export: Export, events: list) -> psych_sheets.Sheets:
    """The psych sheets of every competition, made of the rows the loader set aside (see scripts/psych_sheets.py).

    `events` are the events of the site, in its order: only they have sheets.
    """
    sheets = psych_sheets.Sheets(export.taking_part, events, export.comp_ids, export.comp_start, export.comp_end,
                                 export.round_rank, export.person_index)
    if export.with_stats or export.with_history:
        # The attempts of every row are looked up by it, for the statistics and for the solves of everybody's rounds.
        export.result_ids = export.taking_part.result
    export.taking_part = None           # seven million rows that nothing else needs
    for position, event_id in enumerate(events):
        ev = export.rows[event_id]
        sheets.rank_event(position, ev.person, ev.eday, ev.best, ev.avg)
    log(f"psych sheets: {sheets.blocks:,} at the {sheets.count:,} competitions that have results, with "
        f"{sheets.entries:,} entries on them")
    if sheets.mixed:
        examples = ", ".join(f"{person_id} at {comp_id} ({' / '.join(found)})"
                             for comp_id, person_id, found in sheets.mixed[:5])
        log(f"NOTE: {len(sheets.mixed)} time(s) the rows of one person at one competition name more than one "
            f"country: {examples}. The file of the competition has the first of them")
    if sheets.other_events:
        log(f"NOTE: {sum(sheets.other_events.values()):,} result row(s) are on no sheet: nobody has a successful "
            f"result in {sorted(sheets.other_events)[:5]} yet, so the site does not have such an event")
    return sheets


def competition_problems(export: Export, sheets: psych_sheets.Sheets) -> list[str]:
    """What the export lacks for the competition files; every entry is a failed check (see Sheets.problems)."""
    country_names = {country_id: info[0] for country_id, info in export.countries.items()}
    return sheets.problems(export.comp_countries, country_names, export.current_name, export.comp_undated)


def competition_files(export: Export, sheets: psych_sheets.Sheets) -> tuple[list, str, list[str]]:
    """Encode the competition files: (the text of every file in the order of the index, the text of the index, problems).

    The texts are read back and checked as soon as they exist (psych_sheets.check_files): every
    entry of `problems` is a failed check.
    """
    country_names = {country_id: info[0] for country_id, info in export.countries.items()}
    tables = (export.comp_names, export.comp_cities, export.comp_countries)

    def name_of(person_id: str) -> str:
        # The name the other files give that person; for somebody the persons table lacks, the name
        # of a result - and such a person may have no successful one.
        return (export.current_name.get(person_id) or export.fallback_name.get(person_id)
                or unescape_tsv(sheets.result_names.get(person_id, "")) or person_id)

    texts = [encode_json(sheets.file(k, SCHEMA_VERSION, *tables, country_names, name_of)) for k in range(sheets.count)]
    index_text = encode_json(sheets.index(SCHEMA_VERSION, *tables, country_names))
    problems = psych_sheets.check_files(SCHEMA_VERSION, sheets.events, index_text, texts, sheets.expected(*tables),
                                        (sheets.count, sheets.entries, sheets.people))
    return texts, index_text, problems


def annotate(reasons: list[str]) -> None:
    """In a GitHub Actions run, put the reasons on the page of the run: its log is for signed-in people only."""
    if os.environ.get("GITHUB_ACTIONS") != "true":
        return
    for reason in reasons[:9]:          # GitHub shows ten per step; the last one is the exit code
        text = reason[:1000].replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
        print(f"::error title=The data was not built::{text}", flush=True)


def report(problems: list[str]) -> None:
    for problem in problems[:40]:
        log(f"CHECK FAILED: {problem}")
    if len(problems) > 40:
        log(f"... and {len(problems) - 40} more")
    annotate(problems)


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parser = argparse.ArgumentParser(description="Build the data files of the Cubing Time Machine site "
                                                 "from the WCA results export.")
    parser.add_argument("--zip", help="path of a WCA TSV export zip (default: download the latest one)")
    parser.add_argument("--out", default=os.path.join(root, "data"),
                        help="output directory (default: ./data); use one that is reserved for this data")
    parser.add_argument("--cache", default=os.path.join(root, ".cache"),
                        help="where downloaded exports are kept (default: ./.cache)")
    parser.add_argument("--top", type=int, default=100, metavar="N",
                        help="size of the rankings in the standard files (default: 100)")
    parser.add_argument("--deep", type=int, default=1000, metavar="M",
                        help="largest ranking the data supports (default: 1000): a region whose top M holds more "
                             "results than its top N gets a second, deeper file for the longer lists; 0 builds "
                             "without those files, any other value has to be larger than --top")
    parser.add_argument("--no-everyone", action="store_true",
                        help="do not write the everyone files (every improvement of everybody's personal best, "
                             "without names: what the place of any result on any day is worked out from)")
    parser.add_argument("--no-persons", action="store_true",
                        help="do not write the files of the competitor profiles (everybody's personal bests "
                             "through time, the lists a name is looked up in and, in a build that has the "
                             "competition files too, what everybody did at their competitions round by round "
                             "with every solve)")
    parser.add_argument("--no-stats", action="store_true",
                        help="do not write the files the statistics are worked out from (every row of the "
                             "results table as columns, see scripts/stat_columns.py; they need the competition "
                             "files too)")
    parser.add_argument("--no-competitions", action="store_true",
                        help="do not write the competition files (who took part in every competition, with the "
                             "bests and world ranks they had on the day before it began: the psych sheets of "
                             "the time)")
    parser.add_argument("--regions", choices=("all", "continents", "world"), default="all",
                        help="which rankings to build: world + continents + countries (default), "
                             "world + continents, or the world only")
    parser.add_argument("--selftest", type=int, default=0, metavar="N",
                        help="brute-force check N random event/region/date combinations (slow but thorough); "
                             "with the deeper files also N/5 rankings of a larger size (at least 2), with the "
                             "everyone files also the places of 7 results on each of N/2 region/date combinations "
                             "(at least 4) and the days on which 6 results were overtaken in each of N/6 regions "
                             "(at least 2), with the competition files also N/3 psych sheets (at least 6)")
    parser.add_argument("--seed", type=int, default=None,
                        help="random seed of --selftest (default: today's date in UTC as YYYYMMDD, so that a "
                             "daily build tests other days every time; the seed in use is printed)")
    parser.add_argument("--fixtures", metavar="FILE",
                        help="write what --selftest found by brute force to FILE (input of tests/check_engine.mjs)")
    parser.add_argument("--skip-verify", action="store_true",
                        help="do not compare the result with the WCA's ranks tables")
    parser.add_argument("--allow-mismatch", action="store_true",
                        help="write the data even if a check fails (exit code is still 1)")
    parser.add_argument("--previous-meta", metavar="FILE",
                        help="meta.json of the previous build, to notice a build that shrank "
                             "(default: the meta.json already in the output directory, if there is one)")
    parser.add_argument("--allow-shrink", action="store_true",
                        help=f"write the data even if it has over {MAX_SHRINK_PERCENT} %% fewer events, ranking "
                             "rows, files, entries in the everyone files, competition files or entries on their "
                             "sheets than the previous build")
    args = parser.parse_args(argv)
    if args.top < 1:
        parser.error("--top must be at least 1")
    if args.deep != 0 and args.deep <= args.top:
        parser.error(f"--deep has to be larger than --top (got --deep {args.deep} and --top {args.top}; --deep is "
                     "1000 unless given): the deeper files are there for rankings longer than the standard "
                     "ones. --deep 0 builds without them")
    if args.fixtures and args.selftest <= 0:
        parser.error("--fixtures needs --selftest N")
    if args.previous_meta and not os.path.isfile(args.previous_meta):
        parser.error(f"--previous-meta: there is no file {args.previous_meta}")
    previous_meta = args.previous_meta or os.path.join(args.out, "meta.json")
    seed = args.seed if args.seed is not None else int(dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d"))

    zip_path = args.zip or download_export(args.cache)
    log(f"Reading {zip_path}")
    with zipfile.ZipFile(zip_path) as zf, OutputFiles(args.out) as files:
        # What everybody did round by round names a competition by its place in the list of competitions,
        # so it is only collected where both the profiles and the competition files are built.
        export = Export(zf, not args.no_competitions, not args.no_competitions and not args.no_persons,
                        not args.no_competitions and not args.no_stats)
        regions = Regions(export)

        export_dt = parse_export_date(str(export.metadata.get("export_date", "")))
        if export_dt is None:
            export_dt = dt.datetime.fromtimestamp(os.path.getmtime(zip_path), dt.timezone.utc)
            log("WARNING: could not read the export date; using the file's modification time")
        export_day = export_dt.date().toordinal() - EPOCH_ORDINAL
        last_day = max(export_day, export.last_result_day)
        event_order = sorted(export.rows, key=lambda e: (export.events.get(e, {}).get("rank", 10 ** 6), e))
        if person_profiles.FOLDER in export.rows:
            raise SystemExit(f"The export has an event with the id '{person_profiles.FOLDER}'. That is the name of "
                             "the folder of the competitor profiles; this script has to be changed first.")
        if stat_columns.FOLDER in export.rows:
            raise SystemExit(f"The export has an event with the id '{stat_columns.FOLDER}'. That is the name of the "
                             "folder of the statistics; this script has to be changed first.")
        if psych_sheets.FOLDER in export.rows:
            raise SystemExit(f"The export has an event with the id '{psych_sheets.FOLDER}'. That is the name of the "
                             "folder of the competition files, so this script cannot build such an event. "
                             "The export may have changed.")

        # ---- sweep every event and region --------------------------------
        kept = {}           # (event, "single"|"average", region key) -> [row, ...] chronological: the standard files
        deeper = {}         # the same for the list size of --deep, only for the regions that get a deeper file
        records = {}        # (event, kind) -> [row, ...] every national record row, chronological
        everyone = {}       # (event, kind) -> Everyone
        for event_id in event_order:
            ev = export.rows[event_id]
            order = chronological_order(ev)
            by_region = regions.split(ev, order, args.regions)
            counts = {}
            longer = {}     # (kind, region) -> the rows of the top M of that region
            for kind, values in (("single", ev.best), ("average", ev.avg)):
                national = []
                for region, rows in by_region.items():
                    if args.deep:
                        # Whoever is in the top N of a day is in its top M as well: the rows of the
                        # shorter list are among those of the longer one, so the second sweep only
                        # has to look at these.
                        rows = longer[(kind, region)] = sweep(export, ev, rows, values, args.deep)
                    rows = sweep(export, ev, rows, values, args.top)
                    if not rows:
                        continue
                    kept[(event_id, kind, region)] = rows
                    level = regions.level(region)
                    counts[(kind, level)] = counts.get((kind, level), 0) + len(rows)
                    if level == "country":
                        national.extend(record_rows(ev, rows, values))
                if national:
                    person_ids = export.person_ids
                    national.sort(key=lambda row, v=values: (ev.eday[row], v[row], person_ids[ev.person[row]]))
                    records[(event_id, kind)] = national
                if not args.no_everyone:
                    segments = personal_bests(ev, order, values)
                    if segments:
                        everyone[(event_id, kind)] = encode_everyone(export, event_id, kind, segments)
            # A region gets a deeper file when its longer list has more rows than the standard one,
            # be it for one kind only. Everywhere else the standard file holds every row already.
            deep_files = 0
            for region in by_region:
                if any(len(longer.get((kind, region), ())) > len(kept.get((event_id, kind, region), ()))
                       for kind in KINDS):
                    deep_files += 1
                    for kind in KINDS:
                        if longer.get((kind, region)):
                            deeper[(event_id, kind, region)] = longer[(kind, region)]
                            level = (kind, "deeper " + regions.level(region))
                            counts[level] = counts.get(level, 0) + len(longer[(kind, region)])
            del by_region, order, longer
            log(f"{event_id:>7}: {len(ev):>9,} results -> " + "   ".join(
                f"{kind} {counts.get((kind, 'world'), 0):>5,} / {counts.get((kind, 'continent'), 0):>6,} / "
                f"{counts.get((kind, 'country'), 0):>7,}" for kind in KINDS)
                + "   (world / continents / countries)")
            more = []
            if deep_files:
                more.append(f"{deep_files} deeper file(s) for the top {args.deep} with " + "   ".join(
                    f"{kind} {counts.get((kind, 'deeper world'), 0):,} / {counts.get((kind, 'deeper continent'), 0):,}"
                    f" / {counts.get((kind, 'deeper country'), 0):,}" for kind in KINDS))
            if any((event_id, kind) in everyone for kind in KINDS):
                more.append("everybody's improvements: " + ", ".join(
                    f"{kind} {everyone[(event_id, kind)].rows:,} of {everyone[(event_id, kind)].people:,} people"
                    for kind in KINDS if (event_id, kind) in everyone))
            if more:
                log(f"{'':>9}" + ";   ".join(more))

        # ---- the psych sheets of every competition -------------------------
        # The events of the site are those with a ranking row, as meta.json is going to list them.
        sheets = None
        if export.taking_part is not None:
            with_rows = {event_id for event_id, _kind, _region in kept}
            sheets = competition_sheets(export, [event_id for event_id in event_order if event_id in with_rows])

        # What the loaders found wrong with the export. Every entry is a failed check; --skip-verify
        # does not turn these off.
        problems = export.problems + regions.problems + check_people(export, kept, deeper)
        if sheets is not None:
            problems += competition_problems(export, sheets)

        # ---- is there anything to publish, and is it as much as last time? ----
        size = build_size(kept, deeper, records, None if args.no_everyone else everyone, args.top, args.deep,
                          args.regions, sheets)
        if not size["events"] or not size["keptRows"]:
            report(problems)
            log("Nothing was written: this export yields no event and no ranking row, and an empty build "
                "is never written (there is no option to force it).")
            return 1
        shrunk = []
        if os.path.isfile(previous_meta):
            previous = read_previous_meta(previous_meta)
            if previous is not None:
                shrunk = shrunk_against(previous, size)
        for line in shrunk:
            log(f"SMALLER THAN THE PREVIOUS BUILD ({previous_meta}): {line}")
        if shrunk and not args.allow_shrink:
            report(problems)
            annotate([f"smaller than the build that is online: {line}" for line in shrunk])
            log(f"Nothing was written because this build is over {MAX_SHRINK_PERCENT} % smaller than the "
                "previous one (use --allow-shrink if that is expected).")
            return 1

        # country id -> [name, region key (its ISO code, "" when it has no ranking of its own), continent key]
        # for every country that occurs in a file of this build, the competition files aside. The page
        # tells from it which countries belong to a region, so the self-test below reads it the same way.
        # A country that only a competition file names is left out, so that this list is the same with
        # and without --no-competitions. In a build with all its files that is a country nobody has a
        # successful result for (somebody stood for it with failed attempts only) or the WCA's id for a
        # competition in several countries at once: neither belongs to a ranking. The index of the
        # competition files brings the names of the countries the competitions took place in itself.
        used_countries ={country_id for item in everyone.values() for country_id in item.countries}
        for rows_by_key in (kept, deeper):
            for (event_id, _kind, _region), rows in rows_by_key.items():
                ctry = export.rows[event_id].ctry
                used_countries.update(export.country_ids[country] for country in {ctry[row] for row in rows})
        countries = {}
        for cid in sorted(used_countries):
            index = export.country_index[cid]
            countries[cid] = [export.countries.get(cid, [cid])[0], regions.country_key[index] or "",
                              regions.country_continent[index] or ""]

        # ---- checks -----------------------------------------------------
        competition_texts, index_text = [], ""
        if sheets is not None:
            log(f"Encoding and checking the {sheets.count:,} competition files and their index")
            competition_texts, index_text, file_problems = competition_files(export, sheets)
            problems += file_problems
        standings = None
        if everyone:
            log(f"Checking the {len(everyone)} everyone files against the ranking files")
            everyone_problems, standings = check_everyone(export, kept, deeper, everyone)
            problems += everyone_problems
        if not args.skip_verify:
            mismatches = verify_against_wca_ranks(export, regions, kept, args.top, args.regions, deeper, args.deep,
                                                  standings)
            # An export that is made after results were posted and before the WCA worked out its ranks
            # tables anew has the results without their ranks. The tables then are this build without
            # the newly posted competitions, and that is what they are held against instead.
            late = late_competitions(export, standings) if mismatches and standings else set()
            if late:
                names = sorted(export.comp_ids[index] for index in late)
                shown = ", ".join(names[:8]) + (f" and {len(names) - 8} more" if len(names) > 8 else "")
                log(f"The ranks tables may lack the results of {len(late)} competition(s) of this export ({shown}): "
                    "comparing everybody's bests and ranks once more without them")
                if verify_against_wca_ranks(export, regions, kept, args.top, args.regions, deeper, args.deep,
                                            standings, late):
                    log("That is not all there is to the difference: the mismatches stand")
                else:
                    log(f"NOTE: the ranks tables of this export do not have the results of {shown} yet. Without "
                        "them everybody's best and ranks are the WCA's own, so the mismatches above are not "
                        "failed checks")
                    mismatches = []
            problems += mismatches
        del standings
        reference = None
        if args.selftest > 0:
            log(f"Brute-force self-test on {args.selftest} random event/region/date combinations "
                f"(seed {seed}; --seed {seed} repeats exactly these)")
            selftest_problems, reference = run_selftest(
                export, regions, kept, records, args.top, args.selftest, seed, last_day, deeper, args.deep, everyone,
                countries, None if sheets is None else (sheets, competition_texts, index_text))
            problems += selftest_problems
        # ---- the profile of every competitor ---------------------------------
        profiles = None
        if not args.no_persons:
            log("Putting together the profiles of the competitors")
            listed = {event_id for event_id, _kind, _region in kept}
            profiles = person_profiles.Profiles(export, [event_id for event_id in event_order if event_id in listed],
                                                SCHEMA_VERSION)
            problems += profiles.problems
            if reference is not None:
                reference["profiles"] = profiles.samples(seed, last_day)
        # ---- what every competitor did, round by round ------------------------
        history = None
        if profiles is not None and sheets is not None and export.round_rows is not None:
            log("Putting together what everybody did at their competitions, round by round")
            history = person_history.History(
                export.round_rows, {key: [wca_id for wca_id, _text in rows] for key, rows in profiles.buckets.items()},
                profiles.event_ids, sheets.competition, export.comp_ids, export.round_types, SCHEMA_VERSION)
            problems += history.problems
            for note in history.notes:
                log(f"NOTE: {note}")
        # ---- the attempts of every row ------------------------------------------
        # The table is read once: the solves of everybody's rounds and the statistics are made of the same attempts.
        with_stats = (sheets is not None and export.round_rows is not None and export.result_ids is not None
                      and not args.no_stats)
        tried = None
        if ((history is not None or with_stats) and export.result_ids is not None
                and find_member(zf, "result_attempts") is not None):
            log("Reading the attempts of every row of the results table")
            text, index = open_table(zf, "result_attempts")
            columns(index, "result_attempts", "value", "attempt_number", "result_id")
            with text:
                tried = stat_columns.Attempts(text, index, export.result_ids)
        solves = []         # (name, bytes) of the files of the solves of everybody's rounds
        if history is not None:
            if reference is not None:
                reference["histories"] = history.samples(seed, result_ids=export.result_ids if tried is not None else None,
                                                         more=tried.more if tried is not None else ())
            if tried is not None:
                log("Putting together the solves of everybody's rounds")
                solves = list(history.solves(tried))
            history.release()
        # ---- the rows the statistics are worked out from -----------------------
        stats = None
        if with_stats:
            log("Putting the rows of the results table in order for the statistics")
            championships = {}
            if find_member(zf, "championships") is not None:
                for comp_id, kind in read_small_table(zf, "championships", "competition_id", "championship_type"):
                    if comp_id in export.comp_index:
                        championships.setdefault(export.comp_index[comp_id], []).append(kind)
            stats = stat_columns.Columns(export.round_rows, export.result_ids, sheets, sheets.events, export.round_types,
                                         export.comp_end, lambda wca_id: export.current_name.get(wca_id)
                                         or sheets.result_names.get(wca_id) or wca_id,
                                         tried, championships, export.comp_delegates, export.comp_organizers,
                                         export.comp_places, SCHEMA_VERSION)
            log(f"statistics: {stats.rows:,} rows of {len(sheets.events)} events"
                + ("" if tried is None else f", with their attempts ({tried.skipped:,} line(s) of the attempts table "
                                            "belong to no row)"))
            if tried is not None and tried.more:
                log(f"  {len(tried.more):,} row(s) have more than {stat_columns.SLOTS} attempts, as head-to-head finals do: "
                    f"all of them are counted, the first {stat_columns.SLOTS} are kept")
        tried = None                    # the statistics hold on to the attempts until their files are written
        export.result_ids = None
        export.round_rows = None        # seven million rows that nothing needs from here on
        report(problems)
        if problems and not args.allow_mismatch:
            log("Nothing was written because a check failed (use --allow-mismatch to write anyway).")
            return 1

        # ---- attempts of the kept averages ------------------------------
        # Loaded and checked BEFORE the first file is written: averages without their solves are a
        # failed check like any other. One pass over the table serves the standard files, the deeper
        # files and the reference rows of the self-test.
        expected_solves = {}    # result id of every kept average -> solves the format of its round asks for
        for rows_by_key in (kept, deeper):
            for (event_id, kind, _region), rows in rows_by_key.items():
                if kind == "average":
                    ev = export.rows[event_id]
                    for row in rows:
                        expected_solves[ev.rid[row]] = ev.solves[row]
        log(f"Looking up the solves of {len(expected_solves):,} averages")
        wanted = set(expected_solves)
        if reference is not None:
            wanted |= reference_averages(export, reference) | reference_rounds(reference)
        # The fastest results of every event, solve by solve, come out of the same pass over that table.
        fastest = None
        if profiles is not None:
            fastest = person_profiles.FastResults(export, profiles.event_ids, SCHEMA_VERSION)
            wanted |= fastest.result_ids
        attempts, unusable = load_attempts(zf, wanted)
        fast_files = list(fastest.files(attempts)) if fastest is not None else []
        attempt_problems = check_attempts(expected_solves, attempts, unusable)
        report(attempt_problems)
        problems += attempt_problems
        if attempt_problems and not args.allow_mismatch:
            log("Nothing was written because a check failed (use --allow-mismatch to write anyway).")
            return 1

        # ---- write ------------------------------------------------------
        # Everything goes to temporary files first (see OutputFiles); they are swapped in further down.
        before = previous_files(args.out)
        sizes = {name: [0, 0] for name in ("standard", "deeper", "records", "everyone", "competitions",
                                           "persons", "history", "solves", "stats")}      # [files, bytes]

        def count(name: str, file_bytes: int) -> int:
            sizes[name][0] += 1
            sizes[name][1] += file_bytes
            return file_bytes

        events_meta = []
        first_day = None
        for event_id in event_order:
            ev = export.rows[event_id]
            region_keys = sorted({region for (e, _kind, region) in kept if e == event_id},
                                 key=lambda key: (regions.level(key) != "world", regions.level(key) != "continent", key))
            if not region_keys:
                continue
            info = export.events.get(event_id, {"name": event_id, "format": "time", "rank": 10 ** 6})
            event_regions = {}
            event_deep = {}
            event_everyone = {}
            summary = {"single": None, "average": None}
            event_bytes = 0
            for region in region_keys:
                rows_by_kind = {kind: kept.get((event_id, kind, region)) for kind in KINDS}
                event_bytes += count("standard", files.add(f"{event_id}/{region}.json",
                                                           build_file(export, event_id, region, rows_by_kind, attempts)))
                event_regions[region] = [len(rows_by_kind[kind] or []) for kind in KINDS]
                if region == WORLD:
                    for kind, rows in rows_by_kind.items():
                        if rows:
                            summary[kind] = {"rows": len(rows), "firstDay": ev.eday[rows[0]], "lastDay": ev.eday[rows[-1]]}
                            first_day = ev.eday[rows[0]] if first_day is None else min(first_day, ev.eday[rows[0]])
                rows_by_kind = {kind: deeper.get((event_id, kind, region)) for kind in KINDS}
                if any(rows_by_kind.values()):
                    event_bytes += count("deeper", files.add(f"{event_id}/{region}.deep.json",
                                                             build_file(export, event_id, region, rows_by_kind, attempts)))
                    event_deep[region] = [len(rows_by_kind[kind] or []) for kind in KINDS]
            record_rows_by_kind = {kind: records.get((event_id, kind)) for kind in KINDS}
            has_records = any(record_rows_by_kind.values())
            if has_records:
                event_bytes += count("records", files.add(f"{event_id}/records.json",
                                                          build_file(export, event_id, "records", record_rows_by_kind, None)))
            for kind in KINDS:
                item = everyone.get((event_id, kind))
                if item is not None:
                    file_bytes = count("everyone", files.add_text(f"{event_id}/everyone.{kind}.json", item.text))
                    event_everyone[kind] = {"people": item.people, "rows": item.rows, "bytes": file_bytes}
                    event_bytes += file_bytes
            events_meta.append({
                "id": event_id,
                "name": info["name"],
                "format": info["format"],
                "rank": info["rank"],
                "retired": info["rank"] >= RETIRED_RANK,
                "lastResultDay": max(ev.eday),
                "single": summary["single"],
                "average": summary["average"],
                "regions": event_regions,
                "records": has_records,
                "bytes": event_bytes,
            })
            # The two keys for the further files come last, and only for an event that has such files.
            if event_deep:
                events_meta[-1]["deep"] = event_deep
            if event_everyone:
                events_meta[-1]["everyone"] = event_everyone

        if sheets is not None:
            for comp_id, text in zip(sheets.ids(), competition_texts):
                count("competitions", files.add_text(f"{psych_sheets.FOLDER}/{comp_id}.json", text))
            count("competitions", files.add_text(f"{psych_sheets.FOLDER}/{psych_sheets.INDEX_NAME}.json", index_text))
            del competition_texts
        if profiles is not None:
            for name, text in profiles.files():
                count("persons", files.add_text(f"{person_profiles.FOLDER}/{name}.json", text))
            for name, text in fast_files:
                count("persons", files.add_text(name, text))
            # Who the segments of the everyone files belong to: what the sum of ranks is made from.
            identities = 0
            if everyone and not args.no_everyone:
                for name, text in profiles.owners_files(everyone):
                    count("persons", files.add_text(name, text))
                    identities += 1
        if history is not None:
            for name, text in history.files():
                count("history", files.add_text(f"{person_profiles.FOLDER}/{name}.json", text))
            for name, data in solves:
                count("solves", files.add_bytes(f"{person_profiles.FOLDER}/{name}{stat_columns.ENDING}", data))
            del solves
        if stats is not None:
            log("Writing the rows the statistics are worked out from")
            for name, content in stats.files():
                add = files.add_text if isinstance(content, str) else files.add_bytes
                count("stats", add(f"{stat_columns.FOLDER}/{name}", content))
            for note in stats.notes:
                log(f"  {note}")
            stats.release()

        # continent key -> name
        continents = {key: name for key, name in sorted(regions.continents.values())
                      if any(key in event["regions"] for event in events_meta)}
        pending = pending_competitions(export, last_day)
        meta = {
            "schema": SCHEMA_VERSION,
            "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "export": {
                "date": export_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "formatVersion": str(export.metadata.get("export_format_version", "")),
            },
            "topN": args.top,
            "maxTopN": size["maxTopN"],
            "regionLevels": args.regions,
            "firstDay": first_day if first_day is not None else last_day,
            "lastDay": last_day,
            "lastResultDay": export.last_result_day,
            "totals": {
                "results": export.total_results,
                "competitions": len(export.result_comps),      # those that have results, not every announced one
                "persons": len(export.current_name),
                "keptRows": size["keptRows"],
                "regionRows": size["regionRows"],
                "deepRows": size["deepRows"],
                "everyoneRows": size["everyoneRows"],
                "files": len(files.written) + 1,           # every file of this build but manifest.json
            },
            "pending": pending,
            "events": events_meta,
            "countries": countries,
            "continents": continents,
        }
        if sheets is not None:
            # The last key, and only there in a build with competition files: how many there are, how
            # many people stand on their sheets ("entries") and in the files ("people"), and what
            # the files take together with their index.
            meta["competitions"] = {"count": sheets.count, "entries": sheets.entries, "people": sheets.people,
                                    "bytes": sizes["competitions"][1]}
        if profiles is not None:
            # Only there in a build with competitor profiles: how many people have one, in how many files,
            # how many lists there are to look a name up in, and what all of that takes.
            meta["persons"] = {**profiles.summary(), "identities": identities, "fast": len(fast_files),
                               "bytes": sizes["persons"][1]}
        if history is not None:
            # Only there in a build with these files: what the numbers in them stand for (see
            # scripts/person_history.py), how many files there are, how many people and rounds they
            # list, and what they take. "solves" says the same of the files of the solves of those
            # rounds, and is only there in a build that read the attempts: the pages tell by it.
            meta["history"] = {**history.summary(), "bytes": sizes["history"][1]}
            if sizes["solves"][0]:
                meta["history"]["solves"] = {"files": sizes["solves"][0], "bytes": sizes["solves"][1]}
        if stats is not None:
            # The rows the statistics of stats.html are worked out from (scripts/stat_columns.py):
            # how many files they take, and how many rows of the results table are in them.
            meta["stats"] = {"files": sizes["stats"][0], "bytes": sizes["stats"][1], "rows": stats.rows}
        total_bytes = sum(taken for _files, taken in sizes.values()) + files.add("meta.json", meta)
        # manifest.json: the files of this build and, under "obsolete", those of earlier builds that it
        # no longer has. They are deleted once the new files are in place, and then the list goes too.
        # Until then it is how the next run finds a file that could not be deleted (in use) or was
        # not reached (this run was stopped).
        manifest = {"schema": SCHEMA_VERSION, "files": sorted(files.written | {"manifest.json"})}
        obsolete = stale_files(args.out, before, set(manifest["files"]))
        if obsolete:
            manifest["obsolete"] = obsolete
        total_bytes += files.add("manifest.json", manifest)
        files.commit()
        remove_leftover_temporaries(args.out, files.written | set(before))
        if obsolete:
            left = remove_stale_files(args.out, obsolete)
            if left != obsolete:
                del manifest["obsolete"]
                if left:
                    manifest["obsolete"] = left
                try:
                    write_json(os.path.join(args.out, "manifest.json"), manifest)
                except OSError as error:
                    # The list merely stays too long: names of files that are gone do no harm.
                    log(f"NOTE: could not shorten the list of outdated files in manifest.json ({error}); "
                        "the next build does")

        if args.fixtures and reference is not None:
            try:
                os.makedirs(os.path.dirname(os.path.abspath(args.fixtures)), exist_ok=True)
                write_json(args.fixtures, fixtures_payload(export, reference, attempts, args.top, seed, args.deep))
            except OSError as error:
                raise SystemExit(f"The data files in {args.out} were written, but the fixtures file "
                                 f"{args.fixtures} could not be: {error}")
            log(f"wrote {len(reference['rankings'])} reference rankings and {len(reference['records'])} "
                f"record snapshots to {args.fixtures}"
                + (f", with {len(reference['deepRankings'])} rankings of a larger size" if args.deep else "")
                + (f", {len(reference['places'])} places and {len(reference['crossings'])} lists of crossing days"
                   if everyone else "")
                + (f", {len(reference['sheets'])} psych sheets" if "sheets" in reference else ""))

    log(f"Wrote {len(files.written)} files ({total_bytes / 1e6:.1f} MB) to {args.out}: "
        f"{size['regionRows']:,} ranking rows ({size['keptRows']:,} for the world) out of "
        f"{export.total_results:,} results, "
        f"dates {iso_day(meta['firstDay'])} .. {iso_day(last_day)}")
    notes = {"standard": f"standard files (top {args.top})", "deeper": f"deeper files (top {args.deep})",
             "records": "records files", "everyone": "everyone files",
             "competitions": "competition files, their index among them",
             "persons": "files of the competitor profiles, the lists for looking up a name among them",
             "history": "files of what the competitors did at their competitions, round by round",
             "solves": "files of the solves of those rounds",
             "stats": "files of the rows the statistics are worked out from"}
    for name, (number, taken) in sizes.items():
        if number:
            log(f"  {notes[name]}: {number:,} with {taken / 1e6:.1f} MB")
    if total_bytes > SIZE_WARNING_BYTES:
        log(f"WARNING: this data takes {total_bytes / 1e6:,.0f} MB. A GitHub Pages site may be 1 GB at most, the "
            "page itself included: build with a smaller --deep, with --deep 0, with --no-everyone, with --no-stats "
            "or with --no-competitions before it gets there.")
    if pending:
        log(f"{pending['competitions']} competition(s) that ended between {iso_day(pending['fromDay'])} and "
            f"{iso_day(pending['toDay'])} have no results in this export yet: the rankings from "
            f"{iso_day(pending['fromDay'])} on are provisional")
    else:
        log(f"No competition that ended in the {PENDING_WINDOW} days before {iso_day(last_day)} is waiting for its results")
    if problems:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
