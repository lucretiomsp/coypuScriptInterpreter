import { describe, it, expect } from 'vitest';
import { tokenize } from '../src/lexer.js';

const types = (src) => tokenize(src).map((t) => t.type);
const values = (src) => tokenize(src).slice(0, -1).map((t) => t.value);

describe('lexer', () => {
  it('identifiers, keywords, assignment', () => {
    expect(types('p := Performance uniqueInstance.')).toEqual(['ident', 'assign', 'ident', 'ident', 'period', 'eof']);
    expect(values('p freq: 132')).toEqual(['p', 'freq:', 132]);
    expect(types('a:=b')).toEqual(['ident', 'assign', 'ident', 'eof']);
  });

  it('numbers: integers, floats, exponents, radix', () => {
    expect(values('36 0.25 1e3 2.5e-1 16r1F')).toEqual([36, 0.25, 1000, 0.25, 31]);
  });

  it('a period after a number ends the statement', () => {
    expect(types('16.')).toEqual(['number', 'period', 'eof']);
    expect(types('16. 3')).toEqual(['number', 'period', 'number', 'eof']);
  });

  it('minus is always a separate binary token', () => {
    expect(tokenize('-12').map((t) => [t.type, t.value]).slice(0, 2)).toEqual([['binary', '-'], ['number', 12]]);
    expect(values('x*-1')).toEqual(['x', '*', '-', 1]);
  });

  it('strings with doubled quotes', () => {
    expect(values("'it''s' '36 43'")).toEqual(["it's", '36 43']);
  });

  it('symbols: plain, keyword, binary, quoted', () => {
    const toks = tokenize("#bd #at:put: #+ #'hello world' ##foo");
    expect(toks.slice(0, -1).map((t) => [t.type, t.value])).toEqual([
      ['symbol', 'bd'], ['symbol', 'at:put:'], ['symbol', '+'], ['symbol', 'hello world'], ['symbol', 'foo'],
    ]);
  });

  it('literal array and byte array openers', () => {
    expect(types('#( 1 #(2) ) #[1 2]')).toEqual([
      'litArrayStart', 'number', 'litArrayStart', 'number', 'rparen', 'rparen',
      'byteArrayStart', 'number', 'number', 'rbracket', 'eof',
    ]);
  });

  it('binary operators', () => {
    expect(values('a + b // c \\\\ d , e @ f <= g >= h = i ~= j')).toEqual([
      'a', '+', 'b', '//', 'c', '\\\\', 'd', ',', 'e', '@', 'f', '<=', 'g', '>=', 'h', '=', 'i', '~=', 'j',
    ]);
  });

  it('punctuation', () => {
    expect(types('( ) [ ] { } . ; ^ :')).toEqual([
      'lparen', 'rparen', 'lbracket', 'rbracket', 'lbrace', 'rbrace', 'period', 'semicolon', 'caret', 'colon', 'eof',
    ]);
  });

  it('skips comments, including inside statements and across lines', () => {
    expect(values('16 "steps" downbeats "a\nmultiline\ncomment" to: #bd')).toEqual([16, 'downbeats', 'to:', 'bd']);
  });

  it('tracks positions', () => {
    const toks = tokenize('p := 3.\n  16 downbeats');
    const downbeats = toks.find((t) => t.value === 'downbeats');
    expect(downbeats).toMatchObject({ start: 13, end: 22, line: 2, col: 6 });
    expect(toks[0]).toMatchObject({ start: 0, end: 1, line: 1, col: 1 });
  });

  it('reports unterminated strings and comments with a position', () => {
    expect(() => tokenize("x := 'abc")).toThrow(/Unterminated string/);
    expect(() => tokenize('x "abc')).toThrow(/Unterminated comment/);
    try { tokenize("\n  'abc"); } catch (e) { expect(e.pos).toMatchObject({ line: 2, col: 3 }); }
  });
});
