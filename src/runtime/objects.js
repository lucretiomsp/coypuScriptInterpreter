// JS value <-> Pharo class mapping, method tables and message sending.
//
// Pharo objects are plain JS values where possible (see the value model in
// coypu-js-interpreter.md). Methods are registered per class name with defineMethods();
// send() looks them up along a small hardcoded superclass chain.

import { DoesNotUnderstand } from '../errors.js';

// ---------------------------------------------------------------- Symbols

export class Sym {
  constructor(name) {
    this.name = name;
    Object.freeze(this);
  }
  toString() { return `#${this.name}`; }
}

const symbolTable = new Map();

/** Interned symbol: sym('bd') === sym('bd'). */
export function sym(name) {
  let s = symbolTable.get(name);
  if (!s) {
    s = new Sym(name);
    symbolTable.set(name, s);
  }
  return s;
}

/** Name of a symbol or string, for selectors that accept either. */
export function symName(v) {
  if (v instanceof Sym) return v.name;
  if (typeof v === 'string') return v;
  return null;
}

// ---------------------------------------------------------------- Classes

/** A Pharo class object, e.g. the value of the global `Performance`. */
export class PClass {
  constructor(name, { superclass = null, classSide = {} } = {}) {
    this.name = name;
    this.superclass = superclass; // PClass or null
    this.classSide = { ...classSide };
  }
}

/** Instance-side superclass chain, by class name. */
const superclassOf = {
  ProtoObject: null,
  Object: 'ProtoObject',
  UndefinedObject: 'Object',
  Boolean: 'Object',
  True: 'Boolean',
  False: 'Boolean',
  Magnitude: 'Object',
  Number: 'Magnitude',
  Integer: 'Number',
  SmallInteger: 'Integer',
  LargePositiveInteger: 'Integer',
  LargeNegativeInteger: 'Integer',
  Float: 'Number',
  SmallFloat64: 'Float',
  Collection: 'Object',
  SequenceableCollection: 'Collection',
  ArrayedCollection: 'SequenceableCollection',
  Array: 'ArrayedCollection',
  String: 'ArrayedCollection',
  ByteString: 'String',
  Symbol: 'String',
  ByteSymbol: 'Symbol',
  Class: 'Object',
};

/** Register a class in the instance-side chain (for runtime classes like Sequencer). */
export function defineSuperclass(name, superName = 'Object') {
  superclassOf[name] = superName;
}

/** Class names from most to least specific. */
export function classChain(name) {
  const chain = [];
  for (let c = name; c; c = superclassOf[c] ?? (c === 'Object' || c === 'ProtoObject' ? null : 'Object')) {
    chain.push(c);
  }
  return chain;
}

/** Pharo class name of a JS value. */
export function classOf(value) {
  if (value === null || value === undefined) return 'UndefinedObject';
  switch (typeof value) {
    case 'number':
      if (Number.isInteger(value)) {
        if (Number.isSafeInteger(value)) return 'SmallInteger';
        return value > 0 ? 'LargePositiveInteger' : 'LargeNegativeInteger';
      }
      return 'SmallFloat64';
    case 'string': return 'ByteString';
    case 'boolean': return value ? 'True' : 'False';
    default: break;
  }
  if (value instanceof Sym) return 'ByteSymbol';
  if (Array.isArray(value)) return value.constructor?.pharoClass ?? 'Array'; // Rhythm extends Array
  if (value instanceof PClass) return `${value.name} class`;
  const ctor = value.constructor;
  if (ctor && ctor.pharoClass) return ctor.pharoClass;
  return 'Object';
}

/** The name Pharo users expect to see for a class in messages. */
const displayNames = {
  SmallInteger: 'Integer',
  LargePositiveInteger: 'Integer',
  LargeNegativeInteger: 'Integer',
  SmallFloat64: 'Float',
  ByteString: 'String',
  ByteSymbol: 'Symbol',
};
export function displayClassName(name) {
  return displayNames[name] ?? name;
}

// ---------------------------------------------------------------- Method tables

/** methods[className][selector] = function (this = receiver, ...args) */
export const methods = Object.create(null);

export function defineMethods(className, table) {
  const t = (methods[className] ??= Object.create(null));
  for (const [selector, fn] of Object.entries(table)) t[selector] = fn;
}

/** Add class-side methods to a PClass. */
export function defineClassMethods(pclass, table) {
  Object.assign(pclass.classSide, table);
}

