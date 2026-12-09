// "Do it" range shared by the Playground and the docs embed: the selected text, or the whole
// line under the cursor when nothing is selected.

/**
 * @param {string} text   the editor's text
 * @param {number} start  selection start offset
 * @param {number} end    selection end offset (equal to start for a bare cursor)
 * @returns {{ source: string, start: number, end: number }}
 */
export function selectionOrLine(text, start, end) {
  if (start !== end) {
    const [from, to] = start < end ? [start, end] : [end, start];
    return { source: text.slice(from, to), start: from, end: to };
  }
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const nl = text.indexOf('\n', start);
  const lineEnd = nl === -1 ? text.length : nl;
  return { source: text.slice(lineStart, lineEnd), start: lineStart, end: lineEnd };
}
