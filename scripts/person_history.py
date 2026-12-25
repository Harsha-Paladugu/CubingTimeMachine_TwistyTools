"""What every competitor did, round by round, with the solves of every round: the list of competitions on
a profile and the yearly recap are made of these files. scripts/build_data.py calls this,
js/core/history.js reads what it writes.

  persons/<the first six characters of a WCA id>.history.json        e.g. persons/2009ZE.history.json
      {"schema":2,"persons":"2009ZE.history","competitions":18398,"ids":[WCA id, ...],"rows":[text, ...]}
      rows[i] is what ids[i] did. The ids are those of persons/2009ZE.json, in its order.
      "competitions" is how many competitions competitions/index.json of the same build lists: a text
      names a competition by its position there, so it can only be read together with that very list.

  persons/<the same six characters>.solves.bin                        e.g. persons/2009ZE.solves.bin
      The solves of those rounds, a row per round: the rounds of rows[0] in their order, then those of
      rows[1], and so on. The file is written like one of the statistics (scripts/stat_columns.py says
      how) and begins with the line {"schema":2,"stats":"2009ZE.solves","columns":[...]}. Its columns:
        from        the row that the rounds of ids[i] begin with, and one number more at the end, the
                    number of rows: the rounds of ids[i] end before the row from[i + 1]
        attempts    five per row, the attempts 1 to 5: 0 for no attempt, 1 for a DNF, 2 for a DNS; a
                    solved attempt is 3 plus its distance from the best single that the text has for
                    that round, written as twice the distance, or as twice its negative less one
        apart       one per row: 1 for a head-to-head final, else 0. Such a final has as many attempts
                    as its matches took, and its best single may be a later one than the fifth
        more        [[row, solved, DNFs], ...] for the rows with a solved attempt or a DNF beyond the
                    fifth, in ascending order: how many of ALL attempts of the row were solved, and
                    how many were DNFs
      An export without a table of the attempts gives no such files.

  meta.json, under "history"
      {"events":[event id, ...],"rounds":[[round type id, name, final], ...],"markers":["", "WR", ...],
       "files":...,"people":...,"results":...,"bytes":...,"solves":{"files":...,"bytes":...}}
      What the numbers of a text stand for: the events in the order of the site, the round types in the
      order in which they follow each other at a competition (round_types.rank; `final` is 1 for a
      round that the medals are won in), then a second entry for some of them (see dual rounds below),
      and the markers of a record as the WCA spells them. "results"
      counts the rounds that all the texts list together, "files" and "bytes" the files of the texts.
      "solves" is only there when the files of the solves are: how many they are and what they take.

A text is a row of whole numbers, written with the 64 characters of ALPHABET: five bits to a character,
the lowest five first, and every character of a number but its last has 32 added. A number below 32
takes one character and one below 1,024 two - most places and many results are that small, which keeps
these files at about half the size the same numbers have as a JSON list. The numbers are, competition
after competition in the order of the index:
      the position of the competition in the index, less the position of the one before it (the first: less 0)
      how many rounds follow
      for every round - the events in the order of the site, the rounds of an event as they were held:
          event * 32 + round * 2 + marked     `event` and `round` are positions in "events" and "rounds"
          the place                           results.pos; 0 where the export has none
          the best single + 2                 so DNS (-2) is 0, DNF (-1) is 1 and "no result" (0) is 2
          the average + 2                     in the same way
          only where `marked` is 1: the marker of the single and the marker of the average, as
          positions in "markers" (0: none)

Listed are all rounds of everybody with a profile, those without a successful result too. The profile
counts the same competitions (scripts/person_profiles.py), so the two always agree. A competition without
a line in the index (see scripts/psych_sheets.py) is left out, and so is a round of an event that the
site does not have.

Now and then the export has a round under the id of another one - the first round of an event as a second
final, say - so that somebody has the same round of an event twice at a competition. Both are listed, in
the order of the export, and the log of the build says so.

Dual rounds (scripts/dual_rounds.py) are two rounds that are ranked together, by the better result of
everybody. Both of somebody's rounds have the place of that ranking. Where the second of them is the final,
the medal goes with the better result, which may be that of the first round: that round is then listed as
a second entry of "rounds" with the same id and name, but as one that medals are won in - and the final,
where it was the worse of the two, as one that they are not. So a medal is still a place from 1 to 3 with a
successful result in a round that medals are won in, and nobody has two for one event.
"""
from __future__ import annotations

import array
import json
import random

import dual_rounds
import stat_columns

