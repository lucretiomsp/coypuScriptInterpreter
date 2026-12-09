// Sequencer (SequencerMono / SequencerPoly) and Rhythm: the data every Coypu rhythm generator
// answers. Ported from Coypu's Sequencer, SequencerMono, SequencerPoly and Rhythm classes.
//
// Only the data side lives here. Putting a sequencer into the Performance (`to:` and friends)
// and playing it live in performance.js.

import {
  defineMethods, defineSuperclass, printString, displayString, sym, runtime, send,
} from './objects.js';
import { PDictionary } from './dictionary.js';
import { equal } from './kernel.js';
import {
  add, sub, repeat, modulo1, wrap, countOnes, countPositive, minDurationBetweenGates,
  asDirtArray, asDirtArrayOfValues, asDirtPureNotes, dirtValues, chordsToArrays,
} from './util.js';
import { CoypuRuntimeError } from '../errors.js';

// ---------------------------------------------------------------- Rhythm

/** Coypu's Rhythm: an Array subclass of gates (0/1). Derived arrays (map, slice) are plain Arrays. */
export class Rhythm extends Array {
  static pharoClass = 'Rhythm';
  static get [Symbol.species]() { return Array; }
}
defineSuperclass('Rhythm', 'Array');

/** Array >> asRhythm */
export function asRhythm(arr) {
  const r = new Rhythm();
  for (const x of arr) r.push(x);
  return r;
}

// ---------------------------------------------------------------- Sequencer

let orbitCounter = 0; // Sequencer class >> orbit: SuperDirt has 12 orbits

export class Sequencer {
  static pharoClass = 'SequencerMono';

  constructor() {
    this.seqKey = null;
    this.gates = [];
    this.notes = [];
    this.rawNotes = [];
    this.durations = null;
    this.noteIndex = null;
    this.gateTimes = [0.9];
    this.soundPattern = null;
    this.seqChords = null;
    this.isPoly = false;
    this.midiChannel = null;
    this.cycleLengths = new Array(16).fill(16);
    this.divisors = new Array(16).fill(1);
    this.player = 'linear'; // 'cyclic' for Mondo patterns (SequencerPlayerCyclic)
    this.resolvedCycles = null;
    this.resolvedGates = null;
    this.resolvedGateDestinations = null;
    this.resolvedNoteDestinations = null;
    this.phaustoGateDestinations = [];
    this.phaustoNoteDestinations = [];
    // Template for the SuperDirt message. Coypu also stores 'cps' here from the Performance
    // freq; CoypuJS takes the tempo from the clock at play time instead.
    this.dirtMessage = new PDictionary();
    this.extraParams = new PDictionary();
    orbitCounter = (orbitCounter + 1) % 12;
    this.orbit = orbitCounter;
  }

  /** Pharo shallow `copy`: same arrays and dictionaries, new object. */
  copy() {
    const c = Object.create(Object.getPrototypeOf(this));
    Object.assign(c, this);
    return c;
  }

  /** Pharo `deepCopy`. */
  deepCopy() {
    const c = this.copy();
    for (const [k, v] of Object.entries(c)) {
      if (Array.isArray(v)) c[k] = v.constructor === Rhythm ? asRhythm(v) : [...v];
      else if (v instanceof PDictionary) c[k] = v.copy();
    }
    return c;
  }

  get numberOfTrigs() { return countPositive(this.gates); }
  get trigs() { return countOnes(this.gates); }

  /** Sequencer >> printOn: */
  printString() {
    const cls = this.constructor.pharoClass;
    return `a ${cls} - ${this.numberOfTrigs} gates -  with gates: ${printString(this.gates)} with notes: ${printString(this.notes)}`;
  }
}

export class SequencerPoly extends Sequencer {
  static pharoClass = 'SequencerPoly';
}

defineSuperclass('Sequencer', 'Object');
defineSuperclass('SequencerMono', 'Sequencer');
defineSuperclass('SequencerPoly', 'Sequencer');

