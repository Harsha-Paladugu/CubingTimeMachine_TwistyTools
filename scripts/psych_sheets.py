"""Psych sheets as they were: what the competition files of the Cubing Time Machine are made of.

The WCA site prints a psych sheet for an upcoming competition: the people who
have registered for an event, ordered by the personal bests they hold today.
The files made here hold the same for every competition of the past, the way
it would have looked on the morning of its first day. The export has no
registration lists, so a sheet is put together from the results:

  who is on it    everybody with a result row in that event at that competition, in any round. A
                  row full of DNF or DNS counts: the person took part.
  best before     the smallest successful single and the smallest successful average the person
                  had at competitions that were OVER before this one began. A result counts from
                  the last day of its competition, so "before" means: last day < first day of this
                  one. The competition's own results never count, and neither do those of a
                  competition that was still running when this one began.
  world rank      one more than the number of people whose best of that kind, counted the same
                  way, was smaller - everybody in the export, on the sheet or not. People with
                  equal bests share a rank.
  finished        the place (results.pos) of the person's row in the last round they took part
                  in; round_types.rank says which round is the last. A B final (round type "b")
                  is a consolation round and only counts for somebody who has no other row, and
                  of several rows in one round the one with the greatest results.id counts.
  country         the country the person represented at that competition; should their rows there
                  name more than one, the first by code point.

Only the events of the site take part - those with at least one successful result. A competition
gets a file when it has a result row in one of them.

scripts/build_data.py reads the export, calls the functions in here, writes the files and keeps the
log. Nothing in here opens a file or prints a line: everything works on what it is handed.

The files
---------
    data/competitions/<competition id>.json
        { "schema": 2, "id": "WC2015", "name": ..., "city": ...,
          "country": "Brazil", "countryName": "Brazil",   where it took place: WCA country id and name
          "start": 16633, "end": 16635,                   first and last day (days since 1970-01-01)
          "countries": ["Australia", "Brazil", ...],      WCA country ids, ascending: those somebody stood for
          "persons": [["2009DOEJ01", "Jane Doe", 0], ...],
                                                          [WCA id, name, position in "countries"], ascending by WCA id
          "events": [{ "id": "333",
                       "p":  [...],     who took part: positions in "persons", ascending
                       "s":  [...],     best single before the competition, 0 = none
                       "sr": [...],     its world rank at that moment, 0 = none
                       "a":  [...],     best average before the competition, 0 = none
                       "ar": [...],     its world rank, 0 = none
                       "f":  [...] },   place finished at this competition, 0 = not known
                     ...] }             one block per event held, in the order of the site's events

    data/competitions/index.json
        { "schema": 2,
          "events": [...],              every event id of the site, in the order of meta.json
          "countries": [...],           the WCA ids of the countries some competition took place in, ascending
          "countryNames": [...],        parallel: their names. A competition can take place in several
                                        countries at once ("XE": several countries of Europe), which nobody
                                        represents and meta.json therefore does not list
          "ids": [...], "names": [...], "cities": [...],
          "country": [...],             a position in "countries"
          "start": [...], "end": [...],
          "ev": [...],                  the events that have a sheet: 2^i stands for events[i]
          "people": [...] }             the number of people in the competition's file
        The eight lists from "ids" on have one element per competition, ordered by first day, last day and id.

A competition id is the name of its file as it is. An id that cannot be one on every system gets no
file and no line in the index, and build_data.py treats it as a failed check: anything but ASCII
letters and digits, a name that Windows reserves for a device, the name of the index itself, and
two ids that differ only in the case of their letters (neither of the two is written). The results
of such a competition still count for the sheets of the ones after it.
"""

from __future__ import annotations

import array
import bisect
import collections
import json
import re

import dual_rounds

FOLDER = "competitions"         # data/competitions/
INDEX_NAME = "index"            # data/competitions/index.json: no competition can have this id
B_FINAL = "b"                   # round_types.id of the B final
# Results, ranks and places have to fit into 32 bits: js/core/psych.js keeps them in such arrays. The
# largest value there is, an old-style multi-blind result, stays below 2,000,000,000.
LIMIT = 2 ** 31 - 1
# The days a page can print: a Date reaches 100,000,000 days to either side of 1970-01-01.
MAX_DAY = 100000000
SAMPLE_POOL = 12                # the self-test draws "the largest sheets" and "the first competitions" from so many

FILE_NAME = re.compile(r"[A-Za-z0-9]+")
DEVICE_NAME = re.compile(r"con|prn|aux|nul|com[1-9]|lpt[1-9]", re.IGNORECASE)
# Why a competition gets no file, in the order in which the reasons are looked for.
REFUSALS = {
    "letters": "their id is not made of ASCII letters and digits only (the id is the name of the file)",
    "device": "their id is a name that Windows reserves for a device",
    "index": f"their id is the name of the list of competitions ({FOLDER}/{INDEX_NAME}.json)",
    "case": "their ids differ only in the case of their letters, and not every file system can hold both files",
}


def refusal(comp_id: str) -> str | None:
    """Why an id cannot be the name of a file on every system (a key of REFUSALS), None when it can."""
    if not FILE_NAME.fullmatch(comp_id):
        return "letters"
    if DEVICE_NAME.fullmatch(comp_id):
        return "device"
    if comp_id.lower() == INDEX_NAME:
        return "index"
    return None


# --------------------------------------------------------------------------
# Collecting: every row of the results table
# --------------------------------------------------------------------------

