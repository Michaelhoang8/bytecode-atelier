# Bytecode Atelier

A dark editor workbench with locally bundled IBM Plex Sans and IBM Plex Mono.

A typed-language compiler workbench with a reversible IR debugger and an actual WebAssembly backend. Edit source, follow control flow, inspect emitted bytes, and compare the two executions.

![Running typed compiler workbench](docs/screenshots/workbench.jpg)

## Run

```sh
python run.py --port 8895
```

Open **http://127.0.0.1:8895/** in a current browser. Python 3.11+ serves the allowlisted files; compilation and execution stay in the browser. No package installation, cloud account or API key is needed. Fonts are served locally.

The initial example compiles a typed loop that sums even integers. Choose **Run both backends** to execute the IR interpreter and instantiate the generated WebAssembly module. Both print `30` and `true`, with identical variables and fuel consumption. **Step**, **Back** and **Reset** operate on the interpreter; selecting an instruction highlights its source and actual emitted byte range. **Last full execution** preserves the most recent complete comparison while you step through interpreter states.

## In practice

| Reversible execution                                                                              | Actual emitted module                                                        |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![Debugger showing typed variables and source-mapped instructions](docs/screenshots/debugger.jpg) | ![Wasm byte inspector with actual module offsets](docs/screenshots/wasm.jpg) |

| Control flow                                                                                | Native trap comparison                                                          |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Graph derived from compiled basic blocks and branches](docs/screenshots/control-flow.jpg) | ![Matching interpreter and Wasm runtime fault](docs/screenshots/diagnostic.jpg) |

[Mobile workbench](docs/screenshots/mobile.jpg). These are captures of the running app; [capture provenance](docs/evidence/screenshots.json) records the workflows and image hashes.

## Language and semantics

```text
let limit: i32 = 12;
let cursor: i32 = 0;
let total: i32 = 0;

while (cursor < limit) {
  if (cursor % 2 == 0) {
    total = total + cursor;
  }
  cursor = cursor + 1;
}

print total;
print total == 30;
```

- Explicit `i32` and `bool`, block scope and shadowing; no implicit numeric/boolean conversion.
- Signed 32-bit wrapping add/subtract/multiply; division truncates toward zero. Zero divisors and `MIN_INT / -1` trap; `MIN_INT % -1` returns zero.
- `if`/`else`, `while`, comparisons, equality and short-circuit `&&`/`||`.
- Literal folding preserves runtime faults and prior output. It does not propagate mutable values or reassociate arithmetic.
- One fuel unit per IR instruction, before effects, shared by both backends. Optimized and unoptimized programs have different instruction counts; the budget applies to the selected compiled version.

The original double-arithmetic language, UI and tested stack machine remain at **/legacy** and in `core.js`. Existing source is not silently reinterpreted as typed i32 code. The new version uses a separate checked language and three-address IR. [Full grammar and numerical contract](docs/LANGUAGE.md).

## Real compilation, inspectable evidence

`language.js` performs tokenization, parsing, lexical/type checks, folding and control-flow lowering. `machine.js` executes the typed IR with at most 256 reversible states. `wasm.js` emits a binary module with real i32 arithmetic/control instructions, typed globals and a function export. It calls `WebAssembly.validate`, instantiates the bytes and invokes the exported function. Only fuel metering and typed output are host imports; arithmetic and branching execute in WebAssembly.

The explicit program-counter dispatch loop is intentionally simple. This is **not** an LLVM/MLIR implementation, a production optimizer, an Intel hardware compiler or a speed benchmark. The custom source map relates IR operations to source spans and binary byte ranges; it is not a standard DWARF or JavaScript source-map implementation.

The running app downloads source, `.wasm`, the complete custom source map and a hash-bound execution report. Checked-in [example Wasm](examples/even-sum.wasm), [its map](examples/even-sum-map.json) and [12 executed comparisons](docs/evidence/compiler.json) can be reviewed without running the UI. The programs are original controlled examples, not external production workloads.

## Verification

```sh
node --test
npm run check
python -m unittest discover -s tests -v
npm run evidence
```

Node 22+ is needed only for verification. The suite has **23 Node tests**: 11 preserved arithmetic-VM tests and 12 new typed/backend tests. It includes 250 fixed-seed arithmetic programs, each optimized and unoptimized, checked against an independent BigInt reference, plus 80 loop/branch programs checked against closed-form sums. Other cases exercise native integer traps, short circuits, scoped bindings, fuel boundaries, reverse execution, source offsets, LEB encodings, corrupted IR, truncated Wasm, async caller-mutation isolation and resource limits.

The Python server test checks real HTTP asset routing, binary font access, HEAD, CSP, loopback Host validation and repository-file refusal. CI runs Node 22/24 on Ubuntu 24.04 and Node 24 on Windows, executes the actual Wasm comparisons offline, and retains the generated module/report artifacts. [Validation details](docs/VALIDATION.md).

## Job reference

The rebuild is informed by Intel's [Compiler Engineer for AI Tile-based DSL, Toronto](https://intel.wd1.myworkdayjobs.com/External/job/Canada-Toronto/Compiler-Engineer-for-AI-Tile-based-DSL_JR0288443), posted 4 November 2026 and verified through the official Workday API on 29 November. Its compiler-pipeline, backend and regression responsibilities motivate executable lowering and differential correctness checks. The posting asks for C/C++ and LLVM/MLIR; this JavaScript/WebAssembly project demonstrates adjacent compiler concepts and does not claim that stack or employer affiliation. [Verification record and mapping](docs/job-source.json).

[Architecture](docs/ARCHITECTURE.md) · [Interview guide](docs/INTERVIEW.md) · [Asset provenance](docs/PROVENANCE.md) · [MIT license](LICENSE)
