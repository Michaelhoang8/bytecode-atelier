const $ = (id) => document.getElementById(id),
  still = matchMedia("(prefers-reduced-motion:reduce)").matches,
  WOOL = ["#fff4e2", "#e8395f", "#f5b21a", "#1f5fc4", "#17907a", "#3a1231"],
  say = (n) => n.toLocaleString("en-US"),
  esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
let compiled,
  made,
  shown = 0,
  picked = null,
  timer = 0,
  wait = 0;

$("yarns").innerHTML = WOOL.map((c, i) => `<span><i style="background-color:${c}"></i>${i}</span>`).join("");
$("picks").innerHTML = PATTERNS.map(([name], i) => `<button data-i="${i}">${name}</button>`).join("");
for (const b of $("picks").children)
  b.onclick = () => {
    $("pattern").value = PATTERNS[b.dataset.i][1];
    make(true);
  };
$("pattern").oninput = () => {
  grow();
  clearTimeout(wait);
  wait = setTimeout(() => make(false), 260);
};
$("pattern").onkeydown = (e) => {
  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey) {
    e.preventDefault();
    $("pattern").setRangeText("  ", $("pattern").selectionStart, $("pattern").selectionEnd, "end");
    $("pattern").oninput();
  }
};
function grow() {
  const t = $("pattern");
  t.style.height = "auto";
  t.style.height = t.scrollHeight + "px";
}
/** Colour some places behind the text: [start, length] pairs. */
function mark(places, bad = false) {
  const text = $("pattern").value;
  let html = "",
    at = 0;
  for (const [start, length] of [...places].sort((a, b) => a[0] - b[0])) {
    if (start < at) continue;
    html += esc(text.slice(at, start)) + `<mark class="${bad ? "bad" : ""}">${esc(text.slice(start, start + length)) || " "}</mark>`;
    at = start + length;
  }
  $("back").innerHTML = html + esc(text.slice(at)) + "\n";
}
function wrong(error) {
  $("says").className = "bad";
  $("says").textContent = error.message;
  mark([[error.at, error.length || 1]], true);
}
function make(slowly) {
  grow();
  const text = $("pattern").value;
  for (const b of $("picks").children) b.setAttribute("aria-pressed", PATTERNS[b.dataset.i][1] === text);
  const next = compile(text);
  if (next.error) return wrong(next.error);
  const done = knit(next);
  if (done.error) return wrong(done.error);
  compiled = next;
  made = done;
  mark([]);
  picked = null;
  $("says").className = "";
  $("says").textContent = `${say(made.yarn.length)} stitches in ${say(made.steps)} steps.`;
  $("stitch").innerHTML = "<p>Point at a stitch to see how it got its colour.</p>";
  workshop();
  cancelAnimationFrame(timer);
  if (slowly && !still) {
    const began = performance.now();
    const go = (now) => {
      shown = Math.min(made.yarn.length, Math.floor(((now - began) / 3200) * made.yarn.length));
      draw();
      if (shown < made.yarn.length) timer = requestAnimationFrame(go);
    };
    timer = requestAnimationFrame(go);
  } else {
    shown = made.yarn.length;
    draw();
  }
}

/* The blanket hangs from a needle. Row 0 is at the bottom, and new rows appear at the top. */
const canvas = $("cloth"),
  pen = canvas.getContext("2d"),
  W = WIDE * 16 + 90,
  H = HIGH * 14 + 96;
