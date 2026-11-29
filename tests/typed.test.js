import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTyped, lex } from '../language.js';
import { TypedMachine, observable, validateIR } from '../machine.js';
import { emitWasm, runWasm, signed, unsigned } from '../wasm.js';

async function compare(source, options = {}) {
  const program = compileTyped(source, options);
  const vm = new TypedMachine(program, { fuel: options.fuel || 10000, history: 0 }).run();
  const wasm = await runWasm(program, { fuel: options.fuel || 10000 });
  assert.deepEqual(observable(wasm), observable(vm), source);
  return { program, vm, wasm };
}

test('typed loops, branches and lexical shadowing execute as native Wasm', async () => {
  const { vm, program } = await compare(`let n:i32=1; let sum:i32=0;
    while (n<=8) { if (n%2==0) { sum=sum+n; } else { let sum:i32=99; print sum; } n=n+1; }
    print sum; print n==9;`);
  assert.deepEqual(
    vm.output.map((v) => v.value),
    [99, 99, 99, 99, 20, true],
  );
  const emitted = emitWasm(program),
    module = new WebAssembly.Module(emitted.bytes);
  assert.deepEqual(
    WebAssembly.Module.imports(module).map((item) => [item.module, item.name, item.kind]),
    [
      ['host', 'tick', 'function'],
      ['host', 'print', 'function'],
    ],
  );
  assert.ok(
    WebAssembly.Module.exports(module).some(
      (item) => item.name === 'run' && item.kind === 'function',
    ),
  );
});

test('signed integer wrap, division, remainder and native trap parity', async () => {
  for (const optimize of [false, true]) {
    const { vm } = await compare(
      'print 2147483647+1; print -2147483648-1; print 123456789*987654321; print -7/3; print -7%3; print -2147483648%-1;',
      { optimize },
    );
    assert.deepEqual(
      vm.output.map((v) => v.value),
      [-2147483648, 2147483647, Number(BigInt.asIntN(32, 123456789n * 987654321n)), -2, -1, 0],
    );
    for (const text of ['7/0', '7%0', '-2147483648/-1']) {
      const { vm: failed } = await compare(`print 41; print ${text}; print 99;`, { optimize });
      assert.deepEqual(failed.output, [{ type: 'i32', value: 41 }]);
      assert.equal(failed.error.kind, 'runtime');
      assert.ok(failed.error.offset >= 15);
    }
  }
});

test('short-circuit boolean paths do not execute hidden arithmetic faults', async () => {
  const source = 'print false && (1/0==0); print true || (1/0==0); print !false && (3<4);';
  for (const optimize of [false, true])
    assert.deepEqual(
      (await compare(source, { optimize })).vm.output.map((v) => v.value),
      [false, true, true],
    );
  assert.ok((await compare('print true && (1/0==0);')).vm.error);
});

test('static type and block checks apply even to unexecuted branches', () => {
  for (const source of [
    'let n:i32=true;',
    'let flag:bool=1;',
    'if (1) {}',
    'while (3) {}',
    'print true+1;',
    'print true==1;',
    'print !1;',
    'print -true;',
    'if(false){print missing;}',
    'if(true){let n:i32=1;} print n;',
    'let n:i32=n;',
    'let n:i32=1; let n:i32=2;',
    'print 2147483648;',
  ])
    assert.throws(() => compileTyped(source), undefined, source);
});

test('IR fuel matches before effects, and Back restores fuel, values and output', async () => {
  const program = compileTyped('let n:i32=0; while(true){n=n+1; print n;}');
  const machine = new TypedMachine(program, { fuel: 25 });
  machine.run();
  const failed = machine.snapshot();
  assert.equal(failed.error.kind, 'fuel');
  assert.equal(failed.steps, 25);
  assert.deepEqual(observable(await runWasm(program, { fuel: 25 })), observable(failed));
  machine.back();
  assert.equal(machine.error, null);
  assert.equal(machine.steps, 25);
  machine.step();
  assert.deepEqual(machine.snapshot(), failed);
  machine.back();
  machine.back();
  assert.equal(machine.steps, 24);
  machine.reset();
  assert.equal(machine.steps, 0);
  assert.deepEqual(machine.output, []);
});

