# Typed language contract

```ebnf
program    = statement* ;
statement  = "let" name ":" type "=" expression ";"
           | name "=" expression ";"
           | "print" expression ";"
           | "if" "(" expression ")" block ("else" block)?
           | "while" "(" expression ")" block ;
block      = "{" statement* "}" ;
type       = "i32" | "bool" ;
expression = precedence-based binary expressions ;
unary      = ("-" | "!") unary | primary ;
primary    = integer | "true" | "false" | name | "(" expression ")" ;
```

From low to high precedence: `||`, `&&`, `== !=`, `< <= > >=`, `+ -`, `* / %`, unary `- !`. Binary operators associate left. Conditions require bool. Equality compares operands of the same type. Logical operators require bool and short circuit; arithmetic and relational operands require i32. Names match `[A-Za-z_][A-Za-z_0-9]*`, are case-sensitive and must be declared before use. Keywords are reserved. Comments run from `//` to the next newline. Decimal integer literals only: no strings, exponent notation, fractions, arrays, function calls or arbitrary JavaScript.

Each block has its own scope. Redeclaration within one scope is rejected. Inner bindings may shadow outer names; the initializer is checked before the new binding is introduced, so an inner initializer may refer to an outer binding with the same name. Declarations inside a branch cannot escape its block. Every branch is statically checked, including branches that never execute. Slots retain their final observed values in the debugger after leaving a block, with scope/slot identity; this is inspection storage, not a change to lexical visibility.

## Signed integer boundary

All integer values are signed 32-bit. Add, subtract, multiply and unary negation wrap modulo 2^32. Division truncates toward zero. Remainder has the dividend's sign except zero. Division/remainder by zero trap, as does signed division of −2^31 by −1. The corresponding remainder returns zero. The parser permits literal `-2147483648` but rejects the positive token `2147483648` unless it follows unary minus directly. No nonfinite values or fractional input enter the typed language.

The interpreter uses integer coercion and `Math.imul`; the generated module uses actual signed i32 instructions. [WebAssembly's numerical specification](https://webassembly.github.io/spec/core/exec/numerics.html) is the contract. A BigInt-based test reference independently wraps and divides generated cases; it does not call the interpreter arithmetic helper.

## Execution and faults

The selected IR is metered once per instruction, before effects. A fuel error does not execute the next instruction. Division errors retain earlier output and variable writes, and identify the failing source operator. The Wasm module records a trap category in an internal exported global using Wasm comparisons before executing the real trapping divide/remainder; the host does not depend on engine-specific exception text. Fresh comparisons instantiate a new module and interpreter.

Literal folding changes instruction counts and therefore fuel consumption. Semantic equivalence between optimized and unoptimized programs concerns values, output and source fault when both receive sufficient fuel; it does not promise identical completion under the same small instruction budget. VM/Wasm comparisons use the same selected IR and require identical fuel use and fault location.

## Bounds

32,000 source characters; 4,000 tokens; 512 statements; 64 recursive parser/block levels; 96 AST levels; 8,192 IR instructions/registers; 10,000 executed instructions; 256 reversible snapshots. Source imports additionally have a 128,000-byte UTF-8 limit. Invalid UTF-8 fails before replacing current source. The UI pages IR at 120 instructions, displays the first 60 basic blocks and the last 200 printed values. Exports retain the complete bounded artifacts/output.

The original v1 arithmetic language is intentionally separate: finite JavaScript doubles bounded to ±1e12, decimal division and no branches/loops/types. Its original module and tests remain unchanged. Use `/legacy` for that behavior.
