// Milestone 2: Performance, PerformerSuperDirt, the clock, and `to:`.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Interpreter } from '../src/eval.js';
import { Performance, runtime, sym } from '../src/runtime/index.js';
import { Clock } from '../src/audio/clock.js';
import { dirtToSuperdough } from '../src/audio/dirt.js';

/** An audio backend on a hand-cranked clock: run(seconds) advances time in 25 ms ticks. */
function fakeAudio() {
  const audio = {
    t: 0,
    events: [],
    now: () => audio.t,
    trigger: (value, time, duration) => audio.events.push({ ...value, time, duration }),
    setInterval: () => 1,
    clearInterval: () => {},
    run(seconds) {
      for (const end = audio.t + seconds; audio.t < end - 1e-9;) {
        audio.t += 0.025;
        Performance.uniqueInstance().clock?.tick();
      }
    },
    sounds: (s) => audio.events.filter((e) => e.s === s),
  };
  return audio;
}

let interp;
let audio;
const ev = (src) => interp.evaluate(src);
const perf = () => Performance.uniqueInstance();

beforeEach(() => {
  Performance.reset();
  audio = fakeAudio();
  runtime.audio = audio;
  interp = new Interpreter();
  ev('p := Performance uniqueInstance');
});

afterEach(() => {
  Performance.reset();
  runtime.audio = null;
});

describe('Performance', () => {
  it('is a singleton', () => {
    expect(ev('Performance uniqueInstance == p')).toBe(true);
    expect(() => ev('Performance new')).toThrow(/singleton/);
  });

  it('freq: takes a step duration; 132 bpm is the default', () => {
    expect(ev('p freq')).toBeCloseTo(60 / 132 / 4);
    ev('p freq: 120 bpm');
    expect(ev('p freq')).toBeCloseTo(0.125);
    expect(ev('p bpm')).toBeCloseTo(120);
    ev('p bpm: 60');
    expect(ev('p freq')).toBeCloseTo(0.25);
  });

  it('to: puts the sequencer under the key, named after the SuperDirt sound', () => {
    const seq = ev('16 downbeats to: #bd');
    expect(ev('p at: #bd')).toBe(seq);
    expect(seq.noteIndex).toBe(1);
    expect(seq.dirtMessage.get('s')).toEqual(['bd']);
    expect(seq.dirtMessage.get('_id')).toBe('bd');
    expect(ev('p keys')).toEqual([sym('bd')]);
  });

  it('to: keeps a sound set with sound:', () => {
    ev("(16 downbeats sound: 'bd:3') to: #kick");
    expect(ev('p at: #kick').dirtMessage.get('s')).toEqual(['bd']);
    expect(ev('p at: #kick').dirtMessage.get('n')).toEqual([3]);
  });

  it('to: replaces what was under the key', () => {
    ev('16 claveSon to: #cp');
    const rumba = ev('16 rumba to: #cp');
    expect(ev('p at: #cp')).toBe(rumba);
    expect(ev('p size')).toBe(1);
  });

  it('a cascade sends to: to the rhythm', () => {
    ev('16 downbeats offset: 1; to: #hh');
    expect(ev('(p at: #hh) gates')).toEqual([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]);
  });

  it('a cascade after to: addresses the sequencer under the key', () => {
    ev("16 rumba to: #conga; notes: '38 , 56 , 67'");
    expect(ev('(p at: #conga) notes')).toEqual([38, 56, 67]);
  });

  it("16 tumbao: '...' to: #bass is shorthand for (16 tumbao: '...') to: #bass", () => {
    ev("16 tumbao: '36 43 36 41' to: #bass");
    expect(ev('(p at: #bass) notes')).toEqual([36, 43, 36, 41]);
  });

  it('remove:, mute:, muteAll and restore', () => {
    ev('16 downbeats to: #bd. 16 claveSon to: #cp. 16 quavers to: #hh');
    ev('p remove: #cp');
    expect(ev('p keys')).toEqual([sym('bd'), sym('hh')]);
    ev('p mute: #hh');
    expect(ev('p keys')).toEqual([sym('bd')]);
    ev('p restore');
    expect(ev('p keys')).toEqual([sym('bd'), sym('hh')]);
    ev('p muteAll');
    expect(ev('p size')).toBe(0);
    ev('p restore');
    expect(ev('p size')).toBe(2);
  });

  it('solo: keeps only the given keys', () => {
    ev('16 downbeats to: #bd. 16 claveSon to: #cp. 16 quavers to: #hh');
    ev('p solo: #(bd hh)');
    expect(ev('p keys')).toEqual([sym('bd'), sym('hh')]);
    ev('p unsolo: #bd');
    expect(ev('p size')).toBe(3);
  });

  it('performer: clears the Performance', () => {
    ev('16 downbeats to: #bd');
    ev('p performer: PerformerSuperDirt new');
    expect(ev('p size')).toBe(0);
  });
});

