// The rhythm library: Integer rhythm generators, Array transforms, the String pattern notations
// (hexBeat, asDirtNotes, asDirtIndex, asDirtSounds, Mondo) and `Rhythm list`.
// Ported from Coypu's Integer, SmallInteger, Array, ByteString, ByteSymbol and Rhythm source.

import { defineMethods, defineClass, sym, displayString, send, runtime } from './objects.js';
import { PDictionary } from './dictionary.js';
import { RHYTHM_COMMENTS } from './coypu-data.js';
import { Sequencer, asRhythm, arrayAsSeq, setNotes, setSounds, offsetGates } from './sequencer.js';
import {
  add, sub, mul, repeat, countOnes, countPositive, minDurationBetweenGates, modulo1, wrap,
  asDirtPureNotes, asSeqGates, expandNotation, isRestToken, asMidiNote,
} from './util.js';
import { CoypuRuntimeError } from '../errors.js';

// ---------------------------------------------------------------- Integer rhythm generators

function steps(n, selector) {
  if (!Number.isInteger(n) || n < 0) throw new CoypuRuntimeError(`#${selector} needs a positive Integer receiver`);
  return n;
}

/** Tile `pattern` over n steps, as Coypu's `(0 to: self - 1) collect: [ ... rem: ... ]`. */
const tile = (n, pattern) => Array.from({ length: n }, (_, i) => pattern[i % pattern.length]);

