#!/usr/bin/env python3
"""Build the static data files for the Cubing Time Machine site.

Reads the official WCA results export (the TSV flavour published at
https://www.worldcubeassociation.org/export/results) and writes compact JSON
files into ./data. With those files a browser can reconstruct the top-N
ranking (single and average) of every WCA event as of ANY date - for the
world, for every continent and for every country - plus the record holders
of every region on that date.

Only the Python standard library is used (Python 3.9+).

Usage
-----
    python scripts/build_data.py                  # download the latest export, build ./data
    python scripts/build_data.py --zip FILE.zip   # use an export zip you already have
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

Output
------
    data/meta.json                  events, regions, countries, dates
    data/manifest.json              the list of files of this build (and, until they are gone, of
                                    the files of earlier builds that it no longer has)
    data/<event>/world.json         the world top N through time
    data/<event>/<continent>.json   e.g. europe.json, north-america.json
    data/<event>/<ISO2>.json        e.g. US.json, PL.json
    data/<event>/records.json       every result that set or tied a national record
                                    (continental and world records are a subset)

Use an output directory that is reserved for this data. Every file is written
under a temporary name first and all of them are swapped in at the very end
(meta.json and manifest.json last), so a run that fails leaves the previous
data as it was - also when it fails during that swap: the files already
replaced are put back. Files of an earlier run that are no longer needed are
removed, as are temporary files of a run that was killed; nothing else in the
directory is touched.

Checks
------
The script double-checks itself and writes nothing when a check fails:
  * the rankings for the export date must equal the WCA's own ranks_single /
    ranks_average tables (world, continent and country ranks); a missing
    table counts as a failure unless --skip-verify is given;
  * no successful result may be lost because its competition is missing from
    the competitions table or has no usable date (an end before the start
    counts as unusable);
  * every kept average must come with its complete list of solves;
  * --selftest compares random historical dates and regions against a
    brute-force pass over all results (the seed changes every day and is
    printed, so a failure can be repeated with --seed).
--allow-mismatch writes the data in spite of a failed check (the exit code
stays 1). Two things have no such override: a build without any event or
ranking row is never written, and a build with over 10 % fewer events or
world ranking rows than the previous one (--previous-meta, by default the
meta.json already in the output directory) needs --allow-shrink.
"""

from __future__ import annotations

import argparse
import array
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

API_URL = "https://www.worldcubeassociation.org/api/v0/export/public"
USER_AGENT = "cubing-time-machine-data-builder/2.0"
SUPPORTED_MAJOR = "2"          # export_format_version major this script understands
SCHEMA_VERSION = 2             # version of the JSON files this script writes
RETIRED_RANK = 900             # events.rank >= this means "no longer an official event"
PENDING_WINDOW = 30            # days before the export in which a finished competition may still lack its results
MAX_SHRINK_PERCENT = 10        # a build that much smaller than the previous one needs --allow-shrink
MAX_ATTEMPT_NUMBER = 100       # result_attempts.attempt_number beyond this is not believed
EPOCH_ORDINAL = dt.date(1970, 1, 1).toordinal()
WORLD = "world"

