"""The rows the statistics are worked out from. scripts/build_data.py calls this, js/core/columns.js
reads what it writes and js/stats/data.js says what a statistic sees of it.

The statistics of stats.html are worked out in the visitor's browser, for any day. What that takes is
the results table itself, as small as it goes, in an order in which "by the end of this day" is the
beginning of every list:

  stats/index.json            what the numbers of the files below stand for, and how many rows they have
  stats/people.bin            everybody with a row: `ids` and `names`, ascending by WCA id
  stats/visits.bin            who was at which competition, and for which country
  stats/delegates.bin         who delegated which competition (names: the export has nothing else)
  stats/organizers.bin        who organized which competition, in the same way
  stats/places.bin            where on the globe each competition was held
  stats/<event>.rounds.bin    the rows of one event: their competitions, rounds and places, whether the
                              single and the average count, how many attempts were solved, the records
  stats/<event>.person.bin    whose row it is
  stats/<event>.best.bin      the best single of every row
  stats/<event>.average.bin   the average of every row
  stats/<event>.attempts.bin  the first five attempts of every row (only a head-to-head final has more)

Order. The competitions come by their last day - the day from which their results count - then by
first day and id. A row of an event belongs to a competition, there to a round (in the order in which
the rounds are held) and there to a place (rows without one last). So the rows of the competitions
that were over by a day are the first rows of every list, and the people of a round follow each other
as they finished.

Dual rounds (scripts/dual_rounds.py) are two rounds with one ranking, by the better result of everybody.
The row with that result has the place, the other row of the same person has none (0): so a place is
counted once, and where the second of the two rounds is the final, the first three places of the two
together are the medals. `roundDual` says which rounds they are.

A competition is named by its position in competitions/index.json of the same build, a person by the
position in people.bin, and a row of an event names its person by the position among the people of its
competition (`person` of visits.bin, ascending): a small number where the position in people.bin would
take three bytes.

A .bin file is a line of JSON, a line feed, and then one piece per column:
  {"schema":2,"stats":"333.rounds","columns":[{"name":...,"type":...,"code":...,"count":...,"bytes":...}, ...]}
`bytes` is the length of the piece, which is a zlib stream. What it holds once unpacked, by `code`:
  json     the UTF-8 text of a JSON value (`count` is its length)
  plain    the numbers as they are, little-endian
  planes   the lowest byte of every number, then the second byte of every number, and so on: the high
           bytes of small numbers are all alike, and alike bytes side by side pack well
  delta    planes of the differences from the number before (the first: from 0), each written as
           twice the difference, or as twice its negative less one: 0, 1, 2 ... for 0, -1, 1 ...
and by `type` a number is u8, u16 or i32. The solves of everybody's rounds (persons/<...>.solves.bin) are
files of this form too: scripts/person_history.py makes them with encode() and coded(), and describes them.

The columns:
  visits      comp, count        one pair per competition: the competition and how many people it had
              person, country    one per visit: a position in people.bin and one in "countries" of the index
  delegates   names, person      one per delegate, in the order of their first competition: the name and the
                                 position in people.bin of the one competitor who has that name - in full,
                                 or else without its local spelling - and -1 where nobody or several have it
              comp, delegate     one pair per competition and delegate
  organizers  names, person      the same for the organizers, who may be people or organizations
              organization       one per organizer: 1 where the name is taken for an organization's
                                 (organization() below says how), else 0
              delegated          one per organizer: the first competition they delegated, as a position in
                                 the index, or -1. They are the delegate of the same name or competitor
              comp, organizer    one pair per competition and organizer
  places      latitude,          one per competition of the index, in its order: millionths of a degree
              longitude          (0 and 0 where the export has none)
  rounds      comp, compRows     one pair per competition that held the event: how many rows it has
              round, roundRows   one pair per round: a position in "rounds" of the index, and its rows
              roundFormat        how each round was held: a position in "formats" of the index ("a" is an
                                 average of five, "m" a mean of three, "1", "2", "3", "5" the best of as
                                 many and "h" a head-to-head final, whose places go by its matches)
              roundDual          1 for the first and 2 for the second of two dual rounds, else 0
              pos                the place, 0 for none: the export has one for every row, so that is
                                 the other row of somebody in dual rounds
              ok                 1 when the single counts (it is above 0), plus 2 when the average does
              solved, dnf        how many attempts of the row were solved and how many were DNFs: all of
                                 them, also those beyond the fifth (at most 255)
              markRow, markSingle, markAverage
                                 the rows with a record: the row and the two markers, as positions
                                 in "markers" of the index (0: none)
  person      person             the position among the people of the competition
  best        best               -1 DNF, -2 DNS, 0 none
  average     average            in the same way
  attempts    a1 ... a5          0 for no attempt, 1 for a DNF, 2 for a DNS; a solved attempt is 3 plus its
                                 distance from the best single of the row, written like a difference of
                                 `delta`: most attempts are close to the best one, and small numbers pack well.
                                 The best single of a head-to-head final may be a later attempt than the fifth
"""
from __future__ import annotations

