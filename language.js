/* Typed source -> checked AST -> explicit control-flow IR. No eval/Function. */
import { Diagnostic } from './core.js';

export const LIMITS = {
  source: 32000,
  tokens: 4000,
  statements: 512,
  depth: 64,
  ir: 8192,
  fuel: 10000,
  history: 256,
};
const words = new Set(['let', 'print', 'if', 'else', 'while', 'true', 'false', 'i32', 'bool']);
const binary = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};
export const BINARY_OPS = {
  '+': 'ADD',
  '-': 'SUB',
  '*': 'MUL',
  '/': 'DIV',
  '%': 'REM',
  '<': 'LT',
  '<=': 'LE',
  '>': 'GT',
  '>=': 'GE',
  '==': 'EQ',
  '!=': 'NE',
};

export function lex(source) {
  if (typeof source !== 'string' || source.length > LIMITS.source)
    throw new Diagnostic('Source is limited to 32,000 characters.');
  const tokens = [];
  let offset = 0,
    line = 1,
    column = 1;
  while (offset < source.length) {
    const c = source[offset];
    if (/\s/.test(c)) {
      offset++;
      if (c === '\n') {
        line++;
        column = 1;
      } else column++;
      continue;
    }
    if (source.startsWith('//', offset)) {
      while (offset < source.length && source[offset] !== '\n') {
        offset++;
        column++;
      }
      continue;
    }
    let text, type;
    if (/[0-9]/.test(c)) {
      text = source.slice(offset).match(/^\d+/)[0];
      type = 'number';
    } else if (/[A-Za-z_]/.test(c)) {
      text = source.slice(offset).match(/^[A-Za-z_][A-Za-z_0-9]*/)[0];
      type = words.has(text) ? text : 'name';
    } else if (['==', '!=', '<=', '>=', '&&', '||'].includes(source.slice(offset, offset + 2))) {
      text = source.slice(offset, offset + 2);
      type = text;
    } else if ('+-*/%<>=!;:(){}'.includes(c)) {
      text = c;
      type = c;
    } else
      throw new Diagnostic('Unexpected character ' + JSON.stringify(c) + '.', {
        offset,
        line,
        column,
        length: 1,
      });
    const token = { type, text, offset, line, column, length: text.length };
    if (type === 'number' && Number(text) > 2147483648)
      throw new Diagnostic('Integer literal exceeds the i32 range.', token);
    tokens.push(token);
    offset += text.length;
    column += text.length;
    if (tokens.length > LIMITS.tokens) throw new Diagnostic('Program exceeds 4,000 tokens.', token);
  }
  tokens.push({ type: 'eof', text: '', offset, line, column, length: 0 });
  return tokens;
}

export function parseTyped(tokens) {
  let index = 0,
    depth = 0,
    count = 0;
  const peek = () => tokens[index];
  const take = (type) => {
    const token = peek();
    if (token.type !== type)
      throw new Diagnostic(
        `Expected ${type}, found ${token.type === 'eof' ? 'end of source' : JSON.stringify(token.text)}.`,
        token,
      );
    index++;
    return token;
  };
  function expression(minimum = 0) {
    if (++depth > LIMITS.depth)
      throw new Diagnostic('Expression nesting exceeds 64 levels.', peek());
    let result,
      token = peek();
    if (token.type === '-' || token.type === '!') {
      index++;
      // The only positive token outside signed range is accepted directly after unary minus.
      if (token.type === '-' && peek().type === 'number' && Number(peek().text) === 2147483648) {
        index++;
        result = { kind: 'literal', type: 'i32', value: -2147483648, token };
      } else result = { kind: 'unary', op: token.type, value: expression(7), token };
    } else if (token.type === 'number') {
      index++;
      if (Number(token.text) > 2147483647)
        throw new Diagnostic('Positive i32 literals must not exceed 2147483647.', token);
      result = { kind: 'literal', type: 'i32', value: Number(token.text), token };
    } else if (token.type === 'true' || token.type === 'false') {
      index++;
      result = { kind: 'literal', type: 'bool', value: token.type === 'true' ? 1 : 0, token };
    } else if (token.type === 'name') {
      index++;
      result = { kind: 'name', name: token.text, token };
    } else if (token.type === '(') {
      index++;
      result = expression();
      take(')');
    } else
      throw new Diagnostic(
        'Expected an integer, boolean, variable or parenthesized expression.',
        token,
      );
    while (Object.hasOwn(binary, peek().type) && binary[peek().type] >= minimum) {
      token = tokens[index++];
      result = {
        kind: 'binary',
        op: token.type,
        left: result,
        right: expression(binary[token.type] + 1),
        token,
      };
    }
    depth--;
    return result;
  }
  function block(level) {
    if (level > LIMITS.depth) throw new Diagnostic('Block nesting exceeds 64 levels.', peek());
    take('{');
    const statements = [];
    while (peek().type !== '}' && peek().type !== 'eof') statements.push(statement(level));
    take('}');
    return statements;
  }
  function statement(level = 0) {
    const token = peek();
    if (++count > LIMITS.statements) throw new Diagnostic('Program exceeds 512 statements.', token);
    if (token.type === 'let') {
      index++;
      const name = take('name').text;
      take(':');
      const type = peek().type;
      if (!['i32', 'bool'].includes(type))
        throw new Diagnostic('Expected i32 or bool type.', peek());
      index++;
      take('=');
      const value = expression();
      take(';');
      return { kind: 'let', name, type, value, token };
    }
    if (token.type === 'name') {
      index++;
      take('=');
      const value = expression();
      take(';');
      return { kind: 'assign', name: token.text, value, token };
    }
    if (token.type === 'print') {
      index++;
      const value = expression();
      take(';');
      return { kind: 'print', value, token };
    }
    if (token.type === 'if' || token.type === 'while') {
      index++;
      take('(');
      const condition = expression();
      take(')');
      const body = block(level + 1);
      let alternate = [];
      if (token.type === 'if' && peek().type === 'else') {
        index++;
        alternate = block(level + 1);
      }
      return { kind: token.type, condition, body, alternate, token };
    }
    throw new Diagnostic('Expected let, assignment, print, if or while.', token);
  }
  const statements = [];
  while (peek().type !== 'eof') statements.push(statement());
  // Left-associative chains are shallow while parsing but deep in the AST.
  const pending = statements.map((node) => [node, 0]);
  while (pending.length) {
    const [node, level] = pending.pop();
    if (level > 96) throw new Diagnostic('Expression/control tree exceeds 96 levels.', node.token);
    for (const key of ['left', 'right', 'value', 'condition'])
      if (node[key] && typeof node[key] === 'object') pending.push([node[key], level + 1]);
    for (const key of ['body', 'alternate'])
      for (const child of node[key] || []) pending.push([child, level + 1]);
  }
  return { statements, count };
}

