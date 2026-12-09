// Milestone 4: scales, chords, note names, melody and random generators.
// Tables follow the Coypu Pharo source; random generators are checked for shape and range.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Interpreter } from '../src/eval.js';
import { runtime, classOf } from '../src/runtime/index.js';

const ev = (src, interp = new Interpreter()) => interp.evaluate(src);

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
beforeEach(() => { savedRandom = runtime.random; runtime.random = seeded(7); });
afterEach(() => { runtime.random = savedRandom; });

/** Run a random generator under many seeds. */
function forSeeds(f, n = 50) {
  for (let s = 1; s <= n; s++) {
    runtime.random = seeded(s);
    f();
  }
}

describe('Scale', () => {
  it('class-side tables', () => {
    expect(ev('Scale pentaMinor')).toEqual([0, 3, 5, 7, 10]);
    expect(ev('Scale major')).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(ev('Scale bebop')).toEqual([0, 2, 4, 5, 7, 9, 10, 11]);
    expect(ev('Scale sakura')).toEqual([0, 1, 5, 7, 8]);
    expect(ev('Scale gypsy')).toEqual([0, 2, 3, 6, 7, 8, 10]);
    expect(ev('Scale blues')).toEqual([0, 3, 5, 6, 7, 10]);
    expect(ev('Scale rast')).toEqual([0, 2, 3.5, 5, 7, 9, 10.5]); // quarter tones
    // as in Coypu: the unary minor ends on the octave, minor: does not
    expect(ev('Scale minor')).toEqual([0, 2, 3, 5, 7, 8, 10, 12]);
    expect(ev('Scale minor: 62')).toEqual([62, 64, 65, 67, 69, 70, 72]);
  });

  it('keyword forms add the root', () => {
    expect(ev('Scale pentaMinor: 60')).toEqual([60, 63, 65, 67, 70]);
    expect(ev('Scale major: 60')).toEqual([60, 62, 64, 65, 67, 69, 71]);
    expect(ev('Scale gypsy: 50')).toEqual([50, 52, 53, 56, 57, 58, 60]);
    expect(ev('Scale flamenco: 52')).toEqual([52, 53, 56, 57, 59, 60, 63]);
    expect(ev('Scale blues: 48 octaves: 2')).toEqual([48, 51, 53, 54, 55, 58, 60, 63, 65, 66, 67, 70]);
    expect(() => ev('Scale lydian: 60')).toThrow('Scale class doesNotUnderstand: #lydian:');
  });

  it('answers a fresh array each time', () => {
    const interp = new Interpreter();
    ev('s := Scale major. s at: 1 put: 99.', interp);
    expect(ev('Scale major first', interp)).toBe(0);
  });

  it('Scale list', () => {
    const list = ev('Scale list');
    expect(list).toHaveLength(101);
    expect(list.map((s) => s.name)).toContain('pentaMinor');
    expect(list.map((s) => s.name)).not.toContain('lydian'); // in Coypu's 'accessing' protocol
  });

  it('fullScale repeats the scale every octave up to 127', () => {
    const fs = ev('Scale pentaMinor fullScale');
    expect(fs.slice(0, 10)).toEqual([0, 3, 5, 7, 10, 12, 15, 17, 19, 22]);
    expect(fs[fs.length - 1]).toBe(127);
    expect(fs.every((n) => n <= 127)).toBe(true);
    expect(ev('(Scale major: 60) fullScale first: 8')).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
  });

  it('intoScale: maps degrees from middle C', () => {
    expect(ev('#( 0 2 4 2 ) intoScale: #pentaMinor')).toEqual([60, 65, 70, 65]);
    expect(ev('#( 0 1 2 7 -1 ) intoScale: #major')).toEqual([60, 62, 64, 72, 59]);
    expect(() => ev('#( 0 ) intoScale: #nope')).toThrow(/nope/);
  });

  it('Integer into:', () => {
    expect(ev('1 into: Scale major')).toBe(0);
    expect(ev('9 into: Scale major')).toBe(14);
  });
});

describe('Chord', () => {
  it('Chord list is a Dictionary of intervals', () => {
    expect(classOf(ev('Chord list'))).toBe('Dictionary');
    expect(ev('Chord list size')).toBe(63);
    expect(ev('Chord list at: #min7')).toEqual([0, 3, 7, 10]);
  });

  it('traceList prints the names to the Transcript', () => {
    const out = [];
    new Interpreter({ transcript: (t) => out.push(t) }).evaluate('Chord traceList');
    expect(out.join('').split('\n')).toContain('maj7');
  });

  it('parseChord', () => {
    expect(ev("'c-maj' parseChord")).toEqual([0, 4, 7]);
    expect(ev("'d-min7' parseChord")).toEqual([2, 5, 9, 12]);
    expect(ev("'12-sus4' parseChord")).toEqual([12, 17, 19]);
    expect(ev("'maj7' parseChord")).toEqual([0, 4, 7, 11]);
    expect(ev("'g-maj' parseChord")).toEqual([7, 11, 14]);
    expect(ev("'f#-min' parseChord")).toEqual([6, 9, 13]);
    expect(ev("'0-minMaj7' parseChord")).toEqual([0, 3, 7, 11]);
    expect(() => ev("'c-blah' parseChord")).toThrow('blah is not a valid Chord');
  });

  it('chords: makes a polyphonic sequencer', () => {
    const seq = ev("16 downbeats chords: 'c-maj a-min f-maj g-dom7'");
    expect(classOf(seq)).toBe('SequencerPoly');
    expect(seq.seqChords).toEqual([[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14, 17]]);
    expect(seq.dirtMessage.get('n')).toEqual(seq.seqChords);
    expect(seq.gates).toEqual(ev('16 downbeats gates'));
    expect(ev("(16 downbeats chords: 'c-maj' octave: 1) seqChords")).toEqual([[12, 16, 19]]);
  });

  it('arpeggiate: spreads chords over the gates', () => {
    const seq = ev("16 semiquavers arpeggiate: '12-sus4 0-min'");
    expect(seq.notes).toEqual([72, 77, 79, 60, 63, 67]);
    expect(seq.dirtMessage.get('n')).toEqual([12, 17, 19, 0, 3, 7]);
    expect(ev("(16 semiquavers arpeggiate: '0-maj' octave: -1) notes")).toEqual([48, 52, 55]);
  });
});