/** Sequencer >> notes: dispatches on the argument (Array / Number / String >> notesFor:). */
export function setNotes(seq, v) {
  if (Array.isArray(v)) seq.notes = v;
  else if (typeof v === 'number') seq.notes = new Array(seq.trigs).fill(v);
  else if (typeof v === 'string') seq.notes = asDirtPureNotes(v);
  else throw new CoypuRuntimeError(`${printString(v)} cannot be used as notes`);
  return seq;
}

/**
 * Array >> asSeq: one note 60 per trig, durations = the shortest gap between gates (1 when
 * there's a single trig), gate time 0.8.
 */
export function arrayAsSeq(gates) {
  const trigs = countOnes(gates);
  const seq = new Sequencer();
  seq.gates = gates;
  seq.notes = new Array(trigs).fill(60);
  seq.noteIndex = 1;
  const dur = countPositive(gates) > 1 ? minDurationBetweenGates(gates) : 1;
  seq.durations = new Array(trigs).fill(dur);
  seq.gateTimes = new Array(trigs).fill(0.8);
  seq.soundPattern = ['nothing'];
  return seq;
}

/** A fresh SequencerMono with the given parts (the `SequencerMono new gates: ...; notes: ...` idiom). */
function makeSeq(cls, { gates, notes, durations, noteIndex = 0 }) {
  const seq = new cls();
  seq.gates = gates;
  seq.notes = notes;
  seq.durations = durations;
  seq.noteIndex = noteIndex;
  return seq;
}

/** Sequencer >> times: / * */
function timesSeq(seq, n) {
  if (!Number.isInteger(n) || n < 0) throw new CoypuRuntimeError('times: expects a positive Integer');
  return makeSeq(Sequencer, {
    gates: asRhythm(repeat(seq.gates, n)),
    notes: repeat(seq.notes, n),
    durations: repeat(asDirtArray(seq.durations ?? []), n),
  });
}

/** Sequencer >> , */
function concatSeq(a, b) {
  if (!(b instanceof Sequencer)) throw new CoypuRuntimeError(`${printString(b)} is not a Sequencer`);
  return makeSeq(a.constructor, {
    gates: [...a.gates, ...b.gates],
    notes: [...a.notes, ...b.notes],
    durations: [...asDirtArray(a.durations ?? []), ...asDirtArray(b.durations ?? [])],
  });
}

/** Sequencer >> offset: rotate the gates right by n steps (left when negative). */
export function offsetGates(gates, n) {
  const size = gates.length;
  const out = new Array(size);
  for (let i = 1; i <= size; i++) out[modulo1(i + n, size) - 1] = gates[i - 1];
  return out;
}

function extra(seq, key, values) {
  seq.extraParams.set(sym(key), asDirtArrayOfValues(values));
  return seq;
}

function dirt(seq, key, values) {
  seq.dirtMessage.set(key, dirtValues(values));
  return seq;
}

/** Sequencer >> asPolySeq (SequencerMono's version; a SequencerPoly answers itself). */
export function asPolySeq(seq) {
  if (seq instanceof SequencerPoly) return seq;
  const poly = new SequencerPoly();
  poly.seqKey = seq.seqKey;
  poly.gates = seq.gates;
  poly.noteIndex = seq.noteIndex;
  poly.durations = seq.durations;
  poly.dirtMessage = seq.dirtMessage; // shared, as in Coypu
  poly.seqChords = seq.seqChords;
  poly.dirtMessage.delete('n');
  poly.isPoly = true;
  return poly;
}

/**
 * Sequencer >> sound: with the per-event sound names and sample indexes already split.
 * Coypu keeps `sound:`'s argument as one string per comma group; CoypuJS stores one name per
 * event so the engine can index it by step, the same way it indexes `n`.
 */
export function setSounds(seq, names, indexes) {
  seq.dirtMessage.set('s', names);
  seq.dirtMessage.set('n', indexes);
  seq.extraParams.set(sym('Index'), indexes);
  seq.soundPattern = names;
  return seq;
}

