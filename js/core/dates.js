// Calendar helpers. Every date in this app is a "day number": whole days since
// 1970-01-01, with no time zone involved (competition dates are plain calendar
// dates). Formatting goes through UTC so the local time zone never shifts a day.

export const MS_PER_DAY = 86400000;

/** "2015-03-14" -> day number, or null when the text is not a real calendar date. */
export function isoToDay(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000) return null;
  const time = Date.UTC(year, month - 1, day);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.round(time / MS_PER_DAY);
}

/**
 * What the text of a date field means while somebody is typing into it.
 * Browsers report every key press, so the field passes through half-typed values ("0002-03-14" on the
 * way to 2015) and dates that cannot be shown. Returns:
 *   { day }      a real date inside [minDay, maxDay]: show it right away
 *   { settle }   a real date outside the range: the nearest reachable day, to be applied when the field is left
 *   {}           not a date (yet): wait
 */
export function readTypedDate(text, minDay, maxDay) {
  const day = isoToDay(text);
  if (day == null) return {};
  if (day < minDay) return { settle: minDay };
  if (day > maxDay) return { settle: maxDay };
  return { day };
}

/** day number -> "2015-03-14" */
export function dayToISO(day) {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function yearOf(day) {
  return new Date(day * MS_PER_DAY).getUTCFullYear();
}

/** Day number of 1 January of `year`. */
export function startOfYear(year) {
  return Math.round(Date.UTC(year, 0, 1) / MS_PER_DAY);
}

/** Same day of the month `months` months later (or earlier), clamped to the month's length. */
export function addMonths(day, months) {
  const date = new Date(day * MS_PER_DAY);
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Math.round(Date.UTC(year, month, Math.min(date.getUTCDate(), daysInMonth)) / MS_PER_DAY);
}

/**
 * Whole calendar years from one day to a later one, as birthdays are counted: 24 August 2003 is 21 years after
 * 24 August 1982 and the day before it is 20 years after. (Dividing the days by 365.25 is a day or two out
 * around the anniversary.) 0 when `toDay` is not later.
 */
export function wholeYears(fromDay, toDay) {
  let years = yearOf(toDay) - yearOf(fromDay);
  if (addMonths(fromDay, 12 * years) > toDay) years -= 1;
  return Math.max(0, years);
}

/** Move by one `unit` ("day" | "week" | "month" | "year") in `direction` (+1 / -1). */
export function addStep(day, unit, direction) {
  switch (unit) {
    case 'day': return day + direction;
    case 'week': return day + 7 * direction;
    case 'year': return addMonths(day, 12 * direction);
    default: return addMonths(day, direction);
  }
}

// English UI, so English dates; an English variant among the browser's languages decides the style
// (e.g. en-GB "14 Mar 2015" vs en-US "Mar 14, 2015").
function pickLocale() {
  const languages = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || [];
  return languages.find((language) => /^en\b/i.test(String(language))) || 'en-US';
}

const LOCALE = pickLocale();
const make = (options) => new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...options });
const LONG = make({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
const DATE = make({ year: 'numeric', month: 'long', day: 'numeric' });
const MEDIUM = make({ year: 'numeric', month: 'short', day: 'numeric' });
const MONTH = make({ year: 'numeric', month: 'short' });
const MONTH_NAME = make({ month: 'short' });
const MONTH_DAY = make({ month: 'long', day: 'numeric' });

/** "Saturday, March 14, 2015" */
export const formatLong = (day) => LONG.format(new Date(day * MS_PER_DAY));
/** "March 14, 2015" */
export const formatDate = (day) => DATE.format(new Date(day * MS_PER_DAY));
/** "Mar 14, 2015" */
export const formatMedium = (day) => MEDIUM.format(new Date(day * MS_PER_DAY));
/** "Mar 2015" */
export const formatMonth = (day) => MONTH.format(new Date(day * MS_PER_DAY));
/** "Mar": the month of a day, whatever the year. */
export const formatMonthName = (day) => MONTH_NAME.format(new Date(day * MS_PER_DAY));
/** "March 14": a day of the year, whatever the year. */
export const formatMonthDay = (day) => MONTH_DAY.format(new Date(day * MS_PER_DAY));

/** "Mar 13 – 15, 2015" for a competition lasting several days. */
export function formatRange(startDay, endDay) {
  if (startDay === endDay || typeof MEDIUM.formatRange !== 'function') return formatMedium(endDay);
  try {
    return MEDIUM.formatRange(new Date(startDay * MS_PER_DAY), new Date(endDay * MS_PER_DAY));
  } catch {
    return formatMedium(endDay);
  }
}
