// Docs embedding: turns the Coypu code blocks of a page into runnable editors.
//
//   <script type="module" src="https://lucretiomsp.github.io/coypuScriptInterpreter/coypu-embed.js"></script>
//
// Every `pre > code` block whose text parses as CoypuJS gets Run / Stop buttons and becomes
// editable; the rest (SuperCollider, OSC layouts, templates) stay as they are. Inside a block:
//   Cmd/Ctrl+Enter or Cmd/Ctrl+D  Do it    — evaluate the selection (or the current line)
//   Cmd/Ctrl+P                    Print it — also insert the printString after it
//   Esc                           stop the Performance
// All blocks on a page share one workspace and one Performance, so later blocks can use the
// `p` an earlier one assigned (`p` is bound to `Performance uniqueInstance` from the start).
//
// Opt out per block with <pre class="no-coypu">. To embed by hand instead of on load, set
// `window.CoypuJS = { manual: true }` before the script and call `CoypuJS.embed(root, { selector })`.

import { Interpreter } from './eval.js';
import { canParse } from './parser.js';
import { printString, runtime, Performance } from './runtime/index.js';
import { lineCol } from './errors.js';
import { selectionOrLine } from './selection.js';
import { engine, startAudio } from './audio/engine.js';

const STYLE = `
pre.coypu-live > code { outline: none; cursor: text; }
pre.coypu-live:focus-within { outline: 2px solid #4a90d9; outline-offset: 2px; }
.coypu-bar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: baseline;
  margin: 0.4rem 0 1.2rem; font: 13px/1.4 system-ui, sans-serif; }
.coypu-bar button { font: inherit; padding: 0.1rem 0.7rem; border: 1px solid currentColor;
  border-radius: 4px; background: none; color: inherit; cursor: pointer; opacity: 0.75; }
.coypu-bar button:hover, .coypu-bar button:focus-visible { opacity: 1; }
.coypu-hint { opacity: 0.55; font-size: 12px; }
.coypu-out { flex-basis: 100%; margin: 0; font: 12.5px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: pre-wrap; overflow-wrap: anywhere; }
.coypu-out:empty { display: none; }
.coypu-out.ok { color: #1f7a3a; }
.coypu-out.err { color: #b3261e; }
.coypu-transcript { opacity: 0.85; }
@media (prefers-color-scheme: dark) {
  :root:not(.light) .coypu-out.ok { color: #6fcf8a; }
  :root:not(.light) .coypu-out.err { color: #ff8a80; }
}
:root.dark .coypu-out.ok { color: #6fcf8a; }
:root.dark .coypu-out.err { color: #ff8a80; }
`;

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
const MOD = isMac ? '⌘' : 'Ctrl';

runtime.audio = engine;

// One workspace for the whole page; the transcript goes to the block that last ran code.
let transcriptTarget = null;
const interpreter = new Interpreter({
  transcript: (text) => {
    if (!transcriptTarget) return;
    transcriptTarget.textContent += text;
  },
});
interpreter.evaluate('p := Performance uniqueInstance');

function unlockAudio(onError) {
  startAudio().catch((error) => onError(`Audio failed to start: ${error?.message ?? error}`));
}

function stop() {
  Performance.uniqueInstance().stop();
}

// ---- text offsets inside an editable <code> (which may still hold highlighting spans) ----

function textOffset(root, node, offset) {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** [start, end] of the selection as text offsets in root, or null when it lies elsewhere. */
function selectionOffsets(root) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  return [
    textOffset(root, range.startContainer, range.startOffset),
    textOffset(root, range.endContainer, range.endOffset),
  ];
}

/** The text node and offset in it at a text offset of root. */
function nodeAt(root, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (offset <= node.length) return [node, offset];
    offset -= node.length;
    last = node;
  }
  return last ? [last, last.length] : [root, 0];
}

function selectText(root, start, end) {
  const [startNode, startOffset] = nodeAt(root, start);
  const [endNode, endOffset] = nodeAt(root, end);
  window.getSelection().setBaseAndExtent(startNode, startOffset, endNode, endOffset);
}

function insertText(text) {
  // execCommand keeps the edit on the undo stack, which a DOM mutation would not
  if (!document.execCommand('insertText', false, text)) {
    const selection = window.getSelection();
    const range = selection.getRangeAt(0);
    range.deleteContents();
    range.insertNode(document.createTextNode(text));
    selection.collapseToEnd();
  }
}

// ---- one runnable block ----