# The names this script uses in its cache folder. Nothing else is ever pruned from it.
CACHED_EXPORT = re.compile(r"WCA_export_(\d{14}|latest)\.tsv\.zip(\.part)?", re.ASCII)
# The files this script writes into the output folder: meta.json, manifest.json, <event>/<region>.json
# and <event>/records.json (for a moment also as <name>.tmp and <name>.old.tmp). Nothing else is ever
# written there, and nothing else is ever deleted there (except <event>.json, the layout of the first
# version of this script).
GENERATED_FILE = re.compile(r"(meta|manifest)\.json|[0-9a-z]+/([A-Z]{2}|[a-z0-9]+(-[a-z0-9]+)*)\.json")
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
        f"(format {info.get('export_version')}, {int(info.get('tsv_filesize_bytes') or 0) / 1e6:.0f} MB)")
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

    def __init__(self, zf: zipfile.ZipFile) -> None:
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
        self._load_competitions()
        self._load_persons()
        self._load_results()

    # -- small tables ------------------------------------------------------
    def _load_reference_tables(self) -> None:
        self.events = {}            # id -> dict(name, format, rank)
        for event_id, fmt, name, rank in read_small_table(self.zf, "events", "id", "format", "name", "rank"):
            self.events[event_id] = {"name": name, "format": fmt, "rank": int(rank)}

        self.round_rank = {}        # round_type_id -> rank
        for round_id, rank in read_small_table(self.zf, "round_types", "id", "rank"):
            self.round_rank[round_id] = int(rank)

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

    def _load_competitions(self) -> None:
        text, index = open_table(self.zf, "competitions")
        c_id, c_name, c_cancelled, c_y, c_m, c_d, c_em, c_ed = columns(
            index, "competitions", "id", "name", "cancelled", "year", "month", "day", "end_month", "end_day")
        c_ey = index.get("end_year")
        need = max(c_id, c_name, c_cancelled, c_y, c_m, c_d, c_em, c_ed, c_ey or 0)
        self.comp_index = {}
        self.comp_ids, self.comp_names, self.comp_start, self.comp_end = [], [], [], []
        self.comp_cancelled = []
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
                # Cancelled means a number other than 0 in that column; NULL or an empty cell do not.
                self.comp_cancelled.append(to_int(f[c_cancelled]) != 0)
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
        need = max(r_id, r_best, r_avg, r_comp, r_round, r_event, r_pname, r_pid, r_country, r_rs, r_ra, r_format)

        self.rows = {}              # event_id -> EventRows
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
                best = int(f[r_best])
                avg = int(f[r_avg])
                if best <= 0 and avg <= 0:
                    continue
                comp = comp_index.get(comp_id)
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

                ev.person.append(person)
                ev.best.append(best)
                ev.avg.append(avg)
                ev.rid.append(int(f[r_id]))
                ev.comp.append(comp)
                ev.eday.append(comp_end[comp])
                ev.rr.append(round_rank.get(f[r_round], 0))
                ev.ctry.append(country)
                ev.rs.append(rs)
                ev.ra.append(ra)
                ev.solves.append(solve_count.get(f[r_format], 0))

        self.total_results = total
        for ev in rows.values():
            if len(ev):
                self.last_result_day = max(self.last_result_day, max(ev.eday))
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
        kept = sum(len(ev) for ev in rows.values())
        log(f"results: {total:,} rows, {kept:,} with a successful single or average, "
            f"{len(person_ids):,} people, {len(rows)} events")

    def person_name(self, person: int) -> str:
        pid = self.person_ids[person]
        return self.current_name.get(pid) or self.fallback_name.get(pid) or pid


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
        taken = {WORLD}
        for index, country_id in enumerate(export.country_ids):
            info = export.countries.get(country_id)
            key = None
            continent_key = None
            if info is None:
                log(f"WARNING: country '{country_id}' is missing from the countries table; "
                    "its results only count for the world rankings")
            else:
                iso2 = info[1].strip().upper()
                if re.fullmatch(r"[A-Z]{2}", iso2) and iso2 not in taken:
                    key = iso2
                    taken.add(key)
                else:
                    log(f"WARNING: country '{country_id}' has no usable ISO code ('{info[1]}'); "
                        "no national ranking is built for it")
                continent_name = export.continents.get(info[2])
                if continent_name:
                    continent_key = slugify(continent_name)
                    self.continents[info[2]] = (continent_key, continent_name)
            self.country_key.append(key)
            self.country_continent.append(continent_key)
            if key:
                self.key_of_country_id[country_id] = key
                self.members[key] = {index}
            if continent_key:
                self.members.setdefault(continent_key, set()).add(index)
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

