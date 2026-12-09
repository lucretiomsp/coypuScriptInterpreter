# coypuScriptInterpreter
A lightweight js interpreter for Coypu the Pharo DSL for programmin music on-the-fly

See [coypu-js-interpreter.md](coypu-js-interpreter.md) for the design and milestones, and
[INTERPRETER.md](INTERPRETER.md) for how the interpreter works and how to add classes and methods.

## Development

Requires Node ≥ 22.

```sh
npm install
npm test          # vitest
npm run scrape    # refresh test/fixtures/snippets/ from the Coypu FLOSS docs
npm run dev       # Playground at /, docs embed demo at /embed-demo.html
npm run build     # dist/: the site plus the standalone dist/coypu-embed.js
```

```js
import { Interpreter } from './src/eval.js';

const interp = new Interpreter({ transcript: (text) => console.log(text) });
interp.evaluate('3 + 4 * 2');            // 14 (binary messages are left to right)
interp.run("16 bomba: '36 38'");         // { ok: false, error: 'Integer doesNotUnderstand: #bomba:' }
```

## Status

- [x] Milestone 1: lexer, parser, evaluator, docs-corpus parse test
- [x] Milestone 2: Performance, PerformerSuperDirt, clock, first rhythms (`npm run dev`, then
  Cmd+D in the Playground: the index and First Sounds snippets play through superdough)
- [x] Milestone 3: full rhythm library and transforms (data side; `to:` comes with Milestone 2)
- [x] Milestone 4: scales, chords, melody, random generators
- [x] Milestone 5: mute/solo/loop/save/restore/swap, playFor:, playCyclicFor:
- [x] Milestone 6: docs embedding, GitHub Pages deploy

### Embedding in the docs

Every push to `main` tests, builds and deploys `dist/` to GitHub Pages
(`.github/workflows/pages.yml`; one-time setup: Settings → Pages → Source: *GitHub Actions*).
A docs page then needs one line:

```html
<script type="module" src="https://lucretiomsp.github.io/coypuScriptInterpreter/coypu-embed.js"></script>
```

Every `<pre><code>` block whose text parses as CoypuJS becomes editable, with **Run** / **Stop**
buttons and a result line. Inside a block, <kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+<kbd>Enter</kbd> (or
<kbd>D</kbd>) runs the selection or the current line, <kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+<kbd>P</kbd>
prints it, <kbd>Esc</kbd> stops. Blocks that do not parse (SuperCollider, OSC layouts, templates)
stay as they are; `<pre class="no-coypu">` opts a block out. All blocks of a page share one
workspace and one Performance, and `p` is bound to `Performance uniqueInstance` from the start.
To embed by hand, set `window.CoypuJS = { manual: true }` before the script and call
`CoypuJS.embed(root, { selector })`.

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
- `16 tumbao: '36 43 36 41' to: #bass` (and the other `rhythm:to:` forms) work as the First
  Sounds page uses them; Coypu has no such selectors.
- Mondo patterns play each trig at its onset inside the step (Coypu plays it at the step start).
- `p bpm` answers the tempo computed from `freq` (Coypu's answers nil).
- Without a performer set, `p play` uses PerformerSuperDirt. The other performers (Phausto, Kyma,
  Local, MIDI) print "… is not available in the browser, using SuperDirt" and play through it.

### Sound in the browser

`p play` drives a Web Audio lookahead clock (`src/audio/clock.js`) that hands each SuperDirt
event to superdough (`src/audio/engine.js`), with the samples from `tidalcycles/dirt-samples`.
Sound names the docs use that this sample set lacks are aliased: `kick`→`bd`, `snare`→`sd`,
`clap`→`cp`, `hihat`→`hh`, `conga`→`tabla`, `acid`→`sawtooth` (`src/audio/dirt.js`). As in
Coypu under SuperDirt, a sample's `n` (from `asDirtNotes`, `sound: 'bd:3'`) selects the sample.
Sequencer notes give the pitch only for superdough's synths (`sawtooth`, `square`, `sine`, ...).