class ResultRows:
    """Who took part where: every row of the results table, successful or not, as columns of numbers.

    The rankings are made of the successful results alone. A sheet lists everybody who has a row,
    so this is the whole table: seven million rows, kept as arrays because as many small objects
    would take ten times the room. Ids are replaced by numbers in the order in which they come up
    (event_index and the three dictionaries after it say which number stands for which id).

    The rows of a competition mostly follow each other in the export. Each such run is noted with
    the competition and its first row, which takes the place of a column for the competition; the
    order of the rows makes no difference to anything that is made of them.
    """

    def __init__(self, comp_index: dict, known_persons) -> None:
        """`comp_index` gives every competition with usable dates its number, by id; `known_persons`
        holds the WCA ids of the persons table.
        """
        self.event = array.array("h")
        self.person = array.array("i")
        self.country = array.array("h")
        self.round = array.array("h")
        self.place = array.array("i")               # results.pos; 0 where it is missing or not positive
        self.result = array.array("q")              # results.id
        self.event_index = {}                       # event id -> number
        self.person_index = {}                      # WCA id -> number
        self.country_index = {}                     # country id -> number
        self.round_index = {}                       # round type id -> number
        self.run_competition = array.array("i")     # per run: the number of the competition
        self.run_from = array.array("i")            # ... and its first row
        # The rows that cannot be dated, counted and not kept: (competition id, event id) -> rows, for a
        # competition that is missing from the table or has no usable date there.
        self.undated = {}
        # For somebody the persons table lacks: (results.id, results.person_name) of their newest row.
        self.result_names = {}
        self.add = self._adder(comp_index, known_persons)

    def __len__(self) -> int:
        return len(self.event)

    def _adder(self, comp_index: dict, known_persons):
        """The function that takes one row. It is called seven million times, so everything it needs is at hand."""
        events, persons, countries, rounds = self.event_index, self.person_index, self.country_index, self.round_index
        event_column = self.event
        add_event, add_person, add_country = self.event.append, self.person.append, self.country.append
        add_round, add_place, add_result = self.round.append, self.place.append, self.result.append
        add_run, add_first = self.run_competition.append, self.run_from.append
        undated, names = self.undated, self.result_names
        current = None          # the competition of the row before
        dated = False           # ... and whether it has a number

        def add(comp_id: str, event_id: str, person_id: str, country_id: str, round_id: str, pos: str,
                result_id: str, person_name: str) -> None:
            """One row of the results table, cell by cell as the export has them."""
            nonlocal current, dated
            if comp_id != current:
                current = comp_id
                comp = comp_index.get(comp_id)
                dated = comp is not None
                if dated:
                    add_run(comp)
                    add_first(len(event_column))
            if not dated:
                undated[(comp_id, event_id)] = undated.get((comp_id, event_id), 0) + 1
                return
            result = int(result_id)
            person = persons.get(person_id)
            if person is None:
                person = persons[person_id] = len(persons)
                if person_id not in known_persons:
                    names[person_id] = (result, person_name)
            elif names and person_id in names and result > names[person_id][0]:
                names[person_id] = (result, person_name)
            add_event(events.setdefault(event_id, len(events)))
            add_person(person)
            add_country(countries.setdefault(country_id, len(countries)))
            add_round(rounds.setdefault(round_id, len(rounds)))
            try:
                place = int(pos)
            except ValueError:          # NULL or an empty cell
                place = 0
            add_place(place if 0 < place <= LIMIT else 0)
            add_result(result)

        return add


# --------------------------------------------------------------------------
# The sheets
# --------------------------------------------------------------------------