def verify_against_wca_ranks(export: Export, regions: Regions, kept: dict, top_n: int, which: str) -> list[str]:
    """Compare the rankings of the export date with the WCA's own ranks_* tables.

    World ranks are compared with their values. Continent and country ranks are compared for
    everybody whose CURRENT country lies in that region - that is how the WCA fills those columns.
    A table that is missing is a failed check: without it nothing vouches for the rankings. The same
    goes for a table without the continent and country ranks when regional rankings are built.
    """
    problems = []
    continent_keys = regions.continent_keys()
    for kind, table in (("single", "ranks_single"), ("average", "ranks_average")):
        if find_member(export.zf, table) is None:
            problems.append(f"the export has no {table} table, so the {kind} rankings cannot be compared with "
                            "the WCA's own (--skip-verify builds without this comparison)")
            continue
        before = len(problems)
        world = {}          # event -> set((rank, wca_id, value))
        regional = {}       # (event, region key) -> set((rank, wca_id))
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
                if 0 < rank <= top_n:
                    world.setdefault(f[k_event], set()).add((rank, f[k_person], int(f[k_best])))
                if not check_regions:
                    continue
                home = export.current_country.get(f[k_person])
                rank = to_int(f[k_continent])
                key = regions.continent_of_country_id.get(home)
                if key and 0 < rank <= top_n:
                    regional.setdefault((f[k_event], key), set()).add((rank, f[k_person]))
                rank = to_int(f[k_country])
                key = regions.key_of_country_id.get(home)
                if key and which == "all" and 0 < rank <= top_n:
                    regional.setdefault((f[k_event], key), set()).add((rank, f[k_person]))

        if not world and any(k == kind for (_e, k, _r) in kept):
            problems.append(f"the {table} table of the export is empty (nobody with a world rank up to {top_n}), "
                            f"so the {kind} rankings cannot be compared with the WCA's own")
            continue
        events = sorted(set(world) | {e for (e, k, r) in kept if k == kind and r == WORLD})
        for event_id in events:
            ev = export.rows.get(event_id)
            mine = set()
            if ev is not None:
                values = ev.best if kind == "single" else ev.avg
                for rank, person, value, _row in ranking_from_kept(ev, kept.get((event_id, kind, WORLD), []),
                                                                   values, 10 ** 9, top_n):
                    mine.add((rank, export.person_ids[person], value))
            theirs = world.get(event_id, set())
            if mine != theirs:
                problems.append(f"{event_id} {kind} world: {len(mine - theirs)} row(s) only in this build "
                                f"{sorted(mine - theirs)[:5]}, {len(theirs - mine)} only in the WCA table "
                                f"{sorted(theirs - mine)[:5]}")

        checked_regions = 0
        if check_regions:
            keys = set(regional) | {(e, r) for (e, k, r) in kept if k == kind and r != WORLD}
            for event_id, key in sorted(keys):
                ev = export.rows.get(event_id)
                is_continent = key in continent_keys
                mine = set()
                if ev is not None:
                    values = ev.best if kind == "single" else ev.avg
                    for rank, person, _value, _row in ranking_from_kept(ev, kept.get((event_id, kind, key), []),
                                                                        values, 10 ** 9, top_n):
                        wca_id = export.person_ids[person]
                        home = export.current_country.get(wca_id)
                        here = (regions.continent_of_country_id.get(home) if is_continent
                                else regions.key_of_country_id.get(home))
                        if here == key:     # the WCA lists a person only under their current region
                            mine.add((rank, wca_id))
                theirs = regional.get((event_id, key), set())
                if mine != theirs:
                    problems.append(f"{event_id} {kind} {key}: {len(mine - theirs)} row(s) only in this build "
                                    f"{sorted(mine - theirs)[:5]}, {len(theirs - mine)} only in the WCA table "
                                    f"{sorted(theirs - mine)[:5]}")
                checked_regions += 1
        failed = len(problems) - before
        log(f"checked {kind} rankings against {table}: {len(events)} world"
            + (f", {checked_regions} continental and national" if check_regions else "")
            + f" - {'OK' if not failed else f'{failed} MISMATCH(ES)'}")
    return problems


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
                 seed: int, last_day: int):
    """Compare the pruned data against brute force on random (event, kind, region, day) samples.

    Returns (problems, reference): `reference` holds what the brute-force pass found, in the form
    fixtures_payload() needs to write the --fixtures file.
    """
    rng = random.Random(seed)
    problems = []
    reference = {"rankings": [], "records": []}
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
    return problems, reference


