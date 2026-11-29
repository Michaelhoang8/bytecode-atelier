# Compiler and execution pipeline

## Front end and middle representation

`language.js` produces source spans in JavaScript UTF-16 offsets plus one-based line/column positions. Parsing builds arithmetic/boolean expressions and structured statements. A lexical scope stack resolves bindings into stable typed slots. Type checking rejects bad operands/conditions and unreachable-branch errors before lowering. A separate literal-folding pass keeps the original AST and records each folded operation. Failing constant division remains executable so earlier output is preserved.

Lowering produces typed three-address registers and explicit `JZ`, `JNZ` and `JMP` instructions. Boolean short circuits become control-flow edges; they are not eager arithmetic. Registers are reused when loop bodies execute again, so this IR is **not SSA**. Branch destinations, local slots, register indices and operand types are structurally validated before either backend accepts the bounded program.

The control-flow view discovers leaders at entry, branch destinations and instructions after branches, then draws the actual basic blocks and edges. It is a view of the current IR, not decorative evidence of an optimization pass.

## Interpreter and reversibility

`machine.js` maintains PC, registers, local values/initialization flags, typed output, consumed fuel and an optional diagnostic. Each successful or faulting Step can be reversed from a bounded snapshot. Back restores fuel as well as values and output. The worker retains up to 256 final interpreter states after Run, enabling the same Back operation. Reset creates the initial state for the current compiled artifact.

The browser clears compiled results and execution proof when source or optimization settings change. Fuel changes reset execution/proof while retaining code. Compilation and explicit execution invalidate pending file reads. Imported files replace source only if no newer edit/action occurred; imports never execute automatically. Workers are terminated and revision-fenced on cancellation or replacement. Stop resets the debugger and discards any incomplete comparison, so no partial work is labelled agreement.

## Binary backend

`wasm.js` emits standard module magic/version, type, import, function, global, export and code sections with signed/unsigned LEB128 immediates. Values live in mutable i32 globals; initialization flags are separate globals. Temporary registers and the dispatch PC are function locals. The exported `run` function is a structured block/loop containing a branch for each IR instruction. Arithmetic and comparisons use actual WebAssembly i32 opcodes, with boolean representation constrained to zero/one by typing and generated operators.

This dispatch scheme prioritizes correspondence over speed: it scans PC cases and is not a high-performance CFG-to-structured-control algorithm. There is no LLVM/MLIR, SIMD, code cache, arbitrary binary import or native toolchain. The generated module imports only `host.tick(pc)` and `host.print(value, type)`. Metering bounds execution and supplies fault location. It does not replace arithmetic or branching with JavaScript callbacks.

Each generated module passes `WebAssembly.validate`, then executes through `WebAssembly.instantiate`. Native zero-divisor/overflow traps are interpreted using a category that Wasm instructions record before the real trapping arithmetic. The artifact's exported globals preserve completed effects even after a trap. The runner takes an owned deep copy before asynchronous instantiation, keeping validated instructions, fault spans and local metadata consistent if the caller subsequently mutates its object. A new instance is used per comparison; mutating exported globals or reusing a custom host's state is outside the runner contract.

## Evidence and presentation

The custom map records source tokens and actual byte offsets for the emitted operation/PC-update range. Dispatch and metering scaffolding outside that range remains visible in the binary dump. This is a project-specific JSON map, not DWARF, source-map v3 or a native Wasm step debugger. The interactive Step button executes the IR interpreter; actual Wasm is run independently for comparison.

The worker compares typed output, final local values and initialization, steps and fault source. The "Last full execution" strip retains the last complete comparison while the interpreter is stepped or reversed; it is separate from the currently displayed debugger state. Source, optimization or fuel changes invalidate that proof. Exported reports contain exact source and module hashes. Downloaded `.wasm` bytes come directly from the emitter. Pinned controlled examples and a retained report demonstrate 12 real optimized/unoptimized runs, including traps and fuel exhaustion. Unit tests add independent BigInt arithmetic and closed-form control-flow checks, since agreement between two backends sharing one lowering pass cannot alone prove source semantics.

## Runtime boundary

The optional Python server exposes an exact static-asset allowlist on loopback and no data endpoints. Browser CSP permits local scripts and WebAssembly compilation via `wasm-unsafe-eval`, but no JavaScript string eval, remote connections, plugins or framing. The compiler never calls `eval` or `Function`. Source remains on the device unless the user explicitly saves a file. This is a local developer tool, not a hardened sandbox for arbitrary Wasm or a public server.
