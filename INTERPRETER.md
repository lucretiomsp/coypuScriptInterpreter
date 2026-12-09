# How the CoypuJS interpreter works, and how to extend it

This guide covers how CoypuJS turns Coypu/Pharo source text into a result, and how to teach it
new classes and methods. For the project goals, the selector inventory and the milestones, see
[coypu-js-interpreter.md](coypu-js-interpreter.md).

---

## 1. The big picture

```
source text ──▶ lexer.js ──▶ tokens ──▶ parser.js ──▶ AST ──▶ eval.js ──▶ send() ──▶ runtime methods
                                                                 │                   (src/runtime/*.js)
                                                                 └── workspace (variables kept between runs)
```

| File | Role |
|---|---|
| `src/lexer.js` | Splits the source into tokens. Each token keeps its position. |
| `src/parser.js` | Builds an AST from the tokens, using Pharo's precedence rules. |
| `src/eval.js` | Walks the AST. Keeps the Playground workspace. Turns every message into a `send()`. |
| `src/runtime/objects.js` | The object model: maps JS values to Pharo classes, holds the method tables, `send()`, printing and globals. |
| `src/runtime/*.js` | The "class library": one module per area (kernel, integer, array, string, sequencer, rhythm, scale, melody, performance…). |
| `src/runtime/index.js` | Imports every runtime module so all their methods are registered. |
| `src/errors.js` | `CoypuSyntaxError`, `CoypuRuntimeError`, `CoypuUnsupportedError`, `DoesNotUnderstand`. |
| `src/audio/*` | The clock and the superdough engine that `p play` uses. They are not part of the language core. |
| `src/playground.js` | The browser UI: Cmd+D runs the code (*Do it*), Cmd+P runs it and inserts the result (*Print it*). |
| `src/embed.js` | The docs embed: makes every `pre > code` block that parses runnable (Run/Stop, Cmd+Enter/Cmd+D, Cmd+P), with one workspace for the whole page. Built to `dist/coypu-embed.js`. |
| `src/selection.js` | The *Do it* range (the selection, or the line under the cursor), shared by both UIs. |

The public entry point is the `Interpreter` class:

```js
import { Interpreter } from './src/eval.js';

const interp = new Interpreter({ transcript: (text) => console.log(text) });
interp.evaluate('3 + 4 * 2');      // 14; throws on error
interp.run("16 bomba: '36 38'");   // { ok: false, error } and never throws
```

---

## 2. Lexer (`src/lexer.js`)

`tokenize(source)` makes a single pass over the string and produces tokens of the form
`{ type, value, start, end, line, col }`. The token types are:

```
ident | keyword | binary | number | string | symbol | char | assign
litArrayStart (#() | byteArrayStart (#[) | lparen | rparen | lbracket | rbracket
lbrace | rbrace | period | semicolon | caret | colon | eof
```

Some details:

- `foo:` becomes a `keyword` token and `foo` becomes an `ident`. `:=` becomes `assign`.
- Binary selectors are built from the characters `+-*/\<>=~@%|&?,!`.
- `-` is always emitted as its own `binary` token. The parser decides whether it is a negative
  literal (`-3`, written with no space) or a subtraction.
- Comments (`"..."`) are skipped.
- Every token keeps its source offsets. Through the AST, these offsets let errors point at the
  exact failing expression.

## 3. Parser (`src/parser.js`)

This is a hand-written recursive-descent parser. It produces a small AST. Every node has
`pos: { start, end }`.

