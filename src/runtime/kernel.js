// Object, nil, Booleans, Class, and the system globals the docs touch:
// Transcript, SmallInteger, Metacello.

import {
  defineMethods, defineClass, defineGlobal, classOf, displayClassName, globals,
  printString, displayString, runtime, Sym,
} from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

// ---------------------------------------------------------------- Object

function equal(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  }
  // Pharo: 'abc' = #abc is true (String = compares characters)
  if ((typeof a === 'string' || a instanceof Sym) && (typeof b === 'string' || b instanceof Sym)) {
    return displayString(a) === displayString(b);
  }
  return false;
}

export { equal };

defineMethods('Object', {
  printString() { return printString(this); },
  displayString() { return displayString(this); },
  printNl() { runtime.transcript(printString(this) + '\n'); return this; },
  yourself() { return this; },
  class() {
    const name = classOf(this);
    return globals.get(name) ?? globals.get(displayClassName(name)) ?? defineClass(name);
  },
  '='(other) { return equal(this, other); },
  '~='(other) { return !equal(this, other); },
  '=='(other) { return this === other; },
  '~~'(other) { return this !== other; },
  isNil() { return false; },
  notNil() { return true; },
  isNumber() { return false; },
  isString() { return false; },
  isSymbol() { return false; },
  isArray() { return false; },
  value() { return this; },
  inspect() { return this; },
});

defineMethods('UndefinedObject', {
  isNil() { return true; },
  notNil() { return false; },
});

defineMethods('Boolean', {
  '&'(other) { return this && other; },
  '|'(other) { return this || other; },
  not() { return !this; },
});

// ---------------------------------------------------------------- Class

defineMethods('Class', {
  name() { return this.name; },
  printString() { return this.name; },
  new() {
    throw new CoypuRuntimeError(`${this.name} new is not available in CoypuJS`);
  },
});

// ---------------------------------------------------------------- SmallInteger

defineClass('SmallInteger', {
  classSide: {
    maxVal() { return 2 ** 60 - 1; }, // Pharo 64-bit SmallInteger maxVal
    minVal() { return -(2 ** 60); },
  },
});

// ---------------------------------------------------------------- Transcript

class TranscriptStream {
  static pharoClass = 'ThreadSafeTranscript';
  printString() { return 'a ThreadSafeTranscript'; }
}
defineMethods('ThreadSafeTranscript', {
  'show:'(x) { runtime.transcript(displayString(x)); return this; },
  'display:'(x) { runtime.transcript(displayString(x)); return this; },
  'print:'(x) { runtime.transcript(printString(x)); return this; },
  'nextPutAll:'(x) { runtime.transcript(displayString(x)); return this; },
  cr() { runtime.transcript('\n'); return this; },
  tab() { runtime.transcript('\t'); return this; },
  space() { runtime.transcript(' '); return this; },
  clear() { return this; },
  flush() { return this; },
  endEntry() { return this; },
});
defineGlobal('Transcript', new TranscriptStream());

// ---------------------------------------------------------------- Metacello (no-op)

class MetacelloStub {
  static pharoClass = 'Metacello';
  printString() { return 'a Metacello'; }
}
defineMethods('Metacello', {
  load() { runtime.transcript('Coypu is already loaded in CoypuJS\n'); return this; },
  // baseline:, repository:, onConflict:, ... all accepted and ignored
  'doesNotUnderstand:'() { return this; },
});
defineClass('Metacello', { classSide: { new() { return new MetacelloStub(); } } });
