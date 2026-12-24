// Cubing Time Machine – what a statistic sees of the data: the results table up to the end of a day.
// The files come from scripts/stat_columns.py (data/stats), which says what is in them. No DOM access.
//
// A statistic (js/stats/<family>.js) says which parts it needs and is then given a view `d` of one day:
//
//   d.day                 the day (days since 1970-01-01), d.year its year
//   d.people              how many people the data has. A person is a number below that, the same on every day
//   d.personId(p), d.personName(p)                       (needs 'names')
//   hub.numberOf(id)      the other way round, for a page that knows somebody by their WCA id: their number,
//                         or -1 when the statistics have nobody of that id   (needs 'names')
//   d.comps               the competitions, by number: .count, .id[c], .name[c], .city[c], .country[c] (a
//                         position in d.countries), .start[c] and .end[c] (days)
//   d.order, d.held       the competitions by last day, and how many of them were over by the day:
//                         d.order[0 .. d.held) are the competitions that count
//   d.countries           [{ id, name, key, continent }]: key is the region key of a country ('' when it has none)
//   d.continents          { 'north-america': 'North America', ... }: what the continent of a country is called
//   d.roundTypes          [{ id, name, final }]: what `round` of a row stands for; final is true for a final
//   d.formats             [{ id, average }]: how a round can be held ('a', 'm', '1', '2', '3', '5', 'h'); average is
//                         true when its places go by the average (or mean) rather than by the best single. 'h'
//                         is a head-to-head final: its places go by its matches, and it has no average
//   d.markers             ['', 'WR', 'ER', ...]: what the marker of a record stands for
//   d.events              the events of the site in its order: [{ id, name, format, retired }]
//   d.championships       [[competition, type], ...]: type is 'world', a continent ('_Europe') or a country code
//   d.places              where the competitions were held (needs 'places'): .latitude[c] and .longitude[c] in
//                         degrees, both 0 where the WCA has none (an online competition, say)
//
//   d.visits              who was at which competition (needs 'visits'), the competitions by last day:
//     .rows                 how many visits there were by the day; visit i < rows has
//     .person[i]            who, .country[i] the country they stood for there (a position in d.countries),
//     .comp[i]              the competition
//     .comps                .count competitions by the day; number j of them is .comp[j] and its visits are
//                           .from[j] .. .from[j + 1]
//   d.countryOf           per person: the country of their latest competition by the day, -1 before their first
//   d.inRegion(key)       per person: 1 when d.countryOf is in the region ('world', a continent, a country); null
//                         for the world, where everybody counts
//   d.compInRegion(key)   the same per competition, by the country it was held in
//
//   d.tables              the events the statistic asked for, each as a table `t` of that day:
//   d.table(id)           one of them
//     t.event, t.info       the id of the event and its entry in d.events
//     t.rows                how many rows the event had by the day. Row i < t.rows has
//     t.pos[i]              the place (0: none, see dual rounds below)
//     t.ok[i]               & 1: the single counts, & 2: the average counts
//     t.solved[i], t.dnf[i] how many of its attempts were solved and how many were DNFs
//     t.comp[i]             the competition, t.round[i] the round type, t.final[i] 1 in a final
//     t.recordSingle[i], t.recordAverage[i]   the marker of a record (a position in d.markers, 0: none)
//     t.person[i]           whose row it is, t.visit[i] the row of d.visits it belongs to   (needs 'person')
//     t.best[i], t.average[i]                  the results: -1 DNF, -2 DNS, 0 none        (need 'best', 'average')
//     t.attempts[k][i]      attempt k + 1 of the row, in the same way                       (needs 'attempts')
//                           There are five. Only a head-to-head final has more: t.solved and t.dnf count them
//                           all, and the best single of such a row may be none of its five
//     t.comps               .count competitions held the event by the day: number j is .comp[j], held on
//                           .end[j], and its rows are .from[j] .. .from[j + 1]
//     t.rounds              .count rounds: number r is of type .type[r] at competition .comp[r], was held as
//                           .format[r] (a position in d.formats) and its rows are .from[r] .. .from[r + 1];
//                           .dual[r] is 1 for the first and 2 for the second of two dual rounds, else 0
//     t.byAverage[i]        1 when the places of the row's round go by the average
//     t.marks               .count rows with a record: .row[m], .single[m], .average[m]
//   The rows of a competition follow each other, the competitions come by their last day, the rounds of a
//   competition as they were held and the rows of a round by place. So everything "by the day" is the
//   beginning of a list: loop to t.rows, t.rounds.count or d.visits.rows and never to the length of an array.
//
//   Dual rounds (since April 2026) are two rounds with one ranking, by the better result of everybody. The row
//   with that result has the place; the other row of the same person has none (0) and comes last in its round.
//   Where the second of the two is the final, the two are the final together: t.final is 1 for the rows of
//   both, and eachFinal() of lib.js gives them as one. So a medal is, as ever, a row of a final with a place
//   from 1 to 3 and a successful result - but do not stop at the first row beyond the third place.
//
//   d.delegates           who delegated what (needs 'delegates'): .rows pairs by the day, pair i is
//                         .comp[i] and .who[i], a position in .names; .person[n] is the person of that
//                         name (-1 when the name is nobody's or not only one person's)
//   d.organizers          who organized what (needs 'organizers'), in the same way. Of each name it also says
//                         .organization[n]: 1 when it is taken for an organization's and not a person's, and
//                         .delegate[n]: 1 when they had delegated a competition by the day