ENDING = ".history"         # persons/2009ZE.history.json
SOLVES = ".solves"          # persons/2009ZE.solves.bin
ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
ROUND_ROOM = 16             # the round types a text has room for (the export knows eleven)
EVENT_ROOM = 256            # ... and the events
SHIFT = 20                  # a person and a competition in one number: room for a million competitions
OFFSET = 2                  # what is added to a result, so that DNS (-2), the smallest there is, becomes 0
LIMIT = 2 ** 31 - 1         # a place has to fit into 32 bits
TABLE = 1 << 15             # the numbers whose characters are looked up rather than worked out


def pack(number: int) -> str:
    """One number as its characters (see the top of this module)."""
    text = ""
    while number >= 32:
        text += ALPHABET[32 | number & 31]
        number >>= 5
    return text + ALPHABET[number]


def unpack(text: str) -> list:
    """The numbers of a text: what unpack() of js/core/history.js does, for the tests."""
    numbers, number, shift = [], 0, 0
    for letter in text:
        value = ALPHABET.index(letter)
        number |= (value & 31) << shift
        if value & 32:
            shift += 5
        else:
            numbers.append(number)
            number, shift = 0, 0
    if shift:
        raise ValueError("the text ends in the middle of a number")
    return numbers


PACKED = [pack(number) for number in range(TABLE)]


class Rounds:
    """Every row of the results table at a competition with a usable date, successful or not, as columns.

    build_data.py hands every row to add() while it reads the table; History makes the files of them.
    """

    def __init__(self, comp_index: dict) -> None:
        """`comp_index` gives the number of a competition in the lists of the export by its id."""
        self.person = array.array("i")      # a position in person_ids
        self.comp = array.array("i")        # the number of the competition
        self.event = array.array("h")       # a position in event_ids
        self.round = array.array("b")       # a position in round_ids
        self.place = array.array("i")       # results.pos; 0 where it is missing or not positive
        self.best = array.array("q")        # the best single of the round: -1 DNF, -2 DNS, 0 none
        self.average = array.array("q")     # the average of the round, in the same way
        self.marked = {}                    # row -> (marker of the single, of the average): positions in markers
        self.format = array.array("b")      # a position in format_ids: how it was held (the statistics and the solves ask)
        self.dual = None                    # the dual rounds among the rows, once build_data.py has looked for them
        self.person_ids, self.event_ids, self.round_ids, self.markers, self.format_ids = [], [], [], [""], []
        self.add = self._adder(comp_index)

    def __len__(self) -> int:
        return len(self.person)

    def _adder(self, comp_index: dict):
        """The function that takes one row. It is called seven million times, so everything it needs is at hand."""
        persons, events, rounds, markers, formats = {}, {}, {}, {"": 0, "NULL": 0}, {}
        format_ids, add_format = self.format_ids, self.format.append
        person_ids, event_ids, round_ids, marker_list = self.person_ids, self.event_ids, self.round_ids, self.markers
        person_column, marked = self.person, self.marked
        add_person, add_comp, add_event = self.person.append, self.comp.append, self.event.append
        add_round, add_place = self.round.append, self.place.append
        add_best, add_average = self.best.append, self.average.append
        current = None          # the id of the competition of the row before
        comp = None             # ... and its number: None for one that cannot be dated

        def add(comp_id: str, event_id: str, person_id: str, round_id: str, pos: str, best: int, average: int,
                single_marker: str, average_marker: str, format_id: str = "") -> None:
            """One row of the results table: the two results as numbers, the other cells as the export has them."""
            nonlocal current, comp
            if comp_id != current:
                current = comp_id
                comp = comp_index.get(comp_id)
            if comp is None:
                return
            person = persons.get(person_id)
            if person is None:
                person = persons[person_id] = len(person_ids)
                person_ids.append(person_id)
            event = events.get(event_id)
            if event is None:
                event = events[event_id] = len(event_ids)
                event_ids.append(event_id)
            round_number = rounds.get(round_id)
            if round_number is None:
                round_number = rounds[round_id] = len(round_ids)
                round_ids.append(round_id)
            single = markers.get(single_marker)
            if single is None:
                single = markers[single_marker] = len(marker_list)
                marker_list.append(single_marker)
            mean = markers.get(average_marker)
            if mean is None:
                mean = markers[average_marker] = len(marker_list)
                marker_list.append(average_marker)
            if single or mean:
                marked[len(person_column)] = (single, mean)
            try:
                place = int(pos)
            except ValueError:          # NULL or an empty cell
                place = 0
            add_person(person)
            add_comp(comp)
            add_event(event)
            add_round(round_number)
            add_place(place if 0 < place <= LIMIT else 0)
            add_best(best)
            add_average(average)
            kind = formats.get(format_id)
            if kind is None:
                kind = formats[format_id] = len(format_ids)
                format_ids.append(format_id)
            add_format(kind)

        return add


