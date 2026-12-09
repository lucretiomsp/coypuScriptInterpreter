// Sounds: what the audio backend can play, and how to load more.
//   Sounds list                              "-> Dictionary: sound name -> a description"
//   Sounds names                             "-> sorted Array of sound names"
//   Sounds loadFolder / loadFile             "-> opens a picker for audio on this computer"
//   Sounds load: 'github:user/repo'          "-> loads a sample bank (strudel.json), then answers Sounds"
// Without a backend (Node, tests) there is nothing loaded, so the list is empty.

import { defineClass, runtime, sym } from './objects.js';
import { PDictionary } from './dictionary.js';
import { CoypuRuntimeError } from '../errors.js';

const describe = ({ type, count }) => (count ? `${type}, ${count} samples` : type);

function loadLocal(cls, kind) {
  if (!runtime.audio?.loadLocal) throw new CoypuRuntimeError('Sounds loadFolder / loadFile need the browser audio engine');
  Promise.resolve(runtime.audio.loadLocal(kind)).then(
    (names) => runtime.transcript(names.length ? `Loaded: ${names.join(', ')}\n` : 'No audio files chosen\n'),
    (e) => runtime.transcript(`Could not load: ${e?.message ?? e}\n`),
  );
  return cls;
}

defineClass('Sounds', {
  classSide: {
    list() {
      const sounds = runtime.audio?.sounds?.() ?? {};
      return new PDictionary(Object.keys(sounds).sort().map((k) => [sym(k), describe(sounds[k])]));
    },
    names() {
      return Object.keys(runtime.audio?.sounds?.() ?? {}).sort();
    },
    'load:'(source) {
      if (!runtime.audio?.loadSamples) throw new CoypuRuntimeError('Sounds load: needs the browser audio engine');
      const url = typeof source === 'string' ? source : source?.toString();
      // fire and forget: sounds appear in `Sounds list` once the download finishes
      Promise.resolve(runtime.audio.loadSamples(url)).then(
        () => runtime.transcript(`Loaded sounds from ${url}\n`),
        (e) => runtime.transcript(`Could not load ${url}: ${e?.message ?? e}\n`),
      );
      return this;
    },
    /** Sounds loadFolder: pick a folder on this computer; each folder of audio becomes a bank. */
    loadFolder() { return loadLocal(this, 'folder'); },
    /** Sounds loadFile: pick one or more audio files; each file becomes a sound named after it. */
    loadFile() { return loadLocal(this, 'file'); },
  },
});
