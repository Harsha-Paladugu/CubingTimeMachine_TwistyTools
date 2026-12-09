// Gridlines for the timeline chart. Pure functions, no DOM access.

// Candidate gridlines for the logarithmic time axis, in seconds: the roundest values first.
const TIME_TICK_LEVELS = [
  [1, 10, 60, 600, 3600],
  [0.1, 0.5, 2, 5, 20, 30, 120, 300, 1200, 1800, 7200, 14400, 36000],
  [0.2, 0.3, 0.7, 1.5, 3, 4, 7, 15, 45, 90, 180, 420, 900, 2700, 5400, 10800, 21600],
];

/**
 * 7 -> "7s", 0.5 -> "0.5s", 90 -> "1:30", 5400 -> "1:30:00", 4600 -> "1:16:40".
 * Hundredths of a second below a minute, whole seconds from there on. The total is rounded first and split
 * into hours, minutes and seconds afterwards, so that no part can come out as 60 ("1:60").
 */
export function secondsLabel(seconds) {
  const short = Number(seconds.toFixed(2));
  if (short < 60) return `${short}s`;
  const pad = (n) => String(n).padStart(2, '0');
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${pad(total % 60)}`;
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(total % 60)}`;
}

/** Round time values (in seconds) between 10^lo and 10^hi, kept at least a sixth of the axis apart. */
export function timeTicks(lo, hi) {
  const minGap = (hi - lo) / 6;
  const chosen = [];
  for (const level of TIME_TICK_LEVELS) {
    for (const seconds of level) {
      const u = Math.log10(seconds);
      if (u >= lo && u <= hi && chosen.every((tick) => Math.abs(tick.u - u) >= minGap)) chosen.push({ u, seconds });
    }
  }
  return chosen.sort((a, b) => a.u - b.u).map((tick) => tick.seconds);
}

/**
 * Gridlines for a time axis so short that timeTicks() finds fewer than two round values in it: up to three plain
 * values (in seconds, ascending) from the lower part, the middle and the upper part of the axis between 10^lo and 10^hi.
 *   - every value lies inside the axis;
 *   - every value is one that secondsLabel() prints exactly (hundredths below a minute, whole seconds from
 *     there on), so that a label always says the value its line is drawn at;
 *   - the values are kept at least a sixth of the axis apart, like those of timeTicks().
 * Two significant digits where that leaves two lines, three where it does not.
 */
export function fallbackTimeTicks(lo, hi) {
  if (!(hi > lo)) return [];
  const minGap = (hi - lo) / 6;
  const apart = (a, b) => Math.log10(b) - Math.log10(a) >= minGap;
  const pick = (digits) => {
    const values = new Set();
    for (const fraction of [0.15, 0.5, 0.85]) {
      const rough = Number((10 ** (lo + fraction * (hi - lo))).toPrecision(digits));
      const seconds = rough >= 60 ? Math.round(rough) : Math.round(rough * 100) / 100;
      if (seconds > 0 && Math.log10(seconds) >= lo && Math.log10(seconds) <= hi) values.add(seconds);
    }
    const ticks = Array.from(values).sort((a, b) => a - b);
    // Rounding can push two lines together: the outer ones stay, and the one between them gives way.
    if (ticks.length === 3 && !(apart(ticks[0], ticks[1]) && apart(ticks[1], ticks[2]))) ticks.splice(1, 1);
    if (ticks.length === 2 && !apart(ticks[0], ticks[1])) ticks.pop();
    return ticks;
  };
  const round = pick(2);
  if (round.length >= 2) return round;
  const exact = pick(3);
  return exact.length >= round.length ? exact : round;
}

/** About four round values between lo and hi (whole numbers only when asked for). */
export function linearTicks(lo, hi, wholeNumbers) {
  const span = hi - lo;
  if (!(span > 0)) return [];
  const rough = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  let step = (normalized < 1.5 ? 1 : normalized < 3.5 ? 2 : normalized < 7.5 ? 5 : 10) * magnitude;
  if (wholeNumbers) step = Math.max(1, Math.round(step));
  const ticks = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-6; t += step) ticks.push(Number(t.toFixed(6)));
  return ticks;
}
