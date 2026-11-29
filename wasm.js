/* Actual WebAssembly 1.0 integer/control instructions; no WAT parser or mock. */
import { validateIR, fuelLimit, fault } from './machine.js';
import { LIMITS } from './language.js';

export function unsigned(value) {
  const bytes = [];
  do {
    const next = value & 0x7f;
    value >>>= 7;
    bytes.push(next | (value ? 0x80 : 0));
  } while (value);
  return bytes;
}
export function signed(value) {
  const bytes = [];
  while (true) {
    const next = value & 0x7f;
    value >>= 7;
    const done = (value === 0 && !(next & 0x40)) || (value === -1 && Boolean(next & 0x40));
    bytes.push(next | (done ? 0 : 0x80));
    if (done) return bytes;
  }
}
const string = (value) => {
  const raw = new TextEncoder().encode(value);
  return [...unsigned(raw.length), ...raw];
};
const section = (id, bytes) => [id, ...unsigned(bytes.length), ...bytes];
const vector = (entries) => [...unsigned(entries.length), ...entries.flat()];
const opcodes = {
  ADD: 0x6a,
  SUB: 0x6b,
  MUL: 0x6c,
  DIV: 0x6d,
  REM: 0x6f,
  EQ: 0x46,
  NE: 0x47,
  LT: 0x48,
  GT: 0x4a,
  LE: 0x4c,
  GE: 0x4e,
};

export function emitWasm(program) {
  validateIR(program);
  const n = program.registers.length,
    pc = n,
    trapGlobal = program.locals.length * 2;
  const body = [],
    maps = [];
  const put = (...bytes) => body.push(...bytes);
  const constant = (value) => put(0x41, ...signed(value));
  const get = (index) => put(0x20, ...unsigned(index));
  const set = (index) => put(0x21, ...unsigned(index));
  const globalGet = (index) => put(0x23, ...unsigned(index));
  const globalSet = (index) => put(0x24, ...unsigned(index));
  const nextPc = (index) => {
    constant(index);
    set(pc);
  };
  // Dispatch loop is intentionally simple and inspectable, not an optimized CFG lowering.
  put(0x02, 0x40, 0x03, 0x40); // block exit; loop dispatch
  get(pc);
  constant(program.code.length);
  put(0x4f, 0x0d, 0x01); // pc >= length -> exit
  for (let index = 0; index < program.code.length; index++) {
    const i = program.code[index];
    get(pc);
    constant(index);
    put(0x46, 0x04, 0x40); // if pc == index
    constant(index);
    put(0x10, 0x00); // host.tick(index) before effects
    const start = body.length;
    switch (i.op) {
      case 'CONST':
        constant(i.value);
        set(i.out);
        break;
      case 'LOAD':
        globalGet(i.slot * 2);
        set(i.out);
        break;
      case 'STORE':
      case 'DECLARE':
        get(i.a);
        globalSet(i.slot * 2);
        constant(1);
        globalSet(i.slot * 2 + 1);
        break;
      case 'COPY':
        get(i.a);
        set(i.out);
        break;
      case 'NEG':
        constant(0);
        get(i.a);
        put(0x6b);
        set(i.out);
        break;
      case 'NOT':
        get(i.a);
        put(0x45);
        set(i.out);
        break;
      case 'PRINT':
        get(i.a);
        constant(i.type === 'bool' ? 1 : 0);
        put(0x10, 0x01);
        break;
      case 'JMP':
        nextPc(i.target);
        break;
      case 'JZ':
      case 'JNZ':
        get(i.a);
        if (i.op === 'JZ') put(0x45);
        put(0x04, 0x40);
        nextPc(i.target);
        put(0x05);
        nextPc(index + 1);
        put(0x0b);
        break;
      default:
        if (i.op === 'DIV' || i.op === 'REM') {
          constant(0);
          globalSet(trapGlobal);
          get(i.b);
          put(0x45, 0x04, 0x40);
          constant(1);
          globalSet(trapGlobal);
          put(0x0b);
          if (i.op === 'DIV') {
            get(i.a);
            constant(-2147483648);
            put(0x46);
            get(i.b);
            constant(-1);
            put(0x46, 0x71, 0x04, 0x40);
            constant(2);
            globalSet(trapGlobal);
            put(0x0b);
          }
        }
        get(i.a);
        get(i.b);
        put(opcodes[i.op]);
        set(i.out);
    }
    if (!['JZ', 'JNZ', 'JMP'].includes(i.op)) nextPc(index + 1);
    maps.push({
      pc: index,
      operation: i.op,
      body_offset: start,
      body_end: body.length,
      source: i.token,
    });
    put(0x0c, 0x01, 0x0b); // br dispatch; end if
  }
  put(0x00, 0x0b, 0x0b, 0x0b); // invalid pc trap; end loop, block, function
  const locals = [0x01, ...unsigned(n + 1), 0x7f]; // registers and pc: i32
  const functionBody = [...locals, ...body];
  const types = section(
    1,
    vector([
      [0x60, 1, 0x7f, 0],
      [0x60, 2, 0x7f, 0x7f, 0],
      [0x60, 0, 0],
    ]),
  );
  const imports = section(
    2,
    vector([
      [...string('host'), ...string('tick'), 0, 0],
      [...string('host'), ...string('print'), 0, 1],
    ]),
  );
  const functions = section(3, [1, 2]);
  const globals = section(
    6,
    vector([
      ...program.locals.flatMap(() => [
        [0x7f, 1, 0x41, 0, 0x0b],
        [0x7f, 1, 0x41, 0, 0x0b],
      ]),
      [0x7f, 1, 0x41, 0, 0x0b],
    ]),
  );
  const exports = section(
    7,
    vector([
      [...string('run'), 0, 2],
      [...string('trap_kind'), 3, ...unsigned(trapGlobal)],
      ...program.locals.flatMap((_, index) => [
        [...string('v' + index), 3, ...unsigned(index * 2)],
        [...string('d' + index), 3, ...unsigned(index * 2 + 1)],
      ]),
    ]),
  );
  const prefix = [
    0,
    0x61,
    0x73,
    0x6d,
    1,
    0,
    0,
    0,
    ...types,
    ...imports,
    ...functions,
    ...globals,
    ...exports,
  ];
  const codePayload = [1, ...unsigned(functionBody.length), ...functionBody];
  const code = section(10, codePayload);
  const bodyOffset =
    prefix.length +
    1 +
    unsigned(codePayload.length).length +
    1 +
    unsigned(functionBody.length).length +
    locals.length;
  const bytes = new Uint8Array([...prefix, ...code]);
  if (!WebAssembly.validate(bytes))
    throw Error('Internal error: emitted WebAssembly failed validation.');
  return {
    bytes,
    sourceMap: maps.map((item) => ({
      ...item,
      byte_offset: bodyOffset + item.body_offset,
      byte_end: bodyOffset + item.body_end,
    })),
    imports: ['host.tick', 'host.print'],
    lowering: 'Typed integer operations with an explicit program-counter dispatch loop',
  };
}