import array
import itertools
import json
import operator
import re
import sys
import unicodedata
import zlib

FOLDER = "stats"
INDEX_NAME = "index"
ENDING = ".bin"
SLOTS = 5                   # the attempts a row has room for
LEVEL = 6                   # of zlib: higher takes much longer and saves next to nothing here
PLACE_ROOM = 1 << 16        # a place has to fit into 16 bits (the largest competition had 2,000 people)
ROUND_ROOM = 16             # the round types the order of the rows has room for (the export knows eleven)
HALF, WHOLE = 1 << 31, (1 << 32) - 1
TYPECODE = {"u8": "B", "u16": "H", "i32": "i"}
NAMED = re.compile(r"\[\{([^{}]*)\}\{[^{}]*\}\]")          # [{name}{mailto:...}]: the name is all that is taken
WORD = re.compile(r"[^\W\d_]+")                             # a word of a name: letters of any script
# What tells the name of an organization from a person's (organization() below). No competitor's name has a
# digit, one of these signs, a dot inside a word (a web address) or a small "of", "the", "at", "for" or "and".
NO_NAME = re.compile(r"\d|[@&/+\"“”«»]|[^\W\d_]\.[^\W\d_]{2}|(?<![^\W\d_])(?<!['’])(?:of|the|at|for|and)(?![^\W\d_]|['’])")
# And these are in the words of clubs, teams, companies and public bodies, in the languages the export has them
# in: found anywhere in a word without accents and capitals, but for the last five, which are whole words.
GROUP_WORDS = re.compile("|".join((
    "cub", "kub", "rubik", "魔方", "キュー",
    "club", "klub", "team", "associa", "asocia", "societ", "federa", "union", "committ", "communit", "organi", "agrupa",
    "persatuan", "stowarzysz", "协会", "支部",
    "school", "colleg", "universi", "academ", "educa", "fundac", "foundat", "municip", "consul", "公司",
    "event", "store", "studio", "kids", "mathsoc", "ludique", "cultur",
    "^liga$", "^grupo$", "^ltd$", "^llc$", "^inc$")))


# --------------------------------------------------------------------------
# The files
# --------------------------------------------------------------------------

def _piece(kind: str, code: str, values) -> tuple[bytes, int]:
    """One column as its zlib stream, and how many values it has."""
    if kind == "json":
        return zlib.compress(json.dumps(values, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), LEVEL), len(values)
    data = values if isinstance(values, array.array) and values.typecode == TYPECODE[kind] else array.array(TYPECODE[kind], values)
    count = len(data)
    if code == "delta":
        data = array.array("I", [(wrapped << 1 ^ wrapped >> 31) & WHOLE
                                 for wrapped in (((difference + HALF) & WHOLE) - HALF
                                                 for difference in map(operator.sub, data, itertools.chain((0,), data)))])
    if sys.byteorder != "little":
        data = array.array(data.typecode, data)
        data.byteswap()
    raw = data.tobytes()
    if code != "plain" and data.itemsize > 1:
        raw = b"".join(raw[plane::data.itemsize] for plane in range(data.itemsize))
    return zlib.compress(raw, LEVEL), count


def encode(name: str, schema: int, columns: list) -> bytes:
    """One .bin file. `columns` are (name, type, code, values) in the order of the file."""
    header, pieces = [], []
    for column, kind, code, values in columns:
        piece, count = _piece(kind, code, values)
        header.append({"name": column, "type": kind, "code": code, "count": count, "bytes": len(piece)})
        pieces.append(piece)
    head = json.dumps({"schema": schema, "stats": name, "columns": header}, separators=(",", ":"))
    return head.encode("utf-8") + b"\n" + b"".join(pieces)