/** The fixed-pattern rhythms: Integer >> name and (where Coypu has one) Integer >> name: notes. */
const PATTERNS = {
  adowa: [0, 0, 0, 1, 0, 1, 0, 1],
  aksak: [1, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  banda: [1, 0, 1, 1, 0, 1, 1, 0],
  bembe: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  bomba: [1, 0, 0, 1, 1, 1, 1, 0],
  bossa: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
  claveSon: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
  cumbiaClave: [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
  gahu: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
  plena: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0],
  rumba: [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
  shiko: [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
  sikyi: [0, 0, 0, 1, 0, 1, 0, 1],
  soukous: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0],
  tresillo: [1, 0, 0, 1, 0, 0, 1, 0],
  trueAksak: [1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0],
  tumbao: [1, 0, 0, 1, 1, 0, 1, 0],
  // pulse rhythms, written as their 4-step cell: (i rem: 4) = 1, = 3, ...
  downbeats: [1, 0, 0, 0],
  upbeats: [0, 0, 1, 0],
  quavers: [1, 0, 1, 0],
};

// Coypu has no `bomba:`, `cumbiaClave:`, `gahu:`, ... (its bomba: is broken), so those stay
// doesNotUnderstand, as the docs show on purpose.
export const WITH_NOTES = [
  'adowa', 'aksak', 'banda', 'bembe', 'bossa', 'claveSon', 'downbeats', 'quavers', 'rumba',
  'shiko', 'tresillo', 'tumbao', 'upbeats',
];

/** String of 0-9a-f hex digits -> gates, 4 bits per digit (ByteString >> hexBeat). */
export function hexGates(str) {
  const s = displayString(str);
  const out = [];
  for (const ch of s) {
    const v = Number.parseInt(ch, 16);
    if (Number.isNaN(v)) throw new CoypuRuntimeError(`'${ch}' is not a hexadecimal digit in hexBeat`);
    for (let bit = 3; bit >= 0; bit--) out.push((v >> bit) & 1);
  }
  return asRhythm(out);
}
export const hexBeat = (str) => arrayAsSeq(hexGates(str));

/** '8000' hexBeat * n with the given durations / gate times (wholes, semibreves, breves, ...). */
function longNotes(n, hex, duration, gateTime) {
  const seq = send(hexBeat(hex), '*', [n]);
  seq.durations = [duration];
  if (gateTime !== undefined) seq.gateTimes = [gateTime];
  return seq;
}

function stepsFermata(n) {
  const gates = new Array(n).fill(0);
  if (n > 0) gates[0] = 1;
  const seq = arrayAsSeq(asRhythm(gates));
  seq.durations = [n];
  seq.gateTimes = [1];
  return seq;
}

const integerRhythms = {};
for (const [name, pattern] of Object.entries(PATTERNS)) {
  integerRhythms[name] = function () { return arrayAsSeq(asRhythm(tile(steps(this, name), pattern))); };
}
for (const name of WITH_NOTES) {
  integerRhythms[`${name}:`] = function (notes) {
    const seq = arrayAsSeq(asRhythm(tile(steps(this, name), PATTERNS[name])));
    seq.notes = asDirtPureNotes(notes);
    return seq;
  };
}

Object.assign(integerRhythms, {
  semiquavers() { return arrayAsSeq(asRhythm(new Array(steps(this, 'semiquavers')).fill(1))); },
  'semiquavers:'(notes) {
    const seq = arrayAsSeq(asRhythm(new Array(steps(this, 'semiquavers:')).fill(1)));
    seq.notes = asDirtPureNotes(notes);
    return seq;
  },
  trigs() { return arrayAsSeq(asRhythm(new Array(steps(this, 'trigs')).fill(1))); },
  rests() { return arrayAsSeq(asRhythm(new Array(steps(this, 'rests')).fill(0))); },
  randomTrigs() {
    return arrayAsSeq(asRhythm(Array.from({ length: steps(this, 'randomTrigs') }, () => Math.round(runtime.random()))));
  },
  'randomTrigsWithProbability:'(p) {
    const n = steps(this, 'randomTrigsWithProbability:');
    return arrayAsSeq(asRhythm(Array.from({ length: n }, () => (runtime.random() < p / 100 ? 1 : 0))));
  },
  // Coypu's jungle rhythms are fixed 32-step patterns whatever the receiver
  jungleKick() { return arrayAsSeq(hexGates('88000000')); },
  jungleSnare() { return arrayAsSeq(hexGates('00820820')); },
  jungleRim() { return arrayAsSeq(hexGates('00145145')); },
  // receiver = number of long notes (one per bar of their length)
  wholes() { return longNotes(steps(this, 'wholes'), '8000', 16); },
  'wholes:'(notes) { return setNotes(longNotes(steps(this, 'wholes:'), '8000', 16), asDirtPureNotes(notes)); },
  semibreves() { return longNotes(steps(this, 'semibreves'), '8000', 16, 0.98); },
  'semibreves:'(notes) { return setNotes(longNotes(steps(this, 'semibreves:'), '8000', 16), asDirtPureNotes(notes)); },
  breves() { return longNotes(steps(this, 'breves'), '80000000', 32, 0.97); },
  'breves:'(notes) { return setNotes(longNotes(steps(this, 'breves:'), '80000000', 32, 0.97), notes); },
  longa() { return longNotes(steps(this, 'longa'), '8000000000000000', 64, 0.98); },
  maxima() { return longNotes(steps(this, 'maxima'), '80000000000000000000000000000000', 128, 0.99); },
  stepsFermata() { return stepsFermata(steps(this, 'stepsFermata')); },
  barsFermata() { return stepsFermata(steps(this, 'barsFermata') * 16); },
  randomRhythm() {
    const names = Object.keys(RHYTHM_COMMENTS).filter((s) => !s.includes(':'));
    return send(this, names[Math.floor(runtime.random() * names.length)]);
  },
});

defineMethods('Integer', {
  ...integerRhythms,

  // tempo and length
  bars() { return this * 16; }, // SmallInteger >> bars: number of 16th steps in self bars

  // array builders
  asRisingArray() { return Array.from({ length: this }, (_, i) => i + 1); },
  asFallingArray() { return Array.from({ length: this }, (_, i) => this - i); },
  'copiesOf:'(x) { return new Array(this).fill(x); },
  'copiesOfEach:'(arr) { return arr.flatMap((x) => new Array(this).fill(x)); },
  'modulo:'(n) { return modulo1(this, n); },
  'spreadOver:'(n) { return Array.from({ length: n + 1 }, (_, i) => (this * i) / n); },
  saw() { return Array.from({ length: this }, (_, i) => (this === 1 ? 0 : i / (this - 1))); },
  triangle() {
    const half = this / 2;
    const up = Array.from({ length: half }, (_, i) => (half === 1 ? 0 : i / (half - 1)));
    return [...up, ...[...up].reverse()];
  },
  semitonesToSpeed() { return 2 ** (this / 12); },
  dirtNoteToSpeed() { return 2 ** (this / 12); },
});

defineMethods('Number', {
  // Number >> bpm: duration in seconds of one 16th step at self beats per minute
  bpm() { return 60 / this / 4; },
  midiNoteToFreq() { return 440 * 2 ** ((this - 69) / 12); },
  asDirtArray() { return [this]; },
  asDirtArrayOfValues() { return [this]; },
});

// ---------------------------------------------------------------- Array

/** Array >> euclidean: Bresenham-style distribution of (self at: 1) onsets over (self at: 2) steps. */
export function euclidean(onsets, pulses) {
  const out = [];
  let previous = null;
  for (let i = 0; i < pulses; i++) {
    const current = Math.trunc((i * onsets) / pulses);
    out.push(current !== previous ? 1 : 0);
    previous = current;
  }
  return out;
}

/** Array >> asNotes: MIDI notes with 0 as rests -> a Sequencer (nested arrays are flattened). */
function asNotes(arr) {
  const all = arr.flatMap((x) => (Array.isArray(x) ? x : [x]));
  const seq = arrayAsSeq(all.map((x) => (x !== 0 ? 1 : 0)));
  seq.notes = all.filter((x) => x !== 0);
  return seq;
}

defineMethods('Array', {
  '+'(x) { return add(this, x); },
  '-'(x) { return sub(this, x); },
  '*'(x) { return mul(this, x); },
  '@'(rootAndOctaves) {
    const [root, octaves] = rootAndOctaves;
    const out = [];
    for (let i = 0; i <= octaves; i++) out.push(...add(this, root + i * 12));
    return out;
  },
  'root:octaves:'(root, octaves) {
    const out = [];
    for (let i = 0; i <= octaves; i++) out.push(...add(this, root + i * 12));
    return out;
  },
  asRhythm() { return asRhythm(this); },
  asSeq() { return arrayAsSeq(this); },
  asNotes() { return asNotes(this); },
  euclidean() {
    const [onsets, pulses] = this;
    if (!Number.isInteger(onsets) || !Number.isInteger(pulses) || pulses < 0) {
      throw new CoypuRuntimeError('euclidean expects #(onsets steps) with two Integers');
    }
    return arrayAsSeq(asRhythm(euclidean(onsets, pulses)));
  },
  // Coypu's Array >> offset: shifts by n - 1 (an off-by-one); CoypuJS shifts by n like Sequencer >> offset:
  'offset:'(n) { return offsetGates(this, n); },
  'times:'(n) { return repeat(this, n); },
  reverse() { return [...this].reverse(); },
  trigs() { return countOnes(this); },
  numberOfGates() { return countPositive(this); },
  minDurationBetweenGates() { return minDurationBetweenGates(this); },
  'wrap:'(i) { return wrap(this, i); },
  'of:'(other) { return this.map((i) => send(other, 'at:', [i])); },
  'into:'(other) { return this.map((i) => (i !== 0 ? other[Math.min(i, other.length) - 1] : 0)); },
  asSeries() { return Array.from({ length: Math.round(this[1]) - Math.round(this[0]) + 1 }, (_, i) => Math.round(this[0]) + i); },
  'innestedWithTrigs:'(other) {
    for (let i = 0; i < this.length; i++) this[i] = Math.min(1, this[i] + other[i]);
    return this;
  },
  'and:'(notes) {
    const seq = new Sequencer();
    seq.gates = this;
    seq.notes = notes;
    return seq;
  },
  'and:and:'(notes, durations) {
    const seq = new Sequencer();
    seq.gates = this;
    seq.notes = notes;
    seq.durations = asDirtPureNotes(durations);
    return seq;
  },
  asDirtArray() { return this; },
  asDirtArrayOfValues() { return this; },
  asDirtPureNotes() { return this; },
  isSequencer() { return false; },
  asCycleDurations() { return cycleDurations(this, 1); },
});

function cycleDurations(arr, fraction) {
  const part = fraction / arr.length;
  return arr.flatMap((x) => (Array.isArray(x) ? cycleDurations(x, part) : [part]));
}

defineMethods('Rhythm', {
  'notes:'(notes) {
    const seq = new Sequencer();
    seq.gates = this;
    return setNotes(seq, notes);
  },
  asDirtArray() { return [...this]; },
});

// ---------------------------------------------------------------- Rhythm class

defineClass('Rhythm', {
  classSide: {
    /** Rhythm list: every <rhythmCreation> selector with its comment. */
    list() {
      return new PDictionary(Object.entries(RHYTHM_COMMENTS).map(([k, v]) => [sym(k), v]));
    },
    'new:'(n) { return asRhythm(new Array(n).fill(null)); },
    'random:'(n) {
      return Array.from({ length: n }, () => runtime.random().toFixed(2));
    },
  },
});

// ---------------------------------------------------------------- Symbol

/** ByteSymbol >> asRhythm: 16 steps of the named rhythm, or 16 rests for an unknown name. */
function symbolRhythm(s, n = 16) {
  if (Object.hasOwn(RHYTHM_COMMENTS, s.name) && !s.name.includes(':')) return send(n, s.name);
  return send(n, 'rests');
}

defineMethods('Symbol', {
  asRhythm() { return symbolRhythm(this); },
  ritmo() { return send(16, this.name); },
  asDirtArray() { return [this]; },
});

// ---------------------------------------------------------------- String patterns

/** Sample index from a sound token: SuperDirt reads `bd:3` as n = 3 (PerformerSuperDirt). */
const soundIndex = (token) => {
  const i = token.indexOf(':');
  return i < 0 ? 0 : Number.parseInt(token.slice(i + 1), 10) || 0;
};
const soundName = (token) => (token.includes(':') ? token.slice(0, token.indexOf(':')) : token);

/** ByteString >> asDirtNotes: '36 , 38 , -/4 , c4' -> a Sequencer with those notes and rests. */
function asDirtNotes(str) {
  const { tokens, durs } = expandNotation(str);
  const notes = tokens.filter((t) => !isRestToken(t)).map((t) => asMidiNote(t));
  const seq = arrayAsSeq(asSeqGates(tokens.join(' ')));
  seq.notes = notes;
  seq.dirtMessage.set('n', notes);
  seq.durations = durs.length ? durs : [1];
  return seq;
}

/** ByteString >> asDirtIndex: like asDirtNotes, but the numbers are sample indexes. */
function asDirtIndex(str) {
  const { tokens } = expandNotation(str);
  const indexes = tokens.filter((t) => !isRestToken(t)).map(Number);
  const seq = arrayAsSeq(asSeqGates(tokens.join(' ')));
  seq.extraParams.set(sym('Index'), indexes);
  seq.dirtMessage.set('n', indexes);
  return seq;
}

/** ByteString >> asDirtLevel: like asDirtNotes, but the numbers are levels. */
function asDirtLevel(str) {
  const { tokens, durs } = expandNotation(str);
  const levels = tokens.filter((t) => !isRestToken(t)).map(Number);
  const seq = arrayAsSeq(asSeqGates(tokens.join(' ')));
  seq.notes = new Array(seq.trigs).fill(60);
  seq.durations = durs.length ? durs : [1];
  seq.extraParams.set(sym('ULevel'), levels);
  return seq;
}

/** ByteString >> asDirtSounds: 'bd sd:2 ~ hh' -> one sound per trig, with SuperDirt indexes. */
function asDirtSounds(str) {
  const { tokens } = expandNotation(str);
  const hits = tokens.filter((t) => !isRestToken(t));
  const seq = arrayAsSeq(asSeqGates(tokens.join(' ')));
  setSounds(seq, hits.map(soundName), hits.map(soundIndex));
  for (const name of hits.map(soundName)) {
    seq.phaustoGateDestinations.push(`${name}Trigger`);
    seq.phaustoNoteDestinations.push(`${name}Freq`);
  }
  return seq;
}

// ---- Mondo mini-notation ('bd [sd sd] <cp hh>*2 sd/4')

/** MondoAlternation: `<a b c>` picks a different choice each cycle; `*N` fires N times a cycle. */
export class MondoAlternation {
  static pharoClass = 'MondoAlternation';
  constructor(choices, speed = 1) {
    this.choices = choices;
    this.speed = speed;
  }
  chooseForCycle(cycle, slot) {
    return this.choices[((cycle - 1) * this.speed + (slot - 1)) % this.choices.length];
  }
  printString() { return `a MondoAlternation(${this.choices.join(' ')})`; }
}

/** ByteString >> splitTopLevelSlots: split on spaces outside [ ] and < >. */
export function splitTopLevelSlots(s) {
  const count = (c) => [...s].filter((x) => x === c).length;
  if (count('[') !== count(']')) throw new CoypuRuntimeError(`Unbalanced [ ] in: ${s}`);
  if (count('<') !== count('>')) throw new CoypuRuntimeError(`Unbalanced < > in: ${s}`);
  const slots = [];
  let current = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '[' || ch === '<') depth++;
    if (ch === ']' || ch === '>') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (current.trim()) slots.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) slots.push(current.trim());
  return slots;
}

