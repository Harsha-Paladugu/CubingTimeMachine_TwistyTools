"""Dual rounds: two rounds of an event that are ranked together. scripts/build_data.py calls this.

Since 1 April 2026 the first two rounds of an event may be held as dual rounds (WCA Regulation 9v):
nobody is eliminated between them, and everybody is ranked once, by the better of their two results.
Where the second of them is the final, that ranking is who won the medals - the WCA counts them so.
The export, though, gives every row its place within its own round, and nothing in it says which
rounds were dual ones.

So they are recognised by what two usual rounds cannot have:
  - more people in the second round than may advance - at least a quarter has to be eliminated
    (Regulation 9p1) - or
  - somebody in the second round who has no successful result in the first (Regulation 9p4).
Both rounds have to be held in the same format (Regulation 9v3) by a competition that began on or after
1 April 2026. Checked against the WCA's own lists of rounds for some fifty competitions of 2026, every
pair that has one of the signs was a dual one. A dual pair that has neither - a quarter of the people did
not come back, and everybody who did had a result - looks like two usual rounds and keeps the places of
the export: about one in fifty.

The ranking is that of a round (Regulations 9f12 to 9f15): by the average and then the best single
where the format has an average, else by the best single alone; a result that is none comes last, and
equal results share a place. Everybody is in it once, with the better of their two results.
"""
from __future__ import annotations

import datetime

SINCE = (datetime.date(2026, 4, 1) - datetime.date(1970, 1, 1)).days       # the first day dual rounds could be held
AVERAGES = frozenset("am")      # the formats whose places go by the average (or mean)
BY_MATCHES = frozenset("h")     # ... and those whose places are no matter of results: head-to-head
NONE = 1 << 62                  # stands for a result that is none, which is worse than any other


def result_key(best: int, average: int, by_average: bool) -> tuple:
    """What a result is ranked by: the smaller, the better."""
    single = best if best > 0 else NONE
    return (average if average > 0 else NONE, single) if by_average else (single,)


def together(first: dict, second: dict, by_average: bool) -> tuple[dict, set]:
    """Two rounds as one ranking. `first` and `second` give the (best, average) of everybody in the round.

    Returns ({person: place}, the people whose better result is that of the first round). Somebody whose
    two results are equal has the second as the better one: the later round is where the medals are given.
    """
    better = {person: result_key(*result, by_average) for person, result in first.items()}
    earlier = set(better)
    for person, result in second.items():
        key = result_key(*result, by_average)
        if person not in better or key <= better[person]:
            better[person] = key
            earlier.discard(person)
    places, last, place = {}, None, 0
    for number, person in enumerate(sorted(better, key=better.__getitem__), 1):
        if better[person] != last:
            last, place = better[person], number
        places[person] = place
    return places, earlier


class Dual:
    """The rows of the dual rounds of an export (rows of person_history.Rounds)."""

    def __init__(self) -> None:
        self.place = {}         # row -> the place of its person in the two rounds together
        self.spare = set()      # the rows that are not the better result of their person: the other row counts
        self.final = set()      # the rows of the pairs whose second round is the final
        self.pairs = 0          # how many pairs of dual rounds there are
        self.finals = 0         # ... and how many of them end with the final

    def __bool__(self) -> bool:
        return bool(self.place)


def find(rounds, round_types: dict, comp_start: list, since: int = SINCE) -> Dual:
    """The dual rounds among `rounds` (person_history.Rounds: every row of the results table).

    `round_types` says of a round type (rank, name, final) and `comp_start` has the first day of a
    competition by its number in the lists of the export.
    """
    found = Dual()
    unknown = (0, "", 0)
    rank = [round_types.get(round_id, unknown)[0] for round_id in rounds.round_ids]
    final = [round_types.get(round_id, unknown)[2] for round_id in rounds.round_ids]
    recent = [start >= since for start in comp_start]
    if not any(recent):
        return found
    held = {}                   # (competition, event) -> {round: its rows}, of the competitions since then
    comps, events, kinds = rounds.comp, rounds.event, rounds.round
    for row, comp in enumerate(comps):
        if recent[comp]:
            held.setdefault((comp, events[row]), {}).setdefault(kinds[row], []).append(row)
    people, best, average, formats = rounds.person, rounds.best, rounds.average, rounds.format
    for by_round in held.values():
        if len(by_round) < 2:
            continue
        one, two = sorted(by_round, key=lambda kind: (rank[kind], rounds.round_ids[kind]))[:2]
        rows = by_round[one], by_round[two]
        held_as = {formats[row] for row in rows[0]} | {formats[row] for row in rows[1]}
        if len(held_as) != 1 or rounds.format_ids[min(held_as)] in BY_MATCHES:
            continue
        first, second = ({people[row]: row for row in part} for part in rows)
        if len(first) != len(rows[0]) or len(second) != len(rows[1]):
            continue            # somebody twice in a round: a mix-up of the export, and nothing to go by
        if not (len(second) > 3 * len(first) // 4
                or any(person not in first or best[first[person]] <= 0 for person in second)):
            continue
        by_average = rounds.format_ids[min(held_as)] in AVERAGES
        places, earlier = together({person: (best[row], average[row]) for person, row in first.items()},
                                   {person: (best[row], average[row]) for person, row in second.items()}, by_average)
        for part, is_first in ((first, True), (second, False)):
            for person, row in part.items():
                found.place[row] = places[person]
                if (person in earlier) != is_first:
                    found.spare.add(row)
        found.pairs += 1
        if final[two]:
            found.finals += 1
            found.final.update(rows[0])
            found.final.update(rows[1])
    return found


def rank_together(found: Dual, *stores) -> None:
    """Give the rows of the dual rounds the place of the two rounds together, in every store of rows that has a `place`."""
    for store in stores:
        if store is not None:
            place = store.place
            for row, value in found.place.items():
                place[row] = value