/** Sequencer >> mutate:density: re-roll each step with aPercentage probability. */
function mutate(seq, percentage, density) {
  const newGates = seq.gates.map((g) => (runtime.random() < percentage / 100
    ? (runtime.random() < density / 100 ? 1 : 0)
    : g));
  seq.gates = asRhythm(newGates);
  const gap = minDurationBetweenGates(newGates);
  if (gap > 0 && seq.durations) seq.durations = seq.durations.map((d) => Math.min(d, gap));
  return seq;
}

// Parameters Coypu stores in extraParams (for Kyma / Phausto synths), by selector.
const EXTRA_PARAMS = {
  'accent:': 'Accent', 'amount:': 'Amount', 'bw:': 'Bw', 'cutoff:': 'Cutoff',
  'cutoffFreq:': 'CutoffFreq', 'damping:': 'Damping', 'decay:': 'Decay', 'disortion:': 'Distortion',
  'distortion:': 'Distortion', 'drive:': 'Drive', 'duty:': 'Duty', 'effect:': 'Effect',
  'envMod:': 'EnvMod', 'fb:': 'Fb', 'lfoAmount:': 'LfoAmount', 'lfoFreq:': 'LfoFreq',
  'modIndex:': 'ModIndex', 'modPitch:': 'ModPitch', 'modRatio:': 'ModRatio', 'mode:': 'Mode',
  'pitchEnv:': 'PitchEnv', 'rate:': 'Rate', 'ratio:': 'Ratio', 'resonance:': 'Resonance',
  'reverse:': 'Reverse', 'time:': 'Time', 'x:': 'X', 'position:': 'Position', 'slice:': 'Slice',
  // Performer >> level:to: and index:to:
  'level:': 'ULevel', 'index:': 'Index',
};

// SuperDirt parameters Coypu stores in the dirtMessage, by selector. (Coypu writes `hold:` to
// 'rel' and `squiz:` to 'room'; squiz is SuperDirt's own parameter name, so CoypuJS uses it.)
const DIRT_PARAMS = {
  'bpf:': 'bandf', 'bpq:': 'bpq', 'delay:': 'delay', 'delayFb:': 'delayfb',
  'delayTime:': 'delaytime', 'djf:': 'djf', 'hold:': 'rel', 'lock:': 'lock', 'pan:': 'pan',
  'room:': 'room', 'size:': 'size', 'speed:': 'speed', 'squiz:': 'squiz', 'voice:': 'voice',
  'rel:': 'rel', 'cutoff:': 'cutoff', 'resonance:': 'resonance',
};

const paramMethods = {};
for (const sel of new Set([...Object.keys(EXTRA_PARAMS), ...Object.keys(DIRT_PARAMS)])) {
  paramMethods[sel] = function (v) {
    if (EXTRA_PARAMS[sel]) extra(this, EXTRA_PARAMS[sel], v);
    if (DIRT_PARAMS[sel]) dirt(this, DIRT_PARAMS[sel], v);
    return this;
  };
}

const semitonesToSpeed = (n) => 2 ** (n / 12);