/** ByteString >> parseMondoAlternation: '<bd cp>' or '<bd cp>*4' -> leaves. */
function parseAlternation(s) {
  const star = s.lastIndexOf('*');
  const closed = s.lastIndexOf('>');
  const speed = star > closed ? Number.parseInt(s.slice(star + 1), 10) || 1 : 1;
  const inner = s.slice(1, closed);
  const alt = new MondoAlternation(splitTopLevelSlots(inner), speed);
  return Array.from({ length: speed }, (_, i) => ({ key: '<alt>', value: { alt, slot: i + 1 } }));
}

/**
 * ByteString >> parseMondoLeaves: the leaves of one slot. A leaf is { key, value } where value is
 * the cycle divisor (`sd/4` fires every 4th cycle) or an alternation reference.
 */
export function parseMondoLeaves(slot) {
  let inner = slot.trim();
  if (inner.startsWith('[') && inner.endsWith(']')) inner = inner.slice(1, -1).trim();
  const leaves = [];
  for (const s of splitTopLevelSlots(inner)) {
    if (s.startsWith('<')) {
      leaves.push(...parseAlternation(s));
    } else if (s.includes('[')) {
      const closed = s.lastIndexOf(']');
      const star = s.indexOf('*', closed);
      const slash = s.indexOf('/', closed);
      if (star >= 0) {
        const sub = parseMondoLeaves(s.slice(0, star));
        const n = Number.parseInt(s.slice(star + 1), 10) || 1;
        for (let k = 0; k < n; k++) leaves.push(...sub);
      } else if (slash >= 0) {
        // '[sd sd sd]/4': the whole group every 4th cycle
        const divisor = Number.parseInt(s.slice(slash + 1), 10) || 1;
        leaves.push(...parseMondoLeaves(s.slice(0, slash)).map((l) => (
          typeof l.value === 'number' ? { ...l, value: l.value * divisor } : l)));
      } else {
        leaves.push(...parseMondoLeaves(s));
      }
    } else if (s.includes('*')) {
      const [key, n] = s.split('*');
      for (let k = 0; k < (Number.parseInt(n, 10) || 1); k++) leaves.push({ key, value: 1 });
    } else if (s.includes('/')) {
      const [key, n] = s.split('/');
      leaves.push({ key, value: Number.parseInt(n, 10) || 1 });
    } else {
      leaves.push({ key: s, value: 1 });
    }
  }
  return leaves;
}

