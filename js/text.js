// Small text helpers shared by the page and the tests. No DOM access.

// Letters that carry no separate accent mark and therefore survive Unicode decomposition.
// Written as escapes on purpose: l-stroke, d-stroke, eth, o-slash, ae, oe, sharp s, dotless i, thorn, h-stroke.
const SPECIAL_LETTERS = {
  '\u0142': 'l', '\u0111': 'd', '\u00f0': 'd', '\u00f8': 'o', '\u00e6': 'ae',
  '\u0153': 'oe', '\u00df': 'ss', '\u0131': 'i', '\u00fe': 'th', '\u0127': 'h',
};
const SPECIAL_PATTERN = /[\u0142\u0111\u00f0\u00f8\u00e6\u0153\u00df\u0131\u00fe\u0127]/g;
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

/** "Latin Name (local spelling)" -> ["Latin Name", "(local spelling)"]; a name without a local spelling -> [name, ""]. */
export function splitName(name) {
  const match = /^(.*?)\s*(\([^()]*\))\s*$/.exec(name);
  return match && match[1] ? [match[1], match[2]] : [name, ''];
}

/** 1234567 -> "1,234,567" */
export const number = (n) => Number(n || 0).toLocaleString('en-US');

/** plural(1, 'day') -> "1 day", plural(3, 'country', 'countries') -> "3 countries" */
export const plural = (n, word, many = `${word}s`) => `${number(n)} ${n === 1 ? word : many}`;

export const people = (n) => (n === 1 ? '1 person' : `${number(n)} people`);
