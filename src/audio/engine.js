// The browser audio backend: superdough (Strudel's Dirt-style sampler and synths on Web Audio).
// The only module that imports superdough, so a change in its API changes one place.
//
// superdough 1.4.0: superdough(value, t, duration), t being the absolute AudioContext time.

import {
  superdough, samples, initAudio, registerSynthSounds, getAudioContext, soundMap,
} from 'superdough';

const SAMPLES = 'github:tidalcycles/dirt-samples';

const AUDIO_FILE = /\.(wav|mp3|ogg|flac|m4a|aac|webm)$/i;

let loading = null;

function pickFiles(folder) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    else input.accept = 'audio/*';
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/**
 * Unlock audio and start loading sounds. Call it from a user gesture (a click or a key press):
 * browsers keep an AudioContext suspended until then. Safe to call any number of times.
 */
export function startAudio() {
  const ctx = getAudioContext();
  // superdough's initAudio means to resume the context but never does, so resume it here
  if (ctx.state !== 'running') ctx.resume();
  loading ??= Promise.all([
    initAudio(),
    samples(SAMPLES),
    registerSynthSounds(),
  ]).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** runtime.audio for the Performance. */
export const engine = {
  now: () => getAudioContext().currentTime,
  /** Every sound superdough knows right now: name -> { type, count } (count = samples in a bank). */
  sounds() {
    const out = {};
    for (const [name, { data }] of Object.entries(soundMap.get())) {
      const bank = data?.samples;
      out[name] = { type: data?.type ?? 'synth', count: Array.isArray(bank) ? bank.length : bank ? Object.keys(bank).length : 0 };
    }
    return out;
  },
  /** Load a sample bank: 'github:user/repo', an https URL of a strudel.json, or a {name: [urls]} map. */
  loadSamples(source) {
    return samples(source);
  },
  /**
   * Open the browser's file or folder picker and load the audio files chosen as sample banks.
   * Needs a user gesture (the Run click is one). A folder gives one bank per directory that holds
   * audio, named after it; a single file gives a bank named after the file.
   * @returns {Promise<string[]>} the bank names ([] when the picker was cancelled)
   */
  async loadLocal(kind) {
    const files = await pickFiles(kind === 'folder');
    const banks = {};
    for (const file of files.sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name))) {
      if (!AUDIO_FILE.test(file.name)) continue;
      const parts = file.webkitRelativePath ? file.webkitRelativePath.split('/') : [];
      const raw = parts.length > 1 ? parts[parts.length - 2] : file.name.replace(/\.[^.]+$/, '');
      const name = raw.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'local';
      (banks[name] ??= []).push(URL.createObjectURL(file));
    }
    if (Object.keys(banks).length) await samples(banks);
    return Object.keys(banks);
  },
  trigger(value, time, duration) {
    superdough(value, time, duration).catch((error) => console.warn('[CoypuJS]', error));
  },
};
