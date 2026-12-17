// Cubing Time Machine – a small line chart for the further statistics: up to eight series over the days, drawn
// as SVG at the width of its box, with a line and a note that follow the pointer. The colours are the eight
// slots of css/stats.css, always in the same order - a series keeps the colour of its position when another has
// nothing to show; the legend and the table of the page say the same in words.

import { esc } from './site.js';
import { yearOf, startOfYear, formatMedium } from '../core/dates.js';

const MAX_SERIES = 8;

function niceStep(span, parts) {
  const rough = span / parts;
  const power = 10 ** Math.floor(Math.log10(rough));
  const digit = rough / power;
  return (digit > 5 ? 10 : digit > 2 ? 5 : digit > 1 ? 2 : 1) * power;
}

function yTicks(lo, hi, log, whole) {
  const ticks = [];
  if (log) {
    for (let power = 10 ** Math.floor(Math.log10(lo)); power <= hi; power *= 10) {
      for (const digit of hi / lo > 1000 ? [1] : [1, 2, 5]) if (power * digit >= lo && power * digit <= hi) ticks.push(power * digit);
    }
    return ticks;
  }
  const step = Math.max(niceStep(hi - lo || 1, 4), whole ? 1 : 0);
  for (let tick = Math.ceil(lo / step) * step; tick <= hi + step * 1e-9; tick += step) ticks.push(Math.round(tick * 1e6) / 1e6);
  return ticks;
}

/** The value of a series on a day: that of its last point by then (null before the first one). */
export function valueAt(points, day) {
  let found = null;
  for (const point of points) {
    if (point[0] > day) break;
    found = point[1];
  }
  return found;
}

/**
 * Draw a chart into `box`, and again whenever the box changes its width.
 *   series    [{ name, points: [[day, y], ...] }], the points in the order of the days
 *   yFormat   how a value is written (axis and note)
 *   yLog      a logarithmic axis (for values that span several powers of ten)
 *   yFlip     small values on top (places: the first is the highest)
 *   yWhole    the axis only has whole numbers
 *   yTicks    (lowest, highest) => the values the axis names, for a page that knows rounder ones than 1, 2 and 5
 *   yPad      room above the largest and below the smallest value, as a share of what lies between them (0.04),
 *             so that a line that stays at the smallest value does not lie on the axis
 *   step      a series keeps its value until its next point (bests, counts) rather than sloping towards it
 *   until     the day the lines of a step chart are drawn up to (the last day of the data)
 */
