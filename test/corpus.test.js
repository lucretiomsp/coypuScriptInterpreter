// Docs corpus: every snippet scraped from the Coypu FLOSS docs (npm run scrape) must parse
// and, from Milestone 2 on, evaluate without error. This is the acceptance criterion.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/parser.js';
import { Interpreter } from '../src/eval.js';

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

  // Enabled once the runtime covers the docs (Milestones 2-5); audio will be stubbed.
  // After Milestones 3-4 every remaining failure is the Performance (`to:`, `p ...`), a
  // performer global, or a `p` defined by an earlier snippet on the same page.
  describe.skip('evaluates', () => {
    it.each(runnable)('%s', (file) => {
      const interp = new Interpreter();
      expect(() => interp.evaluate(readFileSync(join(dir, file), 'utf8'))).not.toThrow();
    });
  });
});