def decode(data: bytes) -> dict:
    """What a .bin file holds: {"stats": name, column: values}. What js/core/columns.js does, for the tests."""
    head, _line, rest = data.partition(b"\n")
    header = json.loads(head)
    found, start = {"stats": header["stats"]}, 0
    for column in header["columns"]:
        raw = zlib.decompress(rest[start:start + column["bytes"]])
        start += column["bytes"]
        kind, code, count = column["type"], column["code"], column["count"]
        if kind == "json":
            found[column["name"]] = json.loads(raw)
            continue
        typecode = "I" if code == "delta" else TYPECODE[kind]
        width = array.array(typecode).itemsize
        if code != "plain" and width > 1:
            mixed = bytearray(len(raw))
            for plane in range(width):
                mixed[plane::width] = raw[plane * count:(plane + 1) * count]
            raw = bytes(mixed)
        values = array.array(typecode, raw)
        if sys.byteorder != "little":
            values.byteswap()
        if code == "delta":
            numbers, last = [], 0
            for coded in values:
                last = ((last + (coded >> 1 ^ -(coded & 1)) + HALF) & WHOLE) - HALF
                numbers.append(last)
            values = array.array(TYPECODE[kind], numbers)
        found[column["name"]] = values
    return found


# --------------------------------------------------------------------------
# The attempts
# --------------------------------------------------------------------------

