// Cubing Time Machine – the files the statistics are worked out from: reads data/stats/<name>.bin, and the
// files of the solves of everybody's rounds (data/persons/<…>.solves.bin), which are written the same way.
// scripts/stat_columns.py writes these files and describes them; scripts/person_history.py says what a file
// of solves holds. No DOM access.
//
// A file is a line of JSON, a line feed, and one zlib stream per column:
//   {"schema":2,"stats":"333.rounds","columns":[{"name":"pos","type":"u16","code":"planes","count":…,"bytes":…}, …]}

const WIDTH = { u8: 1, u16: 2, i32: 4 };

const fail = (name, what) => {
  throw new Error(`Unexpected content in the file ${name}.bin (${what})`);
};

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The numbers of one column: `raw` is what its stream unpacks to. */
function numbers(raw, { type, code, count }, name) {
  const width = WIDTH[type];
  if (!width || raw.length !== width * count) fail(name, 'a column of another length than it says');
  if (width === 1) return raw;
  const delta = code === 'delta';
  const out = delta || type === 'i32' ? new Int32Array(count) : new Uint16Array(count);
  if (code === 'plain') {                 // the numbers as they are, lowest byte first
    for (let i = 0, at = 0; i < count; i++, at += width) {
      out[i] = width === 2 ? raw[at] | raw[at + 1] << 8 : raw[at] | raw[at + 1] << 8 | raw[at + 2] << 16 | raw[at + 3] << 24;
    }
    return out;
  }
  // Planes: the lowest byte of every number, then the second byte of every number, and so on.
  if (width === 2 && !delta) {
    for (let i = 0; i < count; i++) out[i] = raw[i] | raw[count + i] << 8;
    return out;
  }
  const size = delta ? 4 : width;         // differences are always written as 32-bit numbers
  if (delta && raw.length !== 4 * count) fail(name, 'a column of another length than it says');
  for (let i = 0; i < count; i++) {
    let value = raw[i] | raw[count + i] << 8;
    if (size === 4) value |= raw[2 * count + i] << 16 | raw[3 * count + i] << 24;
    out[i] = value;
  }
  if (!delta) return out;
  // Differences from the number before: twice the difference, or twice its negative less one.
  let last = 0;
  for (let i = 0; i < count; i++) {
    const coded = out[i];
    last = (last + ((coded >>> 1) ^ -(coded & 1))) | 0;
    out[i] = last;
  }
  if (type === 'i32') return out;
  return type === 'u16' ? Uint16Array.from(out) : Uint8Array.from(out);
}

/**
 * Read one file. `buffer` is its content (an ArrayBuffer), `name` what it is called without ".bin", and
 * `wanted` the columns to unpack - all of them when it is left out. Returns { column: values }, the values
 * being a typed array or, for a column of JSON, whatever the text stands for.
 */
export async function readColumns(buffer, name, wanted) {
  const bytes = new Uint8Array(buffer);
  const end = bytes.indexOf(10);
  if (end < 0) fail(name, 'no first line');
  let header;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, end)));
  } catch {
    fail(name, 'a first line that is not JSON');
  }
  if (!header || header.stats !== name || !Array.isArray(header.columns)) fail(name, 'not this file');
  const found = {};
  const pending = [];
  let start = end + 1;
  for (const column of header.columns) {
    const piece = bytes.subarray(start, start + column.bytes);
    start += column.bytes;
    if (!Number.isInteger(column.bytes) || !Number.isInteger(column.count) || piece.length !== column.bytes) fail(name, `the column ${column.name}`);
    if (wanted && !wanted.includes(column.name)) continue;
    pending.push(inflate(piece).then((raw) => {
      found[column.name] = column.type === 'json' ? JSON.parse(new TextDecoder().decode(raw)) : numbers(raw, column, name);
    }, () => fail(name, `the column ${column.name} does not unpack`)));
  }
  await Promise.all(pending);
  return found;
}

/** An attempt as the files write it, back as a raw value: `best` is the best single of its row. */
export function attemptOf(coded, best) {
  // 0 none, 1 DNF, 2 DNS; a solved attempt is 3 plus its distance from the best single of the row, written
  // as twice the distance (or twice its negative less one).
  const c = coded >>> 0;
  return c < 3 ? 0 - c : (best + (((c - 3) >>> 1) ^ -((c - 3) & 1))) | 0;      // 0, never -0
}

/** How many of the ascending numbers values[from .. to) are at most `limit`: where the first larger one is, counted from `from`. */
export function countUpTo(values, limit, from = 0, to = values.length) {
  let low = from;
  let high = to;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[middle] <= limit) low = middle + 1;
    else high = middle;
  }
  return low - from;
}
