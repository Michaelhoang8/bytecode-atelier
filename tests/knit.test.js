import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { page } from '../knit/build.mjs';
import { HIGH, PATTERNS, WIDE, compile, knit, retell, steps } from '../knit/knit.js';

for (const [name, text] of PATTERNS)
  test(`${name}: going back over every stitch gives the same yarn`, () => {
    const compiled = compile(text);
    const made = knit(compiled);
    assert.equal(made.error, null);
    assert.equal(made.yarn.length, WIDE * HIGH);
    for (let i = 0; i < made.yarn.length; i++) {
      const told = retell(compiled, made, i);
      assert.equal(told.yarn, made.yarn[i]);
      for (const line of told.lines) assert.ok(line.at >= 0 && line.at < text.length);
    }
    // Every step points at real words and real bytes.
    for (const step of steps(compiled)) {
      assert.ok(text.slice(step.at, step.at + step.length).length > 0);
      const bytes = made.sourceMap[step.pc];
      assert.ok(bytes.byte_offset < bytes.byte_end && bytes.byte_end <= made.bytes.length);
    }
  });

test('ripples match the plain sum', () => {
  const { yarn } = knit(compile('let x: i32 = stitch - 22; let y: i32 = row - 22; yarn = (x * x + y * y) / 40 % 6;'));
  for (let i = 0; i < yarn.length; i++) {
    const x = (i % WIDE) - 22;
    const y = Math.floor(i / WIDE) - 22;
    assert.equal(yarn[i], Math.floor((x * x + y * y) / 40) % 6);
  }
});

test('mistakes are explained and pointed at', () => {
  const at = (text) => compile(text).error || knit(compile(text)).error;
  assert.deepEqual(at('yarn = rows;'), { message: 'There’s nothing called rows yet. Make it first with let rows: i32 = 0;', at: 7, length: 4 });
  assert.match(at('yarn = row').message, /missing before the end/);
  assert.match(at('yarn = row < 3;').message, /needs a number, but it got a yes or no/);
  assert.match(at('yarn = row / stitch;').message, /divide by zero/);
  assert.match(at('while (true) { yarn = 1; }').message, /never finishes/);
  assert.ok(at('yarn = 1; }'));
});

test('the page in the repo is the one these files make', () => {
  assert.equal(readFileSync(new URL('../knit/index.html', import.meta.url), 'utf8'), page());
});
