// Performance (the singleton Dictionary of running sequencers), the Performers, `to:`, and
// step playback. Ported from Coypu's Performance, PerfType, Performer, PerformerSuperDirt,
// SequencerPlayerLinear and SequencerPlayerCyclic.
//
// Sound goes to `runtime.audio`, a backend with `now()` (audio clock, seconds) and
// `trigger(value, time, duration)` (superdough's signature); the browser plugs in
// src/audio/engine.js. Without a backend (Node, tests) `play` only marks the Performance as
// playing, and nothing is scheduled.

import {
  defineMethods, defineClass, defineSuperclass, displayString, printString, runtime, sym, send,
} from './objects.js';
import { PDictionary } from './dictionary.js';
import { Sequencer, asPolySeq, setNotes } from './sequencer.js';
import { hexBeat, WITH_NOTES } from './rhythm.js';
import { asDirtArray, wrap } from './util.js';
import { Clock } from '../audio/clock.js';
import { dirtToSuperdough } from '../audio/dirt.js';
import { CoypuRuntimeError } from '../errors.js';

const MAX_STEP = 2 ** 60 - 1; // SmallInteger maxVal
const FOUR_DAYS_AT_120_BPM = (4 * 24 * 3600) / (60 / 120 / 4); // Performer >> initialize
const STEPS_PER_CYCLE = 16; // SequencerPlayerCyclic

/** Number >> bpm: seconds per 16th step. */
const bpmToFreq = (bpm) => 60 / bpm / 4;

// ---------------------------------------------------------------- Performers

export class Performer {
  static pharoClass = 'Performer';
  /** Answers the name of the backend the browser can't reach, or null when it plays for real. */
  get unavailable() { return this.constructor.pharoClass; }
}
export class PerformerSuperDirt extends Performer {
  static pharoClass = 'PerformerSuperDirt';
  get unavailable() { return null; }
}

// the backends that live outside the browser (Phausto DSPs, Kyma, local OSC, MIDI, ChucK)
const STUB_PERFORMERS = ['PerformerPhausto', 'PerformerKyma', 'PerformerLocal', 'PerformerMIDI', 'PerformerPhuck'];

defineSuperclass('Performer', 'Object');
defineSuperclass('PerformerSuperDirt', 'Performer');
defineClass('Performer', { classSide: { new() { return new PerformerSuperDirt(); } } });
defineClass('PerformerSuperDirt', { classSide: { new() { return new PerformerSuperDirt(); } } });
for (const name of STUB_PERFORMERS) {
  const cls = { [name]: class extends Performer { static pharoClass = name; } }[name];
  defineSuperclass(name, 'Performer');
  defineClass(name, { classSide: { new() { return new cls(); } } });
}

// PerformerMIDI class >> midiOut: — the MIDISender a PerformerMIDI plays through. Kept so the
// setup snippets run; the browser plays through SuperDirt and never uses it.
let midiOut = null;
defineClass('PerformerMIDI', {
  classSide: {
    midiOut() { return midiOut; },
    'midiOut:'(sender) { midiOut = sender; return this; },
  },
});

// EcoPhausto / TurboPhausto: Phausto's DSP engines. No Faust in the browser: `start` says so,
// and an instance forwards everything it is sent (bpm:, playFor:, play, stop, ...) to the
// Performance, which plays through SuperDirt.
for (const name of ['EcoPhausto', 'TurboPhausto']) {
  const cls = { [name]: class { static pharoClass = name; } }[name];
  defineSuperclass(name, 'Object');
  defineMethods(name, {
    'doesNotUnderstand:'(selector, args) { return send(Performance.uniqueInstance(), selector, args); },
  });
  defineClass(name, {
    classSide: {
      new() { return new cls(); },
      start() { runtime.transcript(`${name} is not available in the browser, using SuperDirt\n`); return this; },
      stop() { return this; },
    },
  });
}

defineMethods('Performer', {
  performance() { return Performance.uniqueInstance(); },
  defaultNote() { return this instanceof PerformerSuperDirt ? 0 : 60; },
  // Performer >> level:to: / index:to: store extra parameters on a sequencer
  'level:to:'(values, seq) { return send(seq, 'level:', [values]); },
  'index:to:'(values, seq) { return send(seq, 'index:', [values]); },
});

// ---------------------------------------------------------------- Performance