const isAltLeaf = (leaf) => typeof leaf.value === 'object';

/** ByteString >> asMondoPatternDo: the shared parser. `resolve(leaf)` gives each trig's raw value. */
function mondoPattern(str, resolve) {
  const slots = splitTopLevelSlots(displayString(str));
  const gates = [];
  const raw = [];
  const cycleLengths = [];
  const divisors = [];
  for (const slot of slots) {
    const leaves = parseMondoLeaves(slot);
    for (const leaf of leaves) {
      cycleLengths.push(slots.length * leaves.length);
      divisors.push(isAltLeaf(leaf) ? 1 : leaf.value);
      if (isRestToken(leaf.key)) gates.push(0);
      else {
        gates.push(1);
        raw.push(resolve(leaf));
      }
    }
  }
  const seq = arrayAsSeq(gates);
  seq.rawNotes = raw;
  seq.notes = raw;
  seq.cycleLengths = cycleLengths;
  seq.divisors = divisors;
  seq.player = 'cyclic';
  return seq;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a / gcd(a, b)) * b;

/**
 * ByteString >> precomputeResolvedCyclesFor: flatten the alternations into one notes/gates
 * array per cycle, so playback is a lookup. `pick(alt, cycle, slot)` answers the resolved
 * value for a trig, or null for a rest. Coypu indexes the gates by trig number here, which
 * misaligns patterns that contain rests; CoypuJS walks the gate positions.
 */
