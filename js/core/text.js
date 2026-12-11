// Small text helpers shared by the page and the tests. No DOM access.

// Letters that carry no separate accent mark and therefore survive Unicode decomposition.
// Written as escapes on purpose: l-stroke, d-stroke, eth, o-slash, ae, oe, sharp s, dotless i, thorn, h-stroke,
// then the schwa (U+0259; its capital U+018F is lower-cased into it first), which is written "a" in Latin letters
// ("Aliyev"), and the okina (U+02BB) and the apostrophe letter (U+02BC), which a plain keyboard leaves out ("Hawaii").
const SPECIAL_LETTERS = {
  '\u0142': 'l', '\u0111': 'd', '\u00f0': 'd', '\u00f8': 'o', '\u00e6': 'ae',
  '\u0153': 'oe', '\u00df': 'ss', '\u0131': 'i', '\u00fe': 'th', '\u0127': 'h',
  '\u0259': 'a', '\u02bb': '', '\u02bc': '',
};
const SPECIAL_PATTERN = /[\u0142\u0111\u00f0\u00f8\u00e6\u0153\u00df\u0131\u00fe\u0127\u0259\u02bb\u02bc]/g;
const ACCENTS = /[\u0300-\u036f]/g;       // combining marks left over after decomposition

/**
 * Text as people type it when they have no accents on their keyboard: lower case, accent marks removed,
 * special letters spelled out (an l with a stroke becomes "l", a sharp s becomes "ss").
 */
export function fold(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(ACCENTS, '')
    .replace(SPECIAL_PATTERN, (letter) => SPECIAL_LETTERS[letter]);
}

/** The words of a filter text, folded; every one of them has to occur in a row for it to match. */
export function queryWords(query) {
  return fold(query).split(/\s+/).filter(Boolean);
}

/** 1 -> "1st", 22 -> "22nd", 111 -> "111th" */
export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

/**
 * "Latin Name (local spelling)" -> ["Latin Name", "(local spelling)"]; a name without a local spelling -> [name, ""].
 * Whatever cannot be seen after the closing bracket is dropped: white space, and the zero-width characters
 * (U+200B to U+200D, U+2060) that a few names in the WCA data end in.
 */
export function splitName(name) {
  const match = /^(.*?)\s*(\([^()]*\))[\s\u200b-\u200d\u2060]*$/.exec(name);
  return match && match[1] ? [match[1], match[2]] : [name, ''];
}

/**
 * The countries that a browser's list of languages names, most preferred first and each one once:
 * ["pl-PL", "pl", "en-US"] -> ["PL", "US"]. Anything that is not a language tag with a country is skipped.
 */
