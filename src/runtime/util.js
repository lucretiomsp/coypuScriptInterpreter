// Shared Coypu helpers: the asDirt* conversions, element-wise array arithmetic, note-name parsing
// and chord parsing. Pure functions on plain JS values. No Sequencer here (see sequencer.js).

import { Sym, displayString, displayClassName, classOf, printString } from './objects.js';
import { CHORDS } from './coypu-data.js';
import { CoypuRuntimeError } from '../errors.js';

const isStr = (v) => typeof v === 'string' || v instanceof Sym;

// ---------------------------------------------------------------- element-wise arithmetic

/**
 * Coypu's Array + - * (and Pharo's collection arithmetic): a number is applied to every element,
 * an equal-length array element by element.
 */
export function elementwise(a, b, op, selector) {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) throw new CoypuRuntimeError(`Arrays must have the same size for #${selector}`);
    return a.map((x, i) => elementwise(x, b[i], op, selector));
  }
  if (Array.isArray(a)) return a.map((x) => elementwise(x, b, op, selector));
  if (Array.isArray(b)) return b.map((y) => elementwise(a, y, op, selector));
  if (typeof a !== 'number' || typeof b !== 'number') {
    throw new CoypuRuntimeError(`${displayClassName(classOf(typeof a === 'number' ? b : a))} cannot be used in arithmetic (#${selector})`);
  }
  return op(a, b);
}
export const add = (a, b) => elementwise(a, b, (x, y) => x + y, '+');
export const sub = (a, b) => elementwise(a, b, (x, y) => x - y, '-');
export const mul = (a, b) => elementwise(a, b, (x, y) => x * y, '*');

/** Pharo \\ (floored modulo). */
export const mod = (a, n) => ((a % n) + n) % n;

/** Coypu Integer >> modulo: — 1-based wrap: (self - 1 \\ n) + 1. */
export const modulo1 = (i, n) => mod(i - 1, n) + 1;

/** SequenceableCollection >> wrap: — 1-based index that wraps around the collection. */
export function wrap(coll, i) {
  if (coll.length === 0) throw new CoypuRuntimeError('CollectionIsEmpty');
  return coll[mod(i - 1, coll.length)];
}

/** Array >> times: — n repetitions. */
export function repeat(arr, n) {
  const out = [];
  for (let k = 0; k < n; k++) out.push(...arr);
  return out;
}

// ---------------------------------------------------------------- gate counting

/** Array >> trigs: number of elements = 1. */
export const countOnes = (arr) => arr.reduce((n, g) => n + (g === 1 ? 1 : 0), 0);

/** Array >> numberOfGates / Sequencer >> numberOfTrigs: number of elements > 0. */
export const countPositive = (arr) => arr.reduce((n, g) => n + (g > 0 ? 1 : 0), 0);

/** Array >> minDurationBetweenGates: the shortest circular distance between two 1s. */
export function minDurationBetweenGates(arr) {
  const ones = [];
  arr.forEach((g, i) => { if (g === 1) ones.push(i + 1); });
  if (ones.length < 2) return 0;
  let min = arr.length;
  for (let i = 0; i < ones.length - 1; i++) min = Math.min(min, ones[i + 1] - ones[i]);
  return Math.min(min, arr.length - ones[ones.length - 1] + ones[0]);
}

// ---------------------------------------------------------------- asDirt* conversions

/** asDirtArray: Number, String, Symbol -> 1-element Array; Array -> itself. */
export function asDirtArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'number' || isStr(v)) return [v];
  throw new CoypuRuntimeError(`${displayClassName(classOf(v))} doesNotUnderstand: #asDirtArray`);
}

/** asDirtArrayOfValues: Number -> [n]; Array -> itself; String -> its numbers ('0.4 0.8'). */
export function asDirtArrayOfValues(v) {
  if (typeof v === 'string') return asDirtPureNotes(v);
  if (typeof v === 'number' || Array.isArray(v)) return asDirtArray(v);
  throw new CoypuRuntimeError(`${displayClassName(classOf(v))} doesNotUnderstand: #asDirtArrayOfValues`);
}

/**
 * Values for a SuperDirt parameter. Coypu sends `aStringOrArray asDirtArray`, which turns
 * '0.4 0.8' into a single string; CoypuJS parses the numbers so superdough gets numbers.
 */
export function dirtValues(v) {
  return typeof v === 'string' ? asDirtPureNotes(v) : asDirtArray(v);
}

// ---------------------------------------------------------------- Coypu string notation

/** ByteString >> * : 'x' * 3 = 'x x x'. */
export function repeatString(s, n) {
  return Array.from({ length: Math.max(1, n) }, () => s).join(' ');
}

/** ByteString >> / : 'x' / 4 = 'x ~ ~ ~'. */
export function restString(s, n) {
  return [s, ...Array.from({ length: Math.max(0, n - 1) }, () => '~')].join(' ');
}

const toInt = (s) => {
  const m = /-?\d+/.exec(s);
  return m ? Number(m[0]) : null;
};

/**
 * The comma-separated Coypu notation ('36 , 38*2 , -/4 , 41'): expands `x*n` into n copies and
 * `x/n` into x followed by n-1 rests. Answers the space-separated token list and, per comma
 * token, the duration Coypu's asDirtNotes derives from it.
 */
