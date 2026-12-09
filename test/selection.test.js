import { describe, it, expect } from 'vitest';
import { selectionOrLine } from '../src/selection.js';

const text = 'p := Performance uniqueInstance.\n16 downbeats to: #bd.\np play.';

describe('selectionOrLine', () => {
  it('answers the selection when there is one', () => {
    expect(selectionOrLine(text, 5, 16)).toEqual({ source: 'Performance', start: 5, end: 16 });
  });

  it('accepts a backwards selection', () => {
    expect(selectionOrLine(text, 16, 5)).toEqual({ source: 'Performance', start: 5, end: 16 });
  });

  it('answers the line under a bare cursor', () => {
    const at = text.indexOf('to:');
    expect(selectionOrLine(text, at, at).source).toBe('16 downbeats to: #bd.');
  });

  it('handles the first and the last line', () => {
    expect(selectionOrLine(text, 0, 0).source).toBe('p := Performance uniqueInstance.');
    expect(selectionOrLine(text, text.length, text.length).source).toBe('p play.');
  });

  it('a cursor at the end of a line belongs to that line', () => {
    const eol = text.indexOf('\n');
    expect(selectionOrLine(text, eol, eol).source).toBe('p := Performance uniqueInstance.');
  });
});
