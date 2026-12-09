// Melody and random generators: Integer >> random*, Array >> randomOctaves:, the Sequencer
// random-note setters, JazzMarkovMelody, and randomMelodyFrom: / melodyFrom:.
// Ported from Coypu's Integer, Array, Sequencer and JazzMarkovMelody source. Every random draw
// goes through runtime.random, so tests can seed it.

import {
  defineMethods, defineClass, defineSuperclass, runtime, nextInteger, nextIntegerBetween, printString,
} from './objects.js';
import { setNotes } from './sequencer.js';
import { add, countPositive } from './util.js';
import { CoypuRuntimeError } from '../errors.js';

function notesArray(v, selector) {
  if (!Array.isArray(v) || v.length === 0) {
    throw new CoypuRuntimeError(`#${selector} needs a non-empty Array of notes, not ${printString(v)}`);
  }
  return v;
}

const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** Integer >> randomNotesFrom: */
const randomNotesFrom = (n, notes) => times(n, () => notes[nextInteger(notes.length) - 1]);

/** Integer >> randomNotesFrom:octaves: — a note plus 0..octaves octaves. */
const randomNotesFromOctaves = (n, notes, octaves) => times(n, () => (
  notes[nextInteger(notes.length) - 1] + (nextInteger(octaves + 1) - 1) * 12));

/** Integer >> randomNotesIn: #(min max), inclusive. */
const randomNotesIn = (n, [min, max]) => times(n, () => nextIntegerBetween(min, max));

/**
 * Integer >> randomWalksOn: — start in the middle of the notes, then move one step up or down
 * (clamped at the ends) for each note.
 */
function randomWalk(n, notes) {
  const start = notes[Math.round(notes.length / 2) - 1];
  let index = notes.indexOf(start) + 1;
  return times(n, () => {
    index = runtime.random() > 0.5 ? Math.min(index + 1, notes.length) : Math.max(index - 1, 1);
    return notes[index - 1];
  });
}

/**
 * The notes spread over `octaves` octaves. (Coypu builds this list and then drops it, so its
 * octaves: argument has no effect; CoypuJS uses it.)
 */
function overOctaves(notes, octaves) {
  const out = [...notes];
  for (let k = 1; k < octaves; k++) out.push(...add(notes, 12 * k));
  return out;
}

// ---------------------------------------------------------------- randomMelodyFrom:

/**
 * A melody from a pool of notes, one note per gate: chord tones of the pool's tonic triad on
 * strong beats, mostly steps, leaps recovered in the opposite direction, no long repeats, and
 * a last note that leads back to the first. A compact take on Coypu's GenPitchPool rules
 * (bars of 16 steps).
 */
export function melodyForGates(poolNotes, gates) {
  const pool = [...new Set(notesArray(poolNotes, 'randomMelodyFrom:'))].sort((a, b) => a - b);
  const onsets = [];
  gates.forEach((g, i) => { if (g > 0) onsets.push(i); });
  if (onsets.length === 0) return [];

  // tonic triad: lowest note's pitch class, plus the pool intervals closest to a third and a fifth
  const root = ((pool[0] % 12) + 12) % 12;
  const intervals = [...new Set(pool.map((n) => (((n - root) % 12) + 12) % 12))].filter((i) => i !== 0);
  const closest = (target, from) => from.reduce((best, i) => (Math.abs(i - target) < Math.abs(best - target) ? i : best), from[0]);
  const third = intervals.length ? closest(3.5, intervals) : 0;
  const fifth = intervals.length > 1 ? closest(7, intervals.filter((i) => i !== third)) : third;
  const chordPcs = new Set([root, (root + third) % 12, (root + fifth) % 12]);
  const isChordTone = (rank) => chordPcs.has(((pool[rank] % 12) + 12) % 12);

  const center = (pool.length - 1) / 2;
  const strength = (step) => (step % 16 === 0 ? 3 : step % 4 === 0 ? 2 : step % 2 === 0 ? 1 : 0);
  const pickWeighted = (scored) => {
    const weights = scored.map(([, s]) => Math.exp(s));
    let r = runtime.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < scored.length; i++) {
      r -= weights[i];
      if (r <= 0) return scored[i][0];
    }
    return scored[scored.length - 1][0];
  };

  // first note: a chord tone near the middle of the pool
  const chordRanks = pool.map((_, r) => r).filter(isChordTone);
  const startCandidates = (chordRanks.length ? chordRanks : pool.map((_, r) => r))
    .map((r) => [r, -Math.abs(r - center)]);
  const ranks = [pickWeighted(startCandidates)];

  for (let k = 1; k < onsets.length; k++) {
    const current = ranks[k - 1];
    const prevMove = k > 1 ? current - ranks[k - 2] : 0;
    const isLast = k === onsets.length - 1;
    const scored = [];
    for (let r = Math.max(0, current - 4); r <= Math.min(pool.length - 1, current + 4); r++) {
      const move = r - current;
      let s = 0;
      const dist = Math.abs(move);
      if (dist === 0) s += prevMove === 0 && k > 1 ? -3 : -0.5;
      else if (dist === 1) s += 2;
      else if (dist === 2) s += 1.2;
      else s -= 0.5 * (dist - 2);
      if (Math.abs(prevMove) >= 3 && dist > 0 && Math.sign(move) === -Math.sign(prevMove)) s += 1.5;
      const st = strength(onsets[k]);
      if (st >= 2) s += isChordTone(r) ? 2 : -1;
      s -= Math.abs(r - center) / Math.max(1, pool.length / 2);
      if (isLast) s -= 0.8 * Math.max(0, Math.abs(r - ranks[0]) - 1);
      scored.push([r, s]);
    }
    ranks.push(pickWeighted(scored));
  }
  return ranks.map((r) => pool[r]);
}

