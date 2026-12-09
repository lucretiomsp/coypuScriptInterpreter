// Turns one SuperDirt event, as Coypu's PerformerSuperDirt would send it over OSC, into the
// value object(s) superdough plays. Pure data, so it is tested without Web Audio.

/** SuperDirt parameter names that superdough calls differently. */
const RENAME = {
  sound: 's',
  delayfb: 'delayfeedback',
  bpq: 'bandq',
  rel: 'release',
  legato: 'clip',
};

/** Parameters superdough has no use for (OSC bookkeeping, SuperDirt-only effects). */
const DROP = new Set(['_id', 'cps', 'delta', 'cycle', 'lock', 'djf', 'voice', 'squiz', 'ccn', 'ccv', 'midichan']);

/**
 * Sound names the docs use that the default sample set (tidalcycles/dirt-samples) lacks.
 * SuperDirt users load their own; in the browser they fall back to the nearest dirt sample,
 * or to a superdough synth.
 */
export const SOUND_ALIASES = {
  kick: 'bd',
  snare: 'sd',
  clap: 'cp',
  hihat: 'hh',
  conga: 'tabla',
  acid: 'sawtooth',
};

/** superdough's built-in synths: they are pitched by `note`, not by a sample index. */
export const SYNTHS = new Set([
  'sine', 'sin', 'sawtooth', 'saw', 'square', 'sqr', 'triangle', 'tri', 'supersaw', 'pulse',
  'user', 'white', 'pink', 'brown', 'crackle',
]);

/**
 * @param {object} message  SuperDirt key -> value for one event (values already picked by index)
 * @param {object} [hints]
 * @param {number} [hints.note]  the sequencer's note for this event, used to pitch synths
 * @returns {object[]}  superdough values; a chord (an Array `n`) gives one per chord note
 */
export function dirtToSuperdough(message, { note } = {}) {
  const value = {};
  for (const [key, v] of Object.entries(message)) {
    if (DROP.has(key) || v === null || v === undefined) continue;
    value[RENAME[key] ?? key] = v;
  }
  if (typeof value.s !== 'string' || value.s === '' || value.s === 'nothing') return [];
  value.s = SOUND_ALIASES[value.s] ?? value.s;
  // Coypu's orbits are 0-11; superdough's start at 1
  if (typeof value.orbit === 'number') value.orbit += 1;

  const isSynth = SYNTHS.has(value.s);
  const chord = Array.isArray(value.n) ? value.n : Array.isArray(value.note) ? value.note : null;
  const voices = chord ? chord.map((x) => ({ ...value, [Array.isArray(value.n) ? 'n' : 'note']: x })) : [value];
  return voices.map((v) => {
    if (isSynth && v.note === undefined) {
      // a synth has no samples to index: `n` (asDirtNotes) or the sequencer's note is the pitch
      if (typeof v.n === 'number') v.note = v.n;
      else if (typeof note === 'number') v.note = note;
      delete v.n;
    }
    return v;
  });
}