let scale = 1;
function size() {
  const css = canvas.parentElement.clientWidth,
    dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = css * dpr;
  canvas.height = (css * dpr * H) / W;
  scale = (css * dpr) / W;
}
const place = (i) => {
  const rows = Math.max(1, Math.ceil(shown / WIDE)),
    row = Math.floor(i / WIDE);
  return [45 + (i % WIDE) * 16, 52 + (rows - 1 - row) * 14];
};
const shade = {};
function darker(c) {
  return (shade[c] ??= "#" + [1, 3, 5].map((k) => Math.round(parseInt(c.slice(k, k + 2), 16) * 0.8).toString(16).padStart(2, "0")).join(""));
}
function draw() {
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, W, H);
  pen.lineCap = "round";
  for (let i = 0; i < shown; i++) {
    const [x, y] = place(i),
      c = WOOL[made.yarn[i]];
    // One knit stitch is a V: two fat leaning strokes with a darker edge.
    for (const [colour, wide] of [
      [darker(c), 9.4],
      [c, 6.6],
    ]) {
      pen.strokeStyle = colour;
      pen.lineWidth = wide;
      pen.beginPath();
      pen.moveTo(x + 3.6, y + 1);
      pen.lineTo(x + 8, y + 12.5);
      pen.lineTo(x + 12.4, y + 1);
      pen.stroke();
    }
  }
  // The fringe hangs under the first row once the blanket is done.
  if (shown === made.yarn.length)
    for (let s = 0; s < WIDE; s += 2) {
      const [x, y] = place(s);
      pen.strokeStyle = WOOL[made.yarn[s]];
      pen.lineWidth = 4;
      pen.beginPath();
      pen.moveTo(x + 8, y + 15);
      pen.quadraticCurveTo(x + 5, y + 26, x + 9, y + 34);
      pen.stroke();
    }
  const tip = shown % WIDE ? shown % WIDE : WIDE;
  pen.strokeStyle = "#3a1231";
  pen.lineWidth = 13;
  pen.beginPath();
  pen.moveTo(14, 40);
  pen.lineTo(W - 18, 40);
  pen.stroke();
  pen.strokeStyle = "#f5b21a";
  pen.lineWidth = 7;
  pen.stroke();
  pen.fillStyle = "#3a1231";
  pen.beginPath();
  pen.arc(16, 40, 15, 0, 7);
  pen.fill();
  if (shown < made.yarn.length) {
    pen.strokeStyle = "#3a1231";
    pen.lineWidth = 13;
    pen.beginPath();
    pen.moveTo(45 + tip * 16, 44);
    pen.lineTo(45 + tip * 16 + 60, 4);
    pen.stroke();
    pen.strokeStyle = "#7a2563";
    pen.lineWidth = 7;
    pen.stroke();
  }
  if (picked !== null) {
    const [x, y] = place(picked);
    pen.strokeStyle = "#3a1231";
    pen.lineWidth = 4;
    pen.strokeRect(x - 4, y - 6, 24, 26);
    pen.strokeStyle = "#fff";
    pen.lineWidth = 2;
    pen.strokeRect(x - 4, y - 6, 24, 26);
  }
  canvas.setAttribute("aria-label", `A knitted blanket, ${WIDE} stitches wide and ${HIGH} rows tall`);
}
function look(i) {
  if (i === picked || shown < made.yarn.length) return;
  picked = i;
  const s = retell(compiled, made, i),
    rest = s.lines.slice(-18),
    skipped = s.lines.length - rest.length;
  mark(new Map([...s.ran].map((pc) => compiled.program.code[pc].token).map((t) => [t.offset - compiled.first, t.length])));
  $("stitch").innerHTML = `<p><b>Row ${s.row}, stitch ${s.stitch}</b> took ${s.steps} steps and got yarn ${s.yarn}.</p>${skipped ? `<p>After ${skipped} earlier ones:</p>` : ""}<ol start="${skipped + 1}">${rest.map((l) => `<li>${esc(l.text)}</li>`).join("")}</ol>`;
  draw();
}
canvas.onpointermove = canvas.onpointerdown = (e) => {
  const box = canvas.getBoundingClientRect(),
    x = ((e.clientX - box.left) * W) / box.width,
    y = ((e.clientY - box.top) * H) / box.height,
    s = Math.floor((x - 45) / 16),
    down = Math.floor((y - 50) / 14);
  if (s >= 0 && s < WIDE && down >= 0 && down < HIGH) look((HIGH - 1 - down) * WIDE + s);
};
canvas.onkeydown = (e) => {
  const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: WIDE, ArrowDown: -WIDE }[e.key];
  if (!move) return;
  e.preventDefault();
  const next = (picked ?? WIDE * 22 + 22) + move;
  if (next >= 0 && next < made.yarn.length) look(next);
};

function workshop() {
  const list = steps(compiled),
    { program, first, last } = compiled,
    words = program.tokens.filter((t) => t.offset >= first && t.offset < last),
    text = program.source;
  $("made").textContent = `The compiler found ${words.length} words and signs, turned them into ${list.length} steps, and wrote ${say(made.bytes.length)} bytes, counting the part that moves from stitch to stitch. Pick a step to see where it came from and where it went.`;
  let html = "",
    at = first;
  for (const t of words) {
    html += esc(text.slice(at, t.offset)) + `<span data-at="${t.offset - first}">${esc(t.text)}</span>`;
    at = t.offset + t.length;
  }
  $("words").innerHTML = html + esc(text.slice(at, last));
  $("steps").innerHTML = list.map((s) => `<li><button data-pc="${s.pc}" data-at="${s.at}"><span>${s.pc}</span>${esc(s.text)}</button></li>`).join("");
  const spans = new Map(made.sourceMap.map((m) => [m.byte_offset, m]));
  let out = "";
  for (let i = 0; i < made.bytes.length; i++) {
    const m = spans.get(i),
      hex = made.bytes[i].toString(16).padStart(2, "0");
    if (m) out += `<span data-pc="${m.pc}">`;
    out += hex;
    if (made.sourceMap.some((x) => x.byte_end === i + 1)) out += "</span>";
    out += " ";
  }
  $("bytes").innerHTML = out;
  for (const b of $("steps").querySelectorAll("button")) b.onclick = b.onfocus = b.onpointerenter = () => point(+b.dataset.pc, +b.dataset.at);
  if (list.length) point(list[0].pc, list[0].at, false);
}
function point(pc, at, move = true) {
  for (const old of document.querySelectorAll(".now")) old.classList.remove("now");
  $("steps").querySelector(`[data-pc="${pc}"]`).classList.add("now");
  $("words").querySelector(`[data-at="${at}"]`)?.classList.add("now");
  const bytes = $("bytes").querySelector(`[data-pc="${pc}"]`);
  bytes.classList.add("now");
  $("bytes").scrollTop = bytes.offsetTop - $("bytes").offsetTop - 120;
  if (!move) $("steps").scrollTop = 0;
}
let width = innerWidth;
addEventListener("resize", () => innerWidth !== width && ((width = innerWidth), size(), grow(), draw()));
$("pattern").value = PATTERNS[3][1];
size();
make(true);
document.fonts.ready.then(grow);