export function countriesOfLanguages(languages) {
  const codes = [];
  for (const language of languages || []) {
    let code = '';
    try {
      code = new Intl.Locale(language).region || '';
    } catch { /* not a language tag */ }
    if (/^[A-Z]{2}$/.test(code) && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

// One formatter, kept: toLocaleString('en-US') writes the same but sets up a formatter of its own for every
// call, and a long list has thousands of numbers to write.
const NUMBER = new Intl.NumberFormat('en-US');

/** 1234567 -> "1,234,567" */
export const number = (n) => NUMBER.format(Number(n || 0));

/** A place, written like every other number of the page: 1 -> "1st", 1000 -> "1,000th". */
export const nth = (n) => `${number(n)}${ordinal(n).slice(String(n).length)}`;

/** plural(1, 'day') -> "1 day", plural(3, 'country', 'countries') -> "3 countries" */
export const plural = (n, word, many = `${word}s`) => `${number(n)} ${n === 1 ? word : many}`;

export const people = (n) => (n === 1 ? '1 person' : `${number(n)} people`);

/** The same with the verb that goes with it: "1 person has", "19 people have". */
export const peopleHave = (n) => `${people(n)} ${n === 1 ? 'has' : 'have'}`;

/**
 * Who has the most days in one of the "days ..." lists, for the status line: " Longest: NAME, N days." - nothing
 * while that is 0 days (on the first day of a list everybody has none), and no single name when `sharing` people
 * share them: " Most days: N, shared by K people.". The text follows another sentence, so it starts with a space.
 */
export function mostDays(days, sharing, name) {
  if (!(days > 0)) return '';
  return sharing === 1
    ? ` Longest: ${name}, ${plural(days, 'day')}.`
    : ` Most days: ${number(days)}, shared by ${number(sharing)} people.`;
}

// The nouns the views count their rows in, and what one of each is called.
const ONE_OF = { people: 'person', records: 'record', regions: 'region' };

/** The noun for a list of `count` rows: nounFor('records', 1) -> "record", nounFor('records', 2) -> "records". */
export const nounFor = (noun, count) => (count === 1 ? ONE_OF[noun] || noun : noun);

/** The last item of the key of every list. Only the lists that name competitions say that those are links too. */
export const keyLinks = (competitions) => `${competitions ? 'Names and competitions link' : 'Names link'} to the WCA website and open in a new tab`;

/**
 * What the list of the countries of `scope` is called, in its panel and in the title of the page.
 * `scope` is the region whose countries are listed: the world (then the continents are listed with them) or a continent.
 */
export const countriesTitle = (scope) => (scope.level === 'world' ? 'Continents and countries' : `Countries of ${scope.name}`);

/** A share of the whole as a figure, for those who do not see the bar that draws it: 0.214 -> "21%". */
export const percent = (fraction) => `${Math.round(fraction * 100)}%`;

// ───────────── the size of the lists ("Top") ─────────────

/**
 * What the "Top" field says about itself, as its tooltip and to a screen reader: the sizes the data holds
 * and the size an empty field stands for.
 */
export const topHint = (max, standard) => `How many places the lists have: a whole number from 1 to ${number(max)}. Empty means ${number(standard)}.`;

/**
 * What a screen reader is told when the "Top" field has put a typed size right (the field itself only shows
 * the number): the sizes there are, and the size that is shown now - another one than before, or still the same.
 */
export const topCorrected = (max, shown, changed) => `The lists can have 1 to ${number(max)} places. ${changed ? 'Showing' : 'Still showing'} the top ${number(shown)}.`;

/**
 * The alert for a longer list that could not be loaded while the standard one is there.
 * `reason` is the message of the failed download.
 */
export const longerListFailed = (asked, reason, shown) => `The top ${number(asked)} could not be loaded (${reason}). The top ${number(shown)} is shown instead.`;

/** Under a top N that holds more people than it has places: the last place is shared. */
export const sharedLastPlace = (listed, topN) => `${number(listed)} people listed: ${nth(topN)} place is shared`;

/** Under a top N that is not full: the list is everybody there is, nothing was left out. */
export const shortList = (listed) => `${people(listed)} listed: nobody else had a result by this date`;

/**
 * How much of a list is on screen, for the note above it, and what the button beside that sentence offers.
 *   total     the rows of the list              noun      what they are, in the plural ("people")
 *   matched   the rows that pass the filter     filtered  whether a filter is set
 *   shown     the rows on screen                limit     how many rows a long list shows while it is cut short
 *   cut       the list is cut short             long      the list is long enough for that (cut or not)
 * Returns { lead, aside, tail, button }. The sentence is lead + aside + tail, where `aside` is a part that is
 * of no use on paper and is not printed; all three are '' when there is nothing to say (the whole of a short
 * list is on screen). `button` is "Show all ..." for a list that is cut, the way back for a long list that is
 * shown in full, and '' otherwise.
 */
export function listNote({ total, matched, shown, noun, filtered, cut, long, limit }) {
  const all = `${number(total)} ${nounFor(noun, total)}`;
  let lead = '';
  let aside = '';
  let tail = '';
  if (filtered && shown > 0) {
    lead = cut ? `${number(matched)} of ${all} match; the first ${number(shown)} are shown.` : `Showing ${number(shown)} of ${all}.`;
  } else if (cut) {
    lead = `The first ${number(shown)} of ${all} are shown`;
    aside = '; the filter looks through all of them';
    tail = '.';
  } else if (long) {
    lead = `All ${all} are shown.`;
  }
  let button = '';
  if (cut) button = `Show all ${number(matched)} ${filtered ? 'matches' : noun}`;
  else if (long) button = `Show only the first ${number(limit)}`;
  return { lead, aside, tail, button };
}