class Sheets:
    """Who was on the sheet of which event at which competition, and what stands next to each of them.

    Made of the rows in three steps: the constructor finds the people of every sheet with the
    place they finished in, rank_event() adds - event by event - what they had before the
    competition began, and file() and index() give the content of the files.

    The competitions are in the order of the index: by first day, last day and id. Number k has
      competition[k]                                its number in the lists of the export
      people person_from[k] .. person_from[k + 1]   ascending by WCA id: person[i] is a position in person_ids,
                                                    country[i] one in country_ids (whom they stood for there)
      blocks block_from[k] .. block_from[k + 1]     one per event held, in the order of the site's events:
                                                    block_event[b] is a position in `events`,
                                                    entry_from[b] .. entry_from[b + 1] are its entries
    An entry is one person on one sheet, the entries of a block ascending by WCA id:
      who[e]        the person: a position among the people of the competition
      rival[e]      the same person's number in the columns that rank_event() is given; -1 for
                    somebody who never had a successful result
      place[e]      the place finished, 0 when it is not known
      single[e], single_rank[e], average[e], average_rank[e]
                    the bests before the competition and their world ranks; 0 until rank_event()
                    has found one
    """

    def __init__(self, rows: ResultRows, events: list, comp_ids: list, comp_start: list, comp_end: list,
                 round_rank: dict, rival_index: dict) -> None:
        """`events` are the event ids of the site in its order, the three lists after it the ids and
        the first and last days of the competitions (by their numbers), `round_rank` is
        round_types.rank by id, and `rival_index` gives the number a WCA id has in the columns of
        rank_event().
        """
        self.events = list(events)
        self.comp_ids = comp_ids
        self.comp_start = comp_start
        self.comp_end = comp_end
        self.person_ids = sorted(rows.person_index)         # by code point, as the files order their people
        self.country_ids = list(rows.country_index)
        self.rivals = len(rival_index)
        self.result_names = {person_id: name for person_id, (_result, name) in rows.result_names.items()}

        self.competition = []
        self.person_from = array.array("i")
        self.person = array.array("i")
        self.country = array.array("h")
        self.block_from = array.array("i")
        self.block_event = array.array("h")
        self.block_start = array.array("i")                 # block -> the first day of its competition
        self.blocks_of = [[] for _ in self.events]          # event position -> its blocks, for rank_event()
        self.entry_from = array.array("i")
        self.who = array.array("i")
        self.rival = array.array("i")
        self.place = array.array("i")

        site = {event_id: position for position, event_id in enumerate(self.events)}
        event_position = [site.get(event_id, -1) for event_id in rows.event_index]
        # Rows in an event that is none of the site's: {event id: rows}. Nobody ever had a successful
        # result in such an event, so there is nothing a sheet could say.
        per_event = collections.Counter(rows.event)
        self.other_events = {event_id: per_event[number] for event_id, number in rows.event_index.items()
                             if event_position[number] < 0}
        # Rows that would be on a sheet if their competition could be dated: {competition id: rows}.
        self.undated = {}
        for (comp_id, event_id), number in rows.undated.items():
            if event_id in site:
                self.undated[comp_id] = self.undated.get(comp_id, 0) + number
        alphabetical = [0] * len(self.person_ids)           # number of a person in the rows -> position in person_ids
        for position, person_id in enumerate(self.person_ids):
            alphabetical[rows.person_index[person_id]] = position
        rival = [rival_index.get(person_id, -1) for person_id in self.person_ids]
        # Which of two rows of one person is from the later round: a B final comes before every
        # other round, the others follow round_types.rank. A round type that the table lacks counts
        # as the first of all. That is a guess - for somebody who has several rows in the event and
        # one of such a type; where there is one row, there is nothing to choose.
        round_ids = list(rows.round_index)
        weights = [(round_id != B_FINAL, round_rank.get(round_id, 0)) for round_id in round_ids]
        ordered = sorted(set(weights))
        weight = [ordered.index(pair) for pair in weights]
        unknown = {number for number, round_id in enumerate(round_ids) if round_id not in round_rank}
        self.guessed_places = 0         # entries whose last round was picked with such a guess
        self.unknown_rounds = set()     # ... and the round type ids that the round_types table lacks for them

        r_event, r_person, r_country = rows.event, rows.person, rows.country
        r_round, r_place, r_result = rows.round, rows.place, rows.result
        runs = {}           # competition -> [(first row, end), ...]
        ends = rows.run_from[1:]
        ends.append(len(rows))
        for comp, first, end in zip(rows.run_competition, rows.run_from, ends):
            runs.setdefault(comp, []).append((first, end))

        # A competition gets a file when it has a row in an event of the site - and an id that can be
        # the name of a file.
        candidates = [comp for comp, spans in runs.items()
                      if any(event_position[number] >= 0 for first, end in spans for number in r_event[first:end])]
        spellings = collections.Counter(comp_ids[comp].lower() for comp in candidates)
        self.refused = {}   # reason (a key of REFUSALS) -> the ids that get no file for it, ascending
        accepted = []
        for comp in candidates:
            reason = refusal(comp_ids[comp]) or ("case" if spellings[comp_ids[comp].lower()] > 1 else None)
            if reason is None:
                accepted.append(comp)
            else:
                self.refused.setdefault(reason, []).append(comp_ids[comp])
        for ids in self.refused.values():
            ids.sort()
        accepted.sort(key=lambda comp: (comp_start[comp], comp_end[comp], comp_ids[comp]))

        width = len(self.person_ids)
        country_ids = self.country_ids
        mixed = {}          # (competition, person) -> the countries of that person's rows there, where they differ
        for comp in accepted:
            chosen = {}         # event position * width + person -> the row that says where the person finished
            stands_for = {}     # person -> country
            guessed = set()     # the keys of `chosen` whose row was picked without knowing the rank of a round type
            for first, end in runs[comp]:
                for row in range(first, end):
                    position = event_position[r_event[row]]
                    if position < 0:
                        continue
                    person = alphabetical[r_person[row]]
                    key = position * width + person
                    other = chosen.get(key)
                    if other is None:
                        chosen[key] = row
                    else:
                        mine, theirs = weight[r_round[row]], weight[r_round[other]]
                        if mine > theirs or (mine == theirs and r_result[row] > r_result[other]):
                            chosen[key] = row
                        if unknown:
                            for number in (r_round[row], r_round[other]):
                                if number in unknown:
                                    guessed.add(key)
                                    self.unknown_rounds.add(round_ids[number])
                    country = r_country[row]
                    known = stands_for.get(person)
                    if known is None:
                        stands_for[person] = country
                    elif known != country:
                        mixed.setdefault((comp, person), {known}).add(country)
                        if country_ids[country] < country_ids[known]:
                            stands_for[person] = country
            self.guessed_places += len(guessed)
            people = sorted(stands_for)
            local = {person: number for number, person in enumerate(people)}
            self.competition.append(comp)
            self.person_from.append(len(self.person))
            self.person.extend(people)
            self.country.extend([stands_for[person] for person in people])
            self.block_from.append(len(self.block_event))
            held = -1
            for key in sorted(chosen):          # event after event, and within an event by WCA id
                position, person = divmod(key, width)
                if position != held:
                    held = position
                    self.blocks_of[position].append(len(self.block_event))
                    self.block_event.append(position)
                    self.block_start.append(comp_start[comp])
                    self.entry_from.append(len(self.who))
                self.who.append(local[person])
                self.rival.append(rival[person])
                self.place.append(r_place[chosen[key]])
        self.person_from.append(len(self.person))
        self.block_from.append(len(self.block_event))
        self.entry_from.append(len(self.who))
        # [(competition id, WCA id, [country ids])] for everybody whose rows at one competition name more than one country
        self.mixed = sorted((comp_ids[comp], self.person_ids[person], sorted(country_ids[country] for country in found))
                            for (comp, person), found in mixed.items())

        entries = len(self.who)
        self.single = array.array("q", bytes(8 * entries))
        self.single_rank = array.array("i", bytes(4 * entries))
        self.average = array.array("q", bytes(8 * entries))
        self.average_rank = array.array("i", bytes(4 * entries))

    # -- sizes -------------------------------------------------------------
    @property
    def count(self) -> int:
        """The number of competitions that get a file."""
        return len(self.competition)

    @property
    def entries(self) -> int:
        """People on sheets: somebody who took part in three events of a competition counts three times."""
        return len(self.who)

    @property
    def people(self) -> int:
        """People in files: somebody who took part in three competitions counts three times."""
        return len(self.person)

    @property
    def blocks(self) -> int:
        """The number of sheets: one per competition and event held there."""
        return len(self.block_event)

    def ids(self) -> list:
        """The ids of the competitions that get a file, in the order of the index."""
        return [self.comp_ids[comp] for comp in self.competition]

    def people_ids(self) -> set:
        """The WCA ids of everybody who is in a file."""
        return {self.person_ids[person] for person in set(self.person)}

    def people_countries(self) -> dict:
        """country id -> how many people of the files stood for it (somebody counts once per competition)."""
        counts = collections.Counter(self.country)
        return {self.country_ids[country]: number for country, number in counts.items()}

    # -- what everybody had before the competition began ---------------------
    def rank_event(self, position: int, person, last_day, best, average) -> None:
        """Fill in the bests and their world ranks on every sheet of one event.

        `position` says which event (a position in `events`); the four columns hold its successful
        results: whose a result is (the numbers that `rival_index` of the constructor gives), the
        last day of its competition, and its single and average, <= 0 where there is none.

        One walk through time per kind of result. The results are gone through in the order of
        their days, the sheets in the order of the first days of their competitions; before a
        sheet is filled in, every result of an earlier day - of a competition that was over by
        then - has been taken up. Everybody's best so far is kept as a position among the distinct
        values of the event, and a tree of counters over those positions (a Fenwick tree) says how
        many people hold a smaller one: the rank, minus one. Taking up an improvement and asking
        for a rank both touch a dozen counters instead of all of them.
        """
        entry_from, rival = self.entry_from, self.rival
        # (first day of the competition, first entry, end) of every sheet of this event
        sheets = sorted((self.block_start[block], entry_from[block], entry_from[block + 1])
                        for block in self.blocks_of[position])
        if not sheets:
            return
        order = sorted(range(len(last_day)), key=last_day.__getitem__)
        days = [last_day[row] for row in order]
        people = max(self.rivals, max(person, default=-1) + 1)

        for values, out_value, out_rank in ((best, self.single, self.single_rank),
                                            (average, self.average, self.average_rank)):
            distinct = sorted(value for value in set(values) if value > 0)
            if not distinct:
                continue
            slot = {value: number for number, value in enumerate(distinct, 1)}
            size = len(distinct)
            tree = [0] * (size + 1)         # tree[i] counts the people whose best lies in the slots i - (i & -i) + 1 .. i
            holds = [0] * (people + 1)      # person -> slot of the best so far, 0 for none; the last one is for rival -1
            done = 0
            for start, first, end in sheets:
                upto = bisect.bisect_left(days, start, done)        # the results of the days before `start`
                for row in order[done:upto]:
                    value = values[row]
                    if value <= 0:
                        continue
                    new = slot[value]
                    owner = person[row]
                    old = holds[owner]
                    if old:
                        if old <= new:
                            continue        # no improvement
                        i = old
                        while i <= size:
                            tree[i] -= 1
                            i += i & -i
                    holds[owner] = new
                    i = new
                    while i <= size:
                        tree[i] += 1
                        i += i & -i
                done = upto
                for entry in range(first, end):
                    at = holds[rival[entry]]
                    if at:
                        out_value[entry] = distinct[at - 1]
                        smaller = 0
                        i = at - 1
                        while i > 0:
                            smaller += tree[i]
                            i &= i - 1
                        out_rank[entry] = smaller + 1

    # -- the content of the files ----------------------------------------------
    def expected(self, names: list, cities: list, countries: list) -> list:
        """What the competitions table says about every competition that gets a file, in the order
        of the index: (id, name, city, country id, first day, last day). The arguments are those of file().
        """
        return [(self.comp_ids[comp], names[comp], cities[comp], countries[comp], self.comp_start[comp],
                 self.comp_end[comp]) for comp in self.competition]

    def file(self, k: int, schema: int, names: list, cities: list, countries: list, country_names: dict,
             name_of) -> dict:
        """The content of the file of competition k.

        `names`, `cities` and `countries` are lists like comp_ids: what the competitions table says
        about every competition; `country_names` maps a country id to its name and name_of(WCA id)
        gives the name of a person. A country without a name there has its id in that place.
        """
        comp = self.competition[k]
        first, end = self.person_from[k], self.person_from[k + 1]
        stood_for = sorted({self.country_ids[country] for country in self.country[first:end]})
        where = {country_id: number for number, country_id in enumerate(stood_for)}
        persons = [[self.person_ids[person], name_of(self.person_ids[person]), where[self.country_ids[country]]]
                   for person, country in zip(self.person[first:end], self.country[first:end])]
        blocks = []
        for block in range(self.block_from[k], self.block_from[k + 1]):
            start, stop = self.entry_from[block], self.entry_from[block + 1]
            blocks.append({"id": self.events[self.block_event[block]],
                           "p": self.who[start:stop].tolist(),
                           "s": self.single[start:stop].tolist(),
                           "sr": self.single_rank[start:stop].tolist(),
                           "a": self.average[start:stop].tolist(),
                           "ar": self.average_rank[start:stop].tolist(),
                           "f": self.place[start:stop].tolist()})
        # build_data.py recognises a file of its own by the first two keys, in this order.
        return {"schema": schema, "id": self.comp_ids[comp], "name": names[comp], "city": cities[comp],
                "country": countries[comp], "countryName": country_names.get(countries[comp]) or countries[comp],
                "start": self.comp_start[comp], "end": self.comp_end[comp],
                "countries": stood_for, "persons": persons, "events": blocks}

    def index(self, schema: int, names: list, cities: list, countries: list, country_names: dict) -> dict:
        """The content of index.json; the arguments are those of file()."""
        hosts = sorted({countries[comp] for comp in self.competition})
        where = {country_id: number for number, country_id in enumerate(hosts)}
        held = []
        for k in range(len(self.competition)):
            held.append(sum(1 << self.block_event[block] for block in range(self.block_from[k], self.block_from[k + 1])))
        # build_data.py recognises the file as its own by the first two keys, in this order.
        return {"schema": schema, "events": self.events,
                "countries": hosts,
                "countryNames": [country_names.get(country_id) or country_id for country_id in hosts],
                "ids": self.ids(),
                "names": [names[comp] for comp in self.competition],
                "cities": [cities[comp] for comp in self.competition],
                "country": [where[countries[comp]] for comp in self.competition],
                "start": [self.comp_start[comp] for comp in self.competition],
                "end": [self.comp_end[comp] for comp in self.competition],
                "ev": held,
                "people": [self.person_from[k + 1] - self.person_from[k] for k in range(len(self.competition))]}

    # -- what is wrong with the export, as far as the sheets can tell -------------
    def problems(self, countries: list, country_names: dict, persons_table, unusable_dates) -> list[str]:
        """Everything about the export that leaves a hole in the competition files or would be filled with a guess.

        build_data.py treats every entry as a failed check. `countries` and `country_names` are
        those of file(); `persons_table` holds the WCA ids that the persons table has and
        `unusable_dates` the ids of the competitions whose row in the competitions table has no
        usable date. Some of these holes show in the rankings as well and are reported for them
        too; here it is about what the competition files lose.
        """
        problems = []
        for reason, lost in (
                ("is missing from the competitions table",
                 sorted(comp_id for comp_id in self.undated if comp_id not in unusable_dates)),
                ("has no usable date", sorted(comp_id for comp_id in self.undated if comp_id in unusable_dates))):
            if lost:
                problems.append(
                    f"{sum(self.undated[comp_id] for comp_id in lost):,} result row(s) of {len(lost)} competition(s) "
                    f"are on no psych sheet because the competition {reason}, e.g. {lost[:5]}")
        for reason, text in REFUSALS.items():
            ids = self.refused.get(reason)
            if ids:
                problems.append(f"{len(ids)} competition(s) with results get no file because {text}, e.g. {ids[:5]}")
        if self.guessed_places:
            problems.append(
                f"{self.guessed_places:,} time(s) somebody has several rows in one event of a competition and one of "
                f"a round type that is missing from the round_types table, e.g. {sorted(self.unknown_rounds)[:5]}: the "
                "place they finished in is that of their last round, and the rank of the round type says which one "
                "that is")
        missing = sorted(self.people_ids() - set(persons_table))
        if missing:
            problems.append(
                f"the persons table lacks {len(missing):,} of the {len(set(self.person)):,} people in the competition "
                f"files, e.g. {missing[:5]}: they would be shown under the name of one of their results")
        nameless = sorted({countries[comp] for comp in self.competition if not country_names.get(countries[comp])})
        if nameless:
            here = sum(1 for comp in self.competition if not country_names.get(countries[comp]))
            problems.append(
                f"{here:,} competition(s) took place in {len(nameless)} country id(s) that the countries table has no "
                f"name for, e.g. {nameless[:5]}: the id would stand in for the name")
        stood_for = self.people_countries()
        strange = sorted(country_id for country_id in stood_for if country_id not in country_names)
        if strange:
            problems.append(
                f"{sum(stood_for[country_id] for country_id in strange):,} time(s) somebody in a competition file stands "
                f"for one of {len(strange)} country id(s) that are missing from the countries table, e.g. {strange[:5]}: "
                "a psych sheet could not tell which country that is")
        return problems

    # -- which sheets the self-test recomputes ----------------------------------
    def samples(self, rng, count: int, retired, without_average, dual=()) -> list:
        """`count` sheets (fewer if there are not as many) as (competition id, event id), no sheet twice.

        A mistake hides where a sheet is unusual, so the draws take turns between nine kinds of them:
        one of the largest sheets, one of the first competitions of all, a competition of several
        days, one that began while another one with the same event was still running (whose results
        must not count yet), a retired event, an event without averages, one of the newest
        competitions, a sheet of one or two people, and any sheet at all. `retired` and
        `without_average` hold event ids; `rng` is a random.Random. Where there are sheets of events
        with dual rounds - `dual` holds them as (competition id, event id) - they are a tenth kind.
        """
        sheets = []         # (competition number, block)
        for k in range(len(self.competition)):
            sheets.extend((k, block) for block in range(self.block_from[k], self.block_from[k + 1]))
        if not sheets:
            return []
        size = [self.entry_from[block + 1] - self.entry_from[block] for block in range(len(self.block_event))]
        start = [self.comp_start[comp] for comp in self.competition]
        end = [self.comp_end[comp] for comp in self.competition]
        # A sheet "overlaps" when a competition that began on an earlier day and holds the same
        # event had not ended by the day before this one began.
        overlapping = []
        # event position -> [the last day of the competitions that began on earlier days (None for none),
        #                    the first day of the competitions seen last, the last day of those]
        running = {}
        for k, block in sheets:
            state = running.setdefault(self.block_event[block], [None, start[k], end[k]])
            if state[1] != start[k]:
                state[0] = state[2] if state[0] is None else max(state[0], state[2])
                state[1], state[2] = start[k], end[k]
            else:
                state[2] = max(state[2], end[k])
            if state[0] is not None and state[0] >= start[k]:
                overlapping.append((k, block))
        last = len(self.competition) - 1
        pools = [
            sorted(sheets, key=lambda sheet: (-size[sheet[1]], sheet[1]))[:SAMPLE_POOL],
            [sheet for sheet in sheets if sheet[0] < SAMPLE_POOL],
            [sheet for sheet in sheets if end[sheet[0]] > start[sheet[0]]],
            overlapping,
            [sheet for sheet in sheets if self.events[self.block_event[sheet[1]]] in retired],
            [sheet for sheet in sheets if self.events[self.block_event[sheet[1]]] in without_average],
            [sheet for sheet in sheets if sheet[0] > last - SAMPLE_POOL],
            [sheet for sheet in sheets if size[sheet[1]] <= 2],
            sheets,
        ]
        if dual:
            together = [(k, block) for k, block in sheets
                        if (self.comp_ids[self.competition[k]], self.events[self.block_event[block]]) in dual]
            if together:
                pools.append(together)
        picked = []
        taken = set()
        waiting = iter(sheets)      # for a draw that keeps hitting sheets it has already: the next one in order
        turn = 0
        while len(picked) < min(count, len(sheets)):
            pool = pools[turn % len(pools)] or sheets
            turn += 1
            for _ in range(20):
                sheet = rng.choice(pool)
                if sheet not in taken:
                    break
            else:
                sheet = next(sheet for sheet in waiting if sheet not in taken)
            taken.add(sheet)
            picked.append(sheet)
        return [(self.comp_ids[self.competition[k]], self.events[self.block_event[block]]) for k, block in picked]


