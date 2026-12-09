// Symbol basics. Coypu shorthands (#hh mute, #bd swapWith: #cp, #rumba asRhythm, ...)
// come in later milestones.

import { defineMethods } from './objects.js';

defineMethods('Symbol', {
  isSymbol() { return true; },
  asSymbol() { return this; },
  asString() { return this.name; },
  size() { return this.name.length; },
});
