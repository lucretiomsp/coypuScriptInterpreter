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
- [ ] Milestone 3: full rhythm library and transforms
- [ ] Milestone 4: scales, chords, melody, random generators
- [ ] Milestone 5: mute/solo/loop/save/restore/swap, playFor:, playCyclicFor:
- [ ] Milestone 6: docs embedding, GitHub Pages deploy