export class Performance extends PDictionary {
  static pharoClass = 'Performance';
  static unique = null;

  static uniqueInstance() {
    Performance.unique ??= new Performance();
    return Performance.unique;
  }

  /** Performance class >> reset: forget the singleton (stopping it first). */
  static reset() {
    Performance.unique?.stop();
    Performance.unique = null;
  }

  constructor() {
    super();
    this.performer = null;
    this.freq = bpmToFreq(132); // Performance >> initialize:
    this.transportStep = 0;
    this.maxStepNumber = MAX_STEP;
    this.backup = null;
    this.playing = false;
    this.stepsLeft = null; // playFor: / playCyclicFor: stop after this many steps
    this.cyclic = false; // playCyclicFor: plays every sequencer cyclically
    this.clock = null;
  }

  get bpm() { return 60 / (this.freq * 4); }
  set bpm(value) { this.freq = bpmToFreq(value); }

  /** Pharo `copy`: the tracks and the settings, not the transport. */
  copy() {
    const c = new Performance();
    c.map = new Map(this.map);
    Object.assign(c, { performer: this.performer, freq: this.freq, maxStepNumber: this.maxStepNumber, backup: this.backup });
    return c;
  }

  // ---- muting and soloing (they remove keys; restore puts them back)

  temporarySave() {
    this.backup = this.copy();
    this.backup.backup = null;
  }

  mute(keys) {
    this.temporarySave();
    for (const k of Array.isArray(keys) ? keys : [keys]) this.delete(k);
  }

  muteAll() {
    this.temporarySave();
    this.map.clear();
  }

  solo(keys) {
    this.temporarySave();
    const keep = new Set((Array.isArray(keys) ? keys : [keys]).map(displayString));
    for (const k of this.keys()) if (!keep.has(displayString(k))) this.delete(k);
  }

  restore() {
    if (!this.backup) return;
    for (const [k, v] of this.backup.entries()) this.set(k, v);
    for (const k of this.keys()) if (!this.backup.has(k)) this.delete(k);
    this.freq = this.backup.freq;
  }

  // ---- transport

  resetAllSequencers() {
    for (const seq of this.values()) if (seq instanceof Sequencer) seq.noteIndex = 1;
  }

  /** Performance >> play: just one transport at once; a running one keeps going. */
  play() {
    this.resetAllSequencers();
    if (!this.playing) this.start(FOUR_DAYS_AT_120_BPM, false);
  }

  /** PerfType >> playFor: — stop, then play for n steps. */
  playFor(steps) {
    this.stop();
    this.start(steps, false);
    this.resetAllSequencers();
  }

  /** PerfType >> playCyclicFor: — stop, then play n cycles of 16 steps, every sequencer cyclic. */
  playCyclicFor(cycles) {
    this.stop();
    this.start(cycles * STEPS_PER_CYCLE, true);
    this.resetAllSequencers();
  }

  start(steps, cyclic) {
    const performer = this.performer;
    if (performer?.unavailable) {
      runtime.transcript(`${performer.unavailable} is not available in the browser, using SuperDirt\n`);
    }
    this.transportStep = 0;
    this.stepsLeft = steps;
    this.cyclic = cyclic;
    this.playing = true;
    for (const seq of this.values()) if (seq instanceof Sequencer) seq.lastResolvedCycle = null;
    const audio = runtime.audio;
    if (!audio) return;
    this.clock = new Clock({
      now: () => audio.now(),
      stepDuration: () => this.freq,
      onStep: (time, duration) => this.playStep(time, duration),
      ...(audio.setInterval ? { setInterval: audio.setInterval, clearInterval: audio.clearInterval } : {}),
    });
    this.clock.start();
  }

  stop() {
    this.playing = false;
    this.clock?.stop();
    this.clock = null;
  }

  /** One transport tick: every sequencer's player looks at the current step. */
  playStep(time, stepDuration) {
    const step = this.transportStep;
    for (const seq of this.values()) {
      if (!(seq instanceof Sequencer)) continue;
      if (this.cyclic || seq.player === 'cyclic') this.playCyclicStep(seq, step, time, stepDuration);
      else this.playLinearStep(seq, step, time, stepDuration);
    }
    this.transportStep = (step + 1) % this.maxStepNumber; // incrementTransportStep
    if (this.stepsLeft !== null && --this.stepsLeft <= 0) this.stop();
  }

