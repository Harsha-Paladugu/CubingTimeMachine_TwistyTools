// The size of the lists ("Top") and the files they are built from. Pure functions, no DOM access.
//
// The standard file of a region (data/<event>/PL.json) holds what a list of up to meta.topN places needs.
// For longer lists meta.json names the largest size there is (maxTopN) and, per event, the regions that
// have a deeper file for it (the "deep" block, data/<event>/PL.deep.json): a region whose standard file
// already holds everybody who ever had a result has none, and needs none. For "Rank a result" the "everyone"
// block of an event names the kinds of result for which there is a file with everybody's results.
// Data from an older build has none of the three, and the page then works as it did with that data.

import { DEFAULT_TOP } from './input.js';

const DEEP = '.deep';                         // "PL" -> "PL.deep", the name of the deeper file of a region
const ROUND_SIZES = [250, 500, 1000];         // the longer lists that are offered where a full top 100 ends
const WHOLE_UP_TO = 150;                      // a longer list of up to this many rows is still shown whole ...
export const CUT_ROWS = 100;                  // ... and one with more shows this many until all are asked for

/** What an index lists under a key of its own (a name that every object answers to, like "constructor", is no such key). */
const entryOf = (index, key) => (index && typeof index === 'object' && Object.hasOwn(index, key) ? index[key] : undefined);

/** The largest list size the data holds: maxTopN, and where meta.json names none the size of the standard lists. */
export function largestTop(meta) {
  const standard = Number.isInteger(meta?.topN) && meta.topN >= 1 ? meta.topN : DEFAULT_TOP;
  return Number.isInteger(meta?.maxTopN) && meta.maxTopN > standard ? meta.maxTopN : standard;
}

/** The size an empty "Top" field stands for, and the one an address leaves out: 100, where the lists are that long. */
export const standardTop = (meta) => Math.min(DEFAULT_TOP, largestTop(meta));

/**
 * The name of the file a list of `top` places of a region is built from: the standard file ("PL") while that
 * is long enough or the event has no deeper one for the region, else the deeper file ("PL.deep").
 */
export function listFile(meta, eventMeta, regionKey, top) {
  const deeper = top > meta.topN && Boolean(entryOf(eventMeta?.deep, regionKey));
  return deeper ? `${regionKey}${DEEP}` : regionKey;
}

/** Whether a file name is that of a deeper file. */
export const isDeeper = (name) => String(name).endsWith(DEEP);

/** Whether meta.json lists a file of this name for an event: "records", a region ("PL") or its deeper file ("PL.deep"). */
export function fileListed(eventMeta, name) {
  if (!eventMeta) return false;
  if (name === 'records') return Boolean(eventMeta.records);
  if (isDeeper(name)) return Boolean(entryOf(eventMeta.deep, name.slice(0, -DEEP.length)));
  return Boolean(entryOf(eventMeta.regions, name));
}

/** The longer lists offered at the end of a full top 100: the round sizes the data holds, none where it holds none. */
export const longerSizes = (meta) => ROUND_SIZES.filter((size) => size > standardTop(meta) && size <= largestTop(meta));

/**
 * The smallest of the sizes the page offers (the standard one and the round ones) whose list holds `place`,
 * or 0 when no list is that long.
 */
export function sizeFor(place, meta) {
  if (!(place >= 1)) return 0;
  return [standardTop(meta), ...longerSizes(meta)].find((size) => place <= size) || 0;
}

/**
 * How many rows a top N shows at first: 0 for all of them, CUT_ROWS for a long one.
 * A list of the standard size is never cut, however many people share its last place, and a longer one only
 * when it has more than WHOLE_UP_TO rows: a top 120 must not hide twenty rows behind a button.
 */
export const rowLimit = (top, rows) => (top > DEFAULT_TOP && rows > WHOLE_UP_TO ? CUT_ROWS : 0);

/**
 * Whether a typed result can be ranked for an event and a kind of result: only where the data has a file with
 * everybody's results for it. Multi-Blind (old style) is left out although it has one: its results were
 * recorded in two ways over the years, which share no measure, so a typed result has no one place among them.
 */
export const ranksResults = (eventMeta, kind) => Boolean(entryOf(eventMeta?.everyone, kind)) && eventMeta.id !== '333mbo';