describe('playing', () => {
  it('plays the index page: kick on every beat, son clave on the conga', () => {
    ev('p freq: 132 bpm. 16 downbeats to: #kick. 16 claveSon to: #conga. p play');
    const step = 60 / 132 / 4;
    audio.run(16 * step + 0.06);
    const start = audio.events[0].time;
    const kick = audio.sounds('bd'); // kick has no dirt sample: aliased to bd
    expect(kick.map((e) => (e.time - start) / step).map(Math.round)).toEqual([0, 4, 8, 12, 16].slice(0, kick.length));
    expect(kick.length).toBeGreaterThanOrEqual(4);
    const conga = audio.sounds('tabla');
    expect(conga.slice(0, 5).map((e) => Math.round((e.time - start) / step))).toEqual([0, 3, 6, 10, 12]);
  });

  it('steps are 16ths at the Performance freq, scheduled ahead of the audio clock', () => {
    ev('p freq: 120 bpm. 16 quavers to: #hh. p play');
    audio.run(1);
    const times = audio.sounds('hh').map((e) => e.time);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(0.25);
    expect(Math.max(...times)).toBeLessThanOrEqual(audio.t + 0.1 + 1e-9); // lookahead
  });

  it('16 against 13 steps realigns after 208 steps', () => {
    ev('p freq: 120 bpm. 16 downbeats to: #bd. 13 trueAksak to: #perc. p play');
    const step = 0.125;
    audio.run(209 * step);
    const start = audio.events[0].time;
    const stepsOf = (s) => audio.sounds(s).map((e) => Math.round((e.time - start) / step));
    const bd = stepsOf('bd');
    const perc = stepsOf('perc');
    const percGates = ev('13 trueAksak gates');
    for (const k of perc) expect(percGates[k % 13]).toBe(1);
    expect(bd.every((k) => k % 4 === 0)).toBe(true);
    // both patterns start together again at step 208
    expect(bd).toContain(208);
    expect(perc).toContain(208);
    expect(perc.filter((k) => k < 208).length).toBe(16 * percGates.filter((g) => g === 1).length);
  });

  it('play while playing does not restart the transport', () => {
    ev('16 downbeats to: #bd. p play');
    audio.run(0.5);
    const step = perf().transportStep;
    const clock = perf().clock;
    ev('p play');
    expect(perf().clock).toBe(clock);
    expect(perf().transportStep).toBe(step);
  });

  it('a tempo change applies from the next step without a jump', () => {
    ev('p freq: 120 bpm. 16 semiquavers to: #hh. p play');
    audio.run(0.5);
    ev('p freq: 60 bpm');
    const before = audio.events.length;
    audio.run(1);
    const times = audio.sounds('hh').map((e) => e.time);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    // the step already scheduled finishes at the old rate, the rest run at the new one
    expect(gaps.slice(0, before - 1).every((g) => Math.abs(g - 0.125) < 1e-9)).toBe(true);
    expect(gaps.slice(before).every((g) => Math.abs(g - 0.25) < 1e-9)).toBe(true);
  });

  it('live edits take effect while playing', () => {
    ev('p freq: 120 bpm. 16 downbeats to: #bd. p play');
    audio.run(0.5);
    ev('16 quavers to: #hh. p remove: #bd');
    const n = audio.events.length;
    audio.run(1);
    const later = audio.events.slice(n);
    expect(later.some((e) => e.s === 'hh')).toBe(true);
    // at most the bd steps scheduled before the edit (within the lookahead) still sound
    expect(later.filter((e) => e.s === 'bd').length).toBe(0);
  });

  it('stop halts the transport', () => {
    ev('16 semiquavers to: #hh. p play');
    audio.run(0.5);
    ev('p stop');
    const n = audio.events.length;
    audio.run(1);
    expect(audio.events.length).toBe(n);
    expect(ev('p isPlaying')).toBe(false);
  });

  it('playFor: stops after the given number of steps', () => {
    ev('16 semiquavers to: #hh. p playFor: 1 bars');
    audio.run(5);
    expect(audio.events.length).toBe(16);
  });

  it('loop: wraps the transport', () => {
    ev('p freq: 120 bpm. p loop: 4. 16 claveSon to: #cp. p play');
    audio.run(2);
    const start = audio.events[0].time;
    const steps = audio.sounds('cp').map((e) => Math.round((e.time - start) / 0.125));
    // claveSon's first 4 steps are 1 0 0 1: steps 0 and 3 of every 4
    expect(steps.every((k) => k % 4 === 0 || k % 4 === 3)).toBe(true);
  });

  it('notes play as the pitch of a synth', () => {
    ev("16 tumbao: '36 43 36 41' to: #sawtooth. p play");
    audio.run(1);
    expect(audio.sounds('sawtooth').slice(0, 4).map((e) => e.note)).toEqual([36, 43, 36, 41]);
  });

  it('asDirtNotes fills n (sample index for a sample, pitch for a synth)', () => {
    ev("'36 , 38' asDirtNotes to: #bass. '50 , 52' asDirtNotes to: #acid. p play");
    audio.run(1);
    expect(audio.sounds('bass').slice(0, 2).map((e) => e.n)).toEqual([36, 38]);
    expect(audio.sounds('sawtooth').slice(0, 2).map((e) => e.note)).toEqual([50, 52]);
  });

  it('plays Mondo patterns at their onsets within the cycle', () => {
    ev("p freq: 120 bpm. 'bd [sd sd]' asMondoSounds to: #drums. p play");
    audio.run(2.1);
    const start = audio.events[0].time;
    const cycle = 16 * 0.125;
    const first = audio.events.filter((e) => e.time - start < cycle - 1e-9);
    expect(first.map((e) => [e.s, (e.time - start) / cycle])).toEqual([['bd', 0], ['sd', 0.5], ['sd', 0.75]]);
  });

  it('a performer the browser lacks plays through SuperDirt and says so', () => {
    const out = [];
    interp = new Interpreter({ transcript: (t) => out.push(t) });
    interp.evaluate('p := Performance uniqueInstance. p performer: PerformerKyma new. 16 downbeats to: #bd. p play');
    expect(out.join('')).toMatch(/PerformerKyma is not available in the browser, using SuperDirt/);
    audio.run(0.5);
    expect(audio.sounds('bd').length).toBeGreaterThan(0);
  });
});

