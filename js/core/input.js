// What a visitor types into the two free fields of the page, read into the numbers the page works with:
// the list size ("Top") and a result to rank ("Rank a result"). An address carries both the way they
// are typed, so js/core/url.js reads them through here as well. Pure functions, no DOM access.

import { formatResult } from './format.js';

export const DEFAULT_TOP = 100;       // the list size that nobody has to ask for

/**
 * What the text of the "Top" field means, for lists of 1 to `max` places.
 *   { empty: true }          nothing typed: stands for the default
 *   { n }                    a whole number inside the range
 *   { n, moved: true }       a whole number outside the range, moved to the nearest end
 *   { bad: true }            anything else (2.5, letters, a minus sign)
 * Thousands may be set apart the way people write them: "1,000", "1 000", "1.000" and "1'000" all read
 * as 1000. A mark anywhere else is no such thing: "2,5" is two and a half to those who write it, not 25.
 */
export function readTop(text, max) {
  const typed = String(text ?? '').trim();
  if (typed === '') return { empty: true };
  if (!/^(?:\d+|\d{1,3}(?:[\s,.'’]\d{3})+)$/.test(typed)) return { bad: true };
  const n = Number(typed.replace(/\D/g, ''));
  if (n < 1) return { n: 1, moved: true };
  if (n > max) return { n: max, moved: true };
  return { n };
}

/**
 * What the "Rank a result" field of an event says while it is empty, the keyboard a phone should offer for it
 * (a time needs its colon, so only the move counts get a number pad) and the one sentence for a text that
 * cannot be read. `format` is the format of the event ("time" | "number" | "multi"), `kind` "single" | "average".
 */
export function resultHint(format, kind) {
  if (format === 'number') {
    return kind === 'average'
      ? { placeholder: 'moves, e.g. 25.33', inputmode: 'decimal', expected: 'Type a number of moves such as 25.33.' }
      : { placeholder: 'moves, e.g. 24', inputmode: 'numeric', expected: 'Type a whole number of moves such as 24.' };
  }
  if (format === 'multi') {
    return {
      placeholder: 'e.g. 12/13 58:21', inputmode: '',
      expected: 'Type cubes solved, cubes attempted and the time, such as 12/13 58:21.',
    };
  }
  return { placeholder: 'e.g. 7.50 or 1:23.45', inputmode: '', expected: 'Type a time such as 7.50 or 1:23.45.' };
}

/**
 * A time in hundredths of a second, or null when the text is no time.
 *   "7.50" "7,5" "7." ".39"        seconds, with or without decimals; seconds alone may be more than 59 ("83.45" is 1:23.45)
 *   "1:23.45" "12:05"              minutes and seconds: after a colon the seconds have two digits
 *   "1:02:03.45"                   hours, minutes (two digits), seconds (two digits)
 *   "1.23.45" "1.02.03.45"         the same with full stops, for a keypad without a colon
 * A third decimal is cut off for a single and rounded for an average; from ten minutes on the result is
 * rounded to whole seconds - both as the WCA does it.
 */
function readTime(text, kind) {
  const clean = text.replace(/\s+/g, '').replace(/,/g, '.');
  let hours = 0;
  let minutes = 0;
  let seconds;
  let fraction;
  let match;
  if ((match = /^(\d{1,5})(?:\.(\d{0,3}))?$/.exec(clean)) || (match = /^()\.(\d{1,3})$/.exec(clean))) {
    seconds = Number(match[1] || 0);
    fraction = match[2] || '';
  } else if ((match = /^(?:(\d{1,2}):(\d{2})|(\d{1,3})):(\d{2})(?:\.(\d{0,3}))?$/.exec(clean))
    || (match = /^(?:(\d{1,2})\.(\d{2})|(\d{1,3}))\.(\d{2})\.(\d{1,3})$/.exec(clean))) {
    hours = Number(match[1] || 0);
    minutes = Number(match[1] !== undefined ? match[2] : match[3]);
    seconds = Number(match[4]);
    fraction = match[5] || '';
    if (seconds >= 60 || (match[1] !== undefined && minutes >= 60)) return null;
  } else {
    return null;
  }
  const digits = fraction.padEnd(3, '0');
  let hundredths = Number(digits.slice(0, 2));
  if (kind === 'average' && Number(digits[2]) >= 5) hundredths++;
  let value = ((hours * 60 + minutes) * 60 + seconds) * 100 + hundredths;
  if (value >= 60000) value = Math.round(value / 100) * 100;
  return value > 0 ? value : null;
}

/** A number of moves (a mean is stored times 100), or null: "24" for a single, "25.33", "25,33" or "24" for a mean. */
function readMoves(text, kind) {
  const clean = text.replace(/\s+/g, '').replace(/,/g, '.');
  if (kind === 'average') return /^\d{1,3}(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
  // "24", and "24.00" as somebody spells it who has just looked at a mean that is a whole number.
  return /^\d{1,3}(\.0{0,2})?$/.test(clean) ? Math.floor(Number(clean)) : null;
}

/**
 * A multi-blind result: "12/13 58:21", "12 / 13 58:21", "12/13 in 58:21", "12/13 1:00:00".
 * Returns its value (in the encoding the WCA uses today, see js/core/format.js), null when the text is no such
 * result, or { dnf: "5/12" } for one that the WCA would not count: fewer cubes solved than missed, or one cube.
 */
function readMulti(text) {
  const match = /^(\d{1,2})\s*\/\s*(\d{1,2})\s+(?:in\s+)?(?:(\d{1,2}):(\d{2})|(\d{1,3})):(\d{2})$/i.exec(text);
  if (!match) return null;
  const solved = Number(match[1]);
  const attempted = Number(match[2]);
  const missed = attempted - solved;
  const hours = Number(match[3] || 0);
  const minutes = Number(match[3] !== undefined ? match[4] : match[5]);
  const seconds = (hours * 60 + minutes) * 60 + Number(match[6]);
  if (attempted < 2 || missed < 0 || Number(match[6]) >= 60 || (match[3] !== undefined && minutes >= 60)) return null;
  if (!(seconds > 0 && seconds < 99999)) return null;       // 99999 stands for "time unknown" in the data
  if (solved < missed || solved < 2) return { dnf: `${solved}/${attempted}` };
  return (99 - (solved - missed)) * 10000000 + seconds * 100 + missed;
}

/**
 * Read a typed result for an event (its `format`) and the kind of result that is shown.
 * Returns null for an empty text, { value, text } for a result (the value as the data stores it, the text as
 * the page spells it - which reads back as the same value) or { error } with the sentence that says what is
 * expected instead.
 */
export function readResult(raw, format, kind) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let value;
  if (format === 'number') {
    value = readMoves(text, kind);
  } else if (format === 'multi') {
    value = readMulti(text);
    if (value && value.dnf) {
      return { error: `${value.dnf} would not count: at least half of the cubes, and at least two, have to be solved.` };
    }
  } else {
    value = readTime(text, kind);
  }
  if (!(value > 0)) return { error: resultHint(format, kind).expected };
  return { value, text: formatResult(value, format, kind) };
}