class Attempts:
    """The attempts of every row of the results table: values[row * SLOTS + attempt number - 1], 0 where there is none.

    A row of a head-to-head final has more attempts than SLOTS. Those are counted (`more`) and not kept.
    """

    def __init__(self, text, index: dict, result_ids) -> None:
        """`text` are the lines of the result_attempts table after its header, `index` gives the position of
        a column by its name and `result_ids` has results.id of every row that was kept, in their order.
        """
        self.values = values = array.array("i", bytes(4 * SLOTS * len(result_ids)))
        self.more = more = {}       # row -> [solved, DNFs] among its attempts beyond SLOTS
        self.skipped = 0            # lines that are no attempt of a kept row, or not numbers
        top = max(result_ids, default=0)
        if top <= 8 * len(result_ids) + 1000:       # the ids are the numbers from 1 on, with holes: a list will do
            row_of = array.array("i", [-1]) * (top + 1)
            for row, result in enumerate(result_ids):
                row_of[result] = row
            find = row_of.__getitem__
        else:
            find = {result: row for row, result in enumerate(result_ids)}.__getitem__
        a_value, a_number, a_result = index["value"], index["attempt_number"], index["result_id"]
        skipped = 0

        def beyond(row: int, value: int) -> None:
            if value > 0 or value == -1:
                more.setdefault(row, [0, 0])[value < 0] += 1

        if (a_value, a_number, a_result) == (0, 1, 2) and len(index) == 3:     # thirty million lines: the short way
            for line in text:
                try:
                    value, number, result = line.split("\t")
                    slot = int(number) - 1
                    row = find(int(result))
                    if row < 0 or slot < 0:     # no row of that id (a hole in the list), or no attempt number
                        skipped += 1
                    elif slot < SLOTS:
                        values[row * SLOTS + slot] = int(value)
                    else:
                        beyond(row, int(value))
                except (ValueError, LookupError, OverflowError):   # no row of that id, or no numbers
                    skipped += 1
        else:
            need = max(a_value, a_number, a_result)
            for line in text:
                cells = line.rstrip("\r\n").split("\t")
                try:
                    slot = int(cells[a_number]) - 1 if len(cells) > need else -1
                    row = find(int(cells[a_result])) if slot >= 0 else -1
                    if row < 0:
                        skipped += 1
                    elif slot < SLOTS:
                        values[row * SLOTS + slot] = int(cells[a_value])
                    else:
                        beyond(row, int(cells[a_value]))
                except (ValueError, LookupError, OverflowError):
                    skipped += 1
        self.skipped = skipped

    def slot(self, number: int):
        """The attempts with one number (0 for the first), row by row."""
        return self.values[number::SLOTS]

    def counts(self) -> tuple[bytearray, bytearray]:
        """Row by row: how many attempts were solved, and how many were DNFs - those beyond SLOTS too."""
        room = SLOTS + 1
        both = bytes(((a > 0) + (b > 0) + (c > 0) + (d > 0) + (e > 0)) * room
                     + (a == -1) + (b == -1) + (c == -1) + (d == -1) + (e == -1)
                     for a, b, c, d, e in zip(*(self.slot(number) for number in range(SLOTS))))
        solved = bytearray(both.translate(bytes(value // room for value in range(256))))
        failed = bytearray(both.translate(bytes(value % room for value in range(256))))
        for row, (more_solved, more_failed) in self.more.items():
            solved[row] = min(255, solved[row] + more_solved)
            failed[row] = min(255, failed[row] + more_failed)
        return solved, failed


def coded(values, bests) -> array.array:
    """Attempts as the files write them, `values` and `bests` side by side: every attempt next to the best
    single of its row (see `attempts` at the top of this module). An attempt that is further from it than
    32 bits have room for is an OverflowError.
    """
    return array.array("I", [3 + (far << 1 ^ far >> 31) if value > 0 else -value
                             for value, far in ((value, value - best) for value, best in zip(values, bests))])


# --------------------------------------------------------------------------
# The columns
# --------------------------------------------------------------------------

def latin(name: str) -> str:
    """A name without its local spelling: "Latin Name (local spelling)" -> "Latin Name" (see splitName in js/core/text.js)."""
    match = re.match(r"^(.*?)\s*\([^()]*\)[\s​-‍⁠]*$", name)
    return match.group(1) if match and match.group(1) else name


def names_in(cell: str) -> list:
    """The names in a cell of competitions.delegates or competitions.organizers, each one once and in its order."""
    return list(dict.fromkeys(name.strip() for name in NAMED.findall(cell) if name.strip()))


def words_of(name: str) -> list:
    """The words of a name, as they are written."""
    return WORD.findall(unicodedata.normalize("NFC", name))


def plain(word: str) -> str:
    """A word without its accents and capitals: what words are compared by."""
    return "".join(char for char in unicodedata.normalize("NFKD", word) if not unicodedata.combining(char)).casefold()


def organization(name: str, known) -> bool:
    """Whether a name reads like an organization's and not like a person's.

    The export says of an organizer the name and nothing else. Whoever has the name of a competitor or of a
    delegate is a person, and this is asked of the others only: clubs and companies, and the parents and
    teachers who never competed. It is a guess from the name, right for most and not for all. `known` holds
    the words of the competitors' names (plain()). A word that is in somebody's name tells nothing: "Jakub"
    is no cube. A word of three to six capitals that is in nobody's name ("NTNUI") is an organization's,
    unless the whole name is in capitals and could be a person's. The name is read with its accents joined
    to their letters (NFC), so that it reads the same however it was typed.
    """
    name = unicodedata.normalize("NFC", name)
    if NO_NAME.search(name):
        return True
    words = words_of(name)
    unknown = [word for word in words if plain(word) not in known]
    capitals = len(unknown) == len(words) or any(char.islower() for char in name)
    return any(GROUP_WORDS.search(plain(word)) or (capitals and 3 <= len(word) <= 6 and word.isascii() and word.isupper())
               for word in unknown)


class Columns:
    """The files of the statistics, made of the rows the loader set aside.

    files() gives them one by one, the index last; `rows` and `notes` say what there is to say.
    """

    def __init__(self, rounds, result_ids, sheets, events: list, round_types: dict, comp_end: list, name_of,
                 attempts: Attempts | None, championships: dict, delegates: list, organizers: list, places: list,
                 schema: int) -> None:
        """`rounds` holds every row with its results (person_history.Rounds) and `result_ids` results.id of
        the same rows; `sheets` knows the competitions of the index and who was at each of them
        (psych_sheets.Sheets); `events` are the events of the site in its order; `round_types` says of
        a round type (rank, name, final); `comp_end` has the last day of a competition by its number in
        the lists of the export, `championships` its championship types, `delegates` and `organizers` the
        cells of the export that name them and `places` its (latitude, longitude) in millionths of a degree;
        `name_of` gives the name of a WCA id.
        """
        self.schema = schema
        self.rounds, self.sheets, self.events, self.attempts = rounds, sheets, list(events), attempts
        self.notes = []
        competition = sheets.competition                    # position in the index -> number in the lists of the export
        self.order = sorted(range(len(competition)), key=lambda at: (comp_end[competition[at]], at))
        turn = [0] * len(competition)                       # position in the index -> when it comes in the files
        for number, at in enumerate(self.order):
            turn[at] = number
        position = array.array("i", [-1]) * (max(competition, default=-1) + 1)
        for at, comp in enumerate(competition):
            position[comp] = at
        # The round types in the order in which they are held. One that the round_types table lacks
        # is a failed check of the build; here it simply comes first.
        ranked = sorted(range(len(rounds.round_ids)),
                        key=lambda number: (round_types.get(rounds.round_ids[number], (0,))[0], rounds.round_ids[number]))
        if len(ranked) > ROUND_ROOM:
            raise SystemExit(f"The export has {len(ranked)} round types; the files of the statistics have room for {ROUND_ROOM}")
        self.round_types = [[rounds.round_ids[number], *round_types.get(rounds.round_ids[number], (0, rounds.round_ids[number], 0))[1:]]
                            for number in ranked]
        round_turn = [0] * len(ranked)
        for number, kind in enumerate(ranked):
            round_turn[kind] = number
        event_number = {event_id: number for number, event_id in enumerate(self.events)}
        event_turn = [event_number.get(event_id, -1) for event_id in rounds.event_ids]
        alphabetical = {person_id: number for number, person_id in enumerate(sheets.person_ids)}
        self.person_turn = [alphabetical.get(person_id, -1) for person_id in rounds.person_ids]

        # Which rows an event has, and where each of them belongs: the competition, the round, the place.
        # In dual rounds (scripts/dual_rounds.py) the place is that of the row with somebody's better result;
        # their other row has none.
        dual = rounds.dual
        self.in_dual = dual.place if dual else {}
        self.row_place = row_place = rounds.place
        if dual and dual.spare:
            self.row_place = row_place = array.array(rounds.place.typecode, rounds.place)
            for row in dual.spare:
                row_place[row] = 0
        last = PLACE_ROOM - 1
        self.keys = keys = array.array("q", bytes(8 * len(rounds)))
        self.buckets = buckets = [array.array("i") for _event in self.events]
        limit = len(position)
        for row, (comp, event, kind, place) in enumerate(zip(rounds.comp, rounds.event, rounds.round, row_place)):
            target = event_turn[event]
            at = position[comp] if comp < limit else -1
            if target >= 0 and at >= 0:
                buckets[target].append(row)
                keys[row] = (turn[at] * ROUND_ROOM + round_turn[kind]) * PLACE_ROOM + (place if 0 < place < last else last)
        self.rows = sum(len(bucket) for bucket in buckets)
        self.solved, self.failed = attempts.counts() if attempts is not None else (None, None)
        self.championships = sorted([at, kind] for at, comp in enumerate(competition) for kind in championships.get(comp, ()))
        self.delegates = [names_in(delegates[comp]) if comp < len(delegates) else [] for comp in competition]
        self.organizers = [names_in(organizers[comp]) if comp < len(organizers) else [] for comp in competition]
        self.places = [places[comp] if comp < len(places) else (0, 0) for comp in competition]
        self.full_names = [name_of(person_id) for person_id in sheets.person_ids]
        self.names = [latin(name) for name in self.full_names]
        self.count, self.bytes = 0, 0

    def release(self) -> None:
        """Let go of the rows, which are the larger part of what this holds."""
        self.rounds = self.attempts = self.keys = self.buckets = self.solved = self.failed = self.row_place = None

    # ---- the files ----

    def files(self):
        """(name below FOLDER, bytes) of every file; the index comes last and says what the others hold."""
        holders = self._holders({name for named in (self.delegates, self.organizers) for names in named for name in names})
        made = [("people", self._people()), ("visits", self._visits()),
                ("delegates", self._named("delegates", "delegate", self.delegates, holders)),
                ("organizers", self._named("organizers", "organizer", self.organizers, holders, self._organizers)),
                ("places", self._places())]
        for name, data in made:
            yield self._counted(name + ENDING, data)
        listed = []
        for number, event_id in enumerate(self.events):
            rows = sorted(self.buckets[number], key=self.keys.__getitem__)
            listed.append([event_id, len(rows)])
            for part, columns in self._event(rows):
                yield self._counted(f"{event_id}.{part}{ENDING}", encode(f"{event_id}.{part}", self.schema, columns))
        sheets = self.sheets
        index = {"schema": self.schema, "stats": INDEX_NAME, "people": len(sheets.person_ids),
                 "competitions": len(sheets.competition), "visits": len(sheets.person), "rows": self.rows,
                 "events": listed, "rounds": self.round_types, "formats": list(self.rounds.format_ids),
                 "markers": list(self.rounds.markers),
                 "countries": list(sheets.country_ids), "championships": self.championships,
                 "attempts": self.attempts is not None}
        text = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
        self.count += 1
        self.bytes += len(text.encode("utf-8"))
        yield f"{INDEX_NAME}.json", text

    def _counted(self, name: str, data: bytes) -> tuple[str, bytes]:
        self.count += 1
        self.bytes += len(data)
        return name, data

    def _people(self) -> bytes:
        ids = self.sheets.person_ids
        same = all(len(person_id) == 10 for person_id in ids)       # a WCA id has ten characters: then one text will do
        return encode("people", self.schema, [("ids", "json", "plain", ["".join(ids)] if same else ids),
                                              ("names", "json", "plain", self.names)])

    def _visits(self) -> bytes:
        sheets = self.sheets
        start = sheets.person_from
        comp, count, person, country = array.array("i"), array.array("i"), array.array("i"), array.array("h")
        for at in self.order:
            comp.append(at)
            count.append(start[at + 1] - start[at])
            person.extend(sheets.person[start[at]:start[at + 1]])
            country.extend(sheets.country[start[at]:start[at + 1]])
        small = len(sheets.country_ids) <= 256
        return encode("visits", self.schema, [
            ("comp", "i32", "delta", comp), ("count", "i32", "planes", count), ("person", "i32", "delta", person),
            ("country", "u8" if small else "u16", "plain" if small else "planes", country)])

    def _holders(self, wanted: set) -> dict:
        """Who has each of the names `wanted`: the one competitor with that name in full, or else the one with
        that name without its local spelling, and -1 where there are several. A name nobody has is left out.
        """
        holders = {}
        for spelled in (self.full_names, self.names):
            found = {}
            for number, name in enumerate(spelled):
                if name in wanted and name not in holders:
                    found[name] = number if name not in found else -1
            holders.update(found)
        return holders

    def _named(self, part: str, column: str, named: list, holders: dict, more=None) -> bytes:
        """Who delegated or organized which competition: `named` has the names of each competition of the
        index and `holders` who has those names (_holders); `part` is the name of the file and `column` that of
        its column of names. `more` gives the columns that only this file has of its names.
        """
        numbers = {}                # name -> its position in `names`
        comp, who = array.array("i"), array.array("i")
        for at in self.order:
            for name in named[at]:
                comp.append(at)
                who.append(numbers.setdefault(name, len(numbers)))
        if len(numbers) >= 1 << 16:
            raise SystemExit(f"The export names {len(numbers):,} {part}; the files of the statistics have room for {1 << 16:,}")
        names = list(numbers)
        return encode(part, self.schema, [
            ("names", "json", "plain", names), ("person", "i32", "planes", [holders.get(name, -1) for name in names]),
            *(more(names, holders) if more else ()),
            ("comp", "i32", "delta", comp), (column, "u16", "planes", who)])

    def _organizers(self, names: list, holders: dict) -> list:
        """What the file of the organizers says of each of them beyond the name: whether they are taken for an
        organization, and the first competition they delegated. An organizer is the delegate of the same name,
        and the one who is the same competitor. Whoever has the name of a competitor or was a delegate is a
        person; of the others organization() decides.
        """
        began = {}                  # a delegate's name, and the competitor who has it -> when they first delegated
        for turn, at in enumerate(self.order):
            for name in self.delegates[at]:
                began.setdefault(name, turn)
                if holders.get(name, -1) >= 0:
                    began.setdefault(holders[name], turn)
        known = {plain(word) for name in self.full_names for word in words_of(name)}
        delegated, organizations = [], bytearray()
        for name in names:
            turns = [began[key] for key in (name, holders.get(name, -1)) if key in began]
            delegated.append(self.order[min(turns)] if turns else -1)
            organizations.append(not turns and name not in holders and organization(name, known))
        self.notes.append(f"{sum(organizations):,} of the {len(names):,} organizers are taken for organizations, "
                          f"and {sum(first >= 0 for first in delegated):,} have been delegates")
        return [("organization", "u8", "plain", bytes(organizations)), ("delegated", "i32", "planes", delegated)]

    def _places(self) -> bytes:
        half = 1 << 31
        inside = [tuple(value if -half <= value < half else 0 for value in place) for place in self.places]
        return encode("places", self.schema, [("latitude", "i32", "planes", array.array("i", [place[0] for place in inside])),
                                              ("longitude", "i32", "planes", array.array("i", [place[1] for place in inside]))])

    def _event(self, rows: list):
        """(part of the name, columns) of the files of one event, whose rows come in the order of the files."""
        rounds, sheets, keys, in_dual = self.rounds, self.sheets, self.keys, self.in_dual
        marks = [keys[row] // PLACE_ROOM for row in rows]           # the competition and the round in one number
        comp, comp_rows, kinds, kind_rows = array.array("i"), array.array("i"), bytearray(), array.array("i")
        held_as = bytearray()       # how each round was held: what its first row says
        dual = bytearray()          # 1 and 2 for the two rounds of a dual pair: all of their rows are among its rows
        held, done = -1, 0
        for mark, run in itertools.groupby(marks):
            size = sum(1 for _row in run)
            held_as.append(rounds.format[rows[done]])
            when, kind = divmod(mark, ROUND_ROOM)
            if when != held:
                held = when
                comp.append(self.order[when])
                comp_rows.append(0)
            dual.append(0 if rows[done] not in in_dual else 2 if comp_rows[-1] and dual[-1] == 1 else 1)
            done += size
            comp_rows[-1] += size
            kinds.append(kind)
            kind_rows.append(size)
        # Whose row it is: the position among the people of the competition, who are in ascending order.
        local = array.array("H")
        people, start, turn = sheets.person, sheets.person_from, self.person_turn
        first = 0
        for at, size in zip(comp, comp_rows):
            number = {person: place for place, person in enumerate(people[start[at]:start[at + 1]])}
            local.extend([number[turn[rounds.person[row]]] for row in rows[first:first + size]])
            first += size
        best, average = self._results(rounds.best, rows), self._results(rounds.average, rows)
        marked = rounds.marked
        found = [(place, *marked[row]) for place, row in enumerate(rows) if row in marked]
        columns = [("comp", "i32", "delta", comp), ("compRows", "i32", "planes", comp_rows),
                   ("round", "u8", "plain", kinds), ("roundRows", "i32", "planes", kind_rows),
                   ("roundFormat", "u8", "plain", held_as), ("roundDual", "u8", "plain", dual),
                   ("pos", "u16", "planes", [place if place < PLACE_ROOM else 0 for place in map(self.row_place.__getitem__, rows)]),
                   ("ok", "u8", "plain", bytes((single > 0) + 2 * (mean > 0) for single, mean in zip(best, average)))]
        if self.solved is not None:
            columns += [("solved", "u8", "plain", bytes(map(self.solved.__getitem__, rows))),
                        ("dnf", "u8", "plain", bytes(map(self.failed.__getitem__, rows)))]
        columns += [("markRow", "i32", "delta", [place for place, _single, _mean in found]),
                    ("markSingle", "u8", "plain", bytes(single for _place, single, _mean in found)),
                    ("markAverage", "u8", "plain", bytes(mean for _place, _single, mean in found))]
        yield "rounds", columns
        yield "person", [("person", "u16", "planes", local)]
        yield "best", [("best", "i32", "planes", best)]
        yield "average", [("average", "i32", "delta", average)]
        if self.attempts is not None:
            try:
                yield "attempts", [(f"a{number + 1}", "i32", "planes",
                                    coded(map(self.attempts.slot(number).__getitem__, rows), best))
                                   for number in range(SLOTS)]
            except OverflowError:
                raise SystemExit("An attempt is further from the best single of its row than the files of the "
                                 "statistics have room for. The export may have changed.") from None

    @staticmethod
    def _results(column, rows: list):
        """The results of the rows, as 32-bit numbers: nothing the WCA measures comes near their end."""
        try:
            return array.array("i", map(column.__getitem__, rows))
        except OverflowError:
            return array.array("i", [max(-HALF, min(HALF - 1, column[row])) for row in rows])
