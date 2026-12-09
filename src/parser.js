// Parser: tokens -> AST.
//
// Nodes (every node has `pos: { start, end }`, offsets into the source):
//   { type: 'Sequence', temps: [name], statements: [node] }
//   { type: 'Assign',   name, value }
//   { type: 'Send',     receiver, selector, args: [node] }
//   { type: 'Cascade',  receiver, parts: [node] }   parts are message chains whose innermost
//                                                   receiver is a CascadeReceiver node
//   { type: 'CascadeReceiver' }
//   { type: 'Literal',  value }
//   { type: 'Var',      name }
//
// Precedence: unary > binary > keyword, left to right.

import { tokenize } from './lexer.js';
import { CoypuSyntaxError, CoypuUnsupportedError } from './errors.js';
import { sym } from './runtime/objects.js';

export function parse(source) {
  return new Parser(source).parseSequence();
}

/** Whether source is non-blank CoypuJS code. The docs embed only makes such blocks runnable. */
export function canParse(source) {
  if (!source.trim()) return false;
  try {
    parse(source);
    return true;
  } catch {
    return false;
  }
}

class Parser {
  constructor(source) {
    this.source = source;
    this.tokens = tokenize(source);
    this.i = 0;
  }

  get tok() { return this.tokens[this.i]; }
  peek(n = 1) { return this.tokens[this.i + n]; }
  advance() { return this.tokens[this.i++]; }
  at(type, value) {
    const t = this.tok;
    return t.type === type && (value === undefined || t.value === value);
  }

  error(msg, tok = this.tok) {
    return new CoypuSyntaxError(msg, { start: tok.start, end: Math.max(tok.end, tok.start + 1), line: tok.line, col: tok.col });
  }

  unsupported(what, tok = this.tok) {
    return new CoypuUnsupportedError(what, { start: tok.start, end: Math.max(tok.end, tok.start + 1), line: tok.line, col: tok.col });
  }

  expect(type, what) {
    if (!this.at(type)) throw this.error(`${what} expected`);
    return this.advance();
  }

  // ------------------------------------------------------------ statements

  parseSequence() {
    const start = this.tok.start;
    const temps = this.parseTemporaries();
    const statements = [];
    while (!this.at('eof')) {
      if (this.at('period')) { this.advance(); continue; }
      if (this.at('caret')) throw this.unsupported('Return (^)');
      statements.push(this.parseStatement());
      if (this.at('period')) { this.advance(); continue; }
      if (!this.at('eof')) throw this.error(this.describeUnexpected());
    }
    return { type: 'Sequence', temps, statements, pos: { start, end: this.tok.end } };
  }

  describeUnexpected() {
    const t = this.tok;
    if (t.type === 'rparen') return 'Unmatched )';
    return `Unexpected ${t.value ?? t.type} (missing period?)`;
  }

  // | a b c |   (Playground-style temporaries; just names, they live in the workspace)
  parseTemporaries() {
    const temps = [];
    if (this.at('binary', '||')) { this.advance(); return temps; }
    if (!this.at('binary', '|')) return temps;
    this.advance();
    while (this.at('ident')) temps.push(this.advance().value);
    if (!this.at('binary', '|')) throw this.error('| expected to close temporaries');
    this.advance();
    return temps;
  }

  parseStatement() {
    return this.parseExpression();
  }

  parseExpression() {
    if (this.at('ident') && this.peek().type === 'assign') {
      const nameTok = this.advance();
      this.advance(); // :=
      this.checkAssignable(nameTok);
      const value = this.parseExpression();
      return { type: 'Assign', name: nameTok.value, value, pos: { start: nameTok.start, end: value.pos.end } };
    }
    const primary = this.parsePrimary();
    const expr = this.parseMessages(primary);
    if (this.at('semicolon')) return this.parseCascade(expr);
    return expr;
  }

  checkAssignable(tok) {
    if (['self', 'super', 'nil', 'true', 'false', 'thisContext'].includes(tok.value)) {
      throw this.error(`Cannot assign to ${tok.value}`, tok);
    }
  }

  parseCascade(expr) {
    if (expr.type !== 'Send') throw this.error('Cascade (;) needs a message before it');
    const cascadeReceiver = { type: 'CascadeReceiver', pos: expr.receiver.pos };
    const parts = [{ ...expr, receiver: cascadeReceiver }];
    while (this.at('semicolon')) {
      this.advance();
      if (!(this.at('ident') || this.at('binary') || this.at('keyword'))) {
        throw this.error('Message expected after ;');
      }
      parts.push(this.parseMessages(cascadeReceiver));
    }
    return { type: 'Cascade', receiver: expr.receiver, parts, pos: { start: expr.pos.start, end: parts.at(-1).pos.end } };
  }

  // ------------------------------------------------------------ messages

  parseMessages(receiver) {
    let node = this.parseUnaryMessages(receiver);
    node = this.parseBinaryMessages(node);
    if (this.at('keyword')) node = this.parseKeywordMessage(node);
    return node;
  }