def reference_averages(export: Export, reference: dict) -> set[int]:
    """Result ids of the averages among the self-test's reference rows (their solves go into the fixtures)."""
    return {export.rows[event_id].rid[row]
            for event_id, kind, _region, _day, ranking in reference["rankings"] if kind == "average"
            for _rank, row in ranking}


def fixtures_payload(export: Export, reference: dict, attempts: dict, top_n: int, seed: int) -> dict:
    """The --fixtures file: the brute-force answers of the self-test, for tests/check_engine.mjs.

    A ranking row is [rank, WCA id, value, competition id, country id, record marker, solves]. The
    marker is "" when the result carries none; solves are listed for the rows of an average ranking
    and null for the rows of a single ranking, as in the data files.
    """
    rankings = []
    for event_id, kind, region, day, ranking in reference["rankings"]:
        ev = export.rows[event_id]
        values, marks = (ev.best, ev.rs) if kind == "single" else (ev.avg, ev.ra)
        rankings.append({
            "event": event_id,
            "type": kind,
            "region": region,
            "day": day,
            "date": iso_day(day),
            "rows": [[rank, export.person_ids[ev.person[row]], values[row], export.comp_ids[ev.comp[row]],
                      export.country_ids[ev.ctry[row]], export.markers[marks[row]],
                      attempts.get(ev.rid[row], []) if kind == "average" else None]
                     for rank, row in ranking],
        })
    return {"topN": top_n, "seed": seed, "rankings": rankings, "records": reference["records"]}


# --------------------------------------------------------------------------
# Writing the site data
# --------------------------------------------------------------------------

