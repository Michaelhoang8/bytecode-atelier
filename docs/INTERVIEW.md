# Explaining the project

“I rebuilt a small arithmetic-language debugger into a typed compiler workbench. You can write integer and boolean programs with branches and loops, inspect the intermediate code, and step it backward or forward. The second backend emits a real WebAssembly module and executes it in the browser. I compare that result with the interpreter, including errors and the exact execution budget. The most interesting work was getting semantics to agree at boundaries: 32-bit overflow, signed division traps, short-circuit expressions and block scope. I also kept the original arithmetic VM and its tests available instead of changing the meaning of existing examples.”

## Questions to prepare for

**How do you know it actually compiled?** The app constructs binary sections and i32/control opcodes, validates the module with the runtime, instantiates it and calls its exported function. The download is the same module. Its imports only meter execution and collect output; JavaScript does not calculate the program's arithmetic for the Wasm backend.

**Why have an interpreter as well?** It makes reversible execution and source debugging straightforward and supplies a differential reference for the backend. Both share lowering, so I additionally check source results against independent BigInt calculations and closed-form sums.

**What was a tricky numerical detail?** `MIN_INT / -1` traps, but `MIN_INT % -1` returns zero. Addition and multiplication wrap. I preserve those distinctions rather than inheriting JavaScript Number behavior. Error messages differ between engines, so emitted Wasm records the trap category instead of parsing a browser's exception text.

**What is the optimization?** Bottom-up literal folding only. It preserves operator order, does not propagate mutable variables, and leaves faults executable so prior output happens. It reduces IR size but is not a performance claim. Different instruction counts also change fuel consumption; I state that explicitly.

**Can it run forever?** Both backends meter every IR instruction before its effects. Loops stop on a bounded budget, and the worker can be terminated. A cancelled comparison is discarded instead of being presented as a partial success.

**Is the IR SSA?** No. It uses typed registers plus mutable local slots and explicit jumps. Loop execution reuses registers. The graph shows actual basic blocks and edges, but there is no dominance/SSA construction pass in this project.

**What would you do next in a compiler role?** Replace the PC dispatch scheme with structured CFG lowering, add a formal bytecode verifier, and expand semantic differential tests before discussing speed. Production LLVM/MLIR work would require experience with those frameworks and C++, which this JavaScript project does not claim.

## Demonstration

1. Run the even-sum example and show `30`, `true` and the backend agreement report.
2. Back up several interpreter steps and explain source spans, variable slots and fuel restoration.
3. Open Control flow, select the loop body, and inspect the corresponding Wasm bytes.
4. Switch to Runtime fault, compile/run, and show that both preserve `41` before the same division error.
5. Save the actual module or JSON report, then explain the independent BigInt/closed-form tests and the remaining shared-lowering risk.

Intel's Toronto compiler posting is a skills reference, not employment history or an implemented Intel product. The posting names C/C++ and LLVM/MLIR; this project is an adjacent, local compiler correctness demonstration.