export async function runWasm(program, { fuel = LIMITS.fuel } = {}) {
  fuelLimit(fuel);
  // Own the same validated program across asynchronous instantiation and
  // synchronous execution, including fault spans and exported local metadata.
  program = structuredClone(program);
  const emitted = emitWasm(program),
    output = [];
  let steps = 0,
    current = 0,
    error = null;
  const meter = new Error('Execution fuel exhausted.');
  const instance = await WebAssembly.instantiate(emitted.bytes, {
    host: {
      tick(index) {
        current = index;
        if (steps >= fuel) throw meter;
        steps++;
      },
      print(value, type) {
        output.push({ type: type ? 'bool' : 'i32', value: type ? Boolean(value) : value });
      },
    },
  });
  try {
    instance.instance.exports.run();
  } catch (caught) {
    const i = program.code[current];
    if (caught === meter) error = fault(meter.message, i, current, 'fuel');
    else if (caught instanceof WebAssembly.RuntimeError && ['DIV', 'REM'].includes(i?.op)) {
      // The Wasm instructions classify operands before the actual native divide/rem
      // traps; no engine-specific exception-message matching or host arithmetic.
      const kind = instance.instance.exports.trap_kind.value;
      if (![1, 2].includes(kind)) throw caught;
      const message =
        kind === 2 ? 'Signed integer division overflow.' : 'Integer division or remainder by zero.';
      error = fault(message, i, current);
    } else throw caught;
  }
  const values = program.locals.map((_, index) => instance.instance.exports['v' + index].value);
  const initialized = program.locals.map((_, index) =>
    Boolean(instance.instance.exports['d' + index].value),
  );
  return {
    values,
    initialized,
    output,
    steps,
    error,
    halted: true,
    pc: error ? current : program.code.length,
    binary_bytes: emitted.bytes.length,
    validated: true,
  };
}
