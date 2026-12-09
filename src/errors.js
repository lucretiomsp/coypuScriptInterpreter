// Error types shared by lexer, parser and evaluator.

export class CoypuError extends Error {
  constructor(message, pos = null) {
    super(message);
    this.name = 'CoypuError';
    this.pos = pos; // { start, end, line, col } or null
  }
}

export class CoypuSyntaxError extends CoypuError {
  constructor(message, pos) {
    super(message, pos);
    this.name = 'CoypuSyntaxError';
  }
}

export class CoypuUnsupportedError extends CoypuError {
  constructor(what, pos = null) {
    super(`${what} not supported in CoypuJS`, pos);
    this.name = 'CoypuUnsupportedError';
  }
}

export class CoypuRuntimeError extends CoypuError {
  constructor(message, pos = null) {
    super(message, pos);
    this.name = 'CoypuRuntimeError';
  }
}

export class DoesNotUnderstand extends CoypuRuntimeError {
  constructor(className, selector, receiver, args) {
    super(`${className} doesNotUnderstand: #${selector}`);
    this.name = 'DoesNotUnderstand';
    this.className = className;
    this.selector = selector;
    this.receiver = receiver;
    this.args = args;
  }
}

/** Line/column (1-based) for a source offset. */
export function lineCol(source, offset) {
  let line = 1;
  let col = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === '\n') { line++; col = 1; } else col++;
  }
  return { line, col };
}