import { readColumns, countUpTo, attemptOf } from '../core/columns.js';
import { yearOf } from '../core/dates.js';

const EVENT_PARTS = ['rounds', 'person', 'best', 'average', 'attempts'];
// The parts that name who did something: the column of their file that does, and what else it says of each name.
const NAMED = { delegates: { column: 'delegate', more: [] }, organizers: { column: 'organizer', more: ['organization', 'delegated'] } };
export const PARTS = ['names', 'visits', ...Object.keys(NAMED), 'places', ...EVENT_PARTS];

const mismatch = (what) => new Error(`The files of the statistics do not belong together (${what}). Reloading the page may help.`);

/** The running total of some lengths: where each of the pieces begins, and at its end where the last one ends. */
function starts(lengths) {
  const from = new Int32Array(lengths.length + 1);
  for (let i = 0; i < lengths.length; i++) from[i + 1] = from[i] + lengths[i];
  return from;
}

/** One value per piece, written out once per row of the piece. */
function spread(values, from, Kind) {
  const out = new Kind(from[from.length - 1]);
  for (let piece = 0; piece < values.length; piece++) out.fill(values[piece], from[piece], from[piece + 1]);
  return out;
}

/** The rows of one event, on every day. A view of a day is made of it with Object.create (see View.table). */
class EventTable {
  constructor(hub, info) {
    this.base = this;
    this.hub = hub;
    this.event = info.id;
    this.info = info;
    this.loading = new Map();
    this.kept = {};               // what the getters below have worked out
  }

  load(part) {
    if (!this.loading.has(part)) {
      const job = this[`load_${part}`]();
      job.catch(() => this.loading.delete(part));
      this.loading.set(part, job);
    }
    return this.loading.get(part);
  }