function lookup(receiver, selector) {
  if (receiver instanceof PClass) {
    for (let c = receiver; c; c = c.superclass) {
      const fn = c.classSide[selector];
      if (fn) return fn;
    }
    for (const name of classChain('Class')) {
      const fn = methods[name]?.[selector];
      if (fn) return fn;
    }
    return null;
  }
  for (const name of classChain(classOf(receiver))) {
    const fn = methods[name]?.[selector];
    if (fn) return fn;
  }
  return null;
}

export function respondsTo(receiver, selector) {
  return lookup(receiver, selector) !== null;
}

/** Send a message. Throws DoesNotUnderstand on a miss (unless the receiver handles it). */
export function send(receiver, selector, args = []) {
  const fn = lookup(receiver, selector);
  if (fn) return fn.apply(receiver, args);
  const dnu = lookup(receiver, 'doesNotUnderstand:');
  if (dnu) return dnu.call(receiver, selector, args);
  const cls = receiver instanceof PClass ? `${receiver.name} class` : displayClassName(classOf(receiver));
  throw new DoesNotUnderstand(cls, selector, receiver, args);
}

/** Number of arguments a selector takes. */
export function arity(selector) {
  if (/^[a-zA-Z_]\w*$/.test(selector)) return 0;
  if (selector.includes(':')) return selector.split(':').length - 1;
  return 1;
}

// ---------------------------------------------------------------- Printing

function article(name) {
  return /^[AEIOU]/.test(name) ? `an ${name}` : `a ${name}`;
}

function printNumber(n) {
  if (Number.isInteger(n)) return String(n);
  if (Number.isNaN(n)) return 'NaN';
  if (n === Infinity) return 'Float infinity';
  if (n === -Infinity) return 'Float negativeInfinity';
  return String(n);
}

/** Pharo printString of a value. */
export function printString(value) {
  if (value === null || value === undefined) return 'nil';
  if (typeof value === 'number') return printNumber(value);
  if (typeof value === 'string') return `'${value.replace(/'/g, "''")}'`;
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Sym) {
    return /^[a-zA-Z_][\w:]*$/.test(value.name) || /^[+\-*/\\<>=~@%|&?,!]+$/.test(value.name)
      ? `#${value.name}`
      : `#'${value.name.replace(/'/g, "''")}'`;
  }
  if (Array.isArray(value)) return `#(${value.map(printElement).join(' ')})`;
  if (value instanceof PClass) return value.name;
  // a runtime object can define printOn() returning its print string
  if (typeof value.printString === 'function') return value.printString();
  return article(displayClassName(classOf(value)));
}

// inside a literal array Pharo drops nothing: #(1 #a 'x' #(2)) prints the same way,
// except non-literal objects which print as their printString
function printElement(v) {
  return printString(v);
}

/** displayString: like printString but strings and symbols print bare. */
export function displayString(value) {
  if (typeof value === 'string') return value;
  if (value instanceof Sym) return value.name;
  return printString(value);
}

// ---------------------------------------------------------------- Globals

/** Capitalised identifiers resolve here: name -> value (usually a PClass). */
export const globals = new Map();

/** Create (or extend) a global class object. */
export function defineClass(name, { superclass = null, classSide = {} } = {}) {
  let cls = globals.get(name);
  if (cls instanceof PClass) {
    Object.assign(cls.classSide, classSide);
    if (superclass) cls.superclass = superclass;
  } else {
    cls = new PClass(name, { superclass, classSide });
    globals.set(name, cls);
  }
  return cls;
}

export function defineGlobal(name, value) {
  globals.set(name, value);
  return value;
}

// ---------------------------------------------------------------- Shared runtime context

/**
 * Mutable context the runtime methods can reach: the Transcript output sink, etc.
 * The Interpreter fills it in.
 */
export const runtime = {
  transcript: (_text) => {},
  /** Uniform [0, 1) source behind every Coypu random generator; tests swap it for a seeded one. */
  random: Math.random,
  /**
   * Audio backend the Performance plays through, or null (Node, tests: nothing is scheduled).
   * { now(): seconds, trigger(value, time, duration), setInterval?, clearInterval? }
   */
  audio: null,
};

/** Pharo `Random new nextInteger: n`: an integer in 1..n. */
export function nextInteger(n) {
  return Math.floor(runtime.random() * n) + 1;
}

/** Pharo `Random new nextIntegerBetween: a and: b`, inclusive. */
export function nextIntegerBetween(a, b) {
  return a + Math.floor(runtime.random() * (b - a + 1));
}