function precomputeCycles(seq, pick, fallback) {
  const alts = seq.rawNotes.filter((r) => r && typeof r === 'object' && r.alt);
  if (alts.length === 0) {
    seq.resolvedCycles = null;
    return seq;
  }
  const period = alts.reduce((acc, { alt }) => lcm(acc, alt.choices.length / gcd(alt.speed, alt.choices.length)), 1);
  const trigPositions = [];
  seq.gates.forEach((g, i) => { if (g === 1) trigPositions.push(i); });
  const cycles = [];
  const gateCycles = [];
  for (let cycle = 1; cycle <= period; cycle++) {
    const values = [];
    const gates = [...seq.gates];
    let last = fallback;
    seq.rawNotes.forEach((r, k) => {
      if (r && typeof r === 'object' && r.alt) {
        const v = pick(r.alt, cycle, r.slot);
        if (v === null) {
          values.push(last);
          gates[trigPositions[k]] = 0;
        } else {
          values.push(v);
          last = v;
        }
      } else {
        values.push(r);
        last = r;
      }
    });
    cycles.push(values);
    gateCycles.push(gates);
  }
  seq.resolvedCycles = cycles;
  seq.resolvedGates = gateCycles;
  seq.notes = cycles[0];
  seq.gates = gateCycles[0];
  return seq;
}