  /** SequencerPlayerLinear: fire the next note whenever the step's gate is 1. */
  playLinearStep(seq, step, time, stepDuration) {
    const gates = seq.gates;
    if (!gates?.length || gates[step % gates.length] !== 1) return;
    this.playEvent(seq, seq.noteIndex ?? 1, time, stepDuration);
    seq.noteIndex = (seq.noteIndex ?? 1) + 1;
  }

  /**
   * SequencerPlayerCyclic: a cycle is 16 steps; each trig sits at its onset inside the cycle
   * (from the Mondo subdivisions in cycleLengths), and fires only every `divisor` cycles.
   * Coypu plays a trig at the start of the step it falls in; CoypuJS plays it at its onset.
   */
  playCyclicStep(seq, step, time, stepDuration) {
    const cycle = Math.floor(step / STEPS_PER_CYCLE) + 1;
    const stepInCycle = step % STEPS_PER_CYCLE;
    if (stepInCycle === 0 && seq.lastResolvedCycle !== cycle) {
      send(seq, 'resolveCycle:', [cycle]);
      seq.lastResolvedCycle = cycle;
    }
    const from = stepInCycle / STEPS_PER_CYCLE;
    const to = (stepInCycle + 1) / STEPS_PER_CYCLE;
    for (const { onset, index } of queryCycle(seq, from, to, cycle)) {
      const offset = (onset - from) * STEPS_PER_CYCLE * stepDuration;
      this.playEvent(seq, index, time + offset, stepDuration);
    }
  }

  /** PerformerSuperDirt >> playEventAt:in: — the dirtMessage values at anIndex, to superdough. */
  playEvent(seq, index, time, stepDuration) {
    const audio = runtime.audio;
    if (!audio) return;
    const durations = seq.durations?.length ? asDirtArray(seq.durations) : [1];
    const duration = stepDuration * wrap(durations, index);
    const message = {};
    for (const [key, value] of seq.dirtMessage.entries()) {
      message[displayString(key)] = Array.isArray(value)
        ? (value.length ? wrap(value, index) : null)
        : (value instanceof Object ? displayString(value) : value);
    }
    for (const k of ['s', 'vowel']) if (message[k] !== undefined && message[k] !== null) message[k] = displayString(message[k]);
    const note = seq.notes?.length ? wrap(seq.notes, index) : undefined;
    for (const value of dirtToSuperdough(message, { note: typeof note === 'number' ? note : undefined })) {
      audio.trigger(value, time, duration);
    }
  }
}

defineSuperclass('Performance', 'Dictionary');

/** Sequencer >> queryFrom:to:cycle: — trigs whose onset is in [from, to), with their note index. */
export function queryCycle(seq, from, to, cycle) {
  const events = [];
  const n = seq.gates.length;
  const lengths = seq.cycleLengths?.length >= n ? seq.cycleLengths : null;
  let noteIndex = 1;
  let onset = 0;
  for (let i = 0; i < n; i++) {
    const divisor = seq.divisors?.[i] ?? 1;
    if (seq.gates[i] === 1) {
      if (onset >= from - 1e-9 && onset < to - 1e-9 && cycle % divisor === 0) events.push({ onset, index: noteIndex });
      noteIndex++;
    }
    onset += 1 / (lengths ? lengths[i] : n);
  }
  return events;
}

const asKey = (k) => (typeof k === 'string' ? sym(k) : k);

