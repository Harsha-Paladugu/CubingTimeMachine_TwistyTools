// The timeline: a small line chart of "number one" and "last ranked place" over
// time that doubles as the date slider. Click or drag to pick a day, hover for
// a read-out, arrow keys when focused.
//
// The chart knows nothing about cubing. It is handed a model:
//   {
//     xMin, xMax          day numbers at the left / right edge
//     days                ascending day numbers at which the series change (step lines)
//     series              [{ y: [...] }, { y: [...] }]  plot-unit values, parallel to days (null = gap)
//     yMin, yMax          plot-unit range
//     yTicks              [{ u, label }]
//     rising              true when the lines trend upwards (more is better)
//     labels              [text, text]         direct labels of the two series
//     readout(index)      -> [{ label, value }] for the tooltip
//   }
// and these handlers:
//   onPick(day, stamp, moving)
//                         the visitor picked a day; returns the day that was accepted.
//                         stamp: the time of the input event that did it, as in event.timeStamp;
//                         moving: the pick is part of a drag or of a held key, not a choice of its own
//   bigStep(day, dir)     the day one "big step" before (-1) or after (1) a day
//   limits()              [earliest, latest] day that can be reached at all (may lie outside the drawn range)
//   formatDay(day), formatDayLong(day)

const NS = 'http://www.w3.org/2000/svg';
const MS_PER_DAY = 86400000;
const SLIP_PX = 3;            // a mouse press that moves no further than this is a click, not the start of a drag

