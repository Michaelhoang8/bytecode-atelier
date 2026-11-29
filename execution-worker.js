import { compileTyped } from './language.js';
import { TypedMachine, observable } from './machine.js';
import { emitWasm, runWasm } from './wasm.js';

const hash = async (bytes) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
self.onmessage = async ({ data }) => {
  try {
    const program = compileTyped(data.source, { optimize: data.optimize });
    const machine = new TypedMachine(program, { fuel: data.fuel });
    const vm = machine.run();
    const wasm = await runWasm(program, { fuel: data.fuel });
    const emitted = emitWasm(program);
    const evidence = {
      format: 'atelier/execution-v2',
      source: data.source,
      source_sha256: await hash(new TextEncoder().encode(data.source)),
      wasm_sha256: await hash(emitted.bytes),
      binary_bytes: emitted.bytes.length,
      optimize: data.optimize,
      fuel: data.fuel,
      vm: observable(vm),
      wasm: observable(wasm),
      equal: JSON.stringify(observable(vm)) === JSON.stringify(observable(wasm)),
      scope:
        'Actual local WebAssembly execution versus typed IR interpreter; equality includes fuel, outputs, initialized variables and fault source.',
    };
    self.postMessage({ type: 'result', vm, history: machine.history, evidence });
  } catch (error) {
    self.postMessage({
      type: 'error',
      error: {
        message: error.message,
        line: error.line,
        column: error.column,
        offset: error.offset,
        length: error.length,
      },
    });
  }
};
