// Docs corpus: every snippet scraped from the Coypu FLOSS docs (npm run scrape) must parse
// and, from Milestone 2 on, evaluate without error. This is the acceptance criterion.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/parser.js';
import { Interpreter } from '../src/eval.js';
import { Performance } from '../src/runtime/index.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'snippets');
const skip = JSON.parse(readFileSync(join(dir, '..', 'snippets-skip.json'), 'utf8'));
const files = readdirSync(dir).filter((f) => f.endsWith('.st')).sort();
const runnable = files.filter((f) => !(f in skip));

describe('docs corpus', () => {
  it('has snippets', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  describe('parses', () => {
    it.each(runnable)('%s', (file) => {
      expect(() => parse(readFileSync(join(dir, file), 'utf8'))).not.toThrow();
    });
  });

  // The snippets of one docs page run in order in one workspace, as a reader would run them
  // (later snippets use the `p` an earlier one assigned). Pages that use `p` without assigning
  // it assume the reader already has one, so every page starts with
  // `p := Performance uniqueInstance`. No audio backend: nothing sounds.
  //
  // PENDING snippets are expected to fail until their milestone lands; `it.fails` flags the
  // moment one starts passing, so it can be moved out of this list.
  const PENDING = {
    'gallery-001.st': 'SuperDirtExamples',
    'melody-015.st': 'M5: Symbol shorthands (#bass transpose:)',
    'operators-003.st': 'M5: Symbol shorthands (#hh flip)',
    'performing-001.st': 'M5: EcoPhausto',
    'performing-002.st': 'M5: EcoPhausto (ep playFor:)',
    'performing-004.st': 'M5: EcoPhausto (ep bpm:)',
    'performing-006.st': 'M5: Symbol shorthands (#hh mute)',
    'performing-009.st': 'M5: swap:with: on parts set up earlier; #kick swapWith:',
    'phausto-midi-002.st': 'M5: TurboPhausto',
    'phausto-midi-006.st': 'M5: PerformerMIDI midiOut:',
    'phausto-midi-007.st': 'M5: midiCh:to:',
    'rhythms-advanced-003.st': 'M5: Symbol shorthands (#hh flip)',
    'setup-003.st': 'M5: TurboPhausto',
    'setup-007.st': 'M5: PerformerMIDI midiOut:',
  };

  describe('evaluates', () => {
    const pages = Map.groupBy(runnable, (f) => f.replace(/-\d+\.st$/, ''));
    for (const [page, pageFiles] of pages) {
      describe(page, () => {
        let interp;
        beforeAll(() => {
          Performance.reset();
          interp = new Interpreter();
          interp.evaluate('p := Performance uniqueInstance');
        });
        afterAll(() => Performance.reset());
        for (const file of pageFiles) {
          const run = () => interp.evaluate(readFileSync(join(dir, file), 'utf8'));
          if (file in PENDING) it.fails(`${file} (pending: ${PENDING[file]})`, run);
          else it(file, () => expect(run).not.toThrow());
        }
      });
    }
  });
});
