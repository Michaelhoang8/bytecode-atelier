// Knit a blanket from a program. The pattern runs once for every stitch, and says which yarn to use.
// The compiler, the steps and the WebAssembly are the ones from the rest of this repo.
import { Diagnostic } from "../core.js";
import { calculate, compileTyped } from "../language.js";
import { emitWasm } from "../wasm.js";

export const WIDE = 44,
  HIGH = 44,
  YARNS = 6,
  MOST = 1_500_000;
const BEFORE = `let row: i32 = 0; while (row < ${HIGH}) { let stitch: i32 = 0; while (stitch < ${WIDE}) { let yarn: i32 = 0; {{`,
  AFTER = "\n}} print yarn; stitch = stitch + 1; } row = row + 1; }";
// The language has no bare blocks, so the pattern sits in an `if (true)`, which keeps its own variables to itself.
const OPEN = BEFORE.replace("{{", "if (true) {"),
  CLOSE = AFTER.replace("}}", "}");

export const PATTERNS = [
  ["Stripes", `yarn = row / 4 % 3;`],
  ["Checks", `if ((row / 4 + stitch / 4) % 2 == 0) {\n  yarn = 3;\n}`],
  ["Zigzag", `let fold: i32 = stitch % 12;\nif (fold > 6) {\n  fold = 12 - fold;\n}\nyarn = (row + fold) / 3 % 4;`],
  ["Diamonds", `let across: i32 = stitch % 22 - 11;\nlet up: i32 = row % 22 - 11;\nif (across < 0) { across = -across; }\nif (up < 0) { up = -up; }\nif (across + up < 11) {\n  yarn = 4;\n}\nif (across + up < 6) {\n  yarn = 1;\n}\nif (across == up) {\n  yarn = 2;\n}`],
  ["Tartan", `let a: bool = row % 12 < 4;\nlet b: bool = stitch % 12 < 4;\nif (a) { yarn = 4; }\nif (b) { yarn = 4; }\nif (a && b) { yarn = 5; }\nif (row % 12 == 7 || stitch % 12 == 7) {\n  yarn = 2;\n}`],
  ["Heart", `let x: i32 = (stitch - 21) * 5;\nlet y: i32 = (row - 20) * 5;\nif (x < 0) { x = -x; }\nlet dip: i32 = y - x * 4 / 5;\nif (x * x + dip * dip < 60 * 60) {\n  yarn = 1;\n}\nif (x * x + dip * dip < 38 * 38) {\n  yarn = 3;\n}`],
  ["Triangles", `// Hide a stitch when both numbers have a 1 in the same place.\nlet a: i32 = row;\nlet b: i32 = stitch;\nyarn = 1;\nwhile (a > 0 && b > 0) {\n  if (a % 2 == 1 && b % 2 == 1) {\n    yarn = 0;\n  }\n  a = a / 2;\n  b = b / 2;\n}`],
  ["Ripples", `let x: i32 = stitch - 22;\nlet y: i32 = row - 22;\nyarn = (x * x + y * y) / 40 % 6;`],
];

const plain = (message) =>
  message
    .replace(/^Expected ;, found (.*)\.$/, "There’s a ; missing before $1.")
    .replace("end of source", "the end")
    .replace('"}"', "the end")
    .replace(/^Expected (\S+), found (.*)\.$/, (_, want, got) => {
      const kind = { i32: "a number", bool: "a yes or no", name: "a name" };
      return `This needs ${kind[want] || `a ${want}`}, but it got ${kind[got] || got}.`;
    })
    .replace(/^Variable (\S+) is not declared in this scope\.$/, "There’s nothing called $1 yet. Make it first with let $1: i32 = 0;")
    .replace(/^Duplicate declaration of (\S+) in this block\.$/, "There’s already something called $1.")
    .replace("Expected an integer, boolean, variable or parenthesized expression.", "Something’s missing here. It needs a number or a name.")
    .replace("Expected let, assignment, print, if or while.", "It doesn’t know what this means. A line starts with let, if, while or a name.");

/** Compile a pattern. Places in the source are given as if the pattern stood alone. */
export function compile(pattern, optimize = true) {
  try {
    const program = compileTyped(OPEN + pattern + CLOSE, { optimize });
    return { program, first: OPEN.length, last: OPEN.length + pattern.length };
  } catch (error) {
    if (!(error instanceof Diagnostic) && error.offset === undefined) throw error;
    const at = Math.max(0, Math.min(pattern.length, (error.offset ?? 0) - OPEN.length));
    return { error: { message: plain(error.message), at, length: at >= pattern.length ? 0 : error.length || 1 } };
  }
}

