// Loads every runtime module so its methods and globals are registered.
import './kernel.js';
import './integer.js';
import './array.js';
import './string.js';
import './symbol.js';
import './dictionary.js';
import './sequencer.js';
import './rhythm.js';
import './scale.js';
import './melody.js';
import './performance.js';
import './sounds.js';

export { Performance } from './performance.js';

export * from './objects.js';