defineMethods('Sequencer', {
  ...paramMethods,

  // accessing
  gates() { return this.gates; },
  'gates:'(g) { this.gates = g; return this; },
  notes() { return this.notes; },
  'notes:'(v) { return setNotes(this, v); },
  '<'(v) { return setNotes(this, v); },
  'fillNotes:'(v) { this.notes = v; return this; },
  'allNotes:'(n) { this.notes = new Array(this.numberOfTrigs).fill(n); return this; },
  rawNotes() { return this.rawNotes; },
  'rawNotes:'(v) { this.rawNotes = v; this.notes = v; return this; },
  durations() { return this.durations; },
  'durations:'(v) { this.durations = asDirtPureNotes(v); return this; },
  gateTimes() { return this.gateTimes; },
  'gateTimes:'(v) { this.gateTimes = asDirtArray(v); return this; },
  noteIndex() { return this.noteIndex; },
  'noteIndex:'(n) { this.noteIndex = n; return this; },
  dirtMessage() { return this.dirtMessage; },
  extraParams() { return this.extraParams; },
  soundPattern() { return this.soundPattern; },
  'soundPattern:'(v) { this.soundPattern = v; return this; },
  seqChords() { return this.seqChords; },
  'seqChords:'(v) { this.seqChords = v; return this; },
  seqKey() { return this.seqKey; },
  cycleLengths() { return this.cycleLengths; },
  'cycleLengths:'(v) { this.cycleLengths = v; return this; },
  divisors() { return this.divisors; },
  'divisors:'(v) { this.divisors = v; return this; },
  orbit() { return this.orbit; },
  'orbit:'(v) { this.orbit = v; return this; },
  player() { return this.player; },
  resolvedCycles() { return this.resolvedCycles; },
  resolvedGates() { return this.resolvedGates; },
  resolvedSounds() { return this.resolvedSounds ?? null; },
  /** Sequencer >> resolveCycle: switch notes/gates to the given (1-based) cycle of a Mondo pattern. */
  'resolveCycle:'(cycle) {
    if (!this.resolvedCycles) return this;
    const i = (cycle - 1) % this.resolvedCycles.length;
    this.notes = this.resolvedCycles[i];
    if (this.resolvedGates) this.gates = this.resolvedGates[i];
    if (this.resolvedSounds) this.dirtMessage.set('s', this.resolvedSounds[i]);
    if (this.resolvedSounds) this.dirtMessage.set('n', this.resolvedCycles[i]);
    return this;
  },
  midiChannel() { return this.midiChannel; },
  'midiChannel:'(v) { this.midiChannel = v; return this; },
  isPoly() { return this.isPoly; },
  isPolySeq() { return this instanceof SequencerPoly; },
  isSequencer() { return true; },
  note() { return wrap(this.notes, this.noteIndex ?? 1); },
  duration() { return wrap(this.durations, this.noteIndex ?? 1); },
  notesSize() { return this.notes.length; },
  gatesSize() { return this.gates.length; },
  durationsSize() { return this.durations?.length ?? 0; },
  numberOfGates() { return this.numberOfTrigs; },
  numberOfTrigs() { return this.numberOfTrigs; },
  size() { return this.numberOfTrigs; }, // Coypu: "polysemic version of numberOfTrigs"
  trigs() { return this.trigs; },
  asRhythm() { return this; },
  copy() { return this.copy(); },
  deepCopy() { return this.deepCopy(); },
  '='(other) {
    return other instanceof Sequencer
      && equal(this.notes, other.notes) && equal(this.gates, other.gates)
      && equal(this.durations, other.durations)
      && equal(this.extraParams.entries(), other.extraParams.entries());
  },
  trace() {
    for (const v of [this.gates, this.notes, this.durations]) runtime.transcript(`${printString(v)}\n`);
    return this;
  },

  // combining
  'times:'(n) { return timesSeq(this, n); },
  '*'(n) { return timesSeq(this, n); },
  ','(other) { return concatSeq(this, other); },

  // transforms
  'offset:'(n) { this.gates = offsetGates(this.gates, n); return this; },
  offsetLeft() { this.gates = offsetGates(this.gates, -1); return this; },
  offsetRight() { this.gates = offsetGates(this.gates, 1); return this; },
  flip() { return arrayAsSeq(asRhythm(this.gates.map((g) => (g !== 1 ? 1 : 0)))); },
  'mutate:'(p) { return mutate(this, p, (this.trigs * 100) / this.gates.length); },
  'mutate:density:'(p, d) { return mutate(this, p, d); },
  '?'(p) { return mutate(this, p, (this.trigs * 100) / this.gates.length); },
  'transpose:'(n) { return setNotes(this, add(this.notes, n)); },
  'progression:'(intervals) {
    const original = [...this.notes];
    let result = null;
    for (const interval of asDirtArrayOfValues(intervals)) {
      const c = this.copy();
      c.notes = add(original, interval);
      result = result ? concatSeq(result, c) : c;
    }
    if (result) {
      this.notes = result.notes;
      this.gates = result.gates;
    }
    return this;
  },

  // SuperDirt
  'gain:'(v) { extra(this, 'Gain', v); return dirt(this, 'gain', v); },
  'pitch:'(v) { this.dirtMessage.set('speed', dirtValues(v).map(semitonesToSpeed)); return this; },
  'dirt:'(pairs) {
    if (!Array.isArray(pairs)) throw new CoypuRuntimeError('dirt: expects an Array of parameter/value pairs');
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      this.dirtMessage.set(displayString(pairs[i]), asDirtArray(pairs[i + 1]));
    }
    return this;
  },
  'dirtNotes:'(v) {
    const notes = asDirtPureNotes(v);
    this.notes = notes;
    this.dirtMessage.set('n', notes);
    return this;
  },
  'sound:'(v) {
    const groups = Array.isArray(v) ? v.map(displayString) : displayString(v).split(',');
    const names = [];
    const indexes = [];
    for (const g of groups.map((s) => s.trim()).filter(Boolean)) {
      const [name, index] = g.split(':');
      names.push(name);
      indexes.push(index !== undefined ? Number.parseInt(index, 10) || 0 : 0);
    }
    return setSounds(this, names, indexes);
  },
  'sound:dirtNotes:'(s, n) {
    send(this, 'sound:', [s]);
    this.dirtMessage.set('n', asDirtArray(n));
    return this;
  },
  'ccn:ccv:'(n, v) {
    this.dirtMessage.set('ccn', asDirtArray(n));
    this.dirtMessage.set('ccv', asDirtArray(v));
    this.extraParams.set(n, v);
    return this;
  },
  'extra:values:'(key, values) {
    this.extraParams.set(key, asDirtArrayOfValues(values));
    return this;
  },

  // chords
  'chords:'(str) {
    const chords = chordsToArrays(str);
    this.seqChords = chords;
    const poly = asPolySeq(this);
    poly.dirtMessage.set('n', chords);
    return poly;
  },
  'chords:octave:'(str, octave) {
    this.seqChords = add(chordsToArrays(str), typeof octave === 'number' ? octave * 12 : octave.map((o) => o * 12));
    return asPolySeq(this);
  },
  asPolySeq() { return asPolySeq(this); },
});

