// Symbol basics. #rumba asRhythm lives in rhythm.js; the Performance shorthands
// (#hh mute, #bd swapWith: #cp, ...) come with the Performance.

import { defineMethods } from './objects.js';

defineMethods('Symbol', {
  isSymbol() { return true; },
  asSymbol() { return this; },
  asString() { return this.name; },
  size() { return this.name.length; },
});
