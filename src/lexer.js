// Tokenizer for the Coypu subset of Pharo.
//
// Token: { type, value, start, end, line, col }
//   type ∈ ident | keyword | binary | number | string | symbol | char
//          | assign | litArrayStart | byteArrayStart
//          | lparen | rparen | lbracket | rbracket | lbrace | rbrace
//          | period | semicolon | caret | colon | eof
//
// `-` before a number is always emitted as a separate binary token; the parser decides
// whether it is a negative literal (adjacent, in primary position) or a subtraction.
// Comments are skipped.

import { CoypuSyntaxError } from './errors.js';

const BINARY_CHARS = new Set('+-*/\\<>=~@%|&?,!'.split(''));
const isDigit = (c) => c >= '0' && c <= '9';
const isLetter = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isIdentChar = (c) => isLetter(c) || isDigit(c);
const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

export function tokenize(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;

  const pos = (start) => ({ start, end: i, line, col: start - lineStart + 1 });
  const error = (msg, start = i) => {
    throw new CoypuSyntaxError(msg, { start, end: Math.max(start + 1, i), line, col: start - lineStart + 1 });
  };
  const push = (type, value, start, tokLine, tokCol) => {
    tokens.push({ type, value, start, end: i, line: tokLine, col: tokCol });
  };

  while (i < source.length) {
    const c = source[i];

    if (isSpace(c)) {
      if (c === '\n') { line++; lineStart = i + 1; }
      i++;
      continue;
    }

    const start = i;
    const tokLine = line;
    const tokCol = i - lineStart + 1;

    // comment
    if (c === '"') {
      i++;
      while (i < source.length && source[i] !== '"') {
        if (source[i] === '\n') { line++; lineStart = i + 1; }
        i++;
      }
      if (i >= source.length) error('Unterminated comment', start);
      i++;
      continue;
    }

    // identifier or keyword
    if (isLetter(c)) {
      while (i < source.length && isIdentChar(source[i])) i++;
      if (source[i] === ':' && source[i + 1] !== '=') {
        i++;
        push('keyword', source.slice(start, i), start, tokLine, tokCol);
      } else {
        push('ident', source.slice(start, i), start, tokLine, tokCol);
      }
      continue;
    }

    if (isDigit(c)) {
      push('number', readNumber(), start, tokLine, tokCol);
      continue;
    }

    if (c === "'") {
      push('string', readString(), start, tokLine, tokCol);
      continue;
    }

    if (c === '$') {
      if (i + 1 >= source.length) error('Character literal expected after $');
      i += 2;
      push('char', source[i - 1], start, tokLine, tokCol);
      continue;
    }

    if (c === '#') {
      const n = source[i + 1];
      if (n === '(') { i += 2; push('litArrayStart', '#(', start, tokLine, tokCol); continue; }
      if (n === '[') { i += 2; push('byteArrayStart', '#[', start, tokLine, tokCol); continue; }
      if (n === '{') { i += 2; push('lbrace', '#{', start, tokLine, tokCol); continue; }
      i++;
      while (source[i] === '#') i++; // ##foo is the same as #foo
      const s = source[i];
      if (s === "'") { push('symbol', readString(), start, tokLine, tokCol); continue; }
      if (isLetter(s)) { push('symbol', readSymbolName(), start, tokLine, tokCol); continue; }
      if (BINARY_CHARS.has(s)) {
        while (i < source.length && BINARY_CHARS.has(source[i])) i++;
        push('symbol', source.slice(start, i).replace(/^#+/, ''), start, tokLine, tokCol);
        continue;
      }
      error('Invalid symbol literal', start);
    }

    if (c === ':' && source[i + 1] === '=') {
      i += 2;
      push('assign', ':=', start, tokLine, tokCol);
      continue;
    }

    const single = {
      '(': 'lparen', ')': 'rparen', '[': 'lbracket', ']': 'rbracket',
      '{': 'lbrace', '}': 'rbrace', '.': 'period', ';': 'semicolon', '^': 'caret', ':': 'colon',
    }[c];
    if (single) {
      i++;
      push(single, c, start, tokLine, tokCol);
      continue;
    }

    if (BINARY_CHARS.has(c)) {
      i++;
      // a '-' is only allowed as the first character, so `x*-1` is `x * -1`
      while (i < source.length && BINARY_CHARS.has(source[i]) && source[i] !== '-') i++;
      push('binary', source.slice(start, i), start, tokLine, tokCol);
      continue;
    }

    error(`Unexpected character '${c}'`, start);
  }

  tokens.push({ type: 'eof', value: null, start: i, end: i, line, col: i - lineStart + 1 });
  return tokens;

  function readNumber() {
    const start = i;
    while (isDigit(source[i])) i++;
    // radix: 16r1F
    if (source[i] === 'r' && /[0-9A-Z]/.test(source[i + 1] ?? '')) {
      const radix = Number(source.slice(start, i));
      i++;
      const digitsStart = i;
      while (/[0-9A-Z]/.test(source[i] ?? '')) i++;
      const value = parseInt(source.slice(digitsStart, i), radix);
      if (Number.isNaN(value) || radix < 2 || radix > 36) error('Invalid radix number', start);
      return value;
    }
    // fraction part only if a digit follows the dot (`16.` ends a statement)
    if (source[i] === '.' && isDigit(source[i + 1] ?? '')) {
      i++;
      while (isDigit(source[i])) i++;
    }
    // exponent: 1e3, 2.5e-3
    if (source[i] === 'e' && (isDigit(source[i + 1] ?? '') || (source[i + 1] === '-' && isDigit(source[i + 2] ?? '')))) {
      i += source[i + 1] === '-' ? 2 : 1;
      while (isDigit(source[i])) i++;
    }
    // Plain JS numbers (see the value model): 1.0 and 1 are indistinguishable at runtime.
    return Number(source.slice(start, i));
  }

  function readString() {
    const start = i;
    i++; // opening quote
    let out = '';
    for (;;) {
      if (i >= source.length) error('Unterminated string', start);
      const ch = source[i];
      if (ch === "'") {
        if (source[i + 1] === "'") { out += "'"; i += 2; continue; }
        i++;
        return out;
      }
      if (ch === '\n') { line++; lineStart = i + 1; }
      out += ch;
      i++;
    }
  }

  function readSymbolName() {
    const start = i;
    while (isIdentChar(source[i] ?? '')) i++;
    while (source[i] === ':' && source[i + 1] !== '=') {
      i++;
      while (isIdentChar(source[i] ?? '')) i++;
    }
    return source.slice(start, i);
  }
}