def dump_json(path: str, payload) -> int:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    return len(text.encode("utf-8"))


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
        if not GENERATED_FILE.fullmatch(relative):
            raise SystemExit(f"Refusing to write '{relative}': this script only writes meta.json, manifest.json "
                             "and <event>/<region>.json, with event ids made of digits and lower-case letters. "
                             "The export may have changed.")
        path = os.path.join(self.out_dir, *relative.split("/"))
        if os.path.lexists(path) and not os.path.isfile(path):
            raise SystemExit(f"Cannot write {path}: something that is not a file is in the way")
        for folder in (self.out_dir, os.path.dirname(path)):
            if not os.path.isdir(folder):
                os.makedirs(folder)
                self.new_folders.append(folder)
        self.waiting.append((path + ".tmp", path))
        self.written.add(relative)
        return dump_json(path + ".tmp", payload)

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
        except BaseException:
            self.roll_back(undo)
            raise
        finally:
            for previous in kept:       # no longer needed, one way or the other; what resists, the next run removes
                remove_quietly(previous)
        self.new_folders.clear()

    def roll_back(self, undo: list) -> None:
        """Give the files commit() has already replaced their previous version back, the last one first."""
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

    build_file() starts <event>/<region>.json with {"schema":2,"event":"<event>","region":"<region>",
    and the first version of the script started <event>.json with {"schema":1,"event":"<event>",
    """
    event, _slash, name = relative[:-len(".json")].rpartition("/")
    start = f'"event":"{event}","region":"{name}",' if event else f'"event":"{name}",'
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


def read_previous_meta(path: str) -> dict | None:
    """The size of an earlier build, taken from its meta.json: {"events": n, "keptRows": n, "topN": n}.

    The file only serves a plausibility check and is not trusted: whatever is wrong with it means
    "no comparison" (None, with a note in the log), never a crash.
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
    events, totals = meta.get("events"), meta.get("totals")
    size = {
        "events": len(events) if isinstance(events, list) else None,
        "keptRows": count(totals.get("keptRows")) if isinstance(totals, dict) else None,
        "topN": count(meta.get("topN")),
    }
    if None in size.values():
        log(f"NOTE: {path} does not look like a meta.json of this script; this build is not compared with "
            "the previous one")
        return None
    return size


def shrunk_against(previous: dict, events: int, kept_rows: int, top_n: int) -> list[str]:
    """What this build has over MAX_SHRINK_PERCENT less of than the previous one (see read_previous_meta)."""
    out = []
    floor = 100 - MAX_SHRINK_PERCENT
    if events * 100 < previous["events"] * floor:
        out.append(f"{events} event(s), the previous build had {previous['events']}")
    if previous["topN"] != top_n:
        log(f"NOTE: the previous build was a top {previous['topN']}, this one is a top {top_n}; "
            "their numbers of rows are not compared")
    elif kept_rows * 100 < previous["keptRows"] * floor:
        out.append(f"{kept_rows:,} world ranking rows, the previous build had {previous['keptRows']:,}")
    return out


def pending_competitions(export: Export, last_day: int) -> dict | None:
    """Competitions that are over but whose results are not in the export yet (meta.json "pending").

    Counted are competitions that are not cancelled, have no result row at all and ended in the
    PENDING_WINDOW days up to and including `last_day`. From the earliest of those end days on the
    rankings are provisional: they change once the results arrive. Older competitions without
    results rarely get any, and competitions that end after `last_day` do not matter yet.
    """
    days = [export.comp_end[index] for comp_id, index in export.comp_index.items()
            if last_day - PENDING_WINDOW <= export.comp_end[index] <= last_day
            and not export.comp_cancelled[index] and comp_id not in export.result_comps]
    if not days:
        return None
    return {"competitions": len(days), "fromDay": min(days), "toDay": max(days)}


def report(problems: list[str]) -> None:
    for problem in problems[:40]:
        log(f"CHECK FAILED: {problem}")
    if len(problems) > 40:
        log(f"... and {len(problems) - 40} more")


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
    parser.add_argument("--top", type=int, default=100, help="size of the rankings to support (default: 100)")
    parser.add_argument("--regions", choices=("all", "continents", "world"), default="all",
                        help="which rankings to build: world + continents + countries (default), "
                             "world + continents, or the world only")
    parser.add_argument("--selftest", type=int, default=0, metavar="N",
                        help="brute-force check N random event/region/date combinations (slow but thorough)")
    parser.add_argument("--seed", type=int, default=None,
                        help="random seed of --selftest (default: today's date in UTC as YYYYMMDD, so that a "
                             "daily build tests other days every time; the seed in use is printed)")
    parser.add_argument("--fixtures", metavar="FILE",
                        help="write the --selftest reference rankings to FILE (input of tests/check_engine.mjs)")
    parser.add_argument("--skip-verify", action="store_true",
                        help="do not compare the result with the WCA's ranks tables")
    parser.add_argument("--allow-mismatch", action="store_true",
                        help="write the data even if a check fails (exit code is still 1)")
    parser.add_argument("--previous-meta", metavar="FILE",
                        help="meta.json of the previous build, to notice a build that shrank "
                             "(default: the meta.json already in the output directory, if there is one)")
    parser.add_argument("--allow-shrink", action="store_true",
                        help=f"write the data even if it has over {MAX_SHRINK_PERCENT} %% fewer events or world "
                             "ranking rows than the previous build")
    args = parser.parse_args(argv)
    if args.top < 1:
        parser.error("--top must be at least 1")
    if args.fixtures and args.selftest <= 0:
        parser.error("--fixtures needs --selftest N")
    if args.previous_meta and not os.path.isfile(args.previous_meta):
        parser.error(f"--previous-meta: there is no file {args.previous_meta}")
    previous_meta = args.previous_meta or os.path.join(args.out, "meta.json")
    seed = args.seed if args.seed is not None else int(dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d"))

    zip_path = args.zip or download_export(args.cache)
    log(f"Reading {zip_path}")
    with zipfile.ZipFile(zip_path) as zf, OutputFiles(args.out) as files:
        export = Export(zf)
        regions = Regions(export)

        export_dt = parse_export_date(str(export.metadata.get("export_date", "")))
        if export_dt is None:
            export_dt = dt.datetime.fromtimestamp(os.path.getmtime(zip_path), dt.timezone.utc)
            log("WARNING: could not read the export date; using the file's modification time")
        export_day = export_dt.date().toordinal() - EPOCH_ORDINAL
        last_day = max(export_day, export.last_result_day)
        event_order = sorted(export.rows, key=lambda e: (export.events.get(e, {}).get("rank", 10 ** 6), e))

        # ---- sweep every event and region --------------------------------
        kept = {}           # (event, "single"|"average", region key) -> [row, ...] chronological
        records = {}        # (event, kind) -> [row, ...] every national record row, chronological
        for event_id in event_order:
            ev = export.rows[event_id]
            by_region = regions.split(ev, chronological_order(ev), args.regions)
            counts = {}
            for kind, values in (("single", ev.best), ("average", ev.avg)):
                national = []
                for region, rows in by_region.items():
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
            del by_region
            log(f"{event_id:>7}: {len(ev):>9,} results -> " + "   ".join(
                f"{kind} {counts.get((kind, 'world'), 0):>5,} / {counts.get((kind, 'continent'), 0):>6,} / "
                f"{counts.get((kind, 'country'), 0):>7,}" for kind in ("single", "average"))
                + "   (world / continents / countries)")

        # ---- is there anything to publish, and is it as much as last time? ----
        world_rows = sum(len(rows) for (_e, _k, region), rows in kept.items() if region == WORLD)
        event_count = len({event_id for event_id, _kind, _region in kept})
        if not event_count or not world_rows:
            log("Nothing was written: this export yields no event and no ranking row, and an empty build "
                "is never written (there is no option to force it).")
            return 1
        shrunk = []
        if os.path.isfile(previous_meta):
            previous = read_previous_meta(previous_meta)
            if previous is not None:
                shrunk = shrunk_against(previous, event_count, world_rows, args.top)
        for line in shrunk:
            log(f"SMALLER THAN THE PREVIOUS BUILD ({previous_meta}): {line}")
        if shrunk and not args.allow_shrink:
            log(f"Nothing was written because this build is over {MAX_SHRINK_PERCENT} % smaller than the "
                "previous one (use --allow-shrink if that is expected).")
            return 1

        # ---- checks -----------------------------------------------------
        problems = list(export.problems)
        if not args.skip_verify:
            problems += verify_against_wca_ranks(export, regions, kept, args.top, args.regions)
        reference = None
        if args.selftest > 0:
            log(f"Brute-force self-test on {args.selftest} random event/region/date combinations "
                f"(seed {seed}; --seed {seed} repeats exactly these)")
            selftest_problems, reference = run_selftest(export, regions, kept, records, args.top, args.selftest,
                                                        seed, last_day)
            problems += selftest_problems
        report(problems)
        if problems and not args.allow_mismatch:
            log("Nothing was written because a check failed (use --allow-mismatch to write anyway).")
            return 1

        # ---- attempts of the kept averages ------------------------------
        # Loaded and checked BEFORE the first file is written: averages without their solves are a
        # failed check like any other. The reference rows of the self-test get their solves here too.
        expected_solves = {}    # result id of every kept average -> solves the format of its round asks for
        for (event_id, kind, _region), rows in kept.items():
            if kind == "average":
                ev = export.rows[event_id]
                for row in rows:
                    expected_solves[ev.rid[row]] = ev.solves[row]
        log(f"Looking up the solves of {len(expected_solves):,} averages")
        wanted = set(expected_solves)
        if reference is not None:
            wanted |= reference_averages(export, reference)
        attempts, unusable = load_attempts(zf, wanted)
        attempt_problems = check_attempts(expected_solves, attempts, unusable)
        report(attempt_problems)
        problems += attempt_problems
        if attempt_problems and not args.allow_mismatch:
            log("Nothing was written because a check failed (use --allow-mismatch to write anyway).")
            return 1

        # ---- write ------------------------------------------------------
        # Everything goes to temporary files first (see OutputFiles); they are swapped in further down.
        before = previous_files(args.out)
        total_bytes = 0

        events_meta = []
        first_day = None
        used_countries = set()
        region_rows = 0
        for event_id in event_order:
            ev = export.rows[event_id]
            region_keys = sorted({region for (e, _kind, region) in kept if e == event_id},
                                 key=lambda key: (regions.level(key) != "world", regions.level(key) != "continent", key))
            if not region_keys:
                continue
            info = export.events.get(event_id, {"name": event_id, "format": "time", "rank": 10 ** 6})
            event_regions = {}
            summary = {"single": None, "average": None}
            event_bytes = 0
            for region in region_keys:
                rows_by_kind = {kind: kept.get((event_id, kind, region)) for kind in ("single", "average")}
                event_bytes += files.add(f"{event_id}/{region}.json",
                                         build_file(export, event_id, region, rows_by_kind, attempts))
                event_regions[region] = [len(rows_by_kind[kind] or []) for kind in ("single", "average")]
                for rows in rows_by_kind.values():
                    if rows:
                        region_rows += len(rows)
                        used_countries.update(export.country_ids[ev.ctry[row]] for row in rows)
                if region == WORLD:
                    for kind, rows in rows_by_kind.items():
                        if rows:
                            summary[kind] = {"rows": len(rows), "firstDay": ev.eday[rows[0]], "lastDay": ev.eday[rows[-1]]}
                            first_day = ev.eday[rows[0]] if first_day is None else min(first_day, ev.eday[rows[0]])
            record_rows_by_kind = {kind: records.get((event_id, kind)) for kind in ("single", "average")}
            has_records = any(record_rows_by_kind.values())
            if has_records:
                event_bytes += files.add(f"{event_id}/records.json",
                                         build_file(export, event_id, "records", record_rows_by_kind, None))
            total_bytes += event_bytes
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

        # country id -> [name, region key (its ISO code, "" when it has no ranking of its own), continent key]
        countries = {}
        for cid in sorted(used_countries):
            index = export.country_index[cid]
            countries[cid] = [export.countries.get(cid, [cid])[0], regions.country_key[index] or "",
                              regions.country_continent[index] or ""]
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
            "regionLevels": args.regions,
            "firstDay": first_day if first_day is not None else last_day,
            "lastDay": last_day,
            "lastResultDay": export.last_result_day,
            "totals": {
                "results": export.total_results,
                "competitions": len(export.result_comps),      # those that have results, not every announced one
                "persons": len(export.current_name),
                "keptRows": world_rows,
                "regionRows": region_rows,
                "files": len(files.written) + 1,
            },
            "pending": pending,
            "events": events_meta,
            "countries": countries,
            "continents": continents,
        }
        total_bytes += files.add("meta.json", meta)
        # manifest.json: the files of this build and, under "obsolete", those of earlier builds that it
        # no longer has. They are deleted once the new files are in place, and then the list goes too.
        # Until then it is how the next run finds a file that could not be deleted (in use) or was
        # not reached (this run was stopped).
        manifest = {"schema": SCHEMA_VERSION, "files": sorted(files.written | {"manifest.json"})}
        obsolete = stale_files(args.out, before, set(manifest["files"]))
        if obsolete:
            manifest["obsolete"] = obsolete
        files.add("manifest.json", manifest)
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
            os.makedirs(os.path.dirname(os.path.abspath(args.fixtures)), exist_ok=True)
            write_json(args.fixtures, fixtures_payload(export, reference, attempts, args.top, seed))
            log(f"wrote {len(reference['rankings'])} reference rankings and {len(reference['records'])} "
                f"record snapshots to {args.fixtures}")

    log(f"Wrote {len(files.written)} files ({total_bytes / 1e6:.1f} MB) to {args.out}: "
        f"{region_rows:,} ranking rows ({world_rows:,} for the world) out of {export.total_results:,} results, "
        f"dates {iso_day(meta['firstDay'])} .. {iso_day(last_day)}")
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