| Node | Fields |
|---|---|
| `Sequence` | `temps`, `statements` (the whole program) |
| `Assign` | `name`, `value` |
| `Send` | `receiver`, `selector`, `args` |
| `Cascade` | `receiver`, `parts` (each part is a `Send` chain rooted at a `CascadeReceiver`) |
| `CascadeReceiver` | (placeholder for the cascade's receiver) |
| `Literal` | `value` (already a runtime value: number, string, `Sym`, array, true/false/nil) |
| `Var` | `name` |

Precedence follows Pharo: **unary > binary > keyword**, evaluated left to right, so
`3 + 4 * 2` is `14`. The methods `parseUnaryMessages`, `parseBinaryMessages` and
`parseKeywordMessage` handle the three levels. A keyword message collects all its parts into a
single selector (`at:put:`).

Literal arrays (`#(36 #bd 'x' hh #(1 2) true)`) are fully built at parse time. Bare identifiers
inside them become symbols, as they do in Pharo.

**Deliberately unsupported**, because the Coypu docs don't need them: blocks `[ ]`, dynamic
arrays `{ }`, `^` return, `thisContext`, `super` and character literals `$c`. They raise a
`CoypuUnsupportedError` that points at the source location, rather than failing in a confusing
way.

## 4. Evaluator (`src/eval.js`)

`Interpreter.eval(node)` is a `switch` over the node type:

- **Sequence**: declares the temporaries in the workspace, then evaluates each statement and
  answers the value of the last one.
- **Literal**: answers the value. Arrays are copied so that runtime methods which mutate them
  can't corrupt the AST.
- **Var**: looks the name up in this order: pseudo-variables (`nil true false self`), then the
  workspace, then `globals`. An unknown capitalised name is an error. An unknown lowercase name
  answers `nil`, as in Pharo's Playground.
- **Assign**: stores the value in the workspace. Assigning to a global is refused.
- **Send**: evaluates the receiver, then the arguments, then calls `send(receiver, selector, args)`.
- **Cascade**: evaluates the receiver once, then evaluates each part with that receiver bound
  to `CascadeReceiver`.

The **workspace** is a `Map` that lives as long as the `Interpreter`. That is why
`p := Performance uniqueInstance` in one run is still there in the next. There are no method
contexts or blocks, so the evaluator stays this small.

**Errors**: `withPos()` attaches the source range of the innermost failing `Send`. A plain JS
exception thrown inside a runtime method (a `TypeError`, for example) is wrapped in a
`CoypuRuntimeError` with that position, so the Playground can highlight it.

## 5. The object model (`src/runtime/objects.js`)

This file is what you need to understand before extending the interpreter.

### 5.1 Values are plain JS values

Pharo objects are not wrapped. Wherever possible they are native JS values:

| Pharo | JS | `classOf()` |
|---|---|---|
| nil | `null` / `undefined` | `UndefinedObject` |
| true / false | `boolean` | `True` / `False` |
| SmallInteger, Float | `number` | `SmallInteger`, `LargePositiveInteger`, `SmallFloat64` |
| String | `string` | `ByteString` |
| Symbol | `Sym` (interned, see `sym('bd')`) | `ByteSymbol` |
| Array | `Array` | `Array`, or the array's `constructor.pharoClass` (e.g. `Rhythm extends Array`) |
| Class objects (`Performance`, `Scale`…) | `PClass` | `"<Name> class"` |
| Anything else | an instance of a JS class with `static pharoClass = 'Name'` | `'Name'` |

`classOf(value)` (`src/runtime/objects.js:91`) is the only place where this mapping lives.

### 5.2 Classes are names, and inheritance is a table

Instance-side inheritance is a plain lookup table, `superclassOf` (`src/runtime/objects.js:50`):

```
SmallInteger → Integer → Number → Magnitude → Object → ProtoObject
ByteString → String → ArrayedCollection → SequenceableCollection → Collection → Object
ByteSymbol → Symbol → String → …
Array → ArrayedCollection → …
```

A class name that isn't in the table falls back to `Object`. `defineSuperclass(name, superName)`
adds an entry. `classChain(name)` answers the chain from the most specific class to the least.

### 5.3 Methods are tables of JS functions

```js
methods[className][selector] = function (...args) { /* this === receiver */ }
```

`defineMethods(className, table)` merges a table of methods into a class. You can call it from
any module, as often as you like. It works like a Pharo *extension method*: `performance.js`
adds `to:` to `Symbol`, `String`, `Array` and `Integer`, for example.

### 5.4 Sending a message

`send(receiver, selector, args)` (`src/runtime/objects.js:164`) works in this order:

1. If the receiver is a `PClass`, it walks the `classSide` tables up the `PClass.superclass`
   links, then the instance methods of `Class` and `Object`.
2. Otherwise it walks `classChain(classOf(receiver))` and looks for `methods[name][selector]`.
3. It calls the function it finds, with `this` set to the receiver and the arguments spread.
4. If no method is found, it tries the receiver's `doesNotUnderstand:` method.
5. If that doesn't exist either, it throws `DoesNotUnderstand` with a message like
   `Integer doesNotUnderstand: #bomba:`.

### 5.5 Globals, printing and shared state

- `globals` is a `Map` of capitalised names to values, usually `PClass` objects. Use
  `defineClass(name, { superclass, classSide })` to create or extend one, and
  `defineGlobal(name, value)` for other values (`Transcript` is a `TranscriptStream` instance).
- `printString(value)` gives Pharo's print form (`#(1 #a 'x')`, `nil`, `a Sequencer…`).
  Objects can define their own `printString()` JS method.
  `displayString` prints strings and symbols without quotes.
- `runtime` holds the mutable context that methods can reach: `runtime.transcript(text)`,
  `runtime.random` (tests replace it with a seeded generator) and `runtime.audio` (the backend,
  or `null` in Node).

---

## 6. Extending the interpreter

### 6.1 Adding methods to an existing class

Pick the runtime module for that area, or create one (see 6.3), and call `defineMethods`:

```js
// src/runtime/integer.js
import { defineMethods } from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

defineMethods('Integer', {
  // unary:     16 isPowerOfTwo
  isPowerOfTwo() { return this > 0 && (this & (this - 1)) === 0; },

  // binary:    7 %% 3   (any combination of the binary characters)
  '%%'(n) { return this % n; },

  // keyword:   16 clampFrom: 1 to: 8   → selector 'clampFrom:to:', one argument per keyword
  'clampFrom:to:'(lo, hi) {
    if (typeof lo !== 'number' || typeof hi !== 'number') {
      throw new CoypuRuntimeError('clampFrom:to: expects numbers');
    }
    return Math.min(Math.max(this, lo), hi);
  },
});
```

Rules of thumb:

- **The selector is the key.** Write it exactly as Pharo spells it, colons included. Quote any
  key that isn't a plain identifier. A backslash needs JS escaping: Pharo's `\\` is the key
  `'\\\\'`.
- **`this` is the receiver** and can be a primitive (`16`, `'abc'`). Runtime modules are ES
  modules, so they run in strict mode and `this` is not boxed. Use **method shorthand**
  (`name() {}`), never arrow functions, or `this` will be wrong.
- **Arguments arrive already evaluated** and can be any value. Check their types and throw a
  `CoypuRuntimeError` with a message in Pharo's style.
- **Always return a value.** Return `this` where Pharo would implicitly `^self`.
  `undefined` prints as `nil`.
- **Define the method on the most general class that fits.** `Number` covers integers and
  floats. `Integer` covers `SmallInteger` and `Large*Integer`. `String` also covers `Symbol`,
  so give `Symbol` its own method if it should behave differently. Never register a method on
  the concrete names `SmallInteger` or `ByteString` unless you really mean it.
- **To call another Coypu method, use `send()`**, e.g. `send(this, 'asRhythm')`. Calling
  the JS function directly skips dynamic dispatch, and with it any overrides on subclasses.
- **Mutation**: a Pharo method that mutates its receiver should mutate the JS value in place.
  If it answers a new collection, return a new array.
- Put shared pure helpers in `src/runtime/util.js` (for example `asDirtPureNotes`,
  `elementwise` and `parseChord`) so several classes can reuse them.

### 6.2 Adding class-side methods to an existing class

Class-side methods live on the `PClass` object stored in `globals`. `defineClass` extends a
class that already exists:

```js
import { defineClass } from './objects.js';

defineClass('Scale', {
  classSide: {
    // Scale whole
    whole() { return [0, 2, 4, 6, 8, 10]; },
  },
});
```

Inside a class-side method, `this` is the `PClass`. Its name is available as `this.name`.

### 6.3 Adding a brand-new class

As an example, here is a `Metronome` class that is created with `Metronome new`, configured
with keyword messages, prints nicely and inherits from `Object`.

**1. Write the JS class and give it a Pharo name**

```js
// src/runtime/metronome.js
// Metronome: a tiny example class.

import {
  defineMethods, defineClass, defineSuperclass, printString, runtime,
} from './objects.js';
import { CoypuRuntimeError } from '../errors.js';

export class Metronome {
  static pharoClass = 'Metronome';           // what classOf() answers for instances

  constructor() {
    this.bpm = 120;
    this.beats = 4;
  }

  /** Used by printString / Cmd+P. */
  printString() { return `a Metronome (${this.bpm} bpm, ${this.beats}/4)`; }
}
```

**2. Place it in the hierarchy**

```js
defineSuperclass('Metronome', 'Object');      // the instance-side chain: Metronome → Object
```

A subclass is just a chain entry plus a JS subclass:

```js
export class AccentMetronome extends Metronome { static pharoClass = 'AccentMetronome'; }
defineSuperclass('AccentMetronome', 'Metronome');
```

Instance-side lookup only reads the `superclassOf` table. `extends` only shares JS fields and
helper methods. Keep the two in sync.

**3. Instance-side methods**

```js
defineMethods('Metronome', {
  bpm() { return this.bpm; },
  'bpm:'(n) {
    if (typeof n !== 'number' || n <= 0) throw new CoypuRuntimeError('bpm: expects a positive number');
    this.bpm = n;
    return this;                               // allows cascades: m bpm: 90; beats: 3
  },
  'beats:'(n) { this.beats = n; return this; },
  tick() { runtime.transcript('tick\n'); return this; },
  secondsPerBeat() { return 60 / this.bpm; },
});
```

**4. The global and its class-side methods**

`Class >> new` refuses by default (`Foo new is not available in CoypuJS`), so a class that can
be instantiated must define `new` on its class side:

```js
import { send } from './objects.js';

defineClass('Metronome', {
  classSide: {
    new() { return new Metronome(); },
    'bpm:'(n) { return send(new Metronome(), 'bpm:', [n]); },  // Metronome bpm: 90
  },
});
```

For class-side inheritance, pass the parent `PClass`:
`defineClass('AccentMetronome', { superclass: globals.get('Metronome'), classSide: { … } })`.
For a singleton, follow `Performance` (`src/runtime/performance.js`): `uniqueInstance` answers
the single instance, and `new` throws.

**5. Register the module**

Add it to `src/runtime/index.js`. The order matters only when a module needs something another
module defines at import time:

```js
import './metronome.js';
export { Metronome } from './metronome.js';   // if tests or the UI need the JS class
```

That's all. Now this works:

```smalltalk
m := Metronome new bpm: 90; beats: 3; yourself.
m printString.          "'a Metronome (90 bpm, 3/4)'"
m secondsPerBeat.       "0.6666666666666666"
m class.                "Metronome"
m foo.                  "Metronome doesNotUnderstand: #foo"
```

### 6.4 Other useful patterns already in the codebase

| Need | Look at |
|---|---|
| A collection-like class backed by a JS `Array` (so it prints as `#(…)` and gets every Array method) | `Rhythm extends Array` in `src/runtime/sequencer.js` (note `Symbol.species`, so that `map` and `slice` answer plain Arrays) |
| A Dictionary-like class (`at:`, `at:put:`, `keys`, string/symbol keys treated as equal) | `PDictionary` in `src/runtime/dictionary.js`; `Performance extends PDictionary` |
| A family of similar classes generated in a loop | the stub performers in `src/runtime/performance.js` |
| Generating many selectors from a table | `rhythmsTo` in `src/runtime/performance.js` (`16 tumbao: … to: #bass`) |
| Accepting any message silently | `Metacello >> doesNotUnderstand:` in `src/runtime/kernel.js` |
| Randomness that tests can reproduce | always use `runtime.random`, `nextInteger`, `nextIntegerBetween` and never `Math.random` |
| Writing to the Transcript | `runtime.transcript(text)` |
| Playing sound | go through `runtime.audio` (which may be `null`); see `src/runtime/performance.js` and `src/audio/` |

### 6.5 Extending the language itself (syntax)

Most features are just new methods. Syntax changes touch three layers:

1. **Lexer**: only if a new token type is needed. Most constructs already tokenize (`[`, `]`,
   `{`, `}`, `^` and `$` all exist).
2. **Parser**: replace the `throw this.unsupported(...)` in `parsePrimary` with a function that
   builds a new node type, and document the node in the comment at the top of the file.
3. **Evaluator**: add a `case` to `Interpreter.eval`. Blocks, for example, would need a `Block`
   node, a runtime `BlockClosure` value (with `static pharoClass = 'BlockClosure'` and
   `value`/`value:` methods) and lexical scopes for parameters and temporaries, where today
   there is only the flat workspace.

---

## 7. Testing your extension

Tests use vitest (`npm test`). Node lives in `/opt/homebrew/bin`, so you may need
`export PATH=/opt/homebrew/bin:$PATH` first.

- **Unit tests**: add cases next to the existing ones, e.g. in `test/eval.test.js`:

  ```js
  import { Interpreter } from '../src/eval.js';
  const ev = (src) => new Interpreter().evaluate(src);

  it('Metronome', () => {
    expect(ev('(Metronome new bpm: 90) secondsPerBeat')).toBeCloseTo(0.667, 3);
    expect(() => ev('Metronome new bpm: 0')).toThrow('bpm: expects a positive number');
  });
  ```

- **Docs corpus** (`test/corpus.test.js`): every snippet from the Coypu docs, scraped into
  `test/fixtures/snippets/` with `npm run scrape`, must parse and evaluate. Each docs page runs
  in one workspace, in order. If your work makes a snippet listed in `PENDING` pass, the test
  fails on purpose (`it.fails`): remove the snippet from the list.
- **Randomness**: set `runtime.random` to a seeded generator in the test so the results are
  deterministic.

## 8. Checklist

- [ ] The selector is spelled exactly as in Pharo/Coypu, colons included.
- [ ] Methods use the `name() {}` form, not arrow functions, and return a value (`this` for `^self`).
- [ ] Arguments are validated and errors are thrown as `CoypuRuntimeError`.
- [ ] New classes have `static pharoClass`, a `defineSuperclass` entry, a `defineClass` global with
      `new` (if instantiable) and a `printString()`.
- [ ] The module is imported in `src/runtime/index.js`.
- [ ] Coypu methods are called through `send()`, and random values come from `runtime.random`.
- [ ] Tests are added, `npm test` is green, and any deviation from upstream Coypu is noted in `README.md`.
