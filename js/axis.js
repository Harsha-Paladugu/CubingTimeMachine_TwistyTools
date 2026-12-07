// Gridlines for the timeline chart. Pure functions, no DOM access.

// Candidate gridlines for the logarithmic time axis, in seconds: the roundest values first.
const TIME_TICK_LEVELS = [
  [1, 10, 60, 600, 3600],
  [0.1, 0.5, 2, 5, 20, 30, 120, 300, 1200, 1800, 7200, 14400, 36000],
  [0.2, 0.3, 0.7, 1.5, 3, 4, 7, 15, 45, 90, 180, 420, 900, 2700, 5400, 10800, 21600],
];

/** 7 -> "7s", 0.5 -> "0.5s", 90 -> "1:30", 5400 -> "1:30:00" */
export function secondsLabel(seconds) {
  if (seconds < 60) return `${Number(seconds.toFixed(2))}s`;
  const pad = (n) => String(n).padStart(2, '0');
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${pad(Math.round(seconds % 60))}`;
  return `${Math.floor(seconds / 3600)}:${pad(Math.round((seconds % 3600) / 60))}:00`;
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
