// String basics. Pattern notations (hexBeat, asDirtNotes, Mondo) live in rhythm.js; note and
// chord parsing (asMidiNote, parseChord) in scale.js.

import { defineMethods, sym, Sym, displayString, displayClassName, classOf } from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

defineMethods('String', {
  size() { return displayString(this).length; },
  isString() { return true; },
  ','(other) {
    if (typeof other !== 'string' && !(other instanceof Sym)) {
      throw new CoypuRuntimeError(`${displayClassName(classOf(other))} cannot be concatenated to a String`);
    }
    return displayString(this) + displayString(other);
  },
  asString() { return displayString(this); },
  asSymbol() { return sym(displayString(this)); },
  asUppercase() { return displayString(this).toUpperCase(); },
  asLowercase() { return displayString(this).toLowerCase(); },
  asNumber() {
    const n = Number(displayString(this).trim());
    return Number.isNaN(n) ? null : n;
  },
  asInteger() {
    const m = /-?\d+/.exec(displayString(this));
    return m ? Number(m[0]) : null;
  },
  'includesSubstring:'(s) { return displayString(this).includes(displayString(s)); },
  substrings() { return displayString(this).split(/\s+/).filter(Boolean); },
  'substrings:'(seps) {
    const set = new Set(displayString(seps));
    const out = [];
    let cur = '';
    for (const ch of displayString(this)) {
      if (set.has(ch)) { if (cur) out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  },
  trimBoth() { return displayString(this).trim(); },
  reversed() { return [...displayString(this)].reverse().join(''); },
});