describe('Clock', () => {
  it('schedules each step once, within the lookahead', () => {
    let t = 0;
    const times = [];
    const clock = new Clock({
      now: () => t, stepDuration: () => 0.125, onStep: (time) => times.push(time),
      setInterval: () => 1, clearInterval: () => {}, startDelay: 0,
    });
    clock.start();
    for (let i = 0; i < 40; i++) { t += 0.03125; clock.tick(); } // exact binary fractions
    // t = 1.25, lookahead 0.1: steps 0, 0.125, ... 1.25
    expect(times).toEqual(Array.from({ length: 11 }, (_, i) => i * 0.125));
  });
});

describe('dirtToSuperdough', () => {
  it('renames SuperDirt parameters and drops OSC bookkeeping', () => {
    expect(dirtToSuperdough({ _id: 'bd', orbit: 0, s: 'bd', n: 2, delayfb: 0.5, bpq: 3 }))
      .toEqual([{ s: 'bd', n: 2, orbit: 1, delayfeedback: 0.5, bandq: 3 }]);
  });

  it('a chord in n plays one voice per note', () => {
    expect(dirtToSuperdough({ s: 'superpiano', n: [0, 4, 7] }).map((v) => v.n)).toEqual([0, 4, 7]);
  });

  it('is silent for the placeholder sound of an unnamed asSeq rhythm', () => {
    expect(dirtToSuperdough({ s: 'nothing' })).toEqual([]);
  });
});