  parseUnaryMessages(receiver) {
    let node = receiver;
    while (this.at('ident') && this.peek().type !== 'assign') {
      const t = this.advance();
      node = { type: 'Send', receiver: node, selector: t.value, args: [], pos: { start: node.pos.start, end: t.end } };
    }
    return node;
  }

  parseBinaryMessages(receiver) {
    let node = receiver;
    while (this.at('binary')) {
      const t = this.advance();
      const arg = this.parseUnaryMessages(this.parsePrimary());
      node = { type: 'Send', receiver: node, selector: t.value, args: [arg], pos: { start: node.pos.start, end: arg.pos.end } };
    }
    return node;
  }

  parseKeywordMessage(receiver) {
    let selector = '';
    const args = [];
    while (this.at('keyword')) {
      selector += this.advance().value;
      args.push(this.parseBinaryMessages(this.parseUnaryMessages(this.parsePrimary())));
    }
    return { type: 'Send', receiver, selector, args, pos: { start: receiver.pos.start, end: args.at(-1).pos.end } };
  }

  // ------------------------------------------------------------ primaries

  parsePrimary() {
    const t = this.tok;
    switch (t.type) {
      case 'ident':
        this.advance();
        if (t.value === 'thisContext') throw this.unsupported('thisContext', t);
        return { type: 'Var', name: t.value, pos: { start: t.start, end: t.end } };
      case 'number':
      case 'string':
        this.advance();
        return literal(t.value, t, t);
      case 'symbol':
        this.advance();
        return literal(sym(t.value), t, t);
      case 'char':
        throw this.unsupported('Character literals ($c)', t);
      case 'litArrayStart': {
        this.advance();
        const value = this.parseLiteralArrayBody();
        return literal(value, t, this.tokens[this.i - 1]);
      }
      case 'byteArrayStart': {
        this.advance();
        const value = this.parseByteArrayBody();
        return literal(value, t, this.tokens[this.i - 1]);
      }
      case 'binary':
        if (t.value === '-' && this.peek().type === 'number' && this.peek().start === t.end) {
          this.advance();
          const n = this.advance();
          return literal(-n.value, t, n);
        }
        throw this.error(`Unexpected ${t.value}`);
      case 'lparen': {
        this.advance();
        if (this.at('rparen')) throw this.error('Expression expected inside ( )');
        const expr = this.parseExpression();
        const close = this.expect('rparen', ')');
        return { ...expr, pos: { start: t.start, end: close.end }, parenthesized: true };
      }
      case 'lbracket':
        throw this.unsupported('Blocks [ ]', t);
      case 'lbrace':
        throw this.unsupported('Dynamic arrays { }', t);
      case 'caret':
        throw this.unsupported('Return (^)', t);
      case 'keyword':
        throw this.error(`Receiver expected before ${t.value}`);
      case 'eof':
        throw this.error('Expression expected');
      default:
        throw this.error(`Unexpected ${t.value}`);
    }
  }

  // #( 36 43 #bd 'x' #(1 2) foo at:put: + true nil )
  parseLiteralArrayBody() {
    const items = [];
    for (;;) {
      const t = this.tok;
      switch (t.type) {
        case 'rparen':
          this.advance();
          return items;
        case 'eof':
          throw this.error(') expected to close literal array');
        case 'number':
        case 'string':
          this.advance();
          items.push(t.value);
          break;
        case 'symbol':
          this.advance();
          items.push(sym(t.value));
          break;
        case 'ident':
          this.advance();
          if (t.value === 'true') items.push(true);
          else if (t.value === 'false') items.push(false);
          else if (t.value === 'nil') items.push(null);
          else items.push(sym(t.value));
          break;
        case 'keyword': {
          // foo:bar: inside a literal array is one symbol
          let name = this.advance().value;
          while (this.at('keyword') && this.tok.start === this.tokens[this.i - 1].end) name += this.advance().value;
          items.push(sym(name));
          break;
        }
        case 'binary':
          if (t.value === '-' && this.peek().type === 'number' && this.peek().start === t.end) {
            this.advance();
            items.push(-this.advance().value);
          } else {
            this.advance();
            items.push(sym(t.value));
          }
          break;
        case 'litArrayStart':
        case 'lparen':
          this.advance();
          items.push(this.parseLiteralArrayBody());
          break;
        case 'byteArrayStart':
        case 'lbracket':
          this.advance();
          items.push(this.parseByteArrayBody());
          break;
        case 'char':
          throw this.unsupported('Character literals ($c)', t);
        default:
          throw this.error(`Unexpected ${t.value} in literal array`);
      }
    }
  }

  parseByteArrayBody() {
    const items = [];
    while (!this.at('rbracket')) {
      const t = this.tok;
      if (t.type !== 'number' || !Number.isInteger(t.value) || t.value < 0 || t.value > 255) {
        throw this.error('Byte (0-255) expected in byte array');
      }
      items.push(this.advance().value);
    }
    this.advance();
    return items;
  }
}

function literal(value, first, last) {
  return { type: 'Literal', value, pos: { start: first.start, end: last.end } };
}
