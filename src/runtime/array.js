// Array / SequenceableCollection basics.
// Coypu transforms (euclidean, offset:, asSeq, ...) live in rhythm.js; fullScale / intoScale: in scale.js.

import { defineMethods, printString, displayClassName, classOf } from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

function index(coll, i, selector) {
  if (!Number.isInteger(i)) throw new CoypuRuntimeError(`Integer index expected in #${selector}`);
  if (i < 1 || i > coll.length) throw new CoypuRuntimeError(`SubscriptOutOfBounds: ${i}`);
  return i - 1;
}

defineMethods('SequenceableCollection', {
  size() { return this.length; },
  isEmpty() { return this.length === 0; },
  notEmpty() { return this.length > 0; },
  isEmptyOrNil() { return this.length === 0; },
  'at:'(i) { return this[index(this, i, 'at:')]; },
  first() {
    if (this.length === 0) throw new CoypuRuntimeError('CollectionIsEmpty');
    return this[0];
  },
  last() {
    if (this.length === 0) throw new CoypuRuntimeError('CollectionIsEmpty');
    return this[this.length - 1];
  },
  'first:'(n) { return this.slice(0, n); },
  'last:'(n) { return this.slice(Math.max(0, this.length - n)); },
  'includes:'(x) { return this.includes(x); },
  'indexOf:'(x) { return this.indexOf(x) + 1; },
  'copyFrom:to:'(a, b) { return this.slice(a - 1, b); },
});

defineMethods('Array', {
  isArray() { return true; },
  'at:put:'(i, v) { this[index(this, i, 'at:put:')] = v; return v; },
  ','(other) {
    if (!Array.isArray(other)) {
      throw new CoypuRuntimeError(`${displayClassName(classOf(other))} cannot be concatenated to an Array`);
    }
    return [...this, ...other];
  },
  reversed() { return [...this].reverse(); },
  copy() { return [...this]; },
  asArray() { return this; },
  max() { return Math.max(...this); },
  min() { return Math.min(...this); },
  sum() { return this.reduce((a, b) => a + b, 0); },
  asString() { return printString(this); },
});
