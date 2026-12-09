import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser.js';
import { sym } from '../src/runtime/objects.js';

/** Compact s-expression form of an AST, ignoring positions. */
function sx(node) {
  switch (node.type) {
    case 'Sequence': return node.statements.map(sx);
    case 'Assign': return [':=', node.name, sx(node.value)];
    case 'Send': return [node.selector, sx(node.receiver), ...node.args.map(sx)];
    case 'Cascade': return [';', sx(node.receiver), ...node.parts.map(sx)];
    case 'CascadeReceiver': return '@';
    case 'Literal': return lit(node.value);
    case 'Var': return node.name;
    default: throw new Error(node.type);
  }
}
function lit(v) {
  if (Array.isArray(v)) return { array: v.map(lit) };
  if (v && v.name !== undefined) return `#${v.name}`;
  return v;
}
const one = (src) => sx(parse(src))[0];

describe('parser', () => {
  it('binary operators are left to right: 3 + 4 * 2 parses as (3 + 4) * 2', () => {
    expect(one('3 + 4 * 2')).toEqual(['*', ['+', 3, 4], 2]);
  });

  it('unary > binary > keyword', () => {
    expect(one('16 downbeats to: #bd')).toEqual(['to:', ['downbeats', 16], '#bd']);
    expect(one('16 quavers , 16 semiquavers to: #oh')).toEqual([
      'to:', [',', ['quavers', 16], ['semiquavers', 16]], '#oh',
    ]);
    expect(one('p swap: #kick with: #snare')).toEqual(['swap:with:', 'p', '#kick', '#snare']);
  });

  it('keyword arguments take unary and binary messages', () => {
    expect(one('8 randomWalksOn: Scale pentaMinor octaves: 1 + 1 root: 60')).toEqual([
      'randomWalksOn:octaves:root:', 8, ['pentaMinor', 'Scale'], ['+', 1, 1], 60,
    ]);
  });

  it('a parenthesised receiver of a keyword message', () => {
    expect(one('(16 tumbao notes: #( 36 43 )) to: #bass')).toEqual([
      'to:', ['notes:', ['tumbao', 16], { array: [36, 43] }], '#bass',
    ]);
  });

  it('assignment', () => {
    expect(one('p := Performance uniqueInstance')).toEqual([':=', 'p', ['uniqueInstance', 'Performance']]);
    expect(one('a := b := 3')).toEqual([':=', 'a', [':=', 'b', 3]]);
  });

  it('statements separated by periods, trailing period optional', () => {
    expect(sx(parse('p play. p stop.'))).toEqual([['play', 'p'], ['stop', 'p']]);
    expect(sx(parse('p play. p stop'))).toEqual([['play', 'p'], ['stop', 'p']]);
    expect(sx(parse(''))).toEqual([]);
    expect(sx(parse('"just a comment"'))).toEqual([]);
  });

  it('cascade applies to the receiver of the last message', () => {
    expect(one('16 downbeats offset: 1; to: #hh')).toEqual([
      ';', ['downbeats', 16], ['offset:', '@', 1], ['to:', '@', '#hh'],
    ]);
    expect(one('Transcript show: 1; cr; show: 2')).toEqual([
      ';', 'Transcript', ['show:', '@', 1], ['cr', '@'], ['show:', '@', 2],
    ]);
  });

  it('cascade parts can be chains', () => {
    expect(one('x foo; bar baz')).toEqual([';', 'x', ['foo', '@'], ['baz', ['bar', '@']]]);
  });

  it('nested literal arrays and bare identifiers become symbols', () => {
    expect(one("#( 36 43 #bd 'x' #(1 2) (3) hh at:put: + true false nil -2 )")).toEqual({
      array: [36, 43, '#bd', 'x', { array: [1, 2] }, { array: [3] }, '#hh', '#at:put:', '#+', true, false, null, -2],
    });
    const arr = parse('#( bd )').statements[0].value;
    expect(arr[0]).toBe(sym('bd'));
  });

  it('negative literals vs subtraction', () => {
    expect(one('-3')).toBe(-3);
    expect(one('#bass transpose: -12')).toEqual(['transpose:', '#bass', -12]);
    expect(one('3 - 4')).toEqual(['-', 3, 4]);
    expect(one('3 -4')).toEqual(['-', 3, 4]);
    expect(one('3-4')).toEqual(['-', 3, 4]);
  });

  it('temporaries declaration', () => {
    const ast = parse('| a b | a := 1');
    expect(ast.temps).toEqual(['a', 'b']);
  });

  it('records positions', () => {
    const ast = parse('p play.\n16 downbeats to: #bd');
    const send = ast.statements[1];
    expect(send.pos).toEqual({ start: 8, end: 28 });
    expect(send.receiver.pos).toEqual({ start: 8, end: 20 });
  });

  it('rejects unsupported syntax with a clear message', () => {
    expect(() => parse('x := [ 3 ]')).toThrow('Blocks [ ] not supported in CoypuJS');
    expect(() => parse('^ 3')).toThrow('Return (^) not supported in CoypuJS');
    expect(() => parse('{ 1. 2 }')).toThrow('Dynamic arrays { } not supported in CoypuJS');
    expect(() => parse('thisContext')).toThrow('thisContext not supported in CoypuJS');
  });

  it('reports syntax errors with positions', () => {
    expect(() => parse('p play p')).not.toThrow(); // unary chain: (p play) p
    expect(() => parse('(3 + 4')).toThrow(/\) expected/);
    expect(() => parse('3 + ')).toThrow(/Expression expected/);
    expect(() => parse('3 )')).toThrow(/Unmatched \)/);
    expect(() => parse('to: #bd')).toThrow(/Receiver expected/);
    try { parse('p freq: 120.\n p freq: (3'); } catch (e) { expect(e.pos.line).toBe(2); }
  });
});