/** ByteString >> asMondoNotes: 'c4 e4 [g4 b4] <c5 a4>' -> cyclic Sequencer of MIDI notes. */
function asMondoNotes(str) {
  const seq = mondoPattern(str, (leaf) => (isAltLeaf(leaf) ? leaf.value : asMidiNote(leaf.key)));
  return precomputeCycles(seq, (alt, cycle, slot) => {
    const chosen = alt.chooseForCycle(cycle, slot);
    return isRestToken(chosen) ? null : asMidiNote(chosen);
  }, 60);
}

/**
 * ByteString >> asMondoSounds: 'bd <sd cp> bd [sd sd]' -> cyclic Sequencer with one SuperDirt
 * sound per trig (`s`), its sample index (`n`, from `bd:3`), resolved per cycle.
 */
function asMondoSounds(str) {
  const seq = mondoPattern(str, (leaf) => (isAltLeaf(leaf) ? leaf.value : leaf.key));
  // resolve the sound tokens per cycle, then derive names and indexes from them
  precomputeCycles(seq, (alt, cycle, slot) => {
    const chosen = alt.chooseForCycle(cycle, slot);
    return isRestToken(chosen) ? null : chosen;
  }, '~');
  const tokensPerCycle = seq.resolvedCycles ?? [seq.rawNotes];
  seq.resolvedSounds = tokensPerCycle.map((ts) => ts.map(soundName));
  seq.resolvedCycles = tokensPerCycle.map((ts) => ts.map(soundIndex));
  seq.resolvedGateDestinations = seq.resolvedSounds.map((ns) => ns.map((n) => `${n}Trigger`));
  seq.resolvedNoteDestinations = seq.resolvedSounds.map((ns) => ns.map((n) => `${n}Freq`));
  if (!seq.resolvedGates) seq.resolvedGates = [seq.gates];
  setSounds(seq, seq.resolvedSounds[0], seq.resolvedCycles[0]);
  seq.notes = seq.resolvedCycles[0];
  seq.rawNotes = seq.rawNotes.map((r) => (typeof r === 'string' ? soundIndex(r) : r));
  seq.phaustoGateDestinations = seq.resolvedGateDestinations[0];
  seq.phaustoNoteDestinations = seq.resolvedNoteDestinations[0];
  if (tokensPerCycle.length === 1) {
    seq.resolvedCycles = null;
    seq.resolvedGates = null;
    seq.resolvedSounds = null;
    seq.resolvedGateDestinations = null;
    seq.resolvedNoteDestinations = null;
  }
  return seq;
}

