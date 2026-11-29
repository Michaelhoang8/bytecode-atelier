import { calculate, LIMITS } from './language.js';

const arithmetic = new Set(['ADD', 'SUB', 'MUL', 'DIV', 'REM', 'LT', 'LE', 'GT', 'GE', 'EQ', 'NE']);
export function validateIR(program) {
  if (
    !program ||
    program.format !== 'atelier/typed-v2' ||
    !Array.isArray(program.code) ||
    program.code.length > LIMITS.ir ||
    !Array.isArray(program.registers) ||
    program.registers.length > LIMITS.ir ||
    !Array.isArray(program.locals) ||
    program.locals.length > LIMITS.statements
  )
    throw Error('Invalid bounded typed program.');
  if (
    program.registers.some((type) => !['i32', 'bool'].includes(type)) ||
    program.locals.some(
      (local, index) => local.slot !== index || !['i32', 'bool'].includes(local.type),
    )
  )
    throw Error('Invalid register or local types.');
  const register = (index) => {
    if (!Number.isInteger(index) || index < 0 || index >= program.registers.length)
      throw Error('Invalid register index.');
    return program.registers[index];
  };
  const slot = (index) => {
    if (!Number.isInteger(index) || index < 0 || index >= program.locals.length)
      throw Error('Invalid local slot.');
    return program.locals[index].type;
  };
  const same = (actual, expected) => {
    if (actual !== expected) throw Error('IR type mismatch.');
  };
  for (const i of program.code) {
    if (
      !i ||
      ![
        'CONST',
        'LOAD',
        'STORE',
        'DECLARE',
        'COPY',
        'NEG',
        'NOT',
        'PRINT',
        'JZ',
        'JNZ',
        'JMP',
        ...arithmetic,
      ].includes(i.op)
    )
      throw Error('Unknown IR instruction.');
    if (
      !i.token ||
      !Number.isInteger(i.token.offset) ||
      i.token.offset < 0 ||
      !Number.isInteger(i.token.line) ||
      i.token.line < 1
    )
      throw Error('Invalid source map.');
    if (i.op === 'CONST') {
      const type = register(i.out);
      if (
        !Number.isInteger(i.value) ||
        i.value < -2147483648 ||
        i.value > 2147483647 ||
        (type === 'bool' && ![0, 1].includes(i.value))
      )
        throw Error('Invalid typed constant.');
    } else if (i.op === 'LOAD') same(register(i.out), slot(i.slot));
    else if (['STORE', 'DECLARE'].includes(i.op)) same(register(i.a), slot(i.slot));
    else if (i.op === 'COPY') same(register(i.out), register(i.a));
    else if (i.op === 'NEG' || i.op === 'NOT') {
      same(register(i.a), i.op === 'NEG' ? 'i32' : 'bool');
      same(register(i.out), register(i.a));
    } else if (i.op === 'PRINT') same(register(i.a), i.type);
    else if (arithmetic.has(i.op)) {
      const left = register(i.a);
      same(register(i.b), left);
      if (!['EQ', 'NE'].includes(i.op)) same(left, 'i32');
      same(register(i.out), ['LT', 'LE', 'GT', 'GE', 'EQ', 'NE'].includes(i.op) ? 'bool' : 'i32');
    }
    if (['JZ', 'JNZ', 'JMP'].includes(i.op)) {
      if (!Number.isInteger(i.target) || i.target < 0 || i.target > program.code.length)
        throw Error('Invalid branch target.');
      if (i.op !== 'JMP') same(register(i.a), 'bool');
    }
  }
  return program;
}

export function fuelLimit(value) {
  if (!Number.isInteger(value) || value < 1 || value > LIMITS.fuel)
    throw Error('Fuel must be an integer from 1 to 10,000.');
  return value;
}

export function fault(message, instruction, pc, kind = 'runtime') {
  return { message, kind, pc, ...instruction?.token };
}

export class TypedMachine {
  constructor(program, { fuel = LIMITS.fuel, history = LIMITS.history } = {}) {
    validateIR(program);
    if (!Number.isInteger(history) || history < 0 || history > LIMITS.history)
      throw Error('History must be from 0 to 256.');
    this.program = structuredClone(program);
    this.limit = fuelLimit(fuel);
    this.historyLimit = history;
    this.reset();
  }
  reset() {
    this.pc = 0;
    this.registers = Array(this.program.registers.length).fill(0);
    this.values = Array(this.program.locals.length).fill(0);
    this.initialized = Array(this.values.length).fill(false);
    this.output = [];
    this.steps = 0;
    this.error = null;
    this.history = [];
    return this.snapshot();
  }
  get halted() {
    return this.error !== null || this.pc >= this.program.code.length;
  }
  snapshot() {
    return {
      pc: this.pc,
      registers: [...this.registers],
      values: [...this.values],
      initialized: [...this.initialized],
      output: this.output.map((item) => ({ ...item })),
      steps: this.steps,
      error: this.error ? { ...this.error } : null,
      halted: this.halted,
    };
  }
  step() {
    if (this.halted) return this.snapshot();
    if (this.historyLimit) {
      this.history.push(this.snapshot());
      if (this.history.length > this.historyLimit) this.history.shift();
    }
    const i = this.program.code[this.pc],
      r = this.registers;
    if (this.steps >= this.limit) {
      this.error = fault('Execution fuel exhausted.', i, this.pc, 'fuel');
      return this.snapshot();
    }
    this.steps++;
    try {
      let next = this.pc + 1;
      switch (i.op) {
        case 'CONST':
          r[i.out] = i.value;
          break;
        case 'LOAD':
          r[i.out] = this.values[i.slot];
          break;
        case 'DECLARE':
        case 'STORE':
          this.values[i.slot] = r[i.a];
          this.initialized[i.slot] = true;
          break;
        case 'COPY':
          r[i.out] = r[i.a];
          break;
        case 'NEG':
          r[i.out] = -r[i.a] | 0;
          break;
        case 'NOT':
          r[i.out] = +!r[i.a];
          break;
        case 'PRINT':
          this.output.push({ type: i.type, value: i.type === 'bool' ? Boolean(r[i.a]) : r[i.a] });
          break;
        case 'JZ':
          if (!r[i.a]) next = i.target;
          break;
        case 'JNZ':
          if (r[i.a]) next = i.target;
          break;
        case 'JMP':
          next = i.target;
          break;
        default:
          r[i.out] = calculate(i.op, r[i.a], r[i.b]);
      }
      this.pc = next;
    } catch (error) {
      this.error = fault(error.message, i, this.pc);
    }
    return this.snapshot();
  }
  back() {
    const prior = this.history.pop();
    if (prior) {
      for (const key of ['pc', 'registers', 'values', 'initialized', 'output', 'steps', 'error'])
        this[key] = prior[key];
    }
    return this.snapshot();
  }
  run() {
    while (!this.halted) this.step();
    return this.snapshot();
  }
}

export function observable(state) {
  return {
    values: state.values,
    initialized: state.initialized,
    output: state.output,
    steps: state.steps,
    error: state.error
      ? {
          message: state.error.message,
          kind: state.error.kind,
          pc: state.error.pc,
          offset: state.error.offset,
          line: state.error.line,
          column: state.error.column,
        }
      : null,
  };
}
