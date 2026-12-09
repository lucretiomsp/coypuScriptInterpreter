// The browser audio backend: superdough (Strudel's Dirt-style sampler and synths on Web Audio).
// The only module that imports superdough, so a change in its API changes one place.
//
// superdough 1.4.0: superdough(value, t, duration), t being the absolute AudioContext time.

import {
  superdough, samples, initAudio, registerSynthSounds, getAudioContext,
} from 'superdough';

const SAMPLES = 'github:tidalcycles/dirt-samples';

let loading = null;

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
  trigger(value, time, duration) {
    superdough(value, time, duration).catch((error) => console.warn('[CoypuJS]', error));
  },
};
