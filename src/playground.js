// Browser Playground: a textarea with Pharo-style shortcuts.
//   Cmd/Ctrl+D  Do it    — evaluate the selection (or the current line)
//   Cmd/Ctrl+P  Print it — evaluate and insert the printString after the selection
//   Esc         stop the Performance

import { Interpreter } from './eval.js';
import { printString, runtime, Performance } from './runtime/index.js';
import { lineCol } from './errors.js';
import { engine, startAudio } from './audio/engine.js';

const editor = document.getElementById('editor');
const resultEl = document.getElementById('result');
const transcriptEl = document.getElementById('transcript');

runtime.audio = engine;

function unlockAudio() {
  startAudio().catch((error) => showResult(`Audio failed to start: ${error?.message ?? error}`, 'err'));
}

function stopPerformance() {
  Performance.uniqueInstance().stop();
  showResult('stopped', 'ok');
}

document.getElementById('stop').addEventListener('click', stopPerformance);

const interp = new Interpreter({
  transcript: (text) => {
    transcriptEl.textContent += text;
    transcriptEl.scrollTop = transcriptEl.scrollHeight;
  },
});

document.getElementById('clear-transcript').addEventListener('click', () => {
  transcriptEl.textContent = '';
});

/** The selected text, or the whole line under the cursor when nothing is selected. */
function codeToEvaluate() {
  const { value, selectionStart, selectionEnd } = editor;
  if (selectionStart !== selectionEnd) {
    return { source: value.slice(selectionStart, selectionEnd), start: selectionStart, end: selectionEnd };
  }
  const start = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const nl = value.indexOf('\n', selectionStart);
  const end = nl === -1 ? value.length : nl;
  return { source: value.slice(start, end), start, end };
}

function evaluate() {
  const code = codeToEvaluate();
  if (!code.source.trim()) return null;
  const outcome = interp.run(code.source);
  if (outcome.ok) {
    showResult(outcome.printString, 'ok');
  } else {
    showError(outcome.error, code);
  }
  return { ...code, outcome };
}

function showResult(text, kind) {
  resultEl.textContent = text;
  resultEl.className = kind;
}

function showError(error, code) {
  const message = error?.message ?? String(error);
  if (error?.pos) {
    // positions are relative to the evaluated snippet: map them back into the editor
    const absStart = code.start + error.pos.start;
    const absEnd = code.start + Math.max(error.pos.end, error.pos.start + 1);
    const { line, col } = lineCol(editor.value, absStart);
    showResult(`${message}  (line ${line}, col ${col})`, 'err');
    editor.setSelectionRange(absStart, Math.min(absEnd, editor.value.length));
  } else {
    showResult(message, 'err');
  }
}

function doIt() {
  evaluate();
}

function printIt() {
  const done = evaluate();
  if (!done?.outcome.ok) return;
  // Pharo inserts the printString right after the expression, selected, so Backspace removes it
  const insert = ` ${printString(done.outcome.value)}`;
  editor.setSelectionRange(done.end, done.end);
  editor.setRangeText(insert, done.end, done.end, 'select');
}

editor.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    stopPerformance();
    return;
  }
  const mod = event.metaKey || event.ctrlKey;
  if (!mod || event.altKey || event.shiftKey) return;
  const key = event.key.toLowerCase();
  if (key === 'd') {
    event.preventDefault(); // overrides the browser's "bookmark this page"
    unlockAudio(); // a key press is a user gesture: the AudioContext may start now
    doIt();
  } else if (key === 'p') {
    event.preventDefault(); // overrides "print page"
    unlockAudio();
    printIt();
  }
});

editor.focus();
