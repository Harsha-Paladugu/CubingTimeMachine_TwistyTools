// Cubing Time Machine – the page about the site (about.html). The page is written out in full, so that it reads
// without a script; this adds how new the data is. scripts/front_index.mjs writes its numbers and its subjects.

import { $, start } from '../ui/kit.js';
import { pendingCompetitions } from '../ui/site.js';
import { formatDate } from '../core/dates.js';

start((meta) => {
  const newest = Number.isInteger(meta.lastResultDay) ? meta.lastResultDay : meta.lastDay;
  $('fresh').textContent = `Newest results: ${formatDate(newest)}.`;
  $('fresh').hidden = false;
  const note = pendingCompetitions(meta.pending);
  if (note) {
    $('pending').textContent = note;
    $('pending').hidden = false;
  }
}, false);
