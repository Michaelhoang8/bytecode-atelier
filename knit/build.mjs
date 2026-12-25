// Pack the page, the compiler and the fonts into one file that opens anywhere. node knit/build.mjs
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (name) => new URL(name, import.meta.url);
const read = (name) => readFileSync(here(name), "utf8");
const font = (name) => readFileSync(here("page/" + name)).toString("base64");

/** Each file keeps its own names by living in its own function. */
export function page() {
  const files = ["../core.js", "../language.js", "../machine.js", "../wasm.js", "knit.js"];
  const name = (path) => "in_" + path.replace(/^.*\//, "").replace(/\W/g, "_");
  let code = "";
  for (const file of files) {
    const given = [];
    const body = read(file)
      .replace(/^import \{([^}]*)\} from ['"](.*)['"];$/gm, (_, names, from) => `const {${names}} = ${name(from)};`)
      .replace(/^export ((?:async )?function\*? |const |class )(\w+)/gm, (_, kind, what) => (given.push(what), kind + what));
    const more = [...read(file).matchAll(/^export const (\w+)[^;]*?;/gms)].flatMap(([all]) => [...all.matchAll(/^  ([A-Z]\w+) =/gm)].map((m) => m[1]));
    code += `const ${name(file)} = (() => {\n${body}\nreturn { ${[...new Set([...given, ...more])].join(", ")} };\n})();\n`;
  }
  code += `const { HIGH, PATTERNS, WIDE, compile, knit, retell, steps } = ${name("knit.js")};\n` + read("page/page.js");
  return read("page/source.html")
    .replace("@@SHOW@@", () => font("Gluten.woff2"))
    .replace("@@TEXT@@", () => font("Karla.woff2"))
    .replace("@@CODE@@", () => code);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) writeFileSync(here("index.html"), page());
