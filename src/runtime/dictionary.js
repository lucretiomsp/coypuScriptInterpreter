// Dictionary: answered by `Rhythm list`, `Chord list`, and used for a Sequencer's dirtMessage
// and extraParams. The Performance (a Dictionary subclass in Coypu) builds on it.
//
// Keys are normalised so that a string and a symbol with the same characters address the same
// entry ('n' and #n), as Pharo's String = / hash make them do.

import { defineMethods, defineClass, defineSuperclass, printString, Sym } from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

function keyId(key) {
  if (key instanceof Sym) return `s:${key.name}`;
  if (typeof key === 'string') return `s:${key}`;
  if (typeof key === 'number') return `n:${key}`;
  return key; // identity for other objects
}

export class PDictionary {
  static pharoClass = 'Dictionary';

  constructor(entries = []) {
    this.map = new Map(); // keyId -> [key, value]
    for (const [k, v] of entries) this.set(k, v);
  }

  get(key) { return this.map.get(keyId(key))?.[1]; }
  has(key) { return this.map.has(keyId(key)); }
  set(key, value) {
    const id = keyId(key);
    const existing = this.map.get(id);
    this.map.set(id, [existing ? existing[0] : key, value]);
    return value;
  }
  delete(key) { return this.map.delete(keyId(key)); }
  get size() { return this.map.size; }
  keys() { return [...this.map.values()].map(([k]) => k); }
  values() { return [...this.map.values()].map(([, v]) => v); }
  entries() { return [...this.map.values()]; }

  /** Shallow copy (Pharo `copy`). */
  copy() {
    const d = new this.constructor();
    for (const [k, v] of this.entries()) d.set(k, v);
    return d;
  }

  printString() {
    const body = this.entries().map(([k, v]) => `${printString(k)}->${printString(v)} `).join('');
    return `a ${this.constructor.pharoClass}(${body})`;
  }
}

defineSuperclass('HashedCollection', 'Collection');
defineSuperclass('Dictionary', 'HashedCollection');

defineMethods('Dictionary', {
  'at:'(key) {
    if (!this.has(key)) throw new CoypuRuntimeError(`KeyNotFound: key ${printString(key)} not found in ${this.constructor.pharoClass}`);
    return this.get(key);
  },
  'at:put:'(key, value) { return this.set(key, value); },
  'at:ifAbsent:'(key, value) { return this.has(key) ? this.get(key) : value; },
  'includesKey:'(key) { return this.has(key); },
  'removeKey:'(key) {
    if (!this.has(key)) throw new CoypuRuntimeError(`KeyNotFound: key ${printString(key)} not found in ${this.constructor.pharoClass}`);
    const v = this.get(key);
    this.delete(key);
    return v;
  },
  'removeKey:ifAbsent:'(key, value) {
    if (!this.has(key)) return value;
    const v = this.get(key);
    this.delete(key);
    return v;
  },
  keys() { return this.keys(); },
  values() { return this.values(); },
  size() { return this.size; },
  isEmpty() { return this.size === 0; },
  notEmpty() { return this.size > 0; },
  'includes:'(value) { return this.values().includes(value); },
  copy() { return this.copy(); },
});

defineClass('Dictionary', { classSide: { new() { return new PDictionary(); } } });
