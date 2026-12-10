// Tree-walking evaluator with a persistent workspace (Pharo Playground semantics).

import { parse } from './parser.js';
import { CoypuError, CoypuRuntimeError, CoypuUnsupportedError } from './errors.js';
import { send, globals, runtime, printString } from './runtime/index.js';
import { Sequencer } from './runtime/sequencer.js';

const PSEUDO_VARIABLES = {
  nil: () => null,
  true: () => true,
  false: () => false,
  self: () => null, // a Playground's self is nil
};

export class Interpreter {
  /**
   * @param {object} [options]
   * @param {(text: string) => void} [options.transcript]  sink for Transcript output
   */
  constructor({ transcript } = {}) {
    this.workspace = new Map();
    this.transcriptSink = transcript ?? (() => {});
  }

  /** Parse and evaluate source; answers the value of the last statement. */
  evaluate(source) {
    const ast = parse(source);
    const previous = runtime.transcript;
    runtime.transcript = this.transcriptSink;
    try {
      return this.eval(ast, null);
    } finally {
      runtime.transcript = previous;
    }
  }

  /** Like evaluate, but never throws: answers { ok, value, printString } or { ok: false, error }. */
  run(source) {
    try {
      const value = this.evaluate(source);
      return { ok: true, value, printString: printString(value) };
    } catch (error) {
      return { ok: false, error };
    }
  }

  eval(node, cascadeValue) {
    switch (node.type) {
      case 'Sequence': {
        for (const t of node.temps) if (!this.workspace.has(t)) this.workspace.set(t, null);
        let result = null;
        for (const s of node.statements) result = this.eval(s, cascadeValue);
        return result;
      }
      case 'Literal':
        return copyLiteral(node.value);
      case 'Var':
        return this.lookup(node);
      case 'Assign': {
        if (/^[A-Z]/.test(node.name) && globals.has(node.name)) {
          throw withPos(new CoypuRuntimeError(`Cannot assign to global ${node.name}`), node);
        }
        const value = this.eval(node.value, cascadeValue);
        this.workspace.set(node.name, value);
        return value;
      }
      case 'Send': {
        const receiver = this.eval(node.receiver, cascadeValue);
        const args = node.args.map((a) => this.eval(a, cascadeValue));
        try {
          return send(receiver, node.selector, args);
        } catch (e) {
          throw withPos(e, node);
        }
      }
      case 'Cascade': {
        const receiver = this.eval(node.receiver, cascadeValue);
        let target = receiver;
        let result = null;
        for (const part of node.parts) {
          result = this.eval(part, target);
          // `16 rumba to: #conga; notes: '38 56'`: `to:` files a new Sequencer built from the
          // rhythm, so the parts after it address that Sequencer (the part under the key).
          if (part.type === 'Send' && part.receiver.type === 'CascadeReceiver'
              && part.selector.startsWith('to:') && result instanceof Sequencer
              && !(target instanceof Sequencer)) {
            target = result;
          }
        }
        return result;
      }
      case 'CascadeReceiver':
        return cascadeValue;
      default:
        throw new CoypuUnsupportedError(`AST node ${node.type}`);
    }
  }

  lookup(node) {
    const { name } = node;
    if (name in PSEUDO_VARIABLES) return PSEUDO_VARIABLES[name]();
    if (name === 'super') throw withPos(new CoypuUnsupportedError('super'), node);
    if (this.workspace.has(name)) return this.workspace.get(name);
    if (globals.has(name)) return globals.get(name);
    if (/^[A-Z]/.test(name)) throw withPos(new CoypuRuntimeError(`Undeclared variable: ${name}`), node);
    // Pharo's Playground answers nil for an unassigned workspace variable
    return null;
  }
}

/** Literal arrays are copied so that methods mutating them don't change the AST. */
function copyLiteral(v) {
  return Array.isArray(v) ? v.map(copyLiteral) : v;
}

/** Attach the source range of the innermost failing node (first one wins). */
function withPos(error, node) {
  if (error instanceof CoypuError) {
    if (!error.pos) error.pos = { ...node.pos };
    return error;
  }
  // a JS error from inside a runtime method: wrap it so the UI can show it
  const wrapped = new CoypuRuntimeError(error?.message ?? String(error), { ...node.pos });
  wrapped.cause = error;
  return wrapped;
}