describe('note names', () => {
  it.each([
    ['c4', 60], ['f#3', 54], ['bb2', 46], ['cs5', 73], ['c', 60], ['a4', 69], ['C4', 60],
    ['ef3', 51], ['c##4', 62], ['60', 60], ['200', 127],
  ])('%s asMidiNote = %i', (name, n) => {
    expect(ev(`'${name}' asMidiNote`)).toBe(n);
  });

  it('rejects an unknown letter', () => {
    expect(() => ev("'h4' asMidiNote")).toThrow('Unknown note: h');
  });

  it('asMidiNN uses Coypu\'s older octave numbering', () => {
    expect(ev("'c4' asMidiNN")).toBe(72);
    expect(ev("'a#2' asMidiNN")).toBe(58);
  });
});

describe('random generators', () => {
  const pentaC = [60, 63, 65, 67, 70];

  it('randomNotesFrom: picks from the array', () => {
    forSeeds(() => {
      const notes = ev('8 randomNotesFrom: (Scale pentaMinor: 60)');
      expect(notes).toHaveLength(8);
      expect(notes.every((n) => pentaC.includes(n))).toBe(true);
    });
  });

  it('randomNotesFrom:octaves:, randomNotes:, randomNotesIn:', () => {
    forSeeds(() => {
      for (const n of ev('16 randomNotesFrom: #(0 4 7) octaves: 2')) {
        expect([0, 4, 7]).toContain(n % 12);
        expect(n).toBeLessThanOrEqual(31);
      }
      for (const n of ev('16 randomNotes: #(48 52)')) expect(n >= 48 && n <= 52).toBe(true);
      for (const n of ev('16 randomNotesIn: #(48 52)')) expect(n >= 48 && n <= 52).toBe(true);
    });
  });

  it('randomWalksOn:octaves:root: moves one scale step at a time', () => {
    const walkable = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22].map((n) => n + 60);
    forSeeds(() => {
      const walk = ev('32 randomWalksOn: Scale pentaMinor octaves: 2 root: 60');
      expect(walk).toHaveLength(32);
      const ranks = walk.map((n) => walkable.indexOf(n));
      expect(ranks.every((r) => r >= 0)).toBe(true);
      for (let i = 1; i < ranks.length; i++) expect(Math.abs(ranks[i] - ranks[i - 1])).toBeLessThanOrEqual(1);
    });
  });

  it('Sequencer random setters fill one note per trig', () => {
    forSeeds(() => {
      const a = ev('16 quavers randomNotesFrom: Scale pentaMinor fullScale');
      expect(a.notes).toHaveLength(8);
      const b = ev('16 quavers withRandomNotesMin: 48 max: 72');
      expect(b.notes).toHaveLength(8);
      expect(b.notes.every((n) => n > 48 && n <= 72)).toBe(true); // Coypu: min + 1 .. max
      const c = ev('(16 quavers notes: (8 randomWalksOn: Scale pentaMinor octaves: 2 root: 60)) notes');
      expect(c).toHaveLength(8);
    });
  });

  it('randomOctaves:', () => {
    forSeeds(() => {
      for (const n of ev('#(0 0 0 0) randomOctaves: 3')) expect([12, 24]).toContain(n);
    });
  });
});

describe('melodies', () => {
  it('JazzMarkovMelody walks the scale degrees from the root', () => {
    forSeeds(() => {
      const melody = ev('JazzMarkovMelody new generateMelodyFromScaleDegrees: Scale bebop root: 60 startDegree: 0 length: 32');
      expect(melody).toHaveLength(32);
      expect(melody[0]).toBe(60);
      const bebop = [0, 2, 4, 5, 7, 9, 10, 11].map((n) => n + 60);
      expect(melody.every((n) => bebop.includes(n))).toBe(true);
    });
  });

  it('melodyFrom: / randomMelodyFrom: use pool notes, one per gate, chord tones on the bar', () => {
    const major = [60, 62, 64, 65, 67, 69, 71];
    forSeeds(() => {
      const seq = ev('16 quavers melodyFrom: (Scale major: 60)');
      expect(seq.notes).toHaveLength(8);
      expect(seq.notes.every((n) => major.includes(n))).toBe(true);
      expect([60, 64, 67]).toContain(seq.notes[0]); // step 1 of the bar: a tonic-triad tone
      const rumba = ev('16 rumba randomMelodyFrom: (Scale sakura: 60)');
      expect(rumba.notes).toHaveLength(5);
      const plain = ev('12 randomMelodyFrom: (Scale minor: 62)');
      expect(plain).toHaveLength(12);
    });
  });
});
