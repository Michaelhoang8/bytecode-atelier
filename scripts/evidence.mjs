import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { compileTyped } from '../language.js';
import { TypedMachine, observable } from '../machine.js';
import { emitWasm, runWasm } from '../wasm.js';
import { EXAMPLES } from '../examples.js';

mkdirSync('docs/evidence', { recursive: true });
mkdirSync('examples', { recursive: true });
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sourceFiles = [
  'core.js',
  'language.js',
  'machine.js',
  'wasm.js',
  'examples.js',
  'execution-worker.js',
  'scripts/evidence.mjs',
];
const report = {
  format: 'atelier/compiler-evidence-v2',
  generated_at_utc: new Date().toISOString(),
  node: process.version,
  runtime:
    'Actual WebAssembly.validate, WebAssembly.Module, WebAssembly.instantiate and exported run execution in Node',
  fixtures:
    'Original controlled programs, not external workloads or production compiler benchmarks',
  sources: Object.fromEntries(sourceFiles.map((file) => [file, hash(readFileSync(file))])),
  cases: [],
};
const expected = {
  sum: [30, true],
  scope: [21, 7, true],
  wrap: [-2147483648, -2, -1, 0],
  short: [false, true, true],
  fault: [41],
  fuel: [],
};
for (const example of EXAMPLES) {
  writeFileSync('examples/' + example.file, example.source);
  for (const optimize of [false, true]) {
    const program = compileTyped(example.source, { optimize });
    const emitted = emitWasm(program),
      module = new WebAssembly.Module(emitted.bytes);
    const vm = new TypedMachine(program, {
      fuel: example.id === 'fuel' ? 50 : 10000,
      history: 0,
    }).run();
    const wasm = await runWasm(program, { fuel: example.id === 'fuel' ? 50 : 10000 });
    assert.deepEqual(observable(wasm), observable(vm));
    assert.deepEqual(
      vm.output.map((value) => value.value),
      expected[example.id],
    );
    if (example.id === 'fault') assert.match(vm.error.message, /zero/);
    else if (example.id === 'fuel') assert.equal(vm.error.kind, 'fuel');
    else assert.equal(vm.error, null);
    report.cases.push({
      example: example.id,
      source_sha256: hash(example.source),
      optimize,
      ir_instructions: program.code.length,
      original_instructions: program.originalCode.length,
      folds: program.changes.length,
      wasm_bytes: emitted.bytes.length,
      wasm_sha256: hash(emitted.bytes),
      module_imports: WebAssembly.Module.imports(module),
      equal: true,
      vm: observable(vm),
      wasm: observable(wasm),
    });
    if (example.id === 'sum' && optimize) {
      writeFileSync('examples/even-sum.wasm', emitted.bytes);
      writeFileSync(
        'examples/even-sum-map.json',
        JSON.stringify(
          {
            source: program.source,
            code: program.code,
            locals: program.locals,
            registers: program.registers,
            sourceMap: emitted.sourceMap,
          },
          null,
          2,
        ) + '\n',
      );
    }
  }
}
report.status = 'passed';
writeFileSync('docs/evidence/compiler.json', JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify({
    status: report.status,
    examples: EXAMPLES.length,
    comparisons: report.cases.length,
    actual_wasm_executions: report.cases.length,
  }),
);
