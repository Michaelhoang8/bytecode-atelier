# Verification record

The local Node suite contains 23 tests: 11 original arithmetic-VM regressions and 12 typed/backend tests. The latter execute actual Wasm modules and include 250 deterministic arithmetic source programs in both optimization modes, independently checked with BigInt, plus 80 control-flow programs with closed-form expected sums. That is 580 generated program/backend comparisons in addition to focused boundary examples. These are controlled correctness cases, not a production benchmark or a proof for all source programs.

Focused checks cover lexical/type failures, shadowing, native signed-division/remainder boundaries, short circuits that skip faults, output preservation before traps, fuel-before-effects, reversible state/fuel, immutable original ASTs, custom byte offsets, LEB examples, malformed IR, truncated binary validation, async caller-mutation isolation and resource bounds. All generated modules are validated before instantiation. Both backends must agree on output, final local state, initialization flags, steps and fault location.

The Python HTTP test executes real requests against the allowlisted static server: application/legacy/module/font routes, CSP, HEAD, invalid Host and internal path rejection. JavaScript syntax checks include the worker and retained legacy assets.

```sh
node --test
npm run check
python -m unittest discover -s tests -v
npm run evidence
npm run format:check
```

`python scripts/validate.py` executes the four correctness commands above and retains their logs and exact application source hashes in [checks.json](evidence/checks.json). Formatting is checked separately. A successful local report records 23 Node tests, one HTTP test, syntax checks and 12 executed example comparisons.

`scripts/evidence.mjs` runs all six built-in examples in both modes and writes [compiler.json](evidence/compiler.json), the exact example module and source map. Its file hashes identify the compiler sources used. It asserts known outputs as well as differential agreement. Reproducing this report changes its generation timestamp; binaries and semantic results remain deterministic for the source/configuration.

CI runs the same validation script and formatting check on Ubuntu 24.04 with Node 22/24 and Windows with Node 24. Python is 3.13 in CI. It uploads generated evidence artifacts and check logs. Prettier is pinned to 3.6.2. Runtime use does not require Node or installed dependencies.

## The knitting page

`knit/knit.js` runs each pattern once per stitch in WebAssembly and keeps a list of every step. A test goes back over all 15,488 stitches of the eight patterns using ordinary JavaScript arithmetic and has to get the same yarn every time.

## Limits

No performance speedup is claimed. The Wasm PC-dispatch backend is deliberately simple. Differential agreement shares a front end/IR and can share a lowering defect; independent arithmetic and control-flow oracles reduce that risk but are not a formal proof. The source map is custom JSON, and interactive stepping is the interpreter rather than a native Wasm debugger.