# --------------------------------------------------------------------------
# Reading the files back, the way the page does (js/core/psych.js has the same checks)
# --------------------------------------------------------------------------

class Competition:
    """A competition file, checked (see prepare_competition)."""

    __slots__ = ("id", "name", "city", "country", "country_name", "start", "end", "countries", "persons", "events",
                 "sheets", "entries")


class Index:
    """The index of the competition files, checked (see prepare_index)."""

    __slots__ = ("events", "countries", "country_names", "competitions")


def are_counts(column: list) -> bool:
    """Whether a column of a file holds results, ranks or places: whole numbers from 0 on that fit into 32 bits."""
    return not column or (set(map(type, column)) == {int} and min(column) >= 0 and max(column) <= LIMIT)


def is_day(value) -> bool:
    return type(value) is int and -MAX_DAY <= value <= MAX_DAY


def shown(value) -> str:
    """A value of a file as it may appear in a message: short."""
    text = repr(value)
    return text if len(text) <= 80 else text[:77] + "..."


def read_countries(countries) -> list:
    """The country ids of a file: texts in ascending order, none of them twice."""
    if not isinstance(countries, list) or any(not isinstance(country_id, str) for country_id in countries):
        raise ValueError('"countries" is not a list of country ids')
    if any(here >= after for here, after in zip(countries, countries[1:])):
        raise ValueError('"countries" is not in ascending order, or lists a country twice')
    return countries


