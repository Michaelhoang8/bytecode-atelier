# Bytecode Atelier

What happens between typing code and a computer running it? This is a small programming language, built from scratch, that shows you every step.

**[Knit with code](knit/)** is the fun way in. Write a few lines, and they decide the colour of every stitch in a blanket. Point at any stitch to see the sums that picked its colour.

![Knitting blankets from short programs](docs/images/knit.webp)

Download [`knit/index.html`](knit/index.html) and open it. There's nothing to install.

```text
let x: i32 = stitch - 22;
let y: i32 = row - 22;
yarn = (x * x + y * y) / 40 % 6;
```

Those three lines make ripples. The compiler reads the words, checks them, breaks them into small steps, and writes real WebAssembly, the machine code a browser runs. The page shows all three side by side, so you can pick a step and see which word it came from and which bytes it became.

If you get something wrong, it points at the spot and says what's missing in plain words.

## Step through a program

There's also a workbench where you can run any program one step at a time, and go backwards too.

![A program, its steps and what it's holding](docs/images/workbench.jpg)

```sh
python run.py --port 8895
```

Then open <http://127.0.0.1:8895/>. You only need Python 3.11 or newer.

**Run it** runs the program twice: once step by step in JavaScript, and once as machine code. Then it checks that both did exactly the same thing. You can save the compiled `.wasm` file and use it anywhere.

## How it's checked

- 500 random sums are compiled and compared with exact arithmetic, and 80 loops are compared with the known answer.
- Every one of the 15,488 stitches in the eight blankets is worked out a second time without WebAssembly, and the colours have to match.
- Dividing by zero, numbers that are too big, loops that never end and broken files all have their own tests.

```sh
node --test
python -m unittest discover -s tests
```

<details>
<summary>Good to know</summary>

- The language has whole numbers, yes or no values, `if`, `while` and `print`. It has no functions or text.
- The compiler is built to be easy to follow, not to make fast code.
- A blanket stops after 1.5 million steps. A program in the workbench stops after 10,000.
- The first version of this project, a smaller calculator language, is still there at `/legacy`.

</details>

More: [how it works](docs/ARCHITECTURE.md), [the language](docs/LANGUAGE.md), [what was tested](docs/VALIDATION.md), [sources and licences](docs/PROVENANCE.md).