class History:
    """What everybody with a profile did, competition by competition, ready to be written."""

    def __init__(self, rounds: Rounds, buckets: dict, event_ids: list, competitions: list, comp_ids: list,
                 round_types: dict, schema: int) -> None:
        """`buckets` holds the WCA ids of every file of profiles ({the first six characters: ids}),
        `event_ids` the events of the site in its order, `competitions` the competitions of the index in
        its order - as their numbers in the lists of the export, of which `comp_ids` is the one of the
        ids - and `round_types` what the export says about a round type: {id: (rank, name, final)}.
        """
        self.source = rounds
        self.buckets = {key: sorted(ids) for key, ids in buckets.items()}
        self.schema = schema
        self.problems = []
        self.notes = []             # what is odd about the export, but no reason not to write the files
        self.events = list(event_ids)
        self.comp_ids = comp_ids
        self.position = {comp: place for place, comp in enumerate(competitions)}
        self.rounds = [[round_id, name, final] for round_id, (_rank, name, final)
                       in sorted(round_types.items(), key=lambda item: (item[1][0], item[0]))]
        self.markers = list(rounds.markers)
        self.texts = {}             # WCA id -> text, for everybody with at least one round
        self.results = 0            # the rounds that the texts list
        self.order = array.array("i")       # the rows of those rounds, person after person, as the texts list them
        self.first = array.array("i")       # a position in person_ids -> where the rows of that person begin in `order`
        if len(self.rounds) > ROUND_ROOM or len(self.events) > EVENT_ROOM:
            self.problems.append(f"the export has {len(self.rounds)} round types and the site {len(self.events)} events; "
                                 f"the files of the competitors' rounds have room for {ROUND_ROOM} and {EVENT_ROOM}")
            return

        self.event_of = [self.events.index(event_id) if event_id in self.events else -1 for event_id in rounds.event_ids]
        known = {round_id: number for number, (round_id, _name, _final) in enumerate(self.rounds)}
        self.round_of = [known.get(round_id, -1) for round_id in rounds.round_ids]
        with_profile = {wca_id for ids in self.buckets.values() for wca_id in ids}
        self.listed = [wca_id in with_profile for wca_id in rounds.person_ids]
        self.listed_as = self._medal_rounds()
        self._pack()

    def _medal_rounds(self) -> dict:
        """Row -> the entry of self.rounds it is listed with, for the rows of dual rounds that end with the
        final whose own entry says the wrong thing about medals (see the top of this module)."""
        rounds, dual = self.source, self.source.dual
        listed_as, twins, crowded = {}, {}, 0
        for row in sorted(dual.final) if dual else ():
            number = self.round_of[rounds.round[row]]
            won_here = row not in dual.spare
            if number < 0 or bool(self.rounds[number][2]) == won_here:
                continue
            if number not in twins:
                if len(self.rounds) >= ROUND_ROOM:
                    crowded += 1
                    continue
                twins[number] = len(self.rounds)
                self.rounds.append([self.rounds[number][0], self.rounds[number][1], int(won_here)])
            listed_as[row] = twins[number]
        if crowded:
            self.notes.append(f"{crowded:,} row(s) of dual rounds are listed as the export has them: the files of the "
                              f"competitors' rounds have room for {ROUND_ROOM} kinds of rounds. The medals of their "
                              "owners may be counted for the wrong round")
        return listed_as

    def _pack(self) -> None:
        """Put the rounds in order and write everybody's text. The order stays until release(): solves() goes by it."""
        rounds, position = self.source, self.position
        listed, event_of, round_of, listed_as = self.listed, self.event_of, self.round_of, self.listed_as
        # Row -> what the rows are ordered by: person, competition (as its position in the index), event
        # and round in one number. -1 for a row that is not listed.
        keys = array.array("q", [-1]) * len(rounds)
        strange = {}            # round type that is missing from the round_types table -> rows
        row = -1
        for person, comp, event, round_number in zip(rounds.person, rounds.comp, rounds.event, rounds.round):
            row += 1
            if not listed[person]:
                continue
            site = event_of[event]
            where = position.get(comp)
            if site < 0 or where is None:
                continue
            number = round_of[round_number]
            if number < 0:
                strange[rounds.round_ids[round_number]] = strange.get(rounds.round_ids[round_number], 0) + 1
                continue
            keys[row] = ((person << SHIFT | where) << 8 | site) << 4 | number
        if strange:
            self.problems.append(f"{sum(strange.values()):,} round(s) of a round type that is missing from the round_types "
                                 f"table, e.g. {sorted(strange)[:5]}: the list of somebody's competitions cannot say "
                                 "which round it was and leaves them out")
        chosen = [row for row, key in enumerate(keys) if key >= 0]
        chosen.sort(key=keys.__getitem__)
        self.order = chosen = array.array("i", chosen)      # seven million numbers: a list of them takes ten times the room
        self.results = len(chosen)

        ids, texts, mask = rounds.person_ids, self.texts, (1 << SHIFT) - 1
        self.first = first = array.array("i", [0]) * (len(ids) + 1)
        places, bests, averages, marked = rounds.place, rounds.best, rounds.average, rounds.marked
        packed, table = PACKED, TABLE
        odd = 0                 # results below -2: there is no such thing
        doubled, last = [], -1  # rows that are the same round of somebody as the row before them
        current, parts, before = -1, [], 0
        start, total = 0, len(chosen)
        while start < total:
            pair = keys[chosen[start]] >> 12
            stop = start + 1
            while stop < total and keys[chosen[stop]] >> 12 == pair:
                stop += 1
            person, where = pair >> SHIFT, pair & mask
            if person != current:
                if current >= 0:
                    texts[ids[current]] = "".join(parts)
                current, parts, before = person, [], 0
            first[person + 1] = stop        # where the rows of this person end, as far as they are known
            parts.append(packed[where - before] if where - before < table else pack(where - before))
            parts.append(packed[stop - start] if stop - start < table else pack(stop - start))
            before = where
            for row in chosen[start:stop]:
                key = keys[row]
                if key == last:
                    doubled.append(row)
                last = key
                tags = marked.get(row)
                number = listed_as.get(row, key & 15) if listed_as else key & 15
                parts.append(packed[(key >> 4 & 255) * 32 + number * 2 + (tags is not None)])
                place = places[row]
                parts.append(packed[place] if place < table else pack(place))
                for value in (bests[row], averages[row]):
                    if value < -OFFSET:
                        odd += 1
                        value = 0
                    value += OFFSET
                    parts.append(packed[value] if value < table else pack(value))
                if tags is not None:
                    parts.append(packed[tags[0]])
                    parts.append(packed[tags[1]])
            start = stop
        if current >= 0:
            texts[ids[current]] = "".join(parts)
        for person in range(len(ids)):      # the rows come person after person: without any, somebody begins and
            if first[person + 1] < first[person]:       # ends where the one before them ends
                first[person + 1] = first[person]
        if odd:
            self.problems.append(f"{odd:,} result(s) below -2 (DNS), which stands for nothing: the list of somebody's "
                                 "competitions would show them as rounds without a result")
        if doubled:
            row = doubled[0]
            self.notes.append(f"{len(doubled):,} time(s) somebody has the same round of an event twice at a competition, "
                              f"e.g. {ids[rounds.person[row]]} at {self.comp_ids[rounds.comp[row]]} "
                              f"({rounds.event_ids[rounds.event[row]]}, round type {rounds.round_ids[rounds.round[row]]}). "
                              "The list of their competitions has both")

    def files(self):
        """(name, text) of every file; the name is what stands between "persons/" and ".json"."""
        for key in sorted(self.buckets):
            ids = self.buckets[key]
            rows = ",".join(f'"{self.texts.get(wca_id, "")}"' for wca_id in ids)
            yield key + ENDING, (f'{{"schema":{self.schema},"persons":"{key}{ENDING}","competitions":{len(self.position)},'
                                 f'"ids":{json.dumps(ids, separators=(",", ":"))},"rows":[{rows}]}}')

    def solves(self, attempts):
        """(name, bytes) of the file of solves beside every file of files(); the name is what stands
        between "persons/" and ".bin".

        `attempts` has the attempts of every row of the results table (stat_columns.Attempts), a row under
        the number it has here. To be called before release().
        """
        rounds, order, first = self.source, self.order, self.first
        person_of = {wca_id: person for person, wca_id in enumerate(rounds.person_ids)} if len(first) else {}
        slots, values, beyond = stat_columns.SLOTS, attempts.values, attempts.more
        bests, held_as = rounds.best, rounds.format
        by_matches = [format_id in dual_rounds.BY_MATCHES for format_id in rounds.format_ids]
        for key in sorted(self.buckets):
            rows, begins = array.array("i"), array.array("i", [0])
            for wca_id in self.buckets[key]:
                person = person_of.get(wca_id)
                if person is not None:
                    rows.extend(order[first[person]:first[person + 1]])
                begins.append(len(rows))
            tried, more = array.array("i"), []
            for at, row in enumerate(rows):
                five = values[row * slots:(row + 1) * slots]
                tried.extend(five)
                if row in beyond:       # a head-to-head final that took more attempts: all of them are counted
                    solved, failed = beyond[row]
                    more.append([at, solved + sum(value > 0 for value in five),
                                 failed + sum(value == -1 for value in five)])
            # An attempt is written by its distance from the best single of its round, as the text has that one.
            best = [single if single >= -OFFSET else 0 for single in map(bests.__getitem__, rows) for _slot in range(slots)]
            name = key + SOLVES
            try:
                data = stat_columns.encode(name, self.schema, [
                    ("from", "i32", "delta", begins), ("attempts", "i32", "planes", stat_columns.coded(tried, best)),
                    ("apart", "u8", "plain", bytes(by_matches[kind] for kind in map(held_as.__getitem__, rows))),
                    ("more", "json", "plain", more)])
            except OverflowError:
                raise SystemExit("An attempt is further from the best single of its round than the files of the "
                                 "solves have room for. The export may have changed.") from None
            yield name, data

    def summary(self) -> dict:
        """What meta.json says under "history" (the caller adds the size of the files, and what there is of the solves)."""
        return {"events": self.events, "rounds": self.rounds, "markers": self.markers,
                "files": len(self.buckets), "people": len(self.texts), "results": self.results}

    def samples(self, seed: int, count: int = 16, result_ids=None, more=()) -> list:
        """The rounds of some people, worked out a second time straight from the rows: for tests/check_engine.mjs.

        `count` people picked at random (two of them with a listed round of more attempts than five, where
        there are such); an entry is {"id": WCA id, "rounds": [...]} with every round as
          [competition id, event id, round type id, place, best single, average, marker of the single, of the average]
        and the rounds in ascending order of these lists. With `result_ids`, results.id of every row, a round
        has two more entries: 1 for a head-to-head final (0 for any other round), and results.id of its row,
        by which build_data.py finds its attempts. `more` has the rows with more attempts than five (`more` of
        stat_columns.Attempts), and nothing where the attempts were not read.
        """
        rounds = self.source
        if rounds is None or not self.texts:
            return []
        rng = random.Random(seed)
        pool = [person for person, wca_id in enumerate(rounds.person_ids) if wca_id in self.texts]
        # A row with more attempts than five is rare: among people drawn from everybody there would hardly ever
        # be one, and what the files count for such a row would be checked against nothing.
        owners = set()          # the people whose text lists such a row
        for row in more:
            person = rounds.person[row]
            if row in self.order[self.first[person]:self.first[person + 1]]:
                owners.add(person)
        chosen = set(rng.sample(sorted(owners), min(2, count, len(owners))))
        while len(chosen) < min(count, len(pool)):
            chosen.add(rng.choice(pool))
        mine = {person: [] for person in chosen}
        for row, person in enumerate(rounds.person):
            if person in mine:
                mine[person].append(row)
        by_matches = [format_id in dual_rounds.BY_MATCHES for format_id in rounds.format_ids]
        samples = []
        for person in sorted(chosen, key=rounds.person_ids.__getitem__):
            listed = []
            for row in mine[person]:
                if (self.event_of[rounds.event[row]] < 0 or self.round_of[rounds.round[row]] < 0
                        or rounds.comp[row] not in self.position):
                    continue
                single, mean = rounds.marked.get(row, (0, 0))
                listed.append([self.comp_ids[rounds.comp[row]], rounds.event_ids[rounds.event[row]],
                               rounds.round_ids[rounds.round[row]], rounds.place[row], rounds.best[row],
                               rounds.average[row], rounds.markers[single], rounds.markers[mean]])
                if result_ids is not None:
                    listed[-1] += [int(by_matches[rounds.format[row]]), result_ids[row]]
            samples.append({"id": rounds.person_ids[person], "rounds": sorted(listed)})
        return samples

    def release(self) -> None:
        """Let go of the rows and of their order: once the samples are drawn and the solves are made, only
        the texts are needed."""
        self.source = self.order = self.first = None