  async load_rounds() {
    const { hub } = this;
    const found = await hub.read(`${this.event}.rounds`);
    const from = starts(found.compRows);
    const total = from[from.length - 1];
    if (total !== this.info.rows || found.pos.length !== total) throw mismatch(`the rows of ${this.event}`);
    const end = Int32Array.from(found.comp, (comp) => hub.comps.end[comp]);
    for (let j = 1; j < end.length; j++) if (end[j] < end[j - 1]) throw mismatch(`the competitions of ${this.event}`);
    const roundFrom = starts(found.roundRows);
    const roundComp = new Int32Array(found.round.length);
    for (let r = 0, j = 0; r < roundComp.length; r++) {
      while (from[j + 1] <= roundFrom[r]) j++;
      roundComp[r] = found.comp[j];
    }
    this.total = total;
    this.rows = total;
    this.comps = { count: found.comp.length, comp: found.comp, from, end };
    this.rounds = { count: found.round.length, type: found.round, comp: roundComp, from: roundFrom, format: found.roundFormat, dual: found.roundDual };
    this.marks = { count: found.markRow.length, row: found.markRow, single: found.markSingle, average: found.markAverage };
    this.pos = found.pos;
    this.ok = found.ok;
    this.counted = found.solved && found.dnf ? { solved: found.solved, dnf: found.dnf } : null;
  }

  async load_person() {
    const [found] = await Promise.all([this.hub.read(`${this.event}.person`), this.hub.loadVisits(), this.load('rounds')]);
    this.local = found.person;
  }

  async load_best() {
    this.best = (await this.hub.read(`${this.event}.best`)).best;
  }

  async load_average() {
    this.average = (await this.hub.read(`${this.event}.average`)).average;
  }

  async load_attempts() {
    const [found] = await Promise.all([this.hub.read(`${this.event}.attempts`), this.load('best')]);
    const { best } = this;
    // The file writes a solved attempt as its distance from the best single of the row.
    this.attempts = [found.a1, found.a2, found.a3, found.a4, found.a5].map((slot) => {
      for (let i = 0; i < slot.length; i++) slot[i] = attemptOf(slot[i], best[i]);
      return slot;
    });
  }

  /** Work something out once, for all days. */
  once(name, make) {
    const { kept } = this.base;
    if (!(name in kept)) kept[name] = make(this.base);
    return kept[name];
  }

  get comp() { return this.once('comp', (t) => spread(t.comps.comp, t.comps.from, Int32Array)); }

  get round() { return this.once('round', (t) => spread(t.rounds.type, t.rounds.from, Uint8Array)); }

  get final() {
    return this.once('final', (t) => {
      const { type, dual, from } = t.rounds;
      const finals = Uint8Array.from(type, (kind) => (t.hub.roundTypes[kind].final ? 1 : 0));
      // Two dual rounds have one ranking: where the second is the final, the first is part of it.
      for (let r = 1; r < finals.length; r++) if (dual[r] === 2 && finals[r]) finals[r - 1] = 1;
      return spread(finals, from, Uint8Array);
    });
  }

  get byAverage() {
    return this.once('byAverage', (t) => spread(Uint8Array.from(t.rounds.format, (format) => (t.hub.formats[format].average ? 1 : 0)), t.rounds.from, Uint8Array));
  }

  get solved() { return this.attemptCounts().solved; }

  get dnf() { return this.attemptCounts().dnf; }

  attemptCounts() {
    if (!this.counted) throw new Error('This data has no attempts: the export it was built from had none');
    return this.counted;
  }

  get recordSingle() { return this.once('recordSingle', (t) => t.marked(t.marks.single)); }

  get recordAverage() { return this.once('recordAverage', (t) => t.marked(t.marks.average)); }

  marked(markers) {
    const out = new Uint8Array(this.total);
    for (let m = 0; m < markers.length; m++) out[this.marks.row[m]] = markers[m];
    return out;
  }

  get visit() {
    return this.once('visit', (t) => {
      if (!t.local) throw new Error(`The statistic did not ask for the people of ${t.event} ('person')`);
      const { turn, visits } = t.hub;
      const out = new Int32Array(t.total);
      for (let j = 0; j < t.comps.count; j++) {
        const first = visits.comps.from[turn[t.comps.comp[j]]];
        for (let i = t.comps.from[j]; i < t.comps.from[j + 1]; i++) out[i] = first + t.local[i];
      }
      return out;
    });
  }

