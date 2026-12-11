"""Competitor profiles: the files that person.html reads. scripts/build_data.py calls this.

Everything lies in the folder "persons", in two kinds of file:

  persons/<the first six characters of a WCA id>.json          e.g. persons/2009ZE.json
      {"schema":2,"persons":"2009ZE","rows":[[id, name, countries, competitions, bests], ...]}
      One row for everybody whose WCA id begins that way, ordered by id.
        countries      [country id] for somebody who always represented the same country, otherwise
                       [country id, day, country id, ...]: from that day on it is the next country
        competitions   the last day of every competition the person has a successful result at,
                       oldest first: the first as a day number, every other one as the number of
                       days since the one before it
        bests          {event id: [singles, averages]} with each list as day, value, day, value, ...:
                       every improvement of the personal best and the day it counts from (the last
                       day of its competition), oldest first

  persons/find-<two characters>.json                           e.g. persons/find-ze.json
      {"schema":2,"persons":"find-ze","rows":[[id, name, country id, competitions], ...]}
      Everybody whose name has a word that begins with these two characters (see name_words and
      word_key), those with the most competitions first. The country is the newest one.

  persons/ids.json
      {"schema":2,"persons":"ids","ids":"1982BORS011982BRIN01..."}
      The WCA ids of everybody with a profile, in order, one after the other without anything
      between them: the number of a person is the position of their id in it, from 0.

  <event>/owners.<kind>.json                                   e.g. 333/owners.single.json
      {"schema":2,"event":"333","kind":"single","owners":[number, ...]}
      Whose every segment of the everyone file of that event and kind is, in the order of that
      file, as the number of the person (-1 for somebody without a profile). The everyone files
      name nobody; with these the sum of ranks can tell people apart across the events.

Days are days since 1970-01-01, values are raw WCA values, as everywhere in the data.
js/core/person.js reads the files and has the same rules for the words of a name.
"""
from __future__ import annotations

import array
import json
import random
import re
import unicodedata

FOLDER = "persons"
FIND = "find-"
BUCKET_LENGTH = 6
ID_SHAPE = re.compile(r"[0-9]{4}[A-Z]{4}[0-9]{2}", re.ASCII)
SHIFT = 20          # a person and a competition in one number: room for a million competitions
WORD = re.compile(r"[a-z0-9]+", re.ASCII)
# The letters that fold() of js/core/text.js spells out, in the same way.
SPECIAL_LETTERS = {"ł": "l", "đ": "d", "ð": "d", "ø": "o", "æ": "ae", "œ": "oe",
                   "ß": "ss", "ı": "i", "þ": "th", "ħ": "h", "ə": "a", "ʻ": "",
                   "ʼ": ""}


def fold(text: str) -> str:
    """Text as somebody types it without accents on the keyboard: fold() of js/core/text.js."""
    return "".join(SPECIAL_LETTERS.get(letter, letter) for letter in unicodedata.normalize("NFD", text.lower())
                   if not "̀" <= letter <= "ͯ")


def name_words(name: str) -> list:
    """The words a name is found by: those of its Latin spelling, which stands in front of the bracket."""
    return WORD.findall(fold(name.split("(", 1)[0])) or WORD.findall(fold(name))


def word_key(word: str) -> str:
    """The two characters of the list a word is looked up in."""
    return (word + "_")[:2]