// ---------------------------------------------------------------- Integer

defineMethods('Integer', {
  'randomNotes:'([min, max]) { return times(this, () => nextInteger(1 + max - min) + min - 1); },
  'randomNotesFrom:'(notes) { return randomNotesFrom(this, notesArray(notes, 'randomNotesFrom:')); },
  'randomFrom:'(notes) { return randomNotesFrom(this, notesArray(notes, 'randomFrom:')); },
  'randomNotesFrom:octaves:'(notes, octaves) {
    return randomNotesFromOctaves(this, notesArray(notes, 'randomNotesFrom:octaves:'), octaves);
  },
  'randomNotesIn:'(range) { return randomNotesIn(this, range); },
  'randomsFromArray:'(range) { return randomNotesIn(this, range); },
  'randomWalksOn:'(notes) { return randomWalk(this, notesArray(notes, 'randomWalksOn:')); },
  'randomWalksOn:octaves:'(notes, octaves) {
    return randomWalk(this, overOctaves(notesArray(notes, 'randomWalksOn:octaves:'), octaves));
  },
  'randomWalksOn:octaves:root:'(notes, octaves, root) {
    return add(randomWalk(this, overOctaves(notesArray(notes, 'randomWalksOn:octaves:root:'), octaves)), root);
  },
  randoms() { return times(this, () => Math.round(runtime.random() * 100) / 100); },
  'randomInts:'(n) { return times(this, () => Math.round((Math.round(runtime.random() * 100) / 100) * n)); },
  'randomMelodyFrom:'(scale) { return melodyForGates(scale, new Array(this).fill(1)); },
});

defineMethods('Array', {
  /** Array >> randomOctaves: — each note up by 1..n-1 octaves. */
  'randomOctaves:'(n) { return this.map((x) => x + 12 * nextInteger(n - 1)); },
});

// ---------------------------------------------------------------- Sequencer

defineMethods('Sequencer', {
  'randomNotesFrom:'(notes) { return setNotes(this, randomNotesFrom(this.trigs, notesArray(notes, 'randomNotesFrom:'))); },
  'randomNotesIn:'(range) { return setNotes(this, randomNotesIn(this.trigs, range)); },
  'randomWalksOn:octaves:root:'(notes, octaves, root) {
    return setNotes(this, add(randomWalk(this.trigs, overOctaves(notesArray(notes, 'randomWalksOn:octaves:root:'), octaves)), root));
  },
  'withRandomNotesMin:max:'(min, max) {
    return setNotes(this, times(countPositive(this.gates), () => nextInteger(max - min) + min));
  },
  'withRandomNotesFrom:root:octaves:'(notes, root, octaves) {
    const arr = notesArray(notes, 'withRandomNotesFrom:root:octaves:');
    return setNotes(this, add(randomNotesFromOctaves(countPositive(this.gates), arr, octaves), root));
  },
  'randomMelodyFrom:'(scale) { return setNotes(this, melodyForGates(scale, this.gates)); },
  // the docs call it melodyFrom:; Coypu's current name is randomMelodyFrom:
  'melodyFrom:'(scale) { return setNotes(this, melodyForGates(scale, this.gates)); },
});

defineMethods('SequencerMono', {
  'randomNotesFrom:octaves:'(notes, octaves) {
    return setNotes(this, randomNotesFromOctaves(this.trigs, notesArray(notes, 'randomNotesFrom:octaves:'), octaves));
  },
});

// ---------------------------------------------------------------- JazzMarkovMelody

// degree -> [[next degree, weight], ...]
const MARKOV = {
  0: [[1, 3], [2, 1]],
  1: [[2, 2], [0, 1]],
  2: [[3, 2], [1, 1]],
  3: [[4, 2], [2, 1]],
  4: [[5, 2], [3, 1]],
  5: [[6, 2], [4, 1]],
  6: [[5, 2], [3, 1]],
};

export class JazzMarkovMelody {
  static pharoClass = 'JazzMarkovMelody';

  weightedNextFrom(degree) {
    const options = MARKOV[degree];
    if (!options) return null;
    const total = options.reduce((a, [, w]) => a + w, 0);
    const roll = Math.ceil(runtime.random() * total);
    let sum = 0;
    for (const [next, w] of options) {
      sum += w;
      if (roll <= sum) return next;
    }
    return null;
  }
}
defineSuperclass('JazzMarkovMelody', 'Object');

defineMethods('JazzMarkovMelody', {
  'generateMelodyFromScaleDegrees:root:startDegree:length:'(scale, root, start, length) {
    const degrees = notesArray(scale, 'generateMelodyFromScaleDegrees:root:startDegree:length:');
    const melody = [];
    let degree = start;
    for (let k = 0; k < length; k++) {
      if (degree >= 0 && degree <= degrees.length - 1) melody.push(root + degrees[degree]);
      degree = this.weightedNextFrom(degree);
      if (degree === null) return melody;
    }
    return melody;
  },
});

defineClass('JazzMarkovMelody', { classSide: { new() { return new JazzMarkovMelody(); } } });