function makeEditable(code) {
  try {
    code.contentEditable = 'plaintext-only';
  } catch {
    code.contentEditable = 'true'; // browsers without plaintext-only
  }
  code.spellcheck = false;
  code.setAttribute('autocapitalize', 'off');
  code.setAttribute('autocorrect', 'off');
  if (code.contentEditable === 'plaintext-only') return;
  // contenteditable=true would insert <div>/<br> on Enter and rich text on paste
  code.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      insertText('\n');
    }
  });
  code.addEventListener('paste', (event) => {
    event.preventDefault();
    insertText(event.clipboardData.getData('text/plain'));
  });
}

function enhance(code) {
  const pre = code.parentElement;
  pre.classList.add('coypu-live');
  code.dataset.coypu = 'on';
  makeEditable(code);

  const bar = document.createElement('div');
  bar.className = 'coypu-bar';
  const run = button('Run', 'Evaluate the whole block');
  const stopButton = button('Stop', 'Stop the Performance (Esc)');
  const hint = document.createElement('span');
  hint.className = 'coypu-hint';
  hint.textContent = `or ${MOD}+Enter on a line or selection`;
  // divs, not pres: docs stylesheets give every pre the code-block look
  const out = document.createElement('div');
  out.className = 'coypu-out';
  out.setAttribute('aria-live', 'polite');
  const transcript = document.createElement('div');
  transcript.className = 'coypu-out coypu-transcript';
  bar.append(run, stopButton, hint, out, transcript);
  pre.after(bar);

  const show = (text, kind) => {
    out.textContent = text;
    out.className = `coypu-out ${kind}`;
  };

  function evaluate(start, end) {
    const text = code.textContent;
    const source = text.slice(start, end);
    if (!source.trim()) return null;
    unlockAudio((message) => show(message, 'err'));
    transcript.textContent = '';
    transcriptTarget = transcript;
    const outcome = interpreter.run(source);
    if (outcome.ok) {
      show(outcome.printString, 'ok');
    } else {
      const error = outcome.error;
      const message = error?.message ?? String(error);
      if (error?.pos) {
        const absStart = start + error.pos.start;
        const absEnd = Math.min(start + Math.max(error.pos.end, error.pos.start + 1), text.length);
        const { line, col } = lineCol(text, absStart);
        show(`${message}  (line ${line}, col ${col})`, 'err');
        if (document.activeElement === code) selectText(code, absStart, absEnd);
      } else {
        show(message, 'err');
      }
    }
    return outcome;
  }

  run.addEventListener('click', () => evaluate(0, code.textContent.length));
  stopButton.addEventListener('click', () => {
    stop();
    show('stopped', 'ok');
  });

  code.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      stop();
      show('stopped', 'ok');
      return;
    }
    const mod = event.metaKey || event.ctrlKey;
    if (!mod || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'enter' && key !== 'd' && key !== 'p') return;
    event.preventDefault(); // Cmd+D bookmarks the page, Cmd+P prints it
    const [selStart, selEnd] = selectionOffsets(code) ?? [0, 0];
    const target = selectionOrLine(code.textContent, selStart, selEnd);
    const outcome = evaluate(target.start, target.end);
    if (key === 'p' && outcome?.ok) {
      // as in Pharo: the printString goes right after the expression, selected
      const insert = ` ${printString(outcome.value)}`;
      selectText(code, target.end, target.end);
      insertText(insert);
      selectText(code, target.end, target.end + insert.length);
    }
  });
}

function button(label, title) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  return b;
}

function injectStyle() {
  if (document.getElementById('coypu-embed-style')) return;
  const style = document.createElement('style');
  style.id = 'coypu-embed-style';
  style.textContent = STYLE;
  document.head.append(style);
}

/**
 * Make the CoypuJS blocks under root runnable. Blocks already embedded, opted out
 * (`pre.no-coypu`) or that do not parse are left alone. Answers how many blocks it enhanced.
 */
export function embed(root = document, { selector = 'pre > code' } = {}) {
  injectStyle();
  let count = 0;
  for (const code of root.querySelectorAll(selector)) {
    const pre = code.parentElement;
    if (pre?.tagName !== 'PRE' || code.dataset.coypu || pre.classList.contains('no-coypu')) continue;
    if (!canParse(code.textContent)) {
      code.dataset.coypu = 'off';
      continue;
    }
    enhance(code);
    count++;
  }
  return count;
}

const api = { embed, interpreter, stop };
const config = globalThis.CoypuJS;
globalThis.CoypuJS = Object.assign(config ?? {}, api);

if (!config?.manual) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => embed());
  else embed();
}