def dump(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


class Profiles:
    """The profile of everybody with a successful result in one of `event_ids`, ready to be written."""

    def __init__(self, export, event_ids: list, schema: int) -> None:
        self.export = export
        self.event_ids = list(event_ids)
        self.schema = schema
        self.problems = []
        people = len(export.person_ids)
        country = array.array("h", [-1]) * people       # the country of a result of that person
        moved = set()                                    # who has results for several countries
        pairs = set()                                    # person << SHIFT | competition
        parts = [None] * people                          # person -> the texts of their events
        for event_id in self.event_ids:
            ev = export.rows[event_id]
            for person, land, where in zip(ev.person, ev.ctry, ev.comp):
                pairs.add(person << SHIFT | where)
                if country[person] != land:
                    if country[person] < 0:
                        country[person] = land
                    else:
                        moved.add(person)
            self._bests(event_id, ev, parts)

        ends, mask = export.comp_end, (1 << SHIFT) - 1
        days = [None] * people
        for pair in pairs:
            person = pair >> SHIFT
            if days[person] is None:
                days[person] = [ends[pair & mask]]
            else:
                days[person].append(ends[pair & mask])
        del pairs
        trail = {person: set() for person in moved}      # person -> {(day, country)} of every result
        if trail:
            for event_id in self.event_ids:
                ev = export.rows[event_id]
                for person, day, land in zip(ev.person, ev.eday, ev.ctry):
                    if person in trail:
                        trail[person].add((day, land))

        ids, names, lands_of = export.person_ids, export.current_name, export.country_ids
        self.buckets, self.finders = {}, {}
        self.included = []                               # who has a profile, as numbers of people
        for person in range(people):
            if parts[person] is None:
                continue
            wca_id = ids[person]
            if not ID_SHAPE.fullmatch(wca_id):
                self.problems.append(f"the WCA id {wca_id!r} is not made of four digits, four letters and two "
                                     "digits: no profile was made for it")
                continue
            name = names.get(wca_id) or wca_id
            if person in trail:
                steps = sorted(trail[person])
                lands = [lands_of[steps[0][1]]]
                for day, land in steps[1:]:
                    if lands_of[land] != lands[-1]:
                        lands += (day, lands_of[land])
            else:
                lands = [lands_of[country[person]]]
            took = sorted(days[person])
            gaps = [took[0]] + [took[i] - took[i - 1] for i in range(1, len(took))]
            text = f'[{dump(wca_id)},{dump(name)},{dump(lands)},{dump(gaps)},{{{",".join(parts[person])}}}]'
            self.buckets.setdefault(wca_id[:BUCKET_LENGTH], []).append((wca_id, text))
            for key in {word_key(word) for word in name_words(name)}:
                self.finders.setdefault(key, []).append((-len(took), name, wca_id, lands[-1]))
            self.included.append(person)
        self.count = len(self.included)
        self.moved = sorted(moved & set(self.included))

    def _bests(self, event_id: str, ev, parts: list) -> None:
        """Add everybody's improvements in one event to `parts`."""
        person, eday, best, avg = ev.person, ev.eday, ev.best, ev.avg
        # What a plain pass over the rows says everybody's best is: the lists made below end with it.
        least = [array.array("q", bytes(8 * len(parts))) for _kind in range(2)]
        for values, lowest in zip((best, avg), least):
            for who, value in zip(person, values):
                if value > 0 and not 0 < lowest[who] <= value:
                    lowest[who] = value

        def close(who: int, singles: list, averages: list) -> None:
            for kind, values in enumerate((singles, averages)):
                if (values[-1] if values else 0) != least[kind][who]:
                    self.problems.append(f"{self.export.person_ids[who]} {event_id}: the improvements end with "
                                         f"{values[-1] if values else 0}, the best result is {least[kind][who]}")
            text = f'"{event_id}":[[{",".join(map(str, singles))}],[{",".join(map(str, averages))}]]'
            if parts[who] is None:
                parts[who] = [text]
            else:
                parts[who].append(text)

        current, singles, averages = -1, [], []
        # By person and day. What is set at one competition counts from the same day: its best stays.
        for row in sorted(range(len(person)), key=lambda row: person[row] << SHIFT | eday[row]):
            who = person[row]
            if who != current:
                if current >= 0:
                    close(current, singles, averages)
                current, singles, averages = who, [], []
            day = eday[row]
            value = best[row]
            if value > 0 and (not singles or value < singles[-1]):
                if singles and singles[-2] == day:
                    singles[-1] = value
                else:
                    singles += (day, value)
            value = avg[row]
            if value > 0 and (not averages or value < averages[-1]):
                if averages and averages[-2] == day:
                    averages[-1] = value
                else:
                    averages += (day, value)
        if current >= 0:
            close(current, singles, averages)

    def files(self):
        """(name, text) of every file; the name is what stands between "persons/" and ".json"."""
        for key in sorted(self.buckets):
            rows = ",".join(text for _wca_id, text in sorted(self.buckets[key]))
            yield key, f'{{"schema":{self.schema},"persons":"{key}","rows":[{rows}]}}'
        for key in sorted(self.finders):
            rows = ",".join(dump([wca_id, name, land, -negative])
                            for negative, name, wca_id, land in sorted(self.finders[key]))
            yield FIND + key, f'{{"schema":{self.schema},"persons":"{FIND}{key}","rows":[{rows}]}}'

    def owners_files(self, everyone: dict):
        """(path, text) of persons/ids.json and of the owners file of every everyone file ({(event, kind): Everyone})."""
        ids = sorted(self.export.person_ids[person] for person in self.included)
        number = {self.export.person_index[wca_id]: position for position, wca_id in enumerate(ids)}
        yield f"{FOLDER}/ids.json", f'{{"schema":{self.schema},"persons":"ids","ids":"{"".join(ids)}"}}'
        for (event_id, kind), item in sorted(everyone.items()):
            owners = ",".join(str(number.get(person, -1)) for person in item.owners)
            yield (f"{event_id}/owners.{kind}.json",
                   f'{{"schema":{self.schema},"event":"{event_id}","kind":"{kind}","owners":[{owners}]}}')

    def summary(self) -> dict:
        """What meta.json says about these files (their size is added by the caller)."""
        return {"count": self.count, "files": len(self.buckets), "lists": len(self.finders)}

    def samples(self, seed: int, last_day: int, count: int = 24) -> list:
        """Profiles worked out a second time, straight from the rows of the results: for tests/check_engine.mjs.

        `count` people picked at random (two of them with results for several countries, where there
        are such), each on the last day of the data, on a day in the middle of their career and on the
        day before their first competition. An entry is
          {"id", "day", "country", "competitions", "bests": {event id: [single, its day, average, its day]}}
        with 0, 0 where there is no result yet; "country" is null where the rows do not settle it (two
        countries on the same day).
        """
        export = self.export
        rng = random.Random(seed)
        known = self.included
        if not known:
            return []
        chosen = set(rng.sample(self.moved, min(2, len(self.moved))))
        while len(chosen) < min(count, len(known)):
            chosen.add(rng.choice(known))
        mine = {person: [] for person in chosen}
        for event_id in self.event_ids:
            ev = export.rows[event_id]
            for row, person in enumerate(ev.person):
                if person in mine:
                    mine[person].append((ev.eday[row], event_id, ev.best[row], ev.avg[row], ev.ctry[row], ev.comp[row]))
        samples = []
        for person in sorted(chosen):
            rows = mine[person]
            first = min(row[0] for row in rows)
            for day in sorted({last_day, rng.randint(first, last_day), first - 1}):
                by_then = [row for row in rows if row[0] <= day]
                bests = {}
                for event_id in self.event_ids:
                    entry = []
                    for column in (2, 3):
                        results = [(row[column], row[0]) for row in by_then if row[1] == event_id and row[column] > 0]
                        entry += min(results) if results else (0, 0)
                    if entry != [0, 0, 0, 0]:
                        bests[event_id] = entry
                newest = max((row[0] for row in by_then), default=first)
                lands = {row[4] for row in rows if row[0] == newest}
                samples.append({"id": export.person_ids[person], "day": day,
                                "country": export.country_ids[lands.pop()] if len(lands) == 1 else None,
                                "competitions": len({row[5] for row in by_then}), "bests": bests})
        return samples
