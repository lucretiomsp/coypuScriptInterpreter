# Audio Engine

CoypuJS plays sound through **[superdough](https://www.npmjs.com/package/superdough) 1.4.0**, Strudel's Dirt-style sampler/synth engine on Web Audio.

## Wiring
- `src/audio/engine.js` – only module importing superdough; `startAudio()` runs `initAudio()`, loads `github:tidalcycles/dirt-samples`, registers synths. Exports `engine = {now, trigger}`.
- `src/audio/dirt.js` – converts SuperDirt messages to superdough values (renames, drops, aliases).
- `src/audio/clock.js` – Web Audio lookahead clock.
- `src/runtime/performance.js` – `PerformerSuperDirt` sends events to the engine.
- `src/playground.js` / `src/embed.js` – set `runtime.audio = engine`; audio starts on a user gesture.

## Sounds
Sound names are free-form strings passed to superdough.

**Samples** – the `tidalcycles/dirt-samples` bank, fetched at runtime (e.g. `bd`, `sd`, `hh`, `cp`). Pick a variation with `bd:3`.

**Synths** (pitched with `note`):
`sine`/`sin`, `sawtooth`/`saw`, `square`/`sqr`, `triangle`/`tri`, `supersaw`, `pulse`, `user`, and noise: `white`, `pink`, `brown`, `crackle`.

**Aliases**: `kick`→`bd`, `snare`→`sd`, `clap`→`cp`, `hihat`→`hh`, `conga`→`tabla`, `acid`→`sawtooth`.
`nothing` or an empty string plays silence.

## Parameters (Sequencer selectors)
`gain:`, `pan:`, `speed:`, `pitch:` (semitones), `cutoff:`, `resonance:`, `bpf:`, `bpq:`, `room:`, `size:`, `delay:`, `delayTime:`, `delayFb:`, `rel:`/`hold:`, `orbit:` (auto-assigned 0–11), plus `dirt:` for arbitrary keys (e.g. `attack`, `lpf`, `crush`, `shape`) passed straight to superdough.

Not supported in the browser: Kyma, Phausto, Local and MIDI performers (fall back to SuperDirt). Selectors such as `drive`, `decay`, `lfoFreq` are stored but not sent.

## Listing and loading sounds
```smalltalk
Sounds names.                          "sorted Array of every loaded sound"
Sounds list.                           "Dictionary: name -> 'sample, 8 samples' / 'synth'"
Sounds load: 'github:user/repo'.       "load another sample bank (needs a strudel.json)"
Sounds load: 'https://host/strudel.json'.
Sounds loadFolder.                     "pick a folder on your computer"
Sounds loadFile.                       "pick one or more audio files"
```
`loadFolder` makes one bank per directory containing audio, named after the directory (lowercased, e.g. `My Kicks` -> `my_kicks`), files ordered by name, so `'my_kicks:2'` is the third file. `loadFile` names each file's bank after the file. The picker needs a user gesture, so run it from a click or key press; the files stay local and are lost on reload. wav, mp3, ogg, flac, m4a, aac and webm are accepted.

`load:` runs in the background and reports on the Transcript; new names then show up in `Sounds list`. Load before using the sounds, then play them as usual (`'mybank:2'`).

> The full sample list lives in the remote dirt-samples bank and isn't vendored here.
