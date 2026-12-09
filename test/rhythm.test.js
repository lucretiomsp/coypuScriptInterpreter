// Milestone 3: the rhythm library, transforms, string notations and Rhythm list.
// Expected vectors follow the Coypu Pharo source (github.com/lucretiomsp/coypu).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Interpreter } from '../src/eval.js';
import { runtime, sym, classOf, printString } from '../src/runtime/index.js';

const ev = (src, interp = new Interpreter()) => interp.evaluate(src);
const gates = (src) => [...ev(`(${src}) gates`)];

/** Small deterministic PRNG (mulberry32) for the random generators. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let savedRandom;
beforeEach(() => { savedRandom = runtime.random; runtime.random = seeded(42); });
afterEach(() => { runtime.random = savedRandom; });

const tile = (n, p) => Array.from({ length: n }, (_, i) => p[i % p.length]);

// pattern cells copied from Coypu's Integer extension
const CELLS = {
  tresillo: [1, 0, 0, 1, 0, 0, 1, 0],
  claveSon: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
  rumba: [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
  tumbao: [1, 0, 0, 1, 1, 0, 1, 0],
  banda: [1, 0, 1, 1, 0, 1, 1, 0],
  bomba: [1, 0, 0, 1, 1, 1, 1, 0],
  plena: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0],
  bossa: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
  cumbiaClave: [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
  shiko: [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
  gahu: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
  soukous: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0],
  adowa: [0, 0, 0, 1, 0, 1, 0, 1],
  sikyi: [0, 0, 0, 1, 0, 1, 0, 1],
  bembe: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  aksak: [1, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  trueAksak: [1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0],
  downbeats: [1, 0, 0, 0],
  upbeats: [0, 0, 1, 0],
  quavers: [1, 0, 1, 0],
};

describe('Integer rhythm generators', () => {
  for (const [name, cell] of Object.entries(CELLS)) {
    it.each([8, 13, 16, 32])(`${name} at %i steps`, (n) => {
      expect(gates(`${n} ${name}`)).toEqual(tile(n, cell));
    });
  }

  it('semiquavers, trigs and rests', () => {
    expect(gates('8 semiquavers')).toEqual(new Array(8).fill(1));
    expect(gates('8 trigs')).toEqual(new Array(8).fill(1));
    expect(gates('8 rests')).toEqual(new Array(8).fill(0));
  });

  it('answer a SequencerMono with asSeq defaults', () => {
    const seq = ev('16 claveSon');
    expect(classOf(seq)).toBe('SequencerMono');
    expect(seq.notes).toEqual([60, 60, 60, 60, 60]);
    expect(seq.durations).toEqual([2, 2, 2, 2, 2]); // shortest gap between gates
    expect(seq.gateTimes).toEqual([0.8, 0.8, 0.8, 0.8, 0.8]);
    expect(seq.noteIndex).toBe(1);
    expect(ev('16 downbeats durations')).toEqual([4, 4, 4, 4]);
    expect(ev('16 claveSon numberOfTrigs')).toBe(5);
    expect(ev('16 claveSon size')).toBe(5); // Coypu: size is the number of trigs
  });

  it('keyword forms attach notes', () => {
    expect(ev("(16 claveSon: '36 43 36 41 38') notes")).toEqual([36, 43, 36, 41, 38]);
    expect(ev("(16 tumbao: '36 43') notes")).toEqual([36, 43]);
    expect(ev("(16 downbeats: '36*2 , 38*2') notes")).toEqual([36, 36, 38, 38]);
    expect(ev("(16 semiquavers: 'c3 g3') notes")).toEqual([48, 55]); // note names accepted too
  });

  it('bomba: stays doesNotUnderstand, as the docs show', () => {
    expect(() => ev("16 bomba: '36 38'")).toThrow('Integer doesNotUnderstand: #bomba:');
  });

  it('hexBeat and the jungle rhythms', () => {
    expect(gates("'F000' hexBeat")).toEqual([1, 1, 1, 1, ...new Array(12).fill(0)]);
    expect(gates("'020F' hexBeat")).toEqual([0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
    expect(gates("'a' hexBeat")).toEqual([1, 0, 1, 0]);
    expect(ev("('8800' hexBeat: '36 38') notes")).toEqual([36, 38]);
    // fixed 32-step patterns whatever the receiver
    expect(ev('32 jungleKick gates size')).toBe(32);
    expect(gates('16 jungleSnare').slice(0, 16)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
    expect(() => ev("'xyz' hexBeat")).toThrow(/hexadecimal/);
  });

  it('long notes: wholes, semibreves, breves', () => {
    expect(gates('2 wholes')).toEqual([1, ...new Array(15).fill(0), 1, ...new Array(15).fill(0)]);
    expect(ev('2 wholes durations')).toEqual([16]);
    expect(ev('1 semibreves gateTimes')).toEqual([0.98]);
    expect(ev('1 breves gates size')).toBe(32);
    expect(ev('1 breves durations')).toEqual([32]);
    expect(ev("(2 wholes: '36 41') notes")).toEqual([36, 41]);
  });

  it('stepsFermata and barsFermata', () => {
    expect(gates('4 stepsFermata')).toEqual([1, 0, 0, 0]);
    expect(ev('4 stepsFermata durations')).toEqual([4]);
    expect(ev('2 barsFermata gates size')).toBe(32);
  });

  it('random rhythms have the right shape', () => {
    const g = gates('64 randomTrigs');
    expect(g).toHaveLength(64);
    expect(g.every((x) => x === 0 || x === 1)).toBe(true);
    expect(gates('32 randomTrigsWithProbability: 0')).toEqual(new Array(32).fill(0));
    expect(gates('32 randomTrigsWithProbability: 100')).toEqual(new Array(32).fill(1));
  });

  it('bars and bpm', () => {
    expect(ev('4 bars')).toBe(64);
    expect(ev('120 bpm')).toBe(0.125); // seconds per 16th
  });
});

describe('euclidean', () => {
  it.each([
    [3, 8, [1, 0, 0, 1, 0, 0, 1, 0]],
    [5, 8, [1, 0, 1, 0, 1, 1, 0, 1]],
    [4, 16, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]],
    [5, 16, [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]],
    [8, 8, [1, 1, 1, 1, 1, 1, 1, 1]],
  ])('#(%i %i)', (k, n, expected) => {
    expect(gates(`#(${k} ${n}) euclidean`)).toEqual(expected);
  });

  it('E(6,16) is the bembe', () => {
    expect(ev('(#(6 16) euclidean gates) = 16 bembe gates')).toBe(true);
  });

  it('places k onsets', () => {
    for (let n = 1; n <= 32; n++) {
      for (let k = 1; k <= n; k++) expect(ev(`#(${k} ${n}) euclidean numberOfTrigs`)).toBe(k);
    }
  });
});

describe('transforms', () => {
  it('offset: rotates the gates and works in a cascade', () => {
    expect(gates('16 quavers offset: 1; yourself')).toEqual(tile(16, [0, 1, 0, 1]));
    expect(gates('16 claveSon offset: 8; yourself')).toEqual([...CELLS.claveSon.slice(8), ...CELLS.claveSon.slice(0, 8)]);
    expect(gates('8 tresillo offset: -1; yourself')).toEqual([0, 0, 1, 0, 0, 1, 0, 1]);
    expect(gates('8 tresillo offsetRight')).toEqual([0, 1, 0, 0, 1, 0, 0, 1]);
    expect(gates('8 tresillo offsetLeft')).toEqual([0, 0, 1, 0, 0, 1, 0, 1]);
    expect(ev('#(1 0 0 0) offset: 1')).toEqual([0, 1, 0, 0]);
  });

  it('flip inverts gates into a new sequencer', () => {
    expect(gates('8 tresillo flip')).toEqual([0, 1, 1, 0, 1, 1, 0, 1]);
    expect(ev('8 tresillo flip notes')).toEqual([60, 60, 60, 60, 60]);
  });

  it('times: and * repeat the sequencer', () => {
    expect(gates('8 downbeats * 4')).toEqual(tile(32, [1, 0, 0, 0]));
    expect(ev('(8 downbeats * 4) = (8 downbeats times: 4)')).toBe(true);
    expect(ev("((8 downbeats: '36 38') times: 2) notes")).toEqual([36, 38, 36, 38]);
    expect(ev('#(1 0) times: 3')).toEqual([1, 0, 1, 0, 1, 0]);
  });

  it(', concatenates sequencers', () => {
    expect(gates('16 quavers , 16 semiquavers')).toEqual([...tile(16, [1, 0, 1, 0]), ...new Array(16).fill(1)]);
    expect(gates('#rumba asRhythm , #( 1 0 1 0 ) asSeq')).toEqual([...CELLS.rumba, 1, 0, 1, 0]);
  });

  it('palindrome mirrors gates and notes', () => {
    const seq = ev("(4 trigs notes: #(1 2 3 4)) palindrome");
    expect(seq.notes).toEqual([1, 2, 3, 4, 4, 3, 2, 1]);
    expect(seq.gates).toHaveLength(8);
    expect(gates('#(1 1 0 0) asSeq palindrome')).toEqual([1, 1, 0, 0, 0, 0, 1, 1]);
  });

  it('reverse reverses gates and notes', () => {
    const seq = ev("(#(1 1 0 0) asSeq notes: #(36 38)) reverse");
    expect(seq.gates).toEqual([0, 0, 1, 1]);
    expect(seq.notes).toEqual([38, 36]);
  });

  it('transpose:, + and - shift notes', () => {
    expect(ev("(16 tumbao notes: #(36 43)) transpose: 12; notes")).toEqual([48, 55]);
    const interp = new Interpreter();
    ev("s := 8 tumbao notes: #(36 43).", interp);
    expect(ev('(s + 2) notes', interp)).toEqual([38, 45]);
    expect(ev('s notes', interp)).toEqual([36, 43]); // + answers a copy
    expect(ev('(s - 2) notes', interp)).toEqual([34, 41]); // - works in place
  });

  it('progression: concatenates transposed copies', () => {
    const seq = ev('(16 tumbao notes: #( 36 36 43 41 )) progression: #( 0 0 5 7 ); yourself');
    expect(seq.notes).toEqual([36, 36, 43, 41, 36, 36, 43, 41, 41, 41, 48, 46, 43, 43, 50, 48]);
    expect(seq.gates).toEqual(tile(64, CELLS.tumbao));
    expect(ev("((8 tresillo notes: #(36)) progression: '0 12') notes")).toEqual([36, 48]);
  });

  it('mutate: re-rolls steps', () => {
    expect(gates('16 claveSon mutate: 0; yourself')).toEqual(CELLS.claveSon);
    expect(gates('16 claveSon mutate: 100 density: 100; yourself')).toEqual(new Array(16).fill(1));
    expect(gates('16 claveSon ? 100')).toHaveLength(16);
  });

  it('Array arithmetic', () => {
    expect(ev('#(1 2 3) + 10')).toEqual([11, 12, 13]);
    expect(ev('#(1 2 3) * 2')).toEqual([2, 4, 6]);
    expect(ev('#(10 20) - #(1 2)')).toEqual([9, 18]);
    expect(ev('#(0 4 7) @ #(60 1)')).toEqual([60, 64, 67, 72, 76, 79]);
  });
});

describe('Sequencer parameters', () => {
  it('SuperDirt parameters go into the dirtMessage', () => {
    const seq = ev("16 quavers gain: 0.8; pan: #( 0.3 0.7 ); room: 0.5; speed: '1 2'; yourself");
    expect(seq.dirtMessage.get('gain')).toEqual([0.8]);
    expect(seq.dirtMessage.get('pan')).toEqual([0.3, 0.7]);
    expect(seq.dirtMessage.get('room')).toEqual([0.5]);
    expect(seq.dirtMessage.get('speed')).toEqual([1, 2]);
    expect(seq.extraParams.get(sym('Gain'))).toEqual([0.8]);
  });

  it('synth parameters go into extraParams', () => {
    const seq = ev("16 quavers cutoff: '200 400'; level: 0.5; index: #(1 2); yourself");
    expect(seq.extraParams.get(sym('Cutoff'))).toEqual([200, 400]);
    expect(seq.extraParams.get(sym('ULevel'))).toEqual([0.5]);
    expect(seq.extraParams.get(sym('Index'))).toEqual([1, 2]);
  });

  it('sound: splits names and sample indexes', () => {
    const seq = ev("16 downbeats sound: 'cp, bd:3, tom:4'; yourself");
    expect(seq.dirtMessage.get('s')).toEqual(['cp', 'bd', 'tom']);
    expect(seq.dirtMessage.get('n')).toEqual([0, 3, 4]);
  });

  it('notes: takes an Array, a Number or a notation String', () => {
    expect(ev('(16 downbeats notes: 48) notes')).toEqual([48, 48, 48, 48]);
    expect(ev("(16 downbeats notes: '36 38 ~ 41') notes")).toEqual([36, 38, 41]);
    expect(ev('(16 downbeats < #(1 2)) notes')).toEqual([1, 2]);
  });

  it('prints like Coypu', () => {
    expect(printString(ev('8 tresillo'))).toBe(
      'a SequencerMono - 3 gates -  with gates: #(1 0 0 1 0 0 1 0) with notes: #(60 60 60)',
    );
  });
});

describe('string notations', () => {
  it('asDirtNotes: rests, multipliers, dividers and note names', () => {
    const seq = ev("'36 , 38 , -/4 , 41' asDirtNotes");
    expect(seq.gates).toEqual([1, 1, 0, 0, 0, 0, 1]);
    expect(seq.notes).toEqual([36, 38, 41]);
    expect(seq.dirtMessage.get('n')).toEqual([36, 38, 41]);
    expect(gates("'-/8 , 38 , 56*2 , -/4 , 41 , 66' asDirtNotes")).toEqual(
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1],
    );
    expect(ev("'c4 , e4 , g4' asDirtNotes notes")).toEqual([60, 64, 67]);
  });

  it('asDirtIndex', () => {
    const seq = ev("('1 , -/16 , 7 , -/9 , 12' asDirtIndex notes: '38 45 78 62 81')");
    expect(seq.gates).toHaveLength(1 + 16 + 1 + 9 + 1);
    expect(seq.numberOfTrigs).toBe(3);
    expect(seq.extraParams.get(sym('Index'))).toEqual([1, 7, 12]);
    expect(seq.notes).toEqual([38, 45, 78, 62, 81]);
  });

  it('asDirtSounds', () => {
    const seq = ev("'bd sd:2 ~ hh' asDirtSounds");
    expect(seq.gates).toEqual([1, 1, 0, 1]);
    expect(seq.dirtMessage.get('s')).toEqual(['bd', 'sd', 'hh']);
    expect(seq.dirtMessage.get('n')).toEqual([0, 2, 0]);
  });

  it('asMondoNotes: even slots and nested subdivision', () => {
    const seq = ev("'c4 e4 [g4 b4] c5' asMondoNotes");
    expect(seq.gates).toEqual([1, 1, 1, 1, 1]);
    expect(seq.notes).toEqual([60, 64, 67, 71, 72]);
    expect(seq.cycleLengths).toEqual([4, 4, 8, 8, 4]); // slot count x leaves in the slot
    expect(seq.player).toBe('cyclic');
    expect(ev("'c4 e4*3 g4' asMondoNotes notes")).toEqual([60, 64, 64, 64, 67]);
  });

  it('asMondoNotes: alternations resolve per cycle', () => {
    const seq = ev("'c4 <e4 g4> c5' asMondoNotes");
    expect(seq.resolvedCycles).toEqual([[60, 64, 72], [60, 67, 72]]);
    expect(ev("('c4 <e4 g4> a4 <c5 b4 g4>' asMondoNotes) resolvedCycles size")).toBe(6); // lcm(2, 3)
    // a rest inside an alternation closes the gate for that cycle
    expect(ev("'c4 <e4 ~> c5' asMondoNotes").resolvedGates).toEqual([[1, 1, 1], [1, 0, 1]]);
    expect(ev("'c4 <e4 g4> c5' asMondoNotes resolveCycle: 2; notes")).toEqual([60, 67, 72]);
  });

  it('asMondoSounds: names, indexes, rests and divisors', () => {
    const seq = ev("'bd:3 ~ sd:1 [hh hh:2]' asMondoSounds");
    expect(seq.gates).toEqual([1, 0, 1, 1, 1]);
    expect(seq.dirtMessage.get('s')).toEqual(['bd', 'sd', 'hh', 'hh']);
    expect(seq.dirtMessage.get('n')).toEqual([3, 1, 0, 2]);
    expect(ev("'bd sd bd sd/4' asMondoSounds divisors")).toEqual([1, 1, 1, 4]);
    expect(ev("'bd sd bd [sd sd sd]/4' asMondoSounds divisors")).toEqual([1, 1, 1, 4, 4, 4]);
    expect(ev("'bd <sd cp hh>' asMondoSounds").resolvedSounds).toEqual([['bd', 'sd'], ['bd', 'cp'], ['bd', 'hh']]);
    expect(ev("'bd <sd cp>*2' asMondoSounds").dirtMessage.get('s')).toEqual(['bd', 'sd', 'cp']);
    expect(() => ev("'bd [sd' asMondoSounds")).toThrow('Unbalanced [ ]');
  });

  it('asMondoIndex', () => {
    const seq = ev("'1 ~ [2 3]' asMondoIndex");
    expect(seq.gates).toEqual([1, 0, 1, 1]);
    expect(seq.extraParams.get(sym('Index'))).toEqual([1, 2, 3]);
  });

  it('String * and /', () => {
    expect(ev("'bd' * 3")).toBe('bd bd bd');
    expect(ev("'bd' / 4")).toBe('bd ~ ~ ~');
  });
});

describe('Rhythm list and Symbol asRhythm', () => {
  it('Rhythm list is a Dictionary of every <rhythmCreation> selector', () => {
    const list = ev('Rhythm list');
    expect(classOf(list)).toBe('Dictionary');
    expect(ev('Rhythm list size')).toBe(35);
    expect(ev('Rhythm list includesKey: #claveSon')).toBe(true);
    expect(ev('Rhythm list includesKey: #bomba:')).toBe(false);
    expect(ev('Rhythm list at: #downbeats')).toBe('Four to the floor');
  });

  it('every listed unary rhythm runs at 16 steps', () => {
    const names = ev('Rhythm list keys').filter((s) => !s.name.includes(':'));
    for (const s of names) expect(() => ev(`16 ${s.name}`)).not.toThrow();
  });

  it('#name asRhythm is 16 steps of the rhythm, or 16 rests', () => {
    expect(gates('#rumba asRhythm')).toEqual(CELLS.rumba);
    expect(gates('#cumbiaClave asRhythm')).toEqual(CELLS.cumbiaClave);
    expect(gates('#nope asRhythm')).toEqual(new Array(16).fill(0));
  });

  it('Array asRhythm answers a Rhythm, whose notes: makes a Sequencer', () => {
    expect(classOf(ev('#(1 0 1 0) asRhythm'))).toBe('Rhythm');
    expect(printString(ev('#(1 0 1 0) asRhythm'))).toBe('#(1 0 1 0)');
    expect(ev('(#(1 0 1 0) asRhythm notes: #(36 38)) notes')).toEqual([36, 38]);
  });
});
