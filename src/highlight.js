// Tolerant Smalltalk/Pharo syntax highlighter: source text -> HTML with <span class="st-…"> tokens.
// Regex based (not the real lexer) so half-typed code, unterminated strings and comments still highlight.

const PSEUDO = new Set(['self', 'super', 'nil', 'true', 'false', 'thisContext']);

// Order matters: first alternative that matches at the current position wins.
const TOKEN = new RegExp(
  [
    '(?<comment>"[^"]*(?:"|$))',
    "(?<string>'(?:[^']|'')*(?:'|$))",
    "(?<symbol>#(?:'(?:[^']|'')*(?:'|$)|[A-Za-z_][\\w]*(?::[A-Za-z_]?[\\w]*)*:?|[-+*/\\\\<>=~@%|&?,!]+))",
    '(?<char>\\$[\\s\\S])',
    '(?<number>-?\\d+r[0-9A-Z]+(?:\\.[0-9A-Z]+)?|-?\\d+(?:\\.\\d+)?(?:e-?\\d+)?)',
    '(?<keyword>[A-Za-z_]\\w*:(?!=))',
    '(?<ident>[A-Za-z_]\\w*)',
    '(?<assign>:=|_(?=\\s))',
    '(?<blockParam>:[A-Za-z_]\\w*)',
    '(?<caret>\\^)',
    '(?<binary>[-+*/\\\\<>=~@%|&?,!]+)',
    '(?<punct>[()[\\]{}.;])',
  ].join('|'),
  'gy',
);

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const span = (cls, text) => `<span class="st-${cls}">${escapeHtml(text)}</span>`;

export function highlight(source) {
  let html = '';
  let pos = 0;
  while (pos < source.length) {
    TOKEN.lastIndex = pos;
    const match = TOKEN.exec(source);
    if (!match) {
      // whitespace or an unknown character: pass it through
      html += escapeHtml(source[pos]);
      pos += 1;
      continue;
    }
    const [text] = match;
    const kind = Object.keys(match.groups).find((name) => match.groups[name] !== undefined);
    let cls = kind;
    if (kind === 'ident') {
      if (PSEUDO.has(text)) cls = 'pseudo';
      else if (/^[A-Z]/.test(text)) cls = 'class';
      else cls = null;
    } else if (kind === 'punct' || kind === 'binary') {
      cls = kind === 'punct' && text !== ';' ? 'punct' : kind === 'punct' ? 'cascade' : 'binary';
    }
    html += cls ? span(cls, text) : escapeHtml(text);
    pos += text.length;
  }
  return html;
}