def contradiction(values: list, ranks: list) -> tuple | None:
    """Two entries of one sheet whose world ranks cannot both be right, as ((value, rank), (value, rank)); None if all fit.

    A rank is one more than the number of people with a smaller best: equal bests have equal
    ranks, and a larger best ranks behind everybody who holds a smaller one - on this sheet alone
    that is at least as many people as stand before it here.
    """
    pairs = sorted(pair for pair in zip(values, ranks) if pair[0])
    first = 0           # where the entries begin that share the value of the one before
    for k in range(1, len(pairs)):
        above, here = pairs[k - 1], pairs[k]
        if here[0] == above[0]:
            if here[1] != above[1]:
                return above, here
        else:
            if here[1] < above[1] + (k - first):
                return above, here
            first = k
    return None


def prepare_competition(raw, schema: int) -> Competition:
    """Make sure a parsed competition file is what the top of this module describes.

    Raises ValueError with the reason when anything about it is unexpected. The result has
      id, name, city, country, country_name, start, end   as in the file
      countries    the country ids of its people
      persons      [(WCA id, name, country id), ...] ascending by WCA id
      events       the ids of the events held, in the order of the file
      sheets       {event id: (p, s, sr, a, ar, f)}, the six lists of the block
      entries      the number of people on all sheets together
    """
    if not isinstance(raw, dict):
        raise ValueError("it is not a JSON object")
    if type(raw.get("schema")) is not int or raw["schema"] != schema:
        raise ValueError(f'it has schema {shown(raw.get("schema"))}, not {schema}')
    comp_id = raw.get("id")
    if not isinstance(comp_id, str) or refusal(comp_id) is not None:
        raise ValueError(f"it has no usable competition id ({shown(comp_id)})")
    for key in ("name", "city", "country"):
        if not isinstance(raw.get(key), str):
            raise ValueError(f'"{key}" is missing')
    if not isinstance(raw.get("countryName"), str) or not raw["countryName"]:
        raise ValueError("the name of the country is missing")
    start, end = raw.get("start"), raw.get("end")
    # The day before the first one has to be a day as well: it is the day the sheets look back from.
    if not is_day(start) or start == -MAX_DAY or not is_day(end):
        raise ValueError(f"its first and last day are {shown(start)} and {shown(end)}")
    if end < start:
        raise ValueError("it ends before it begins")
    countries = read_countries(raw.get("countries"))

    listed = raw.get("persons")
    if not isinstance(listed, list) or not listed:
        raise ValueError("nobody took part")
    persons = []
    stood_for = set()
    before = None
    for number, entry in enumerate(listed):
        if not isinstance(entry, list) or len(entry) != 3:
            raise ValueError(f"person {number} is not an id, a name and a country")
        person_id, name, country = entry
        if not isinstance(person_id, str) or not person_id:
            raise ValueError(f"person {number} has no id")
        if before is not None and before >= person_id:
            raise ValueError(f"the persons are not in ascending order, or one is listed twice: {shown(person_id)} "
                             f"follows {shown(before)}")
        before = person_id
        if not isinstance(name, str):
            raise ValueError(f"person {shown(person_id)} has no name")
        if type(country) is not int or not 0 <= country < len(countries):
            raise ValueError(f"person {shown(person_id)} points at an unknown country")
        stood_for.add(country)
        persons.append((person_id, name, countries[country]))
    if len(stood_for) != len(countries):
        nobody = next(country_id for number, country_id in enumerate(countries) if number not in stood_for)
        raise ValueError(f"nobody stands for country {shown(nobody)}")

    blocks = raw.get("events")
    if not isinstance(blocks, list) or not blocks:
        raise ValueError("no event was held")
    events = []
    sheets = {}
    on_sheet = set()
    entries = 0
    for number, block in enumerate(blocks):
        if not isinstance(block, dict):
            raise ValueError(f"event {number} is not a block of columns")
        event_id = block.get("id")
        if not isinstance(event_id, str) or not event_id:
            raise ValueError(f"event {number} has no id")
        if event_id in sheets:
            raise ValueError(f"event {shown(event_id)} is listed twice")
        columns = tuple(block.get(key) for key in ("p", "s", "sr", "a", "ar", "f"))
        if any(not isinstance(column, list) for column in columns):
            raise ValueError(f"a column of event {shown(event_id)} is missing or not a list")
        p, s, sr, a, ar, f = columns
        if not p:
            raise ValueError(f"nobody is on the sheet of event {shown(event_id)}")
        if any(len(column) != len(p) for column in columns):
            raise ValueError(f"the columns of event {shown(event_id)} have {[len(column) for column in columns]} entries")
        if set(map(type, p)) != {int} or p[0] < 0 or p[-1] >= len(persons):
            raise ValueError(f"an entry of event {shown(event_id)} points at an unknown person")
        if any(here >= after for here, after in zip(p, p[1:])):
            raise ValueError(f"the people of event {shown(event_id)} are not in ascending order")
        for key, column in zip(("s", "sr", "a", "ar", "f"), columns[1:]):
            if not are_counts(column):
                raise ValueError(f'"{key}" of event {shown(event_id)} is not a list of whole numbers from 0 to {LIMIT}')
        for kind, a_kind, values, ranks in (("single", "a single", s, sr), ("average", "an average", a, ar)):
            if any((value == 0) != (rank == 0) for value, rank in zip(values, ranks)):
                raise ValueError(f"event {shown(event_id)} has {a_kind} without a rank or a rank without {a_kind}")
            pair = contradiction(values, ranks)
            if pair:
                raise ValueError(f"the ranks of the {kind}s of event {shown(event_id)} contradict each other: "
                                 f"{pair[0]} and {pair[1]} (value, rank)")
        events.append(event_id)
        sheets[event_id] = columns
        on_sheet.update(p)
        entries += len(p)
    if len(on_sheet) != len(persons):
        nowhere = next(persons[number][0] for number in range(len(persons)) if number not in on_sheet)
        raise ValueError(f"person {shown(nowhere)} is on no sheet")

    competition = Competition()
    competition.id, competition.name, competition.city = comp_id, raw["name"], raw["city"]
    competition.country, competition.country_name = raw["country"], raw["countryName"]
    competition.start, competition.end = start, end
    competition.countries, competition.persons, competition.events = countries, persons, events
    competition.sheets, competition.entries = sheets, entries
    return competition