  get person() {
    return this.once('person', (t) => {
      const { visit } = t;
      const who = t.hub.visits.person;
      const out = new Int32Array(t.total);
      for (let i = 0; i < out.length; i++) out[i] = who[visit[i]];
      return out;
    });
  }
}

/** The data of the statistics: asks for the files that are needed and gives the view of a day. */
export class Hub {
  /**
   * `meta` is meta.json, `index` stats/index.json and `competitions` competitions/index.json of one build;
   * `fetchBytes(name)` promises the content of data/stats/<name>.bin as an ArrayBuffer.
   */
  constructor({ meta, index, competitions, fetchBytes }) {
    if (!index || index.stats !== 'index' || !Array.isArray(index.events) || !competitions || !Array.isArray(competitions.ids)) {
      throw new Error('Unexpected content in the index of the statistics');
    }
    if (index.competitions !== competitions.ids.length) throw mismatch('the list of competitions');
    this.fetchBytes = fetchBytes;
    this.people = index.people;
    this.hasAttempts = Boolean(index.attempts);
    this.roundTypes = index.rounds.map(([id, name, final]) => ({ id, name, final: Boolean(final) }));
    this.formats = (index.formats || []).map((id) => ({ id, average: id === 'a' || id === 'm' }));
    this.markers = index.markers;
    this.championships = index.championships || [];
    const rows = new Map(index.events);
    this.events = meta.events.filter((event) => rows.has(event.id))
      .map((event) => ({ id: event.id, name: event.name, format: event.format, retired: Boolean(event.retired), rows: rows.get(event.id) }));
    this.tables = new Map(this.events.map((info) => [info.id, new EventTable(this, info)]));

    // The countries the visits count in come first, so that their numbers stay what the files say.
    const countries = [];
    const numbers = new Map();
    const add = (id, name) => {
      if (!numbers.has(id)) {
        const info = meta.countries && Object.hasOwn(meta.countries, id) ? meta.countries[id] : null;
        numbers.set(id, countries.length);
        countries.push({ id, name: info ? info[0] : name || id, key: info ? info[1] : '', continent: info ? info[2] : '' });
      }
      return numbers.get(id);
    };
    index.countries.forEach((id) => add(id));
    const hosts = competitions.countries.map((id, at) => add(id, competitions.countryNames[at]));
    this.countries = countries;
    this.continents = meta.continents || {};
    const count = competitions.ids.length;
    this.comps = {
      count,
      id: competitions.ids,
      name: competitions.names,
      city: competitions.cities,
      country: Int16Array.from(competitions.country, (at) => hosts[at]),
      start: Int32Array.from(competitions.start),
      end: Int32Array.from(competitions.end),
    };
    // By last day, then as the list has them (by first day and id): the order of every file.
    this.order = Int32Array.from(competitions.ids.keys()).sort((a, b) => this.comps.end[a] - this.comps.end[b] || a - b);
    this.turn = new Int32Array(count);
    this.order.forEach((comp, at) => { this.turn[comp] = at; });
    this.orderEnd = Int32Array.from(this.order, (comp) => this.comps.end[comp]);
    this.firstDay = count ? this.orderEnd[0] : 0;
    this.lastDay = meta.lastDay;
    this.loading = new Map();
    this.visits = null;
    this.delegates = null;
    this.organizers = null;
    this.places = null;
    this.names = null;
    this.ids = null;
  }

  async read(name, wanted) {
    return readColumns(await this.fetchBytes(name), name, wanted);
  }

  once(name, make) {
    if (!this.loading.has(name)) {
      const job = make();
      job.catch(() => this.loading.delete(name));
      this.loading.set(name, job);
    }
    return this.loading.get(name);
  }

