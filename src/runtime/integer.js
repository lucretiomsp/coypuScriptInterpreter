// Number / Integer: arithmetic and conversions.
// Rhythm generators, bpm and bars live in rhythm.js; random generators in melody.js.

import { defineMethods, printString, displayClassName, classOf } from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

function num(x, selector) {
  if (typeof x !== 'number') {
    throw new CoypuRuntimeError(`${displayClassName(classOf(x))} cannot be used as the argument of Number>>#${selector}`);
  }
  return x;
}

function nonZero(x, selector) {
  if (num(x, selector) === 0) throw new CoypuRuntimeError('ZeroDivide');
  return x;
}

defineMethods('Number', {
  '+'(x) { return this + num(x, '+'); },
  '-'(x) { return this - num(x, '-'); },
  '*'(x) { return this * num(x, '*'); },
  // Pharo answers a Fraction for inexact integer division; CoypuJS answers a Float
  '/'(x) { return this / nonZero(x, '/'); },
  '//'(x) { return Math.floor(this / nonZero(x, '//')); },
  '\\\\'(x) { nonZero(x, '\\\\'); return ((this % x) + x) % x; },
  'rem:'(x) { return this % nonZero(x, 'rem:'); },
  'quo:'(x) { return Math.trunc(this / nonZero(x, 'quo:')); },
  '<'(x) { return this < num(x, '<'); },
  '>'(x) { return this > num(x, '>'); },
  '<='(x) { return this <= num(x, '<='); },
  '>='(x) { return this >= num(x, '>='); },
  '='(x) { return this === x; },
  '~='(x) { return this !== x; },
  'max:'(x) { return Math.max(this, num(x, 'max:')); },
  'min:'(x) { return Math.min(this, num(x, 'min:')); },
  'between:and:'(a, b) { return this >= num(a, 'between:and:') && this <= num(b, 'between:and:'); },
  abs() { return Math.abs(this); },
  negated() { return -this; },
  negative() { return this < 0; },
  positive() { return this >= 0; },
  sign() { return Math.sign(this); },
  squared() { return this * this; },
  sqrt() { return Math.sqrt(this); },
  rounded() { return Math.round(this); },
  truncated() { return Math.trunc(this); },
  floor() { return Math.floor(this); },
  ceiling() { return Math.ceil(this); },
  'roundTo:'(x) { return Math.round(this / num(x, 'roundTo:')) * x; },
  asInteger() { return Math.trunc(this); },
  asFloat() { return this; },
  asNumber() { return this; },
  asString() { return printString(this); },
  isNumber() { return true; },
  isInteger() { return Number.isInteger(this); },
  isFloat() { return !Number.isInteger(this); },
  isZero() { return this === 0; },
  reciprocal() { return 1 / nonZero(this, 'reciprocal'); },
});

defineMethods('Integer', {
  even() { return this % 2 === 0; },
  odd() { return this % 2 !== 0; },
  isPrime() {
    if (this < 2) return false;
    for (let d = 2; d * d <= this; d++) if (this % d === 0) return false;
    return true;
  },
  factorial() {
    if (this < 0) throw new CoypuRuntimeError('Not valid for negative integers');
    let r = 1;
    for (let k = 2; k <= this; k++) r *= k;
    return r;
  },
  'gcd:'(x) {
    let a = Math.abs(this);
    let b = Math.abs(num(x, 'gcd:'));
    while (b) [a, b] = [b, a % b];
    return a;
  },
  'lcm:'(x) {
    let a = Math.abs(this);
    let b = Math.abs(num(x, 'lcm:'));
    const prod = a * b;
    while (b) [a, b] = [b, a % b];
    return a === 0 ? 0 : prod / a;
  },
  printStringHex() { return this.toString(16).toUpperCase(); },
  'printString:'(radix) { return this.toString(num(radix, 'printString:')).toUpperCase(); },
});