// Milestone 5: mute/solo/loop/save/restore/swap, playFor:, playCyclicFor:, symbol shorthands.
describe('live performance', () => {
  const keys = () => ev('p keys').map((k) => k.name);

  it('temporarySave / restore bring back the parts and the tempo', () => {
    ev('p freq: 128 bpm. 16 downbeats to: #bd. 16 quavers to: #hh. p temporarySave');
    ev('p remove: #hh. 16 claveSon to: #cp. p freq: 90 bpm');
    ev('p restore');
    expect(keys()).toEqual(['bd', 'hh']);
    expect(ev('p bpm')).toBeCloseTo(128);
  });

  it('mute: and solo: take an array of keys', () => {
    ev('16 downbeats to: #bd. 16 claveSon to: #cp. 16 quavers to: #hh');
    ev('p mute: #( #cp #hh #nothere )');
    expect(keys()).toEqual(['bd']);
    ev('p unmute: #cp');
    ev('p solo: #( #cp #hh )');
    expect(keys()).toEqual(['cp', 'hh']);
  });

  it('a mute while playing silences the part from the next step', () => {
    ev('p freq: 120 bpm. 16 semiquavers to: #hh. 16 semiquavers to: #bd. p play');
    audio.run(0.5);
    ev('p mute: #hh');
    const muted = audio.t + 0.1 + 1e-9; // already scheduled within the lookahead
    audio.run(0.5);
    expect(audio.sounds('hh').every((e) => e.time <= muted)).toBe(true);
    expect(audio.sounds('bd').some((e) => e.time > muted)).toBe(true);
  });

  it('unloop lets each part run its natural length again', () => {
    ev('p loop: 4');
    expect(ev('p maxStepNumber')).toBe(4);
    ev('p unloop');
    expect(ev('p maxStepNumber')).toBe(ev('SmallInteger maxVal'));
  });

  it('swap:with: exchanges two parts', () => {
    ev('16 downbeats to: #bd. 16 claveSon to: #cp');
    const [bd, cp] = [perf().get(sym('bd')), perf().get(sym('cp'))];
    ev('p swap: #bd with: #cp');
    expect(perf().get(sym('bd'))).toBe(cp);
    expect(perf().get(sym('cp'))).toBe(bd);
    expect(() => ev('p swap: #bd with: #nothere')).toThrow(/KeyNotFound/);
  });

  it('playCyclicFor: stops after n cycles of 16 steps', () => {
    ev('16 semiquavers to: #hh. p playCyclicFor: 2');
    audio.run(10);
    expect(audio.sounds('hh').length).toBe(32);
    expect(ev('p isPlaying')).toBe(false);
  });

  it('playFor: while playing restarts for the new length', () => {
    ev('16 semiquavers to: #hh. p play');
    audio.run(0.3);
    const before = audio.events.length;
    ev('p playFor: 1 bars');
    audio.run(10);
    expect(audio.events.length - before).toBe(16);
  });

  describe('symbol shorthands', () => {
    beforeEach(() => ev('16 downbeats to: #bd. 16 claveSon to: #cp. (16 tumbao notes: #( 36 43 )) to: #bass'));

    it('#key mute / unmute / solo / unsolo', () => {
      ev('#cp mute');
      expect(keys()).toEqual(['bd', 'bass']);
      ev('#cp unmute');
      ev('#bass solo');
      expect(keys()).toEqual(['bass']);
      ev('#bass unsolo');
      expect(keys().sort()).toEqual(['bass', 'bd', 'cp']);
    });

    it('#key flip refiles the inverted part', () => {
      ev('#bd flip');
      expect(ev('(p at: #bd) gates')).toEqual(ev('16 downbeats flip gates'));
    });

    it('#key transpose: transposes the whole Performance, as in Coypu', () => {
      ev('#bass transpose: -12');
      expect(ev('(p at: #bass) notes')).toEqual([24, 31]);
      const out = [];
      interp = new Interpreter({ transcript: (t) => out.push(t) });
      ev('#nothere transpose: 3');
      expect(out.join('')).toMatch(/nothere is not in Performance/);
    });

    it('#a swapWith: #b exchanges the keys and answers both symbols', () => {
      const [bd, cp] = [perf().get(sym('bd')), perf().get(sym('cp'))];
      expect(ev('#bd swapWith: #cp')).toEqual([sym('bd'), sym('cp')]);
      expect(perf().get(sym('bd'))).toBe(cp);
      expect(perf().get(sym('cp'))).toBe(bd);
    });

    it('#key level: / gates: / notes: change the part under the key', () => {
      ev("#cp level: '0.4 0.8'");
      expect(ev('#nothere gates: 16 quavers')).toBe(null);
      ev('#bass notes: #( 40 47 )');
      expect(ev('(p at: #bass) notes')).toEqual([40, 47]);
    });

    it('a rhythm >> #key replaces the gates of the part', () => {
      ev('16 tresillo >> #bass');
      expect(ev('(p at: #bass) gates')).toEqual(ev('16 tresillo gates'));
    });
  });

  it('midiCh:to: files the part with its channel, played through SuperDirt', () => {
    ev('16 downbeats midiCh: 10 to: #drums. (16 tumbao notes: #( 36 43 )) midiCh: 1; to: #bass');
    expect(ev('(p at: #drums) midiChannel')).toBe(10);
    expect(ev('(p at: #bass) midiChannel')).toBe(1);
    ev('PerformerMIDI midiOut: 42');
    expect(ev('PerformerMIDI midiOut')).toBe(42);
  });

  it('EcoPhausto and TurboPhausto say so and forward to the Performance', () => {
    const out = [];
    interp = new Interpreter({ transcript: (t) => out.push(t) });
    interp.evaluate('p := Performance uniqueInstance. EcoPhausto start. TurboPhausto start');
    expect(out.join('')).toMatch(/EcoPhausto is not available in the browser, using SuperDirt/);
    expect(out.join('')).toMatch(/TurboPhausto is not available/);
    interp.evaluate('ep := EcoPhausto new. ep bpm: 100. p activeDSP: TurboPhausto new');
    expect(interp.evaluate('p bpm')).toBeCloseTo(100);
    expect(interp.evaluate('p activeDSP printString')).toBe('a TurboPhausto');
  });
});
