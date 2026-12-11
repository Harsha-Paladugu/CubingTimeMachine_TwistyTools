// Turning WCA result values into text. Pure functions (also used by the tests).
//
// Value encodings (see the README of the WCA export):
//   time    centiseconds                         8653  -> 1:26.53
//   number  moves; averages are stored x100      2033  -> 20.33
//   multi   new style 0DDTTTTTMM, old style 1SSAATTTTT
// Special values: -1 = DNF, -2 = DNS, 0 = no result.

const pad2 = (n) => String(n).padStart(2, '0');

/** 8653 -> "1:26.53", 349 -> "3.49", 372412 -> "1:02:04.12" */
export function formatCentiseconds(value) {
  const cs = Math.round(value);
  const centis = cs % 100;
  const totalSeconds = Math.floor(cs / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes === 0) return `${seconds}.${pad2(centis)}`;
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  if (hours === 0) return `${minutes}:${pad2(seconds)}.${pad2(centis)}`;
  return `${hours}:${pad2(minutes)}:${pad2(seconds)}.${pad2(centis)}`;
}

/** Whole seconds as m:ss or h:mm:ss (used by multi-blind). */
export function formatSeconds(totalSeconds) {
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}:${pad2(seconds)}`;
  return `${Math.floor(totalMinutes / 60)}:${pad2(totalMinutes % 60)}:${pad2(seconds)}`;
}

/**
 * Decode a multi-blind value.
 * Returns { solved, attempted, missed, points, seconds } where seconds is null when unknown.
 */
export function decodeMulti(value) {
  let solved;
  let attempted;
  let seconds;
  if (value >= 1000000000) {
    // old style: 1SSAATTTTT
    solved = 99 - (Math.floor(value / 10000000) % 100);
    attempted = Math.floor(value / 100000) % 100;
    seconds = value % 100000;
  } else {
    // new style: 0DDTTTTTMM
    const difference = 99 - Math.floor(value / 10000000);
    const missed = value % 100;
    seconds = Math.floor(value / 100) % 100000;
    solved = difference + missed;
    attempted = solved + missed;
  }
  const missed = attempted - solved;
  return { solved, attempted, missed, points: solved - missed, seconds: seconds === 99999 ? null : seconds };
}

/**
 * Format one result value.
 * @param {number} value   raw value from the export
 * @param {string} format  events.format: "time" | "number" | "multi"
 * @param {string} kind    "single" | "average"
 */
export function formatResult(value, format, kind) {
  if (value === -1) return 'DNF';
  if (value === -2) return 'DNS';
  if (!(value > 0)) return '';
  if (format === 'number') {
    return kind === 'average' ? (value / 100).toFixed(2) : String(value);
  }
  if (format === 'multi') {
    const m = decodeMulti(value);
    return m.seconds === null ? `${m.solved}/${m.attempted}` : `${m.solved}/${m.attempted} ${formatSeconds(m.seconds)}`;
  }
  return formatCentiseconds(value);
}

/**
 * The individual solves behind an average, ready to print.
 * Returns [{ text, dropped }]: `dropped` marks the best and the worst solve of
 * an average of 5 (they do not count towards the average).
 */
export function formatAttempts(attempts, format) {
  const values = (attempts || []).filter((v) => v !== 0);
  let best = -1;
  let worst = -1;
  if (values.length === 5) {
    const cost = (v) => (v > 0 ? v : Infinity);       // DNF / DNS are the worst possible solve
    for (let i = 0; i < values.length; i++) {
      if (best === -1 || cost(values[i]) < cost(values[best])) best = i;       // first best
      if (worst === -1 || cost(values[i]) >= cost(values[worst])) worst = i;   // last worst
    }
  }
  return values.map((v, i) => ({ text: formatResult(v, format, 'single'), dropped: i === best || i === worst }));
}

/**
 * Describe how `now` differs from `before` for a stat tile.
 * Returns { text, better } or null when the two cannot be compared in a simple way.
 */
export function describeChange(now, before, format, kind) {
  if (!(now > 0) || !(before > 0)) return null;
  if (format === 'multi') {
    if (now === before) return { text: 'unchanged', better: null };
    const oldStyle = now >= 1000000000;
    if (oldStyle !== (before >= 1000000000)) return null;       // old- and new-style results have no common measure
    const a = decodeMulti(now);
    const b = decodeMulti(before);
    // Which of the two ranks higher is settled by the raw values (the WCA encodes them so that smaller is better);
    // the text only says by what they differ first.
    const better = now < before;
    const count = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;
    // Old-style results are ranked by cubes solved (then by fewer cubes attempted), new-style ones by points.
    const diff = oldStyle ? a.solved - b.solved : a.points - b.points;
    if (diff !== 0) return { text: `${count(Math.abs(diff), oldStyle ? 'cube' : 'point')} ${diff > 0 ? 'more' : 'fewer'}`, better };
    if (oldStyle && a.attempted !== b.attempted) {
      return { text: `${count(Math.abs(a.attempted - b.attempted), 'cube')} ${a.attempted < b.attempted ? 'fewer' : 'more'} attempted`, better };
    }
    // The same score: the time decides, and after that the number of cubes missed.
    // When only one of the two times is known the raw values still rank them, but by a time nobody knows:
    // there is nothing true to say about the difference (the cubes missed could even point the other way).
    if ((a.seconds === null) !== (b.seconds === null)) return null;
    if (a.seconds !== null && a.seconds !== b.seconds) {
      return { text: `${formatSeconds(Math.abs(a.seconds - b.seconds))} ${a.seconds < b.seconds ? 'faster' : 'slower'}`, better };
    }
    if (a.missed !== b.missed) {
      return { text: `${count(Math.abs(a.missed - b.missed), 'cube')} ${a.missed < b.missed ? 'fewer' : 'more'} missed`, better };
    }
    return null;
  }
  const diff = now - before;
  if (diff === 0) return { text: 'unchanged', better: null };
  const amount = Math.abs(diff);
  if (format === 'number') {
    const text = kind === 'average' ? (amount / 100).toFixed(2) : String(amount);
    const unit = kind === 'average' || amount !== 1 ? 'moves' : 'move';
    return { text: `${text} ${unit} ${diff < 0 ? 'fewer' : 'more'}`, better: diff < 0 };
  }
  return { text: `${formatCentiseconds(amount)} ${diff < 0 ? 'faster' : 'slower'}`, better: diff < 0 };
}