test('literal folding reduces code without erasing runtime faults or mutating input AST', async () => {
  const source = 'let n:i32=2+3*4; n=n+1; print n; print 1/0;';
  const optimized = await compare(source),
    original = await compare(source, { optimize: false });
  assert.ok(optimized.program.code.length < original.program.code.length);
  assert.deepEqual(optimized.vm.output, original.vm.output);
  assert.equal(optimized.vm.error.offset, original.vm.error.offset);
  assert.equal(optimized.program.ast.statements[0].value.kind, 'binary');
});

test('source spans preserve CRLF and Wasm byte ranges map to each IR operation', () => {
  const source = '// test\r\nlet n:i32=3;\r\nprint n+2;';
  assert.equal(lex(source)[0].line, 2);
  const program = compileTyped(source),
    emitted = emitWasm(program);
  assert.equal(emitted.sourceMap.length, program.code.length);
  for (const map of emitted.sourceMap) {
    assert.equal(map.source.offset, program.code[map.pc].token.offset);
    assert.ok(
      map.byte_offset >= 8 &&
        map.byte_end <= emitted.bytes.length &&
        map.byte_end > map.byte_offset,
    );
    assert.ok([0x20, 0x23, 0x41].includes(emitted.bytes[map.byte_offset]));
  }
  assert.equal(WebAssembly.validate(emitted.bytes.subarray(0, emitted.bytes.length - 1)), false);
});

test('signed/unsigned LEB encodings and structural IR contracts reject corruption', () => {
  assert.deepEqual(unsigned(624485), [0xe5, 0x8e, 0x26]);
  assert.deepEqual(signed(-624485), [0x9b, 0xf1, 0x59]);
  assert.deepEqual(signed(-1), [0x7f]);
  for (const mutate of [
    (p) => {
      p.code[0].op = 'EVAL';
    },
    (p) => {
      p.code[0].out = -1;
    },
    (p) => {
      p.code[0].value = Infinity;
    },
    (p) => {
      p.registers[0] = 'string';
    },
    (p) => {
      p.code[0].token.offset = -1;
    },
  ]) {
    const program = compileTyped('print 2;');
    mutate(program);
    assert.throws(() => validateIR(program));
    assert.throws(() => emitWasm(program));
  }
  const jump = compileTyped('while(true){}');
  jump.code.find((i) => i.op === 'JMP').target = 9999;
  assert.throws(() => validateIR(jump));
});

test('250 fixed-seed arithmetic programs match independent BigInt and both backends', async () => {
  let seed = 0x1452af31;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  for (let index = 0; index < 250; index++) {
    const a = random() | 0,
      b = random() | 0,
      c = (random() % 1000) + 1;
    const value = BigInt.asIntN(32, BigInt.asIntN(32, BigInt(a) * BigInt(b)) + BigInt(c));
    const expected = Number(value / BigInt(c));
    const source = `let a:i32=${a}; let b:i32=${b}; print (a*b+${c})/${c}; print a<b;`;
    for (const optimize of [false, true]) {
      const { vm } = await compare(source, { optimize });
      assert.deepEqual(
        vm.output.map((v) => v.value),
        [expected, a < b],
      );
    }
  }
});

test('80 bounded control-flow programs match independent closed-form sums', async () => {
  for (let count = 0; count < 80; count++) {
    const source = `let total:i32=0; let n:i32=0; while(n<${count}){ if(n%2==0){total=total+n;} n=n+1;} print total;`;
    const { vm } = await compare(source);
    const terms = Math.ceil(count / 2);
    assert.equal(vm.output[0].value, terms === 0 ? 0 : terms * (terms - 1));
  }
});

test('empty programs execute and bounded syntax fails diagnostically', async () => {
  assert.deepEqual((await compare('')).vm.output, []);
  for (const source of [
    'a'.repeat(32001),
    'print ' + '('.repeat(65) + '1' + ')'.repeat(65) + ';',
    'let n:i32=1.5;',
    'print 1e3;',
    'print "text";',
    'let n:i32=1;'.repeat(513),
  ])
    assert.throws(() => compileTyped(source));
});

test('Wasm execution owns program metadata before asynchronous instantiation', async () => {
  for (const source of ['let n:i32=7; print n;', 'let n:i32=7; print n; print 1/0;']) {
    const program = compileTyped(source);
    const expected = observable(new TypedMachine(program).run());
    const pending = runWasm(program);
    for (const instruction of program.code) instruction.token.line = 999;
    program.code.length = 0;
    program.locals.length = 0;
    assert.deepEqual(observable(await pending), expected);
  }
});