  loadVisits() {
    return this.once('visits', async () => {
      const found = await this.read('visits');
      const from = starts(found.count);
      if (found.comp.length !== this.comps.count || found.person.length !== from[from.length - 1]
        || found.comp.some((comp, at) => comp !== this.order[at])) throw mismatch('who was where');
      this.visits = { rows: found.person.length, person: found.person, country: found.country, comps: { count: found.comp.length, comp: found.comp, from } };
    });
  }

  loadNames() {
    return this.once('names', async () => {
      const found = await this.read('people');
      const ids = found.ids.length === 1 && this.people !== 1 ? found.ids[0] : null;      // one text of ids, ten characters each
      if (found.names.length !== this.people || (ids ? ids.length !== 10 * this.people : found.ids.length !== this.people)) throw mismatch('the people');
      this.names = found.names;
      this.ids = ids ? { length: this.people, at: (person) => ids.slice(10 * person, 10 * person + 10) } : { length: this.people, at: (person) => found.ids[person] };
    });
  }

  /** Who delegated or organized what: `part` is 'delegates' or 'organizers'. */
  loadNamed(part) {
    return this.once(part, async () => {
      const found = await this.read(part);
      const who = found[NAMED[part].column];
      const perName = ['person', ...NAMED[part].more];
      if (!who || who.length !== found.comp.length || perName.some((key) => !found[key] || found[key].length !== found.names.length)) throw mismatch(`the ${part}`);
      this[part] = { rows: found.comp.length, comp: found.comp, who, names: found.names, ...Object.fromEntries(perName.map((key) => [key, found[key]])) };
    });
  }

  loadPlaces() {
    return this.once('places', async () => {
      const found = await this.read('places');
      if (found.latitude.length !== this.comps.count || found.longitude.length !== this.comps.count) throw mismatch('the places');
      this.places = { latitude: Float64Array.from(found.latitude, (value) => value / 1e6), longitude: Float64Array.from(found.longitude, (value) => value / 1e6) };
    });
  }

  /**
   * Fetch what a statistic needs: `parts` are names of PARTS, `events` the ids of the events whose rows it
   * reads. Everything is fetched once and kept.
   */
  async need(parts, events = []) {
    const unknown = parts.filter((part) => !PARTS.includes(part));
    if (unknown.length) throw new Error(`A statistic asks for ${unknown.join(', ')}; there are ${PARTS.join(', ')}`);
    const jobs = [];
    if (parts.includes('names')) jobs.push(this.loadNames());
    if (parts.includes('visits') || parts.includes('person')) jobs.push(this.loadVisits());
    for (const part of Object.keys(NAMED)) if (parts.includes(part)) jobs.push(this.loadNamed(part));
    if (parts.includes('places')) jobs.push(this.loadPlaces());
    const perEvent = parts.filter((part) => EVENT_PARTS.includes(part));
    for (const id of events) {
      const table = this.tables.get(id);
      if (!table) throw new Error(`The data has no event ${id}`);
      for (const part of new Set(['rounds', ...perEvent])) jobs.push(table.load(part));
    }
    await Promise.all(jobs);
  }

  /** The data as it was at the end of `day`. `events` are the ids of the tables the statistic reads, in its order. */
  at(day, events = []) {
    return new View(this, day, events);
  }

  /** The number of the person with a WCA id among the people of the statistics; -1 when nobody has it (needs 'names'). */
  numberOf(id) {
    const { ids } = this;
    if (!ids) throw new Error("The statistic did not ask for the names ('names')");
    let low = 0;                // the ids ascend: the first one that is not below `id`
    let high = ids.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ids.at(middle) < id) low = middle + 1;
      else high = middle;
    }
    return low < ids.length && ids.at(low) === id ? low : -1;
  }
}