def sheet_rows(competition: Competition, event_id: str, with_country: bool = False) -> list:
    """One sheet of a competition file, a row per person in ascending order of the WCA ids:
    [WCA id, single, its rank, average, its rank, place finished], with the country id at the end if asked for.
    """
    p, s, sr, a, ar, f = competition.sheets[event_id]
    persons = competition.persons
    if with_country:
        return [[persons[who][0], s[i], sr[i], a[i], ar[i], f[i], persons[who][2]] for i, who in enumerate(p)]
    return [[persons[who][0], s[i], sr[i], a[i], ar[i], f[i]] for i, who in enumerate(p)]


def prepare_index(raw, schema: int) -> Index:
    """Make sure a parsed index.json is what the top of this module describes.

    Raises ValueError with the reason when anything about it is unexpected. The result has
      events, countries, country_names   as in the file
      competitions   one tuple per competition, in the order of the file:
                     (id, name, city, country id, name of the country, first day, last day, people, [event ids])
    """
    if not isinstance(raw, dict):
        raise ValueError("it is not a JSON object")
    if type(raw.get("schema")) is not int or raw["schema"] != schema:
        raise ValueError(f'it has schema {shown(raw.get("schema"))}, not {schema}')
    per_competition = ("ids", "names", "cities", "country", "start", "end", "ev", "people")
    for key in ("events", "countries", "countryNames") + per_competition:
        if not isinstance(raw.get(key), list):
            raise ValueError(f'"{key}" is missing or not a list')
    ids = raw["ids"]
    for key in per_competition:
        if len(raw[key]) != len(ids):
            raise ValueError(f'"{key}" has {len(raw[key])} entries for {len(ids)} competitions')
    events = raw["events"]
    if any(not isinstance(event_id, str) or not event_id for event_id in events) or len(set(events)) != len(events):
        raise ValueError('"events" is not a list of event ids, or lists one twice')
    countries = read_countries(raw["countries"])
    country_names = raw["countryNames"]
    if len(country_names) != len(countries) or any(not isinstance(name, str) or not name for name in country_names):
        raise ValueError('"countryNames" does not give every country a name')

    competitions = []
    spellings = set()
    hosts = set()
    before = None
    for number, comp_id in enumerate(ids):
        if not isinstance(comp_id, str) or refusal(comp_id) is not None:
            raise ValueError(f"entry {number} has no usable competition id ({shown(comp_id)})")
        if comp_id.lower() in spellings:
            raise ValueError(f"competition {shown(comp_id)} is listed twice, or another id differs from it only in "
                             "the case of its letters")
        spellings.add(comp_id.lower())
        name, city, country = raw["names"][number], raw["cities"][number], raw["country"][number]
        if not isinstance(name, str) or not isinstance(city, str):
            raise ValueError(f"competition {shown(comp_id)} has no name or no city")
        if type(country) is not int or not 0 <= country < len(countries):
            raise ValueError(f"competition {shown(comp_id)} points at an unknown country")
        start, end = raw["start"][number], raw["end"][number]
        if not is_day(start) or start == -MAX_DAY or not is_day(end) or end < start:
            raise ValueError(f"competition {shown(comp_id)} has the first and last day {shown(start)} and {shown(end)}")
        if before is not None and (start, end, comp_id) < before:
            raise ValueError(f"the competitions are not in order: {shown(comp_id)} follows {shown(before[2])}")
        before = (start, end, comp_id)
        held = raw["ev"][number]
        if type(held) is not int or not 1 <= held < 1 << len(events):
            raise ValueError(f"competition {shown(comp_id)} has no valid list of events")
        people = raw["people"][number]
        if type(people) is not int or people < 1:
            raise ValueError(f"competition {shown(comp_id)} has an invalid number of people")
        hosts.add(country)
        competitions.append((comp_id, name, city, countries[country], country_names[country], start, end, people,
                             [event_id for bit, event_id in enumerate(events) if held >> bit & 1]))
    if len(hosts) != len(countries):
        nothing = next(country_id for number, country_id in enumerate(countries) if number not in hosts)
        raise ValueError(f"country {shown(nothing)} has no competition")

    index = Index()
    index.events, index.countries, index.country_names, index.competitions = events, countries, country_names, competitions
    return index