export function drawChart(box, options) {
  const series = options.series.slice(0, MAX_SERIES).map((item, slot) => ({ ...item, slot: slot + 1 })).filter((item) => item.points.length > 0);
  const yFormat = options.yFormat || String;
  const render = () => {
    if (series.length === 0) {
      box.innerHTML = '';
      return;
    }
    const width = Math.max(300, box.clientWidth || 700);
    const height = width < 520 ? 230 : 320;
    const labelled = series.length <= 4 && width >= 560;
    const frame = { left: 54, right: labelled ? 128 : 12, top: 10, bottom: 26 };
    const days = series.flatMap((item) => item.points.map((point) => point[0]));
    const values = series.flatMap((item) => item.points.map((point) => point[1]));
    const firstDay = Math.min(...days);
    const lastDay = Math.max(options.until || 0, ...days);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    if (lo === hi) {
      lo = options.yLog ? lo / 2 : lo - 1;
      hi += 1;
    }
    if (options.yPad && options.yLog) {
      const factor = (hi / lo) ** options.yPad;
      lo /= factor;
      hi *= factor;
    } else if (options.yPad) {
      const room = (hi - lo) * options.yPad;
      lo -= room;
      hi += room;
    }
    const scale = options.yLog ? Math.log10 : (value) => value;
    const x = (day) => frame.left + ((day - firstDay) / Math.max(1, lastDay - firstDay)) * (width - frame.left - frame.right);
    const y = (value) => {
      const part = (scale(value) - scale(lo)) / (scale(hi) - scale(lo));
      return options.yFlip ? frame.top + part * (height - frame.top - frame.bottom) : height - frame.bottom - part * (height - frame.top - frame.bottom);
    };

    let svg = `<svg class="plot-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(options.label || 'Chart')}">`;
    // A span too short for two round values of its kind gets the plain steps between its ends.
    let ticks = options.yTicks ? options.yTicks(lo, hi) : yTicks(lo, hi, options.yLog, options.yWhole);
    if (ticks.length < 2) ticks = yTicks(lo, hi, false, options.yWhole);
    for (const tick of ticks) {
      svg += `<line class="plot-grid" x1="${frame.left}" x2="${width - frame.right}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}"/>`
        + `<text class="plot-tick" x="${frame.left - 8}" y="${(y(tick) + 4).toFixed(1)}" text-anchor="end">${esc(yFormat(tick))}</text>`;
    }
    // Every year, second or fifth one is named, or fewer where the chart is too narrow for their names side by side.
    const years = yearOf(lastDay) - yearOf(firstDay);
    const wanted = years > 24 ? 5 : years > 10 ? 2 : 1;
    const room = Math.max(2, Math.floor((width - frame.left - frame.right) / 36));
    const everyYear = [1, 2, 5, 10, 20, 50].find((every) => every >= wanted && years / every <= room) || 100;
    for (let year = yearOf(firstDay) + 1; year <= yearOf(lastDay); year++) {
      if (year % everyYear !== 0) continue;
      const at = x(startOfYear(year));
      svg += `<line class="plot-axis" x1="${at.toFixed(1)}" x2="${at.toFixed(1)}" y1="${height - frame.bottom}" y2="${height - frame.bottom + 4}"/>`
        + `<text class="plot-tick" x="${at.toFixed(1)}" y="${height - 8}" text-anchor="middle">${year}</text>`;
    }
    svg += `<line class="plot-axis" x1="${frame.left}" x2="${width - frame.right}" y1="${height - frame.bottom}" y2="${height - frame.bottom}"/>`;

    const ends = [];
    series.forEach((item) => {
      let path = '';
      item.points.forEach(([day, value], i) => {
        if (i === 0) path += `M${x(day).toFixed(1)} ${y(value).toFixed(1)}`;
        else path += options.step ? `H${x(day).toFixed(1)}V${y(value).toFixed(1)}` : `L${x(day).toFixed(1)} ${y(value).toFixed(1)}`;
      });
      const last = item.points[item.points.length - 1];
      const endDay = options.step ? lastDay : last[0];
      if (options.step) path += `H${x(endDay).toFixed(1)}`;
      svg += `<path class="plot-line s${item.slot}" d="${path}"/><circle class="plot-dot s${item.slot}" cx="${x(endDay).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="3.5"/>`;
      ends.push({ name: item.name, at: y(last[1]) });
    });
    if (labelled) {
      // The names stand at the ends of their lines, pushed apart where two ends are close.
      ends.sort((a, b) => a.at - b.at);
      for (let i = 1; i < ends.length; i++) ends[i].at = Math.max(ends[i].at, ends[i - 1].at + 15);
      for (const end of ends) {
        svg += `<text class="plot-label" x="${width - frame.right + 9}" y="${(end.at + 4).toFixed(1)}">${esc(end.name.length > 17 ? `${end.name.slice(0, 16)}…` : end.name)}</text>`;
      }
    }
    svg += `<line class="plot-cross" y1="${frame.top}" y2="${height - frame.bottom}" x1="0" x2="0" visibility="hidden"/></svg>`;
    box.innerHTML = `${svg}<div class="plot-tip" hidden></div>`;

    const cross = box.querySelector('.plot-cross');
    const tip = box.querySelector('.plot-tip');
    const svgBox = box.querySelector('svg');
    const leave = () => {
      cross.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
    svgBox.addEventListener('pointerleave', leave);
    svgBox.addEventListener('pointermove', (event) => {
      const at = event.clientX - svgBox.getBoundingClientRect().left;
      if (at < frame.left || at > width - frame.right) {
        leave();
        return;
      }
      const day = Math.round(firstDay + ((at - frame.left) / (width - frame.left - frame.right)) * (lastDay - firstDay));
      cross.setAttribute('x1', at);
      cross.setAttribute('x2', at);
      cross.setAttribute('visibility', 'visible');
      tip.innerHTML = `<strong>${esc(formatMedium(day))}</strong>` + series.map((item) => {
        const value = valueAt(item.points, day);
        return value === null ? '' : `<span><i class="swatch s${item.slot}"></i>${esc(item.name)}: ${esc(yFormat(value))}</span>`;
      }).join('');
      tip.hidden = false;
      tip.style.left = `${Math.min(at + 12, width - 190)}px`;
    });
  };
  box.plotRender = render;
  if (!box.plotWatch && typeof ResizeObserver === 'function') {
    let known = box.clientWidth;
    box.plotWatch = new ResizeObserver(() => {
      if (box.clientWidth !== known) {
        known = box.clientWidth;
        box.plotRender();
      }
    });
    box.plotWatch.observe(box);
  }
  render();
}

/** The legend of a chart: the same colours in the same order, with the names. A series without a name is left out. */
export function legendHtml(names) {
  return names.slice(0, MAX_SERIES).map((name, index) => (name ? `<span class="legend-item"><i class="swatch s${index + 1}"></i>${esc(name)}</span>` : '')).join('');
}
