# coypuScriptInterpreter
A lightweight js interpreter for Coypu the Pharo DSL for programmin music on-the-fly

See [coypu-js-interpreter.md](coypu-js-interpreter.md) for the design and milestones.

## Development

Requires Node ≥ 22.

```sh
npm install
npm test          # vitest
npm run scrape    # refresh test/fixtures/snippets/ from the Coypu FLOSS docs
```

```js
import { Interpreter } from './src/eval.js';

const interp = new Interpreter({ transcript: (text) => console.log(text) });
interp.evaluate('3 + 4 * 2');            // 14 (binary messages are left to right)
interp.run("16 bomba: '36 38'");         // { ok: false, error: 'Integer doesNotUnderstand: #bomba:' }
```

## Status

- [x] Milestone 1: lexer, parser, evaluator, docs-corpus parse test
- [ ] Milestone 2: Performance, PerformerSuperDirt, clock, first rhythms
- [x] Milestone 3: full rhythm library and transforms (data side; `to:` comes with Milestone 2)
- [x] Milestone 4: scales, chords, melody, random generators
- [ ] Milestone 5: mute/solo/loop/save/restore/swap, playFor:, playCyclicFor:
- [ ] Milestone 6: docs embedding, GitHub Pages deploy

### Where CoypuJS departs from the Coypu source

Ported from Coypu @ `134efb4`. A few places fix what is clearly a bug upstream, so the docs
snippets behave as the docs describe:

- `fullScale` repeats the scale every 12 semitones up to 127 (Coypu steps by the scale's size),
  and `intoScale:` counts degrees from middle C in that range (Coypu indexes past the end).
- `randomWalksOn:octaves:` and `blues:octaves:` use their octaves argument.
- `-` is a rest in the comma notation (`'36 , -/4 , 41' asDirtNotes`), as Coypu's comments say.
- `parseChord` knows the root `g`, and matches camelCase chord names (`'0-minMaj7'`).
- `Array >> offset:` shifts by n (Coypu: n - 1), like `Sequencer >> offset:`.
- `sound:`, `asDirtSounds` and `asMondoSounds` store one SuperDirt sound per event; string
  parameter values (`gain: '0.4 0.8'`) are parsed to numbers.
- `melodyFrom:` (the docs' name) is `randomMelodyFrom:`, a compact take on Coypu's GenPitchPool
  melody rules rather than a port of the whole Gen* framework.
- `[sd sd]/4` in Mondo notation divides the whole group (Coypu recurses forever).