/** The data up to the end of one day. js/stats/lib.js has what statistics do with it over and over. */
class View {
  constructor(hub, day, events) {
    this.hub = hub;
    this.day = day;
    this.year = yearOf(day);
    this.people = hub.people;
    this.comps = hub.comps;
    this.order = hub.order;
    this.held = countUpTo(hub.orderEnd, day);
    this.countries = hub.countries;
    this.continents = hub.continents;
    this.roundTypes = hub.roundTypes;
    this.formats = hub.formats;
    this.markers = hub.markers;
    this.events = hub.events;
    this.championships = hub.championships;
    this.eventIds = events;
    this.kept = {};
  }

  once(name, make) {
    if (!(name in this.kept)) this.kept[name] = make();
    return this.kept[name];
  }

  personId(person) { return this.hub.ids.at(person); }

  personName(person) { return this.hub.names[person]; }

  get tables() { return this.once('tables', () => this.eventIds.map((id) => this.table(id))); }

  table(id) {
    return this.once(`table ${id}`, () => {
      const base = this.hub.tables.get(id);
      if (!base || !base.comps) throw new Error(`The statistic did not ask for the rows of ${id}`);
      const held = countUpTo(base.comps.end, this.day);
      const rows = base.comps.from[held];
      return Object.create(base, {
        rows: { value: rows },
        comps: { value: { ...base.comps, count: held } },
        rounds: { value: { ...base.rounds, count: countUpTo(base.rounds.from, rows - 1, 0, base.rounds.count) } },
        marks: { value: { ...base.marks, count: countUpTo(base.marks.row, rows - 1) } },
      });
    });
  }

  get visits() {
    return this.once('visits', () => {
      const all = this.hub.visits;
      if (!all) throw new Error("The statistic did not ask for who was where ('visits')");
      const view = { ...all, rows: all.comps.from[this.held], comps: { ...all.comps, count: this.held } };
      Object.defineProperty(view, 'comp', { get: () => (all.comp ||= spread(all.comps.comp, all.comps.from, Int32Array)) });
      return view;
    });
  }

  get delegates() { return this.named('delegates'); }

  get organizers() { return this.named('organizers'); }

  /** Who delegated or organized what by the day: `part` is 'delegates' or 'organizers'. */
  named(part) {
    return this.once(part, () => {
      const all = this.hub[part];
      if (!all) throw new Error(`The statistic did not ask for the ${part} ('${part}')`);
      // The pairs come by the last day of their competition: count those of the competitions that were over.
      const { turn } = this.hub;
      let low = 0;
      let high = all.comp.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (turn[all.comp[middle]] < this.held) low = middle + 1;
        else high = middle;
      }
      const view = { ...all, rows: low };
      // An organizer was a delegate by the day when the first competition they delegated was over.
      if (all.delegated) view.delegate = Uint8Array.from(all.delegated, (comp) => (comp >= 0 && turn[comp] < this.held ? 1 : 0));
      return view;
    });
  }

  get places() {
    if (!this.hub.places) throw new Error("The statistic did not ask for where the competitions were ('places')");
    return this.hub.places;
  }

  get countryOf() {
    return this.once('countryOf', () => {
      const { person, country, rows } = this.visits;
      const out = new Int16Array(this.people).fill(-1);
      for (let i = 0; i < rows; i++) out[person[i]] = country[i];
      return out;
    });
  }

  /** Per country: 1 when it belongs to the region. */
  countriesIn(key) {
    return Uint8Array.from(this.countries, (country) => (key === 'world' || country.key === key || country.continent === key ? 1 : 0));
  }

  inRegion(key) {
    if (!key || key === 'world') return null;
    return this.once(`people in ${key}`, () => {
      const counts = this.countriesIn(key);
      return Uint8Array.from(this.countryOf, (country) => (country >= 0 ? counts[country] : 0));
    });
  }

  compInRegion(key) {
    if (!key || key === 'world') return null;
    return this.once(`competitions in ${key}`, () => {
      const counts = this.countriesIn(key);
      return Uint8Array.from(this.comps.country, (country) => counts[country]);
    });
  }
}