/** ByteString >> asMondoIndex: Mondo notation of sample indexes. */
function asMondoIndex(str) {
  const slots = splitTopLevelSlots(displayString(str));
  const tokens = [];
  const cycleLengths = [];
  const indexes = [];
  for (const slot of slots) {
    const leaves = parseMondoLeaves(slot);
    cycleLengths.push(leaves.length);
    for (const leaf of leaves) {
      if (isRestToken(leaf.key)) tokens.push('~');
      else {
        tokens.push(leaf.key);
        indexes.push(Number(leaf.key));
      }
    }
  }
  const seq = arrayAsSeq(asSeqGates(tokens.join(' ')));
  seq.extraParams.set(sym('Index'), indexes);
  seq.dirtMessage.set('n', indexes);
  seq.cycleLengths = cycleLengths;
  return seq;
}

defineMethods('String', {
  hexBeat() { return hexBeat(this); },
  'hexBeat:'(notes) { return setNotes(hexBeat(this), asDirtPureNotes(notes)); },
  'hexBeat:dur:'(notes, durs) {
    const seq = new Sequencer();
    seq.gates = hexGates(this);
    seq.notes = asDirtPureNotes(notes);
    seq.durations = asDirtPureNotes(durs);
    return seq;
  },
  pattern() { return hexBeat(this); },
  'pattern:'(notes) { return send(hexGates(this), 'and:', [notes]); },
  'pattern:and:'(notes, durs) { return send(hexGates(this), 'and:and:', [notes, durs]); },
  asSeqGates() { return asSeqGates(displayString(this)); },
  asDirtNotes() { return asDirtNotes(displayString(this)); },
  asDirtIndex() { return asDirtIndex(displayString(this)); },
  asDirtLevel() { return asDirtLevel(displayString(this)); },
  asDirtSounds() { return asDirtSounds(displayString(this)); },
  asDirtPureNotes() { return asDirtPureNotes(displayString(this)); },
  asDirtArray() { return [this]; },
  asDirtArrayOfValues() { return asDirtPureNotes(displayString(this)); },
  asMondoNotes() { return asMondoNotes(this); },
  asMondoSounds() { return asMondoSounds(this); },
  asMondoIndex() { return asMondoIndex(this); },
  splitTopLevelSlots() { return splitTopLevelSlots(displayString(this)); },
  // 'x' * 3 = 'x x x';  'x' / 4 = 'x ~ ~ ~'
  '*'(n) { return Array.from({ length: Math.max(1, n) }, () => displayString(this)).join(' '); },
  '/'(n) { return [displayString(this), ...Array.from({ length: Math.max(0, n - 1) }, () => '~')].join(' '); },
  inWords() { return displayString(this).split(' ').filter(Boolean); },
});