defineMethods('Performance', {
  // accessing
  performer() { return this.performer; },
  'performer:'(p) {
    this.muteAll();
    this.performer = p;
    this.muteAll();
    return this;
  },
  freq() { return this.freq; },
  'freq:'(seconds) {
    if (typeof seconds !== 'number' || !(seconds > 0)) {
      throw new CoypuRuntimeError(`freq: expects a step duration in seconds, such as 120 bpm (got ${printString(seconds)})`);
    }
    this.freq = seconds;
    return this;
  },
  bpm() { return this.bpm; },
  'bpm:'(bpm) { this.bpm = bpm; return this; },
  transportStep() { return this.transportStep; },
  'transportStep:'(n) { this.transportStep = n; return this; },
  maxStepNumber() { return this.maxStepNumber; },
  'maxStepNumber:'(n) { this.maxStepNumber = n; return this; },
  backup() { return this.backup; },
  activeDSP() { return this.activeDSP ?? null; },
  'activeDSP:'(dsp) { this.activeDSP = dsp; return this; },
  isPerformance() { return true; },
  isPlaying() { return this.playing; },
  length() { return Math.max(0, ...this.values().map((s) => s.gates?.length ?? 0)); },

  // adding and removing
  'at:put:'(key, value) { this.set(asKey(key), value); return value; },
  'remove:'(key) { this.delete(key); return this; },
  'add:channel:'(assoc, channel) { throw new CoypuRuntimeError('MIDI channels are not available in the browser'); },

  // playing
  play() { this.play(); return this; },
  'playFor:'(steps) { this.playFor(steps); return this; },
  'playCyclicFor:'(cycles) { this.playCyclicFor(cycles); return this; },
  stop() { this.stop(); return this; },
  resetAllSequencers() { this.resetAllSequencers(); return this; },

  // muting and soloing
  'mute:'(keys) { this.mute(keys); return this; },
  muteAll() { this.muteAll(); return this; },
  'unmute:'() { this.restore(); return this; },
  'solo:'(keys) { this.solo(keys); return this; },
  'unsolo:'() { this.restore(); return this; },
  temporarySave() { this.temporarySave(); return this; },
  restore() { this.restore(); return this; },

  // looping
  'loop:'(n) { this.maxStepNumber = n; return this; },
  unloop() { this.maxStepNumber = MAX_STEP; return this; },
  'unloop:'() { this.maxStepNumber = MAX_STEP; return this; },

  // modifying
  'transpose:'(n) { for (const seq of this.values()) send(seq, 'transpose:', [n]); return this; },
  'rhythm:'(rhythmOrSeq) {
    const gates = rhythmOrSeq instanceof Sequencer ? rhythmOrSeq.gates : send(rhythmOrSeq, 'asRhythm');
    for (const seq of this.values()) seq.gates = [...(gates instanceof Sequencer ? gates.gates : gates)];
    return this;
  },
  'swap:with:'(a, b) {
    const first = send(this, 'at:', [a]);
    this.set(asKey(a), send(this, 'at:', [b]));
    this.set(asKey(b), first);
    return this;
  },
});

defineClass('Performance', {
  classSide: {
    uniqueInstance() { return Performance.uniqueInstance(); },
    new() { throw new CoypuRuntimeError('Performance is a singleton -- Use unique instance instead'); },
    reset() { Performance.reset(); return this; },
  },
});

// ---------------------------------------------------------------- to:

/** PerfType >> addSequencer:to: — the key names the SuperDirt sound unless one was set. */
export function addSequencer(seq, key) {
  if (!(seq instanceof Sequencer)) throw new CoypuRuntimeError(`${printString(seq)} is not a Sequencer`);
  const name = displayString(key);
  seq.noteIndex = 1;
  seq.seqKey = name;
  seq.dirtMessage.set('_id', name);
  seq.dirtMessage.set('orbit', seq.orbit);
  if (!seq.dirtMessage.has('s')) seq.dirtMessage.set('s', [name]);
  Performance.uniqueInstance().set(sym(name), seq.seqChords ? asPolySeq(seq) : seq);
  return seq;
}

defineMethods('Sequencer', {
  'to:'(key) { return addSequencer(this, key); },
  'to:at:'(perf, key) { send(perf, 'at:put:', [key, this]); return this; },
  'notes:to:'(notes, key) {
    addSequencer(this, key);
    setNotes(this, notes);
    this.dirtMessage.set('n', this.notes);
    return this;
  },
  'sound:to:'(sound, key) { return addSequencer(send(this, 'sound:', [sound]), key); },
  'dirt:to:'(pairs, key) { return addSequencer(send(this, 'dirt:', [pairs]), key); },
  'to:index:'(key, indexes) { return send(addSequencer(this, key), 'index:', [indexes]); },
});

// `midiCh:to:` (Sequencer >> midiCh:to:): Coypu files the sequencer with `at:put:`, leaving it
// without a SuperDirt sound. PerformerMIDI is not in the browser, which plays through SuperDirt
// instead, so CoypuJS files it with `to:` and the part still sounds under its key.
function midiChTo(seq, channel, key) {
  seq.midiChannel = channel;
  return addSequencer(seq, key);
}