function svg(name, attrs, parent) {
  const element = document.createElementNS(NS, name);
  if (attrs) for (const key of Object.keys(attrs)) element.setAttribute(key, attrs[key]);
  if (parent) parent.appendChild(element);
  return element;
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const r1 = (value) => Math.round(value * 10) / 10;

/** Index of the last entry of ascending `days` that is <= day, or -1. */
function indexAt(days, day) {
  let lo = 0;
  let hi = days.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (days[mid] <= day) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Width of an SVG text in pixels (estimated when the browser cannot measure it). */
function textLength(text) {
  let length = 0;
  try {
    length = text.getComputedTextLength();
  } catch {
    length = 0;
  }
  return length || text.textContent.length * 6.6;
}

export function createTimeline(root, handlers) {
  const margin = { top: 28, right: 18, bottom: 24, left: 50 };
  let width = 0;
  let height = 0;
  let model = null;
  let cursorDay = null;
  let hoverDay = null;
  let dragging = false;
  let press = null;           // where a mouse or pen press began, until it has moved far enough to count as a drag
  let touch = null;           // a finger on the chart that has not turned into a drag (yet)
  const fingers = new Set();  // the fingers that are on the chart right now (pointer ids)
  let manyFingers = false;    // a second finger joined: the gesture is not about the date, until every finger is up
  let drawQueued = false;

  root.classList.add('tl');
  root.setAttribute('role', 'slider');
  root.setAttribute('tabindex', '0');
  root.setAttribute('aria-orientation', 'horizontal');

  const canvas = svg('svg', { class: 'tl-svg', 'aria-hidden': 'true', focusable: 'false' }, root);
  const layerGrid = svg('g', null, canvas);
  const layerLines = svg('g', null, canvas);
  const layerHover = svg('g', null, canvas);
  const layerCursorLine = svg('g', null, canvas);
  const layerLabels = svg('g', null, canvas);        // above the cursor line: a label stays readable when the line crosses it
  const layerCursor = svg('g', null, canvas);
  const tooltip = document.createElement('div');
  tooltip.className = 'tl-tooltip';
  tooltip.hidden = true;
  root.appendChild(tooltip);

  const plotWidth = () => Math.max(1, width - margin.left - margin.right);
  const plotHeight = () => Math.max(1, height - margin.top - margin.bottom);
  const px = (day) => margin.left + ((day - model.xMin) / Math.max(1, model.xMax - model.xMin)) * plotWidth();
  const py = (u) => margin.top + (1 - (u - model.yMin) / Math.max(1e-9, model.yMax - model.yMin)) * plotHeight();
  const dayOfX = (x) => model.xMin + ((x - margin.left) / plotWidth()) * (model.xMax - model.xMin);
  const dayAt = (clientX) => {
    const box = root.getBoundingClientRect();
    const fraction = clamp((clientX - box.left - margin.left) / plotWidth(), 0, 1);
    return Math.round(model.xMin + fraction * (model.xMax - model.xMin));
  };
  const usable = () => model && width > 0 && height > 0 && model.xMax > model.xMin;
  const limits = () => {
    const range = handlers.limits ? handlers.limits() : null;
    if (range && range[1] > range[0]) return range;
    return model ? [model.xMin, model.xMax] : [cursorDay, cursorDay];
  };

  // A step line: each value holds until the next change. `null` values are gaps (nothing to draw).
  function stepPath(ys) {
    const { days, xMin, xMax } = model;
    let path = '';
    let penDown = false;
    const first = indexAt(days, xMin);                 // value already in effect at the left edge
    if (first >= 0 && ys[first] != null) {
      path = `M${r1(px(xMin))} ${r1(py(ys[first]))}`;
      penDown = true;
    }
    for (let i = first + 1; i < days.length && days[i] <= xMax; i++) {
      const x = r1(px(days[i]));
      if (ys[i] == null) {
        if (penDown) path += `H${x}`;
        penDown = false;
      } else if (penDown) {
        path += `H${x}V${r1(py(ys[i]))}`;
      } else {
        path += `M${x} ${r1(py(ys[i]))}`;
        penDown = true;
      }
    }
    return penDown ? `${path}H${r1(px(xMax))}` : path;
  }

  /** How far up and down (in pixels) a step line reaches between two days: [top, bottom], or null where it is not drawn. */
  function extentBetween(ys, fromDay, toDay) {
    const { days } = model;
    let top = Infinity;
    let low = -Infinity;
    for (let i = Math.max(0, indexAt(days, fromDay)); i < days.length && days[i] <= toDay; i++) {
      if (ys[i] == null) continue;
      const y = py(ys[i]);
      if (y < top) top = y;
      if (y > low) low = y;
    }
    return low >= top ? [top, low] : null;
  }

  /**
   * Direct labels. Each one is put next to its own line where neither line runs through it and it
   * stays inside the plot; a label that fits nowhere is left out (the legend above the chart names the line too).
   */
  function drawLabels(right, bottom) {
    const lastIndex = model.days.length - 1;
    const lastA = model.series[0].y[lastIndex];
    const lastB = model.series[1].y[lastIndex];
    const upper = lastB != null && (lastA == null || lastB > lastA) ? 1 : 0;
    const placed = [];
    model.series.forEach((series, i) => {
      const firstDefined = series.y.findIndex((value) => value != null);
      if (firstDefined < 0 || !model.labels[i]) return;
      const start = Math.max(model.xMin, model.days[firstDefined]);
      const span = model.xMax - start;
      if (span <= 0) return;
      const text = svg('text', { class: 'tl-label' }, layerLabels);
      text.textContent = model.labels[i];
      const length = textLength(text);
      const isUpper = i === upper;
      // Falling lines leave room above them on the right and below them on the left; rising lines the other way round.
      const rightSide = isUpper !== Boolean(model.rising);
      const fractions = rightSide ? [0.72, 0.6, 0.85, 0.5, 0.4, 0.3, 0.2, 0.1] : [0.3, 0.4, 0.2, 0.5, 0.6, 0.72, 0.85, 0.1];
      const sides = isUpper ? [-1, 1] : [1, -1];       // -1: above its line, 1: below it
      const other = model.series[1 - i].y;
      let spot = null;
      for (const side of sides) {
        for (const fraction of fractions) {
          const anchor = px(start + fraction * span);
          // Kept clear of the right edge: that is where the cursor and its dots sit on the newest day.
          const x0 = clamp(rightSide ? anchor : anchor - length, margin.left + 4, right - length - 14);
          const x1 = x0 + length;
          if (x0 < margin.left || x1 > right) continue;                 // the plot is narrower than the label
          const own = extentBetween(series.y, dayOfX(x0 - 3), dayOfX(x1 + 3));
          if (!own) continue;
          const baseline = side < 0 ? own[0] - 7 : own[1] + 16;
          const box = { x0, x1, top: baseline - 11, bottom: baseline + 4, baseline };
          if (box.top < margin.top - 4 || box.bottom > bottom - 1) continue;
          const crossing = extentBetween(other, dayOfX(x0 - 3), dayOfX(x1 + 3));
          if (crossing && crossing[0] < box.bottom + 2 && crossing[1] > box.top - 2) continue;
          if (placed.some((p) => x0 < p.x1 + 8 && x1 > p.x0 - 8 && box.top < p.bottom + 2 && box.bottom > p.top - 2)) continue;
          spot = box;
          break;
        }
        if (spot) break;
      }
      if (!spot) {
        text.remove();
        return;
      }
      placed.push(spot);
      text.setAttribute('x', r1(spot.x0));
      text.setAttribute('y', r1(spot.baseline));
    });
  }

  function drawStatic() {
    layerGrid.replaceChildren();
    layerLines.replaceChildren();
    layerLabels.replaceChildren();
    if (!usable()) return;
    canvas.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const right = width - margin.right;
    const bottom = height - margin.bottom;

    for (const tick of model.yTicks) {
      // Only inside the plot: a gridline above it would run through the date flag, one below it through the years.
      const exact = py(tick.u);
      if (!(exact >= margin.top - 0.5 && exact <= bottom + 0.5)) continue;
      const y = Math.round(exact) + 0.5;
      svg('line', { class: 'tl-grid', x1: margin.left, x2: right, y1: y, y2: y }, layerGrid);
      svg('text', { class: 'tl-tick', x: margin.left - 8, y: y + 4, 'text-anchor': 'end' }, layerGrid).textContent = tick.label;
    }
    svg('line', { class: 'tl-axis', x1: margin.left, x2: right, y1: bottom + 0.5, y2: bottom + 0.5 }, layerGrid);

    // Year labels: as dense as fits.
    const firstYear = new Date(model.xMin * MS_PER_DAY).getUTCFullYear();
    const lastYear = new Date(model.xMax * MS_PER_DAY).getUTCFullYear();
    const pixelsPerYear = plotWidth() / ((model.xMax - model.xMin) / 365.25);
    const every = [1, 2, 5, 10, 20].find((step) => step * pixelsPerYear >= 46) || 50;
    for (let year = Math.ceil(firstYear / every) * every; year <= lastYear; year += every) {
      const day = Math.round(Date.UTC(year, 0, 1) / MS_PER_DAY);
      if (day < model.xMin || day > model.xMax) continue;
      const x = Math.round(px(day)) + 0.5;
      svg('line', { class: 'tl-axis', x1: x, x2: x, y1: bottom, y2: bottom + 4 }, layerGrid);
      const nearEdge = x > right - 16;
      svg('text', { class: 'tl-tick', x: nearEdge ? right : x, y: bottom + 17, 'text-anchor': nearEdge ? 'end' : 'middle' }, layerGrid)
        .textContent = String(year);
    }

    if (!model.days.length) return;
    model.series.forEach((series, i) => {
      const d = stepPath(series.y);
      if (d) svg('path', { class: `tl-line tl-line-${i + 1}`, d }, layerLines);
    });
    drawLabels(right, bottom);
  }

  function drawCursor() {
    layerCursorLine.replaceChildren();
    layerCursor.replaceChildren();
    if (!usable() || cursorDay == null) return;
    const bottom = height - margin.bottom;
    const x = Math.round(px(clamp(cursorDay, model.xMin, model.xMax))) + 0.5;
    svg('line', { class: 'tl-cursor', x1: x, x2: x, y1: margin.top - 6, y2: bottom }, layerCursorLine);
    const index = indexAt(model.days, cursorDay);
    if (index >= 0) {
      model.series.forEach((series, i) => {
        if (series.y[index] == null) return;
        svg('circle', { class: `tl-dot tl-dot-${i + 1}`, cx: x, cy: r1(py(series.y[index])), r: 4.5 }, layerCursor);
      });
    }
    // The date flag on top of the cursor line.
    const prefix = cursorDay < model.xMin ? '◂ ' : '';
    const flag = svg('g', { class: 'tl-flag' }, layerCursor);
    const box = svg('rect', { y: 3, height: 19 }, flag);
    const text = svg('text', { class: 'tl-flag-text', y: 16.5, 'text-anchor': 'middle' }, flag);
    text.textContent = prefix + handlers.formatDay(cursorDay);
    const flagWidth = textLength(text) + 14;
    const center = clamp(x, flagWidth / 2 + 1, width - flagWidth / 2 - 1);
    box.setAttribute('x', r1(center - flagWidth / 2));
    box.setAttribute('width', r1(flagWidth));
    text.setAttribute('x', r1(center));
  }

  function drawHover() {
    layerHover.replaceChildren();
    if (!usable() || hoverDay == null || dragging) {
      tooltip.hidden = true;
      return;
    }
    const x = Math.round(px(hoverDay)) + 0.5;
    svg('line', { class: 'tl-hover', x1: x, x2: x, y1: margin.top, y2: height - margin.bottom }, layerHover);

    tooltip.replaceChildren();
    const title = document.createElement('div');
    title.className = 'tl-tip-date';
    title.textContent = handlers.formatDay(hoverDay);
    tooltip.appendChild(title);
    const index = indexAt(model.days, hoverDay);
    if (index < 0) {
      const none = document.createElement('div');
      none.className = 'tl-tip-row';
      none.textContent = 'No results yet';
      tooltip.appendChild(none);
    } else {
      model.readout(index).forEach((entry, i) => {
        const row = document.createElement('div');
        row.className = 'tl-tip-row';
        const key = document.createElement('span');
        // The colour of a line only where that line is: no swatch for a series that is not drawn on this day.
        key.className = model.series[i]?.y[index] != null ? `tl-key tl-key-${i + 1}` : 'tl-key';
        const value = document.createElement('strong');
        value.textContent = entry.value;
        const label = document.createElement('span');
        label.className = 'tl-tip-label';
        label.textContent = entry.label;
        row.append(key, value, label);
        tooltip.appendChild(row);
      });
    }
    tooltip.hidden = false;
    const tipWidth = tooltip.offsetWidth;
    let left = x + 12;
    let top = margin.top + 6;
    if (left + tipWidth > width - 4) left = x - 12 - tipWidth;
    if (left < 4) {
      // No room on either side of the pointer: hang the read-out under the chart instead of covering the spot.
      left = clamp(x - tipWidth / 2, 4, Math.max(4, width - tipWidth - 4));
      top = height - 2;
    }
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function updateAria() {
    if (cursorDay == null) return;
    const [earliest, latest] = limits();
    root.setAttribute('aria-valuemin', String(Math.min(earliest, cursorDay)));
    root.setAttribute('aria-valuemax', String(Math.max(latest, cursorDay)));
    root.setAttribute('aria-valuenow', String(cursorDay));
    root.setAttribute('aria-valuetext', handlers.formatDayLong(cursorDay));
  }

  function drawAll() {
    drawStatic();
    drawCursor();
    drawHover();
  }

  /**
   * Tell the page which day was picked and move the cursor at once: several key presses or
   * pointer events can arrive before the page gets round to rendering again.
   * `event` is the input that did it: the page tells a single pick from a moving date by the times of the inputs.
   * `moving` says so outright for a drag and a held key: a browser that is busy hands over only the latest of
   * the pointer moves it has collected, and those can lie far apart in time.
   */
  function pick(day, event, moving = false) {
    const accepted = handlers.onPick(day, event.timeStamp, moving);
    if (!Number.isFinite(accepted) || accepted === cursorDay) return;
    cursorDay = accepted;
    updateAria();
    drawCursor();
  }

  // ── pointer: click / drag picks a day, hovering reads values ──
  const startDrag = (event) => {
    dragging = true;
    hoverDay = null;
    drawHover();
    try {
      root.setPointerCapture(event.pointerId);
    } catch { /* the pointer is already gone */ }
  };
  const stopDrag = (pointerId) => {
    dragging = false;
    press = null;
    try {
      root.releasePointerCapture(pointerId);
    } catch { /* nothing to release */ }
  };
  // Picking a day with the pointer also moves the keyboard focus to the chart: whatever had it before
  // (a date field in the middle of being typed into, say) must not undo the choice when it loses the focus later.
  const takeFocus = () => {
    if (document.activeElement !== root) root.focus({ preventScroll: true });
  };
  root.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      if (event.isPrimary) {                    // the first finger of a new gesture: whatever was left over is void
        fingers.clear();
        manyFingers = false;
      }
      fingers.add(event.pointerId);
      if (fingers.size > 1 || manyFingers) {
        // A second finger (a pinch, or a hand resting on the screen) must not take the date over: the drag of the
        // first one ends where it is, and nothing is picked until every finger has left the chart.
        manyFingers = true;
        if (dragging && touch) stopDrag(touch.id);
        touch = null;
        return;
      }
      if (!usable()) return;
      // A finger may be about to scroll the page: wait until it moves sideways, or lifts, before picking a day.
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, day: cursorDay, dragging: false };
      return;
    }
    if (!usable() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    takeFocus();
    startDrag(event);
    press = { x: event.clientX, y: event.clientY };
    pick(dayAt(event.clientX), event);
  });
  root.addEventListener('pointermove', (event) => {
    if (!usable() || (manyFingers && event.pointerType === 'touch')) return;
    if (touch && event.pointerId === touch.id && !touch.dragging) {
      const dx = Math.abs(event.clientX - touch.x);
      const dy = Math.abs(event.clientY - touch.y);
      if (dx < 8 || dx < dy) return;
      touch.dragging = true;
      takeFocus();
      startDrag(event);
    }
    if (dragging) {
      if (press) {
        // The hand slips a little during a click: that is still one pick, not a drag across several days.
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= SLIP_PX) return;
        press = null;
      }
      pick(dayAt(event.clientX), event, true);
    } else if (event.pointerType !== 'touch') {
      hoverDay = dayAt(event.clientX);
      drawHover();
    }
  });
  const endPointer = (event, cancelled) => {
    if (event.pointerType === 'touch') {
      fingers.delete(event.pointerId);
      if (manyFingers) {                        // no tap, no pick: this gesture had two fingers in it
        if (!fingers.size) manyFingers = false;
        return;
      }
    }
    if (touch && event.pointerId === touch.id) {
      const finger = touch;
      touch = null;
      if (cancelled) {
        // The browser took the gesture over (the page is being scrolled): put back the day the finger found.
        if (finger.dragging && finger.day != null) pick(finger.day, event);
      } else if (!finger.dragging && usable()
        && Math.hypot(event.clientX - finger.x, event.clientY - finger.y) < 12) {
        takeFocus();
        pick(dayAt(event.clientX), event);      // a tap
      }
    }
    if (!dragging) return;
    stopDrag(event.pointerId);
  };
  root.addEventListener('pointerup', (event) => endPointer(event, false));
  root.addEventListener('pointercancel', (event) => endPointer(event, true));
  root.addEventListener('pointerleave', () => {
    if (dragging) return;
    hoverDay = null;
    drawHover();
  });

  // ── keyboard: behaves like a slider ──
  root.addEventListener('keydown', (event) => {
    if (!model || cursorDay == null || event.altKey || event.ctrlKey || event.metaKey) return;
    const [earliest, latest] = limits();
    let next;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown': next = cursorDay - (event.shiftKey ? 7 : 1); break;
      case 'ArrowRight':
      case 'ArrowUp': next = cursorDay + (event.shiftKey ? 7 : 1); break;
      case 'PageDown': next = handlers.bigStep(cursorDay, -1); break;
      case 'PageUp': next = handlers.bigStep(cursorDay, 1); break;
      // Home: the left edge of the chart first, then the earliest day there is.
      case 'Home': next = cursorDay > model.xMin ? model.xMin : earliest; break;
      case 'End': next = latest; break;
      default: return;
    }
    event.preventDefault();
    pick(next, event, event.repeat);
  });

  const queueDraw = () => {
    if (drawQueued) return;
    drawQueued = true;
    const run = () => {
      if (!drawQueued) return;
      drawQueued = false;
      drawAll();
    };
    requestAnimationFrame(run);
    setTimeout(run, 200);       // a tab in the background gets no animation frames
  };
  const measure = () => {
    const box = root.getBoundingClientRect();
    const w = Math.round(box.width);
    const h = Math.round(box.height);
    if (w === width && h === height) return;
    width = w;
    height = h;
    queueDraw();
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(root);
  else window.addEventListener('resize', measure);
  measure();
  // Labels are placed by measuring their text; measure again when a font arrives after the first drawing.
  document.fonts?.ready?.then(() => {
    if (model) queueDraw();
  }).catch(() => {});

  /** Without anything to chart the slider is switched off: nothing to operate, so nothing to tab to. */
  const syncOperable = () => {
    root.setAttribute('tabindex', model ? '0' : '-1');
    if (model) root.removeAttribute('aria-disabled');
    else root.setAttribute('aria-disabled', 'true');
  };
  syncOperable();

  return {
    setModel(next) {
      model = next;
      hoverDay = null;
      syncOperable();
      updateAria();
      drawAll();
    },
    setCursor(day) {
      if (day === cursorDay) return;
      cursorDay = day;
      updateAria();
      drawCursor();
    },
  };
}