/** Run the compiled bytes. Every step is written down, so any stitch can be looked at later. */
export function knit(compiled) {
  const { bytes, sourceMap } = emitWasm(compiled.program),
    code = compiled.program.code,
    trace = [],
    starts = [0],
    yarn = [],
    wool = Error("wool");
  const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
    host: {
      tick(step) {
        if (trace.length >= MOST) throw wool;
        trace.push(step);
      },
      print(value) {
        yarn.push(((value % YARNS) + YARNS) % YARNS);
        starts.push(trace.length);
      },
    },
  });
  let error = null;
  try {
    instance.exports.run();
  } catch (caught) {
    const token = code[trace.at(-1)].token;
    error = {
      message: caught === wool ? "It never finishes a stitch. Check that the while loop can end." : "It can’t divide by zero.",
      at: Math.max(0, token.offset - compiled.first),
      length: token.length,
    };
  }
  return { bytes, sourceMap, trace, starts, yarn, steps: trace.length, error };
}

const SIGN = { ADD: "+", SUB: "−", MUL: "×", DIV: "÷", REM: "left over from ÷", LT: "is less than", LE: "is at most", GT: "is more than", GE: "is at least", EQ: "is the same as", NE: "is different from" };
const yes = (v) => (v ? "yes" : "no");

/** Go back over one stitch and say what happened, with the real numbers. */
export function retell(compiled, made, index) {
  const { code, locals, registers } = compiled.program,
    r = Array(registers.length).fill(0),
    v = Array(locals.length).fill(0),
    at = (name) => locals.findIndex((l) => l.name === name);
  v[at("row")] = Math.floor(index / WIDE);
  v[at("stitch")] = index % WIDE;
  const lines = [],
    ran = new Set();
  for (let k = made.starts[index]; k < made.starts[index + 1]; k++) {
    const pc = made.trace[k],
      i = code[pc],
      inside = i.token.offset >= compiled.first && i.token.offset < compiled.last,
      tell = (text) => lines.push({ text: text.replace(/-(\d)/g, "−$1"), pc, at: i.token.offset - compiled.first, length: i.token.length });
    // The rest is just moving on to the next stitch.
    if (!inside) continue;
    ran.add(pc);
    if (i.op === "CONST") r[i.out] = i.value;
    else if (i.op === "LOAD") r[i.out] = v[i.slot];
    else if (i.op === "DECLARE" || i.op === "STORE") {
      v[i.slot] = r[i.a];
      tell(`${locals[i.slot].name} = ${locals[i.slot].type === "bool" ? yes(r[i.a]) : r[i.a]}`);
    } else if (i.op === "COPY") r[i.out] = r[i.a];
    else if (i.op === "NEG") (r[i.out] = -r[i.a] | 0), tell(`${r[i.a]} flipped is ${r[i.out]}`);
    else if (i.op === "NOT") r[i.out] = +!r[i.a];
    else if (SIGN[i.op]) {
      r[i.out] = calculate(i.op, r[i.a], r[i.b]);
      const ask = ["LT", "LE", "GT", "GE", "EQ", "NE"].includes(i.op);
      tell(i.op === "REM" ? `${r[i.a]} ÷ ${r[i.b]} leaves ${r[i.out]}` : ask ? `${r[i.a]} ${SIGN[i.op]} ${r[i.b]}? ${yes(r[i.out])}` : `${r[i.a]} ${SIGN[i.op]} ${r[i.b]} = ${r[i.out]}`);
    }
  }
  const value = v[at("yarn")];
  return { row: Math.floor(index / WIDE), stitch: index % WIDE, yarn: ((value % YARNS) + YARNS) % YARNS, steps: made.starts[index + 1] - made.starts[index], lines, ran };
}

const NAMES = { CONST: "Get the number", LOAD: "Look up", STORE: "Save as", DECLARE: "Save as", COPY: "Copy", NEG: "Flip the sign", NOT: "Flip yes and no", PRINT: "Pick the yarn", JZ: "If no, skip ahead", JNZ: "If yes, skip ahead", JMP: "Go to", ADD: "Add", SUB: "Subtract", MUL: "Multiply", DIV: "Divide", REM: "Divide, keep what’s left", LT: "Is it less?", LE: "Is it less or the same?", GT: "Is it more?", GE: "Is it more or the same?", EQ: "Are they the same?", NE: "Are they different?" };
/** The steps that came from the pattern itself, in plain words. */
export function steps(compiled) {
  return compiled.program.code
    .map((i, pc) => ({ pc, at: i.token.offset - compiled.first, length: i.token.length, text: NAMES[i.op] + (i.op === "CONST" ? ` ${i.value}` : ["LOAD", "STORE", "DECLARE"].includes(i.op) ? ` ${compiled.program.locals[i.slot].name}` : i.op === "JMP" ? ` step ${i.target}` : "") }))
    .filter((s) => s.at >= 0 && s.at + compiled.first < compiled.last);
}
