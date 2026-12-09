# CoypuJS: a browser interpreter for the Coypu subset of Pharo

## Goal

Run the Coypu snippets from the Coypu FLOSS docs
(https://lucretiomsp.github.io/musicwithpharo/coypuFloss/index.html) directly in the browser,
so each code block on the docs site can be played inline. Sound comes from Strudel's
`superdough` (Dirt-style sampler + synths on Web Audio). Deploys as static files on GitHub Pages.

Not a goal: a general Smalltalk. No class definitions, no blocks, no control flow, no images,
no reflection.

## Scope of the language

Everything the docs use, and nothing more:

- Statements separated by `.`; optional trailing `.`
- Comments: `"..."`
- Assignment: `p := Performance uniqueInstance.` (workspace variables, persistent across runs)
- Literals: integers, floats, negative numbers, `'strings'`, `#symbols`, `#keyword:symbols:`,
  literal arrays `#( 36 43 #bd 'x' #(1 2) )` (bare identifiers inside a literal array become symbols,
  as in Pharo)
- Messages with standard precedence: unary > binary > keyword, left to right
- Binary operators: `+ - * / // \\ , @ < > <= >= =`
- Parentheses
- Cascades: `16 downbeats offset: 1; to: #hh.` (cascade applies to the receiver of the last message)
- Globals (capitalised identifiers) resolve to built-in class objects: `Performance`,
  `PerformerSuperDirt`, `Scale`, `Chord`, `Rhythm`, `SmallInteger`, `Transcript`
- `doesNotUnderstand:` produces a readable error: `16 bomba: '36 38'` must report
  "Integer doesNotUnderstand: #bomba:" (the docs show this on purpose)

Out of scope (raise a clear "not supported in CoypuJS" error): `[ ]` blocks, `^`, `thisContext`,
`{ }` dynamic arrays (add later if a doc snippet needs them), class/method definition,
`Metacello` (make it a no-op that prints "already loaded").

## Architecture

```
src/
  lexer.js        tokens with source positions
  parser.js       AST: Sequence, Assign, Send, Cascade, Literal, Var
  eval.js         tree walker, workspace, send() with selector lookup
  runtime/
    objects.js    JS value <-> Pharo class mapping, method tables
    integer.js    rhythm generators, bpm, bars, arithmetic
    array.js      transforms, notes, conversions
    string.js     note parsing ('36 43 36 41', 'c4', chord names)
    symbol.js
    scale.js      Scale class side
    chord.js      Chord class side
    sequencer.js  Sequencer / SequencerPoly data structures
    performance.js
    performers.js PerformerSuperDirt (superdough), others as stubs
  audio/
    clock.js      lookahead scheduler
    engine.js     superdough wrapper
  embed.js        turns <pre><code class="language-pharo"> blocks into runnable editors
test/
  *.test.js       vitest
```

### Value model

Map Pharo objects onto plain JS values, no boxing unless needed:

| Pharo | JS |
|---|---|
| SmallInteger, Float | `number` (keep an `isInteger` check for class dispatch) |
| String | `string` |
| Symbol | `class Sym { name }`, interned via a `Map` |
| Array | `Array` |
| Rhythm / step pattern | `Array` of 0/1 (the Coypu representation), or a small `Seq` class if needed |
| Sequencer | `class Sequencer` |
| Performance | singleton `class Performance` (Pharo's is a Dictionary subclass, so support `at:`, `keys`, `removeKey:`) |
| Class objects | `class PClass { name, classSide: {selector: fn} }` |

`classOf(value)` returns the Pharo class name. `send(receiver, selector, args)` looks up
`methods[classOf(receiver)][selector]`, walks a tiny hardcoded superclass chain
(SmallInteger > Integer > Number > Object, Array > SequenceableCollection > Object, etc.),
and calls `doesNotUnderstand` on a miss.

Register methods declaratively:

```js
defineMethods('Integer', {
  downbeats() { ... },
  'tumbao:'(notesString) { ... },
  'randomTrigsWithProbability:'(p) { ... },
});
```

## Selector inventory (from the docs)

Port behaviour from the Coypu source (https://github.com/lucretiomsp/coypu), not from these
summaries. Use the `<rhythmCreation>` pragma in the Pharo source to enumerate rhythms, and keep
`Rhythm list` consistent with it.

### Integer: rhythm generators (receiver = number of steps)
tresillo, claveSon, rumba, tumbao, banda, bomba, plena, bossa, cumbiaClave, shiko, gahu, soukous,
adowa, sikyi, bembe, aksak, trueAksak, jungleKick, jungleSnare, jungleRim, downbeats, upbeats,
quavers, semiquavers, trigs, rests, wholes, semibreves, breves, randomTrigs,
randomTrigsWithProbability:

Plus the keyword forms that attach notes: `claveSon:`, `tumbao:` (and every rhythm that has one
in Coypu), taking a string like `'36 43 36 41'`.

### Integer / Number: other
bpm, bars, `+ - * /`, randomNotes:, randomWalksOn:, randomWalksOn:octaves:,
randomWalksOn:octaves:root:, randomNotesFrom:, randomNotesFrom:octaves:, randomNotesIn:,
withRandomNotesMin:max:, randomOctaves:, generateMelodyFromScaleDegrees:root:startDegree:length:

### Array
euclidean (`#(5 16) euclidean`), to:, notes:, offset:, offsetLeft, offsetRight, flip, reverse,
palindrome, transpose:, times:, `*`, progression:, asSeq, asMondoNotes, asMondoSounds,
asMondoIndex, asDirtNotes, asDirtIndex, intoScale:, arpeggiate:, arpeggiate:octave:, melodyFrom:,
size

### String
asMidiNote, asMidiNN, parseChord, chords:

### Scale (class side)
major, minor, pentaMinor, bebop, sakura, gypsy, blues, and the keyword forms major:, pentaMinor:,
gypsy:, blues:octaves:, plus fullScale on the result. Port the full table from Coypu.

### Chord (class side)
list, traceList

### Rhythm (class side)
list

### Performance
uniqueInstance, performer:, freq:, bpm:, play, playFor:, playCyclicFor:, stop, start,
resetAllSequencers, mute:, unmute:, muteAll, solo:, unsolo:, restore, temporarySave, loop:,
unloop, transpose:, rhythm:, swap:with:, remove:, at:, keys

`mute:` and `solo:` accept a symbol or an array of symbols. Symbol shorthands also exist:
`#hh mute`, `#hh solo`, `#hh unsolo`, and `#bd swapWith: #cp`.

### Performers
PerformerSuperDirt new: the real one, backed by superdough.
PerformerPhausto, PerformerKyma, PerformerLocal, PerformerMIDI: accept `new`, then on `play` print
"not available in the browser, using SuperDirt". EcoPhausto / TurboPhausto: same, forwarding to
the Performance.

### Misc
`SmallInteger maxVal`, `Transcript show:` / `cr` (to an output pane).

## Semantics to get right

- `to: #key` on a rhythm creates or replaces the sequencer under that key in the Performance.
  Under PerformerSuperDirt, the key is the Dirt sample name (`#bd`, `#hh`, `#cp`), with `n` from
  the sequencer's notes or index when present.
- Each sequencer has its own length; polymetric realignment must work (16 against 13 realigns
  after 208 steps).
- `freq: 132 bpm`: in Coypu `bpm` on a number returns a frequency, and the step rate is 16th notes.
  Check the exact conversion in the Coypu source and copy it.
- `play` while already playing must not restart the clock. Live edits (`to:`, `remove:`, `mute:`)
  take effect from the next step.
- `playFor: 128 bars` stops after N bars. `playCyclicFor: n` loops.
- `loop: 64` wraps every sequencer at step 64. `unloop` restores natural lengths.
- `temporarySave` / `restore` snapshot and restore the whole Performance state.
- Notes are MIDI numbers. Pass them to superdough as `note` (superdough accepts numbers and names).
- Mondo / Dirt conversions (`asMondoSounds`, `asDirtIndex`, ...) control which superdough field a
  value fills (`s`, `n`, `note`). Mirror Coypu's meaning.

## Audio: superdough

```js
import { superdough, samples, initAudioOnFirstClick, registerSynthSounds, getAudioContext }
  from 'superdough';

export const ready = Promise.all([
  initAudioOnFirstClick(),
  samples('github:tidalcycles/dirt-samples'),
  registerSynthSounds(),
]);

export function trigger(value, time, duration) {
  // value: { s: 'bd', n: 0, note: 36, gain, ... }
  superdough(value, time, duration);
}
```

Check the installed version's README for the second argument. Older docs call it `deadline`
(seconds from now), newer ones call it `time`. Wrap it in `engine.js` so only one place changes.
Pin the version in package.json.

Licence: superdough is AGPL-3.0-or-later, which the docs site and repo need to be compatible with.

### Clock

Standard Web Audio lookahead scheduler:

- `setInterval` every 25 ms; schedule all steps whose time falls within the next 100 ms
- Step duration = 60 / bpm / 4 (16ths), using whatever conversion Coypu uses
- Global step counter; each sequencer reads `step % its length` (or `% loopLength` when looping)
- Tempo changes apply from the next step without a jump

Synth sounds (`sawtooth`, etc.) need a duration: use one step unless the sequencer specifies one.

## Docs embedding

`embed.js`, loaded by the docs pages:

- Find `pre > code.language-pharo` (or whatever class the site uses) blocks
- Add Run / Stop buttons, make the code editable (contenteditable or CodeMirror 6 if it's cheap)
- Run = evaluate the whole block; Cmd/Ctrl+Enter = evaluate the selection or current line
  (Pharo "Do it")
- One shared workspace and Performance across all blocks on a page, so later blocks can use `p`
- An output line under each block for results (`printString` of the last value) and errors

Build with Vite into a single ES module the docs site can include.

## Tests (vitest)

- Lexer: every token type, positions, comments inside statements
- Parser: precedence (`3 + 4 * 2` = 14, `16 downbeats to: #bd`), cascades, nested literal arrays,
  bare identifiers inside `#( )`, a parenthesised receiver of a keyword message
- Eval: workspace persistence, doesNotUnderstand message text, cascade receiver
- Rhythms: each generator's output against vectors taken from Coypu itself (export them once from
  a Pharo image to `test/fixtures/rhythms.json`)
- Transforms: euclidean, offset, flip, palindrome, times:
- Scales and chords against Coypu fixtures
- Performance: to: replaces, remove:, mute/solo/restore, loop:, swap:with:
- Clock: with a fake AudioContext time, check event times for 16 vs 13 step patterns over 208 steps
- Docs corpus: scrape every snippet from the docs pages into `test/fixtures/snippets/` and make
  sure each parses and evaluates without error (audio stubbed)

The docs-corpus test is the acceptance criterion: when every snippet runs, the job is done.

## Milestones

1. Lexer, parser, evaluator, and the docs-corpus parse test passing
2. Performance + PerformerSuperDirt + clock + downbeats/claveSon/quavers: the index and First
   Sounds pages play
3. Full rhythm library + transforms + Rhythm list
4. Scales, chords, melody, random generators
5. Mute/solo/loop/save/restore/swap, playFor:, playCyclicFor:
6. Docs embedding, deploy on GitHub Pages

## Fixture export from Pharo

Write a small Pharo script that dumps reference data to JSON, so JS behaviour is checked against
the real Coypu: every `<rhythmCreation>` selector at sizes 8, 13, 16, 32; euclidean for a grid of
(k, n); every Scale; `Chord list`; bpm conversions. Randomised generators: check shape and range
only.