export function expandNotation(str) {
  const tokens = [];
  const durs = [];
  for (const part of str.split(',')) {
    const isRest = part.includes('~') || part.includes('-');
    let expanded = part;
    if (part.includes('*')) {
      const [a, b] = part.split('*');
      const n = toInt(b) ?? 1;
      expanded = repeatString(a.trim(), n);
      if (!isRest) for (let k = 0; k < n; k++) durs.push(1);
    } else if (part.includes('/')) {
      const [a, b] = part.split('/');
      const n = toInt(b) ?? 1;
      expanded = restString(a.trim(), n);
      if (!isRest) durs.push(n);
    } else if (!isRest) {
      durs.push(1);
    }
    tokens.push(...expanded.split(' ').filter(Boolean));
  }
  return { tokens, durs };
}

/** `~` and `-` are rests. */
export const isRestToken = (t) => t === '~' || t === '-';

/** ByteString >> asSeqGates: 0 for a rest token, 1 for anything else. */
export function asSeqGates(str) {
  return str.split(' ').filter(Boolean).map((t) => (isRestToken(t) ? 0 : 1));
}

/** A number token, or a note name ('c4') as a MIDI number. */
function noteToken(t) {
  const n = Number(t);
  if (t !== '' && !Number.isNaN(n)) return n;
  return asMidiNote(t);
}

/**
 * ByteString >> asDirtPureNotes: just the numbers of a notation string, rests dropped.
 * Arrays pass through; CoypuJS also accepts a Number (Coypu's `16 wholes` relies on it) and
 * note names ('c3 g3').
 */
export function asDirtPureNotes(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'number') return [v];
  if (typeof v !== 'string') {
    throw new CoypuRuntimeError(`${displayClassName(classOf(v))} doesNotUnderstand: #asDirtPureNotes`);
  }
  return expandNotation(v).tokens.filter((t) => !isRestToken(t)).map(noteToken);
}

// ---------------------------------------------------------------- note names

const SEMITONES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/**
 * ByteString >> asMidiNote: 'c4' = 60, 'f#3', 'bb2', 'cs5' (TidalCycles s/f), 'c' (octave 4),
 * or a plain number string. Clamped to 0..127.
 */
export function asMidiNote(str) {
  const input = displayString(str).trim().toLowerCase();
  if (/^\d+$/.test(input)) return Math.min(Number(input), 127);
  const noteChar = input[0];
  if (!(noteChar in SEMITONES)) throw new CoypuRuntimeError(`Unknown note: ${noteChar ?? ''}`);
  const rest = input.slice(1);
  const m = /^(.*?)(\d*)$/.exec(rest);
  const accidental = m[1];
  const octave = m[2] === '' ? 4 : Number(m[2]);
  let acc = 0;
  if (['##', 'x', 'ss'].includes(accidental)) acc = 2;
  if (['#', 's'].includes(accidental)) acc = 1;
  if (['b', 'f'].includes(accidental)) acc = -1;
  if (['bb', 'ff'].includes(accidental)) acc = -2;
  return Math.max(0, Math.min(127, (octave + 1) * 12 + SEMITONES[noteChar] + acc));
}

/** Chord class >> notesNamesToNumbers */
export const NOTE_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];

/** ByteString >> asMidiNN: Coypu's older convention, where 'c4' = 72. */
export function asMidiNN(str) {
  const s = displayString(str);
  const octave = /\d+/.exec(s);
  const name = /\D+/.exec(s);
  const base = name ? NOTE_NAMES.indexOf(name[0]) : -1;
  if (!octave || base < 0) throw new CoypuRuntimeError(`${printString(str)} is not a valid note name`);
  return base + (Number(octave[0]) + 2) * 12;
}

// ---------------------------------------------------------------- chords

/** Look a chord name up the way Coypu does (lowercased), falling back to its camelCase keys. */
function chordIntervals(name) {
  const lower = name.toLowerCase();
  if (Object.hasOwn(CHORDS, lower)) return CHORDS[lower];
  const key = Object.keys(CHORDS).find((k) => k.toLowerCase() === lower);
  return key ? CHORDS[key] : null;
}

/**
 * ByteString >> parseChord: 'c-maj' -> #(0 4 7); 'd-min7' -> rooted on D (2); '12-sus4' -> the
 * root as a semitone offset; 'maj7' -> unrooted.
 */
export function parseChord(str) {
  const s = displayString(str);
  let root = '0';
  let chord = s;
  if (s.includes('-')) {
    const parts = s.split('-').filter(Boolean);
    root = parts[0] ?? '0';
    chord = parts[1] ?? '';
  }
  const intervals = chordIntervals(chord);
  if (!intervals) throw new CoypuRuntimeError(`${chord} is not a valid Chord`);
  const numeric = toInt(root);
  if (numeric !== null) return intervals.map((x) => x + numeric);
  // Coypu's own table here omits 'g', which shifts g..b down a semitone; CoypuJS uses all 12.
  const offset = NOTE_NAMES.indexOf(root.toLowerCase());
  if (offset < 0) throw new CoypuRuntimeError(`${root} is not a valid chord root`);
  return intervals.map((x) => x + offset);
}

/** ByteString >> chordsToArrays: 'c-maj a-min' -> #(#(0 4 7) #(9 12 16)). */
export function chordsToArrays(str) {
  return displayString(str).split(' ').filter(Boolean).map(parseChord);
}