export function checkTypes(program) {
  const scopes = [new Map()],
    locals = [];
  function lookup(name, token) {
    for (let i = scopes.length - 1; i >= 0; i--)
      if (scopes[i].has(name)) return scopes[i].get(name);
    throw new Diagnostic(`Variable ${name} is not declared in this scope.`, token, 'type');
  }
  function requireType(actual, expected, token) {
    if (actual !== expected)
      throw new Diagnostic(`Expected ${expected}, found ${actual}.`, token, 'type');
  }
  function expression(node) {
    if (node.kind === 'literal') return node.type;
    if (node.kind === 'name') {
      const variable = lookup(node.name, node.token);
      node.slot = variable.slot;
      return (node.type = variable.type);
    }
    if (node.kind === 'unary') {
      requireType(expression(node.value), node.op === '!' ? 'bool' : 'i32', node.token);
      return (node.type = node.op === '!' ? 'bool' : 'i32');
    }
    const left = expression(node.left),
      right = expression(node.right);
    if (['&&', '||'].includes(node.op)) {
      requireType(left, 'bool', node.token);
      requireType(right, 'bool', node.token);
      return (node.type = 'bool');
    }
    if (['==', '!='].includes(node.op)) {
      requireType(right, left, node.token);
      return (node.type = 'bool');
    }
    requireType(left, 'i32', node.token);
    requireType(right, 'i32', node.token);
    return (node.type = ['<', '<=', '>', '>='].includes(node.op) ? 'bool' : 'i32');
  }
  function walk(statements, nested = false) {
    if (nested) scopes.push(new Map());
    for (const node of statements) {
      if (node.kind === 'let') {
        requireType(expression(node.value), node.type, node.token);
        if (scopes.at(-1).has(node.name))
          throw new Diagnostic(
            `Duplicate declaration of ${node.name} in this block.`,
            node.token,
            'type',
          );
        const variable = {
          name: node.name,
          type: node.type,
          slot: locals.length,
          scope: scopes.length - 1,
          token: node.token,
        };
        node.slot = variable.slot;
        locals.push(variable);
        scopes.at(-1).set(node.name, variable);
      } else if (node.kind === 'assign') {
        const variable = lookup(node.name, node.token);
        node.slot = variable.slot;
        node.type = variable.type;
        requireType(expression(node.value), node.type, node.token);
      } else if (node.kind === 'print') node.type = expression(node.value);
      else {
        requireType(expression(node.condition), 'bool', node.condition.token);
        walk(node.body, true);
        if (node.kind === 'if') walk(node.alternate, true);
      }
    }
    if (nested) scopes.pop();
  }
  walk(program.statements);
  return locals;
}

