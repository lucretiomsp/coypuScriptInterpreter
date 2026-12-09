import { describe, it, expect } from 'vitest';
import { Interpreter } from '../src/eval.js';
import { sym, printString } from '../src/runtime/index.js';

const ev = (src, interp = new Interpreter()) => interp.evaluate(src);

describe('evaluator', () => {
  it('arithmetic with Pharo precedence', () => {
    expect(ev('3 + 4 * 2')).toBe(14);
    expect(ev('3 + (4 * 2)')).toBe(11);
    expect(ev('7 // 2')).toBe(3);
    expect(ev('-7 // 2')).toBe(-4);
    expect(ev('-7 \\\\ 2')).toBe(1);
    expect(ev('6 / 3')).toBe(2);
    expect(ev('3 > 2')).toBe(true);
  });

  it('literals', () => {
    expect(ev("#( 36 #bd 'x' hh #(1 2) )")).toEqual([36, sym('bd'), 'x', sym('hh'), [1, 2]]);
    expect(ev("'abc' , 'def'")).toBe('abcdef');
    expect(ev('#(1 2) , #(3)')).toEqual([1, 2, 3]);
    expect(ev('nil')).toBe(null);
  });

  it('workspace variables persist across runs', () => {
    const interp = new Interpreter();
    ev('x := 3 + 4.', interp);
    expect(ev('x * 2', interp)).toBe(14);
    expect(ev('y', interp)).toBe(null); // unassigned workspace variable is nil
  });

  it('answers the value of the last statement', () => {
    expect(ev('1. 2. 3.')).toBe(3);
  });

  it('doesNotUnderstand: produces a readable error', () => {
    expect(() => ev("16 bomba: '36 38'")).toThrow('Integer doesNotUnderstand: #bomba:');
    expect(() => ev('#(1 2) foo')).toThrow('Array doesNotUnderstand: #foo');
    expect(() => ev("'x' foo")).toThrow('String doesNotUnderstand: #foo');
    expect(() => ev('#x foo')).toThrow('Symbol doesNotUnderstand: #foo');
    expect(() => ev('nil foo')).toThrow('UndefinedObject doesNotUnderstand: #foo');
  });

  it('runtime errors carry the source range of the failing send', () => {
    try {
      ev('x := 3.\n16 bomba: 2');
      expect.unreachable();
    } catch (e) {
      expect(e.pos).toEqual({ start: 8, end: 19 });
    }
  });

  it('cascade sends every part to the receiver of the last message', () => {
    const out = [];
    const interp = new Interpreter({ transcript: (t) => out.push(t) });
    const result = ev("Transcript show: 'a'; cr; show: 'b'", interp);
    expect(out.join('')).toBe('a\nb');
    expect(result).toBe(ev('Transcript'));
    // (3 + 4; * 10) → receiver is 3, last part 3 * 10
    expect(ev('3 + 4; * 10')).toBe(30);
  });

  it('globals', () => {
    expect(ev('SmallInteger maxVal')).toBe(2 ** 60 - 1);
    expect(() => ev('Nonexistent foo')).toThrow('Undeclared variable: Nonexistent');
  });

  it('Metacello is a no-op', () => {
    const out = [];
    const interp = new Interpreter({ transcript: (t) => out.push(t) });
    ev("Metacello new baseline: 'Coypu'; repository: 'github://lucretiomsp/coypu:master'; load", interp);
    expect(out.join('')).toMatch(/already loaded/);
  });

  it('literal arrays are fresh on every evaluation', () => {
    const interp = new Interpreter();
    ev('a := #(1 2). a at: 1 put: 99.', interp);
    expect(ev('#(1 2)', interp)).toEqual([1, 2]);
  });

  it('printString', () => {
    expect(printString(ev("#( 1 #bd 'it''s' #(2) )"))).toBe("#(1 #bd 'it''s' #(2))");
    expect(ev('3 printString')).toBe('3');
    expect(ev('Transcript printString')).toBe('a ThreadSafeTranscript');
  });

  it('run() never throws', () => {
    const r = new Interpreter().run('16 bomba: 1');
    expect(r.ok).toBe(false);
    expect(r.error.message).toBe('Integer doesNotUnderstand: #bomba:');
    expect(new Interpreter().run('3 + 4')).toMatchObject({ ok: true, value: 7, printString: '7' });
  });
});