def check_files(schema: int, events: list, index_text: str, texts: list, expected: list, totals: tuple) -> list[str]:
    """Hold the competition files against each other and against the tables of the export, reading them from their text.

    `events` are the events of the site, `index_text` is the text of index.json, `texts` holds the
    text of every competition file in the order of the index and `expected`, parallel to it, what
    the competitions table says: (id, name, city, country id, first day, last day). `totals` are
    the numbers meta.json is going to give: (competitions, entries, people).

    Every file has to be well-formed (see prepare_competition and prepare_index), say about its
    competition what the table says, and hold only events of the site, in the site's order. The
    index has to list exactly these files, in this order, each with what its file says, and the
    files have to add up to the totals. Returns what is wrong, one text per finding.
    """
    problems = []
    lines = None
    try:
        index = prepare_index(json.loads(index_text), schema)
        if index.events != list(events):
            raise ValueError(f"it has the events {shown(index.events)}, the site has {shown(list(events))}")
        if [line[0] for line in index.competitions] != [line[0] for line in expected]:
            raise ValueError(f"it lists {len(index.competitions):,} competitions, and there are {len(expected):,} files: "
                             "not the same ones in the same order")
        lines = index.competitions
    except ValueError as error:
        problems.append(f"{FOLDER}/{INDEX_NAME}.json is not what the list of competitions should be: {error}")
    order = {event_id: position for position, event_id in enumerate(events)}
    found = [0, 0, 0]       # competitions, entries, people
    for number, text in enumerate(texts):
        try:
            competition = prepare_competition(json.loads(text), schema)
            said = (competition.id, competition.name, competition.city, competition.country, competition.start,
                    competition.end)
            if said != tuple(expected[number]):
                raise ValueError(f"it says {shown(said)}, the competitions table {shown(tuple(expected[number]))} "
                                 "(id, name, city, country, first day, last day)")
            positions = [order.get(event_id, -1) for event_id in competition.events]
            if -1 in positions or any(here >= after for here, after in zip(positions, positions[1:])):
                raise ValueError(f"its events {shown(competition.events)} are not events of the site in the site's order")
            if lines is not None:
                line = (competition.id, competition.name, competition.city, competition.country, competition.country_name,
                        competition.start, competition.end, len(competition.persons), competition.events)
                if line != lines[number]:
                    raise ValueError(f"the list of competitions says {shown(lines[number])} about it, the file itself "
                                     f"{shown(line)} (id, name, city, country, its name, first day, last day, people, events)")
        except ValueError as error:
            problems.append(f"{FOLDER}/{expected[number][0]}.json is not what a competition file should be: {error}")
            continue
        found[0] += 1
        found[1] += competition.entries
        found[2] += len(competition.persons)
    if not problems and tuple(found) != tuple(totals):
        problems.append(f"the competition files hold {tuple(found)} competitions, entries and people; meta.json "
                        f"would say {tuple(totals)}")
    return problems


# --------------------------------------------------------------------------
# The reference: sheets worked out the slow way, from the lines of the results table
# --------------------------------------------------------------------------

def places_together(rows: list, start: int, round_rank: dict) -> tuple[dict, tuple]:
    """Reference for dual rounds, which scripts/dual_rounds.py describes: two rounds with one ranking.

    `rows` are the rows of one event at one competition as (WCA id, round type id, format id, best,
    average) and `start` is the first day of the competition. Returns ({WCA id: place in the two rounds
    together}, the ids of the two round types), or ({}, ()) where the first two rounds are usual ones.
    The long way on purpose: a place is one more than the number of people with a better result.
    """
    by_round = {}
    for person_id, round_id, format_id, best, average in rows:
        by_round.setdefault(round_id, []).append((person_id, format_id, best, average))
    if start < dual_rounds.SINCE or len(by_round) < 2:
        return {}, ()
    one, two = sorted(by_round, key=lambda round_id: (round_rank.get(round_id, 0), round_id))[:2]
    first, second = by_round[one], by_round[two]
    formats = {row[1] for row in first + second}
    if len(formats) != 1 or formats & dual_rounds.BY_MATCHES:
        return {}, ()
    if any(len({row[0] for row in part}) != len(part) for part in (first, second)):
        return {}, ()                   # somebody twice in a round
    succeeded = {row[0] for row in first if row[2] > 0}
    if not (4 * len(second) > 3 * len(first) or any(row[0] not in succeeded for row in second)):
        return {}, ()                   # two usual rounds: a quarter was eliminated, and all who went on had a result
    by_average = bool(formats & dual_rounds.AVERAGES)
    worst = float("inf")
    counted = {}                        # WCA id -> the better of their results, as what it is ranked by
    for person_id, _format_id, best, average in first + second:
        single = best if best > 0 else worst
        mine = (average if average > 0 else worst, single) if by_average else (single,)
        if person_id not in counted or mine < counted[person_id]:
            counted[person_id] = mine
    results = list(counted.values())
    return {person_id: 1 + sum(other < mine for other in results) for person_id, mine in counted.items()}, (one, two)