export function calculate(op, a, b) {
  if (['DIV', 'REM'].includes(op) && b === 0) throw Error('Integer division or remainder by zero.');
  if (op === 'DIV' && a === -2147483648 && b === -1)
    throw Error('Signed integer division overflow.');
  switch (op) {
    case 'ADD':
      return (a + b) | 0;
    case 'SUB':
      return (a - b) | 0;
    case 'MUL':
      return Math.imul(a, b);
    case 'DIV':
      return Math.trunc(a / b) | 0;
    case 'REM':
      return a % b | 0;
    case 'LT':
      return +(a < b);
    case 'LE':
      return +(a <= b);
    case 'GT':
      return +(a > b);
    case 'GE':
      return +(a >= b);
    case 'EQ':
      return +(a === b);
    case 'NE':
      return +(a !== b);
    default:
      throw Error('Unknown integer operation.');
  }
}

function fold(program) {
  const changes = [];
  function expression(node) {
    if (node.kind === 'unary') node = { ...node, value: expression(node.value) };
    if (node.kind === 'binary')
      node = { ...node, left: expression(node.left), right: expression(node.right) };
    let value;
    try {
      if (node.kind === 'unary' && node.value.kind === 'literal')
        value = node.op === '!' ? +!node.value.value : -node.value.value | 0;
      else if (
        node.kind === 'binary' &&
        node.left.kind === 'literal' &&
        node.right.kind === 'literal'
      ) {
        value =
          node.op === '&&'
            ? +(node.left.value && node.right.value)
            : node.op === '||'
              ? +(node.left.value || node.right.value)
              : calculate(BINARY_OPS[node.op], node.left.value, node.right.value);
      }
    } catch {
      return node;
    } // Keep runtime faults and preceding observable output.
    if (value !== undefined) {
      changes.push({ token: node.token, operation: node.op, value });
      return { kind: 'literal', type: node.type, value, token: node.token };
    }
    return node;
  }
  const walk = (statements) =>
    statements.map((node) => ({
      ...node,
      ...(node.value ? { value: expression(node.value) } : {}),
      ...(node.condition
        ? {
            condition: expression(node.condition),
            body: walk(node.body),
            alternate: walk(node.alternate),
          }
        : {}),
    }));
  return { program: { ...program, statements: walk(program.statements) }, changes };
}

export function lower(program) {
  const code = [],
    registers = [];
  const register = (type) => {
    registers.push(type);
    return registers.length - 1;
  };
  const emit = (op, token, fields = {}) => {
    code.push({ op, token, ...fields });
    if (code.length > LIMITS.ir) throw new Diagnostic('IR exceeds 8,192 instructions.', token);
    return code.length - 1;
  };
  function expression(node) {
    const out = register(node.type);
    if (node.kind === 'literal') emit('CONST', node.token, { out, value: node.value });
    else if (node.kind === 'name') emit('LOAD', node.token, { out, slot: node.slot });
    else if (node.kind === 'unary')
      emit(node.op === '!' ? 'NOT' : 'NEG', node.token, { out, a: expression(node.value) });
    else if (['&&', '||'].includes(node.op)) {
      const left = expression(node.left);
      emit('COPY', node.token, { out, a: left });
      const branch = emit(node.op === '&&' ? 'JZ' : 'JNZ', node.token, { a: left, target: null });
      emit('COPY', node.token, { out, a: expression(node.right) });
      code[branch].target = code.length;
    } else {
      const a = expression(node.left),
        b = expression(node.right);
      emit(BINARY_OPS[node.op], node.token, { out, a, b });
    }
    return out;
  }
  function walk(statements) {
    for (const node of statements) {
      if (['let', 'assign'].includes(node.kind))
        emit(node.kind === 'let' ? 'DECLARE' : 'STORE', node.token, {
          slot: node.slot,
          a: expression(node.value),
        });
      else if (node.kind === 'print')
        emit('PRINT', node.token, { a: expression(node.value), type: node.type });
      else if (node.kind === 'if') {
        const condition = expression(node.condition),
          branch = emit('JZ', node.token, { a: condition, target: null });
        walk(node.body);
        const end = emit('JMP', node.token, { target: null });
        code[branch].target = code.length;
        walk(node.alternate);
        code[end].target = code.length;
      } else {
        const start = code.length,
          condition = expression(node.condition),
          branch = emit('JZ', node.token, { a: condition, target: null });
        walk(node.body);
        emit('JMP', node.token, { target: start });
        code[branch].target = code.length;
      }
    }
  }
  walk(program.statements);
  return { code, registers };
}

export function compileTyped(source, { optimize = true } = {}) {
  const tokens = lex(source),
    ast = parseTyped(tokens),
    locals = checkTypes(ast),
    folded = fold(ast);
  const original = lower(ast),
    emitted = optimize ? lower(folded.program) : original;
  return {
    format: 'atelier/typed-v2',
    source,
    tokens,
    ast,
    locals,
    ...emitted,
    originalCode: original.code,
    changes: optimize ? folded.changes : [],
    optimized: optimize,
    summary: {
      tokens: tokens.length - 1,
      statements: ast.count,
      instructions: emitted.code.length,
      originalInstructions: original.code.length,
      registers: emitted.registers.length,
      locals: locals.length,
    },
  };
}
