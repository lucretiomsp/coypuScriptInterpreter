// Browser Playground: a textarea with Pharo-style shortcuts.
//   Cmd/Ctrl+D  Do it    — evaluate the selection (or the current line)
//   Cmd/Ctrl+P  Print it — evaluate and insert the printString after the selection
//   Esc         stop the Performance

import { Interpreter } from './eval.js';
import { printString, runtime, Performance } from './runtime/index.js';
import { lineCol } from './errors.js';
import { selectionOrLine } from './selection.js';
import { highlight } from './highlight.js';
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

const docsEl = document.getElementById('docs');
const docsToggle = document.getElementById('docs-toggle');
docsToggle.addEventListener('click', () => {
  docsEl.hidden = !docsEl.hidden;
  docsToggle.setAttribute('aria-expanded', String(!docsEl.hidden));
});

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
  return selectionOrLine(editor.value, editor.selectionStart, editor.selectionEnd);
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
  syncHighlight(); // setRangeText fires no input event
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

// Syntax highlighting: a <pre> sits behind the transparent-text textarea and mirrors its content + scroll.
const highlightEl = document.getElementById('highlight');

function syncHighlight() {
  highlightEl.innerHTML = `${highlight(editor.value)}\n`; // trailing newline keeps the last empty line in step
}

function syncScroll() {
  highlightEl.scrollTop = editor.scrollTop;
  highlightEl.scrollLeft = editor.scrollLeft;
}

editor.addEventListener('input', syncHighlight);
editor.addEventListener('scroll', syncScroll);
new ResizeObserver(syncScroll).observe(editor);
syncHighlight();

editor.focus();