function arpeggioNotes(str) {
  return chordsToArrays(str).flat();
}

defineMethods('SequencerMono', {
  '+'(n) {
    const c = this.deepCopy();
    c.notes = add(this.notes, n);
    return c;
  },
  '-'(n) { this.notes = sub(this.notes, n); return this; },
  '>>'(target) {
    // SequencerMono >> >>: `aSequencerOrAKeyInPerf gates: self gates` (a Symbol answers #gates:
    // by setting the gates of the sequencer under it in the Performance)
    if (!(target instanceof Sequencer)) return send(target, 'gates:', [this.gates]);
    target.gates = this.gates;
    return target;
  },
  palindrome() {
    this.notes = [...this.notes, ...[...this.notes].reverse()];
    this.gates = [...this.gates, ...[...this.gates].reverse()];
    const d = this.durations ?? [];
    this.durations = [...d, ...[...d].reverse()];
    return this;
  },
  // Coypu also overwrites the SuperDirt 's' with the reversed soundPattern, which turns an
  // asSeq rhythm's #('nothing') into the sound name; CoypuJS reverses only what was set.
  reverse() {
    this.gates = [...this.gates].reverse();
    this.notes = [...this.notes].reverse();
    for (const key of ['n', 's']) {
      const v = this.dirtMessage.get(key);
      if (Array.isArray(v)) this.dirtMessage.set(key, [...v].reverse());
    }
    const index = this.extraParams.get(sym('Index'));
    if (Array.isArray(index)) this.extraParams.set(sym('Index'), [...index].reverse());
    if (this.durations) this.durations = [...this.durations].reverse();
    this.gateTimes = [...asDirtArray(this.gateTimes)].reverse();
    return this;
  },
  'arpeggiate:'(str) {
    const notes = arpeggioNotes(str);
    this.dirtMessage.set('n', notes);
    this.notes = add(notes, 60);
    return this;
  },
  'arpeggiate:octave:'(str, octave) {
    const notes = arpeggioNotes(str);
    const shift = typeof octave === 'number' ? octave * 12 : octave.map((o) => o * 12);
    this.dirtMessage.set('n', add(notes, shift));
    this.notes = add(add(notes, 60), shift);
    return this;
  },
});