def brute_force_sheets(lines, column: dict, wanted: list, events: list, dates: dict, round_rank: dict) -> tuple[dict, dict]:
    """Reference for the sheets: nothing but the lines of the results table and the dates of the competitions.

    `lines` are the rows of the table as text (without the header), `column` says at which position
    each column stands, `wanted` lists the sheets to work out as (competition id, event id),
    `events` are the event ids of the site, `dates` maps the id of every competition with usable
    dates to (first day, last day) and `round_rank` a round type id to its rank.

    Returns (sheets, held):
      sheets   {(competition id, event id): [[WCA id, single, its rank, average, its rank, place finished,
                                               country id], ...]} ascending by WCA id
      held     {competition id: {event id, ...}}: which events of the site every competition with
               usable dates has rows in - what the index of the files has to list
    None of the columns, numbers or orders that the files were made of is used: every row is read
    again, and for every sheet every result of its event is looked at. The place somebody finished in
    is results.pos of their last round, and in dual rounds that of the two rounds together
    (places_together).
    """
    c_id, c_pos, c_best, c_average, c_comp, c_round, c_event, c_person, c_country, c_format = (
        column[name] for name in ("id", "pos", "best", "average", "competition_id", "round_type_id", "event_id",
                                  "person_id", "person_country_id", "format_id"))
    need = max(c_id, c_pos, c_best, c_average, c_comp, c_round, c_event, c_person, c_country, c_format)
    site = set(events)
    wanted_comps = {comp_id for comp_id, _event_id in wanted}
    rows_at = {comp_id: [] for comp_id in wanted_comps}     # every row of a wanted competition in an event of the site
    results = {event_id: (array.array("i"), array.array("i"), array.array("q"), array.array("q"))
               for _comp_id, event_id in wanted}            # the successful results of a wanted event, in four columns
    number_of = {}      # WCA id -> number, for those columns
    held = {}
    for line in lines:
        f = line.rstrip("\r\n").split("\t")
        if len(f) <= need:
            continue
        event_id, comp_id = f[c_event], f[c_comp]
        when = dates.get(comp_id)
        if when is None or event_id not in site:
            continue
        found = held.get(comp_id)
        if found is None:
            found = held[comp_id] = set()
        found.add(event_id)
        best, average = int(f[c_best]), int(f[c_average])
        if comp_id in wanted_comps:
            rows_at[comp_id].append((event_id, f[c_person], f[c_round], int(f[c_id]), f[c_pos], f[c_country],
                                     f[c_format], best, average))
        columns = results.get(event_id)
        if columns is not None:
            if best > 0 or average > 0:
                columns[0].append(number_of.setdefault(f[c_person], len(number_of)))
                columns[1].append(when[1])
                columns[2].append(best)
                columns[3].append(average)

    sheets = {}
    for comp_id, event_id in wanted:
        start = dates[comp_id][0]
        singles, averages = {}, {}      # person -> best before the competition began
        for person, last_day, best, average in zip(*results[event_id]):
            if last_day < start:
                if 0 < best < singles.get(person, best + 1):
                    singles[person] = best
                if 0 < average < averages.get(person, average + 1):
                    averages[person] = average
        all_singles, all_averages = sorted(singles.values()), sorted(averages.values())
        took_part = {}      # WCA id -> [(round type id, result id, pos), ...] in this event
        stood_for = {}      # WCA id -> the country ids of all their rows at this competition
        event_rows = []     # the rows of this event as places_together() takes them
        for event, person_id, round_id, result_id, pos, country_id, format_id, best, average in rows_at[comp_id]:
            stood_for.setdefault(person_id, set()).add(country_id)
            if event == event_id:
                took_part.setdefault(person_id, []).append((round_id, result_id, pos))
                event_rows.append((person_id, round_id, format_id, best, average))
        together, dual = places_together(event_rows, start, round_rank)
        rows = []
        for person_id in sorted(took_part):
            mine = took_part[person_id]
            rounds = [row for row in mine if row[0] != B_FINAL] or mine     # a B final only counts without another round
            last = max(rounds, key=lambda row: (round_rank.get(row[0], 0), row[1]))
            try:
                place = together[person_id] if last[0] in dual else int(last[2])
            except ValueError:
                place = 0
            person = number_of.get(person_id)
            single, average = singles.get(person, 0), averages.get(person, 0)
            rows.append([person_id,
                         single, bisect.bisect_left(all_singles, single) + 1 if single else 0,
                         average, bisect.bisect_left(all_averages, average) + 1 if average else 0,
                         place if 0 < place <= LIMIT else 0, min(stood_for[person_id])])
        sheets[(comp_id, event_id)] = rows
    return sheets, held


def differences(wanted: list, truth: dict, held: dict, index: Index, competition_of, refused) -> list[str]:
    """Where the files say something else than brute_force_sheets() found.

    `wanted`, `truth` and `held` are what went into and came out of brute_force_sheets(); `index` is
    the index as prepare_index() returns it, competition_of(id) the file of a competition as
    prepare_competition() returns it, and `refused` holds the ids that have no file on purpose.
    """
    problems = []
    for comp_id, event_id in wanted:
        competition = competition_of(comp_id)
        mine = sheet_rows(competition, event_id, True) if event_id in competition.sheets else []
        want = truth[(comp_id, event_id)]
        if mine != want:
            only_want = [row for row in want if row not in mine][:3]
            only_mine = [row for row in mine if row not in want][:3]
            problems.append(f"the sheet of {event_id} at {comp_id}: brute force has {only_want}, the file gives "
                            f"{only_mine} (person, single, its rank, average, its rank, place finished, country)")
    listed = {line[0]: line[8] for line in index.competitions}
    lost = sorted(comp_id for comp_id in held if comp_id not in listed and comp_id not in refused)
    if lost:
        problems.append(f"{len(lost):,} competition(s) with results are missing from the list of competitions, "
                        f"e.g. {lost[:5]}")
    extra = sorted(comp_id for comp_id in listed if comp_id not in held)
    if extra:
        problems.append(f"the list of competitions has {len(extra):,} competition(s) without any result row, "
                        f"e.g. {extra[:5]}")
    wrong = sorted(comp_id for comp_id, held_there in listed.items()
                   if comp_id in held and set(held_there) != held[comp_id])
    if wrong:
        problems.append(f"the list of competitions names other events than the results table has rows for at "
                        f"{len(wrong):,} competition(s), e.g. {wrong[:5]}")
    return problems