defineMethods('Sequencer', {
  'midiCh:to:'(channel, key) { return midiChTo(this, channel, key); },
  'notes:midiCh:to:'(notes, channel, key) { return midiChTo(setNotes(this, notes), channel, key); },
  // `(16 tumbao notes: #( 36 43 )) midiCh: 1; to: #bass` (Phausto & MIDI page): Coypu has no
  // `midiCh:`; the docs use it for `midiChannel:`.
  'midiCh:'(channel) { this.midiChannel = channel; return this; },
});

// ---------------------------------------------------------------- Symbol shorthands

// ByteSymbol extensions: a symbol stands for the sequencer under that key in the Performance.

const perf = () => Performance.uniqueInstance();
/** `Performance uniqueInstance at: self`: KeyNotFound when the key isn't playing. */
const partAt = (key) => send(perf(), 'at:', [key]);
/** `p at: self ifAbsent: [...]`, then `seq selector: value` when present; answers seq or nil. */
const ifPresent = (key, selector, value) => {
  const seq = perf().get(key);
  if (seq === undefined) return null;
  send(seq, selector, [value]);
  return seq;
};

defineMethods('Symbol', {
  // creating
  'to:'(key) { return addSequencer(send(this, 'asRhythm'), key); },
  'to:index:'(key, indexes) { return send(addSequencer(send(this, 'asRhythm'), key), 'index:', [indexes]); },
  'midiCh:to:'(channel, key) { return midiChTo(send(this, 'asRhythm'), channel, key); },
  '>>'(key) { send(send(this, 'asRhythm'), '>>', [key]); return partAt(key); },

  // muting and soloing
  mute() { perf().mute(this); return this; },
  unmute() { perf().restore(); return this; },
  solo() { perf().solo(this); return this; },
  unsolo() { perf().restore(); return this; },

  // modifying the part under the key
  flip() {
    const flipped = send(partAt(this), 'flip');
    addSequencer(flipped, this);
    return flipped;
  },
  /** ByteSymbol >> transpose: transposes the whole Performance, not just this part (as Coypu does). */
  'transpose:'(n) {
    if (perf().has(this)) return send(perf(), 'transpose:', [n]);
    runtime.transcript(`${this.name} is not in Performance\n`);
    return this;
  },
  'level:'(values) { const seq = partAt(this); send(seq, 'level:', [values]); return seq; },
  'mutate:'(percentage) { return send(partAt(this), 'mutate:', [percentage]); },
  'gates:'(gates) { return ifPresent(this, 'gates:', gates); },
  'index:'(indexes) { return ifPresent(this, 'index:', indexes); },
  'notes:'(notes) { return ifPresent(this, 'notes:', notes); },
  'rhythm:'(name) {
    const seq = perf().get(this);
    if (seq === undefined) return null;
    seq.gates = send(send(name, 'asRhythm'), 'gates');
    return seq;
  },
  'injectInto:'(key) {
    const source = partAt(this);
    const seq = send(source.gates, 'asSeq');
    setNotes(seq, source.notes);
    seq.durations = source.durations;
    addSequencer(seq, key);
    return source;
  },

  /**
   * ByteSymbol >> swapWith: — refiles the two parts under each other's key with `to:`. A part
   * keeps the SuperDirt sound it was given, so under SuperDirt only the keys change hands.
   */
  'swapWith:'(other) {
    if (perf().has(this)) {
      const temp = partAt(other);
      addSequencer(partAt(this), other);
      addSequencer(temp, this);
    } else {
      addSequencer(partAt(other), this);
      addSequencer(partAt(this), other);
    }
    return [this, other];
  },
});

defineMethods('String', {
  // ByteString >> to: — the string is a hexBeat
  'to:'(key) { return addSequencer(hexBeat(this), key); },
});

defineMethods('Array', {
  'to:'(key) { return addSequencer(send(this, 'asSeq'), key); },
  'to:at:'(perf, key) { send(perf, 'at:put:', [key, this]); return this; },
});

// `16 tumbao: '36 43 36 41' to: #bass` (the First Sounds page): Coypu has no such selector,
// but the docs use it as shorthand for `(16 tumbao: '36 43 36 41') to: #bass`.
const rhythmsTo = {};
for (const name of WITH_NOTES) {
  rhythmsTo[`${name}:to:`] = function (notes, key) { return addSequencer(send(this, `${name}:`, [notes]), key); };
}
defineMethods('Integer', rhythmsTo);
