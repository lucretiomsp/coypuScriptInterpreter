// Scale and Chord class sides, note-name parsing on String, and the scale helpers on Array
// (fullScale, intoScale:). Ported from Coypu's Scale, Chord, Array and ByteString source.

import {
  defineMethods, defineClass, sym, symName, displayString, printString, runtime,
} from './objects.js';
import { PDictionary } from './dictionary.js';
import { SCALES, ROOTED_SCALES, SCALE_LIST, CHORDS } from './coypu-data.js';
import { add, wrap, asMidiNote, asMidiNN, parseChord, chordsToArrays, NOTE_NAMES } from './util.js';
import { CoypuRuntimeError } from '../errors.js';

// ---------------------------------------------------------------- Scale

/**
 * Array >> fullScale: the scale repeated over the MIDI range (0..127).
 * Coypu's version steps each repetition by the scale's size instead of 12 (so a pentatonic
 * climbs 5 semitones per "octave"), which also leaves `intoScale:` indexing past the end.
 * CoypuJS repeats it every octave, which is what the docs describe.
 */
export function fullScale(scale) {
  const out = [];
  for (let octave = 0; octave <= 10; octave++) {
    for (const x of scale) {
      const n = x + 12 * octave;
      if (n <= 127) out.push(n);
    }
  }
  return out;
}

/**
 * Array >> intoScale: scale degrees counted from middle C (60) -> MIDI notes in the named scale.
 * `#(0 2 4) intoScale: #major` = #(60 64 67).
 */
function intoScale(degrees, scaleName) {
  const name = symName(scaleName);
  if (!name || !Object.hasOwn(SCALES, name)) throw new CoypuRuntimeError(`Scale class doesNotUnderstand: #${name ?? printString(scaleName)}`);
  const fs = fullScale(SCALES[name]);
  const c4 = fs.findIndex((n) => n >= 60);
  return degrees.map((d) => {
    const n = fs[c4 + d];
    if (n === undefined) throw new CoypuRuntimeError(`Degree ${d} is outside the MIDI range of #${name}`);
    return n;
  });
}

const scaleSide = {
  list() { return SCALE_LIST.map(sym); },
  // Coypu adds root * i per octave here; CoypuJS stacks octaves on the root.
  'blues:octaves:'(root, octaves) {
    const out = [];
    for (let i = 0; i < octaves; i++) out.push(...add(SCALES.blues, root + 12 * i));
    return out;
  },
};
for (const [name, intervals] of Object.entries(SCALES)) scaleSide[name] = () => [...intervals];
for (const [name, intervals] of Object.entries(ROOTED_SCALES)) {
  scaleSide[`${name}:`] = (root) => add(intervals, root);
}
defineClass('Scale', { classSide: scaleSide });

// ---------------------------------------------------------------- Chord

defineClass('Chord', {
  classSide: {
    list() { return new PDictionary(Object.entries(CHORDS).map(([k, v]) => [sym(k), [...v]])); },
    traceList() {
      for (const name of Object.keys(CHORDS)) runtime.transcript(`${name}\n`);
      return this;
    },
    notesNamesToNumbers() { return new PDictionary(NOTE_NAMES.map((n, i) => [n, i])); },
  },
});

// ---------------------------------------------------------------- Array / Integer / String

defineMethods('Array', {
  fullScale() { return fullScale(this); },
  'intoScale:'(name) { return intoScale(this, name); },
});

defineMethods('Integer', {
  /** Integer >> into: aScale — the self-th note of the scale's full range (wrapping). */
  'into:'(scale) { return wrap(fullScale(scale), this); },
});

defineMethods('String', {
  asMidiNote() { return asMidiNote(this); },
  asMidiNN() { return asMidiNN(this); },
  parseChord() { return parseChord(this); },
  parseChordWithoutRoot() { return parseChord(displayString(this).split('-').pop()); },
  chordsToArrays() { return chordsToArrays(this); },
});
