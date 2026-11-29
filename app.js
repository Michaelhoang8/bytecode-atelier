import { compileTyped, LIMITS } from './language.js';
import { TypedMachine } from './machine.js';
import { emitWasm } from './wasm.js';
import { EXAMPLES } from './examples.js';

const $ = (id) => document.getElementById(id);
const editor = $('source');
let program = null,
  machine = null,
  binary = null,
  proof = null,
  worker = null;
let revision = 0,
  importRevision = 0,
  selected = 0,
  visibleInstructions = 120,
  activeArtifact = 'ir';
const node = (tag, className = '', text) => {
  const item = document.createElement(tag);
  item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
};
const button = (text, action, className = '') => {
  const item = node('button', className, text);
  item.type = 'button';
  item.onclick = action;
  return item;
};

function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function controls() {
  const available = Boolean(program),
    running = Boolean(worker);
  for (const id of ['run', 'step', 'reset', 'download-wasm', 'download-map', 'folds-open'])
    $(id).disabled = !available || running;
  $('back').disabled = !machine?.history.length || running;
  $('step').disabled = !machine || machine.halted || running;
  $('cancel').disabled = !running;
  $('download-report').disabled = !proof || running;
}
function clearProof() {
  proof = null;
  $('proof-dot').className = 'proof-dot';
  $('proof-text').textContent = 'Run both backends to compare actual execution.';
}
function invalidate(message = 'Source changed. Compile to update executable artifacts.') {
  revision++;
  importRevision++;
  worker?.terminate();
  worker = null;
  program = null;
  machine = null;
  binary = null;
  selected = 0;
  visibleInstructions = 120;
  clearProof();
  $('diagnostic').hidden = true;
  $('source-state').textContent = 'Edited / not compiled';
  $('ir-count').textContent = 'No current IR';
  $('fold-count').textContent = 'No compilation';
  $('binary-size').textContent = 'No current module';
  $('ir-list').replaceChildren(
    node('p', 'empty-artifact', 'Compile the current source to inspect its instructions.'),
  );
  $('graph').replaceChildren();
  $('hex-view').textContent = '';
  $('more-ir').hidden = true;
  renderState();
  status(message);
  controls();
}
function lineNumbers(activeLine) {
  $('line-numbers').replaceChildren(
    ...editor.value
      .split('\n')
      .map((_, index) => node('div', activeLine === index + 1 ? 'active' : '', index + 1)),
  );
  $('line-numbers').scrollTop = editor.scrollTop;
}
function cursor() {
  const before = editor.value.slice(0, editor.selectionStart),
    lines = before.split('\n');
  $('cursor-position').textContent = `Ln ${lines.length}, Col ${lines.at(-1).length + 1}`;
}
editor.addEventListener('input', () => {
  invalidate();
  lineNumbers();
  cursor();
});
editor.addEventListener('scroll', () => {
  $('line-numbers').scrollTop = editor.scrollTop;
});
for (const event of ['click', 'keyup', 'select']) editor.addEventListener(event, cursor);
editor.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault();
    editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
    editor.dispatchEvent(new Event('input'));
  }
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    if (compile()) runBoth();
  }
});
$('optimize').onchange = () =>
  invalidate('Optimization setting changed. Compile to rebuild both backends.');
$('fuel').onchange = () => {
  importRevision++;
  revision++;
  worker?.terminate();
  worker = null;
  clearProof();
  if (program) machine = new TypedMachine(program, { fuel: Number($('fuel').value) });
  renderState();
  controls();
  status('Execution budget changed. Debugger reset.');
};

function showDiagnostic(error) {
  const panel = $('diagnostic');
  panel.hidden = false;
  panel.replaceChildren(
    node('strong', '', error.kind === 'fuel' ? 'Execution limit' : 'Diagnostic'),
    node('p', '', error.message),
  );
  if (Number.isInteger(error.offset))
    panel.append(
      button(`Select line ${error.line}, column ${error.column}`, () => selectSource(error)),
    );
  status(error.message, true);
}
function selectSource(token) {
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(token.offset, token.offset + Math.max(1, token.length || 1));
  editor.scrollTop = Math.max(0, (token.line - 1) * 25 - editor.clientHeight / 2 + 24);
  lineNumbers(token.line);
  cursor();
}
function compile() {
  importRevision++;
  revision++;
  worker?.terminate();
  worker = null;
  clearProof();
  try {
    program = compileTyped(editor.value, { optimize: $('optimize').checked });
    binary = emitWasm(program);
    machine = new TypedMachine(program, { fuel: Number($('fuel').value) });
    selected = 0;
    visibleInstructions = 120;
    $('diagnostic').hidden = true;
    $('source-state').textContent = 'Compiled / typed-v2';
    $('ir-count').textContent = `${program.code.length} instructions`;
    $('fold-count').textContent =
      `${program.changes.length} folds / ${program.originalCode.length - program.code.length} instructions removed`;
    $('binary-size').textContent = `${binary.bytes.length.toLocaleString()} bytes / valid Wasm`;
    renderIR();
    renderGraph();
    renderHex();
    renderState();
    controls();
    lineNumbers();
    status(
      `Compiled ${program.locals.length} locals and ${program.registers.length} registers. WebAssembly.validate passed.`,
    );
    return true;
  } catch (error) {
    invalidate('Compilation failed.');
    showDiagnostic(error);
    return false;
  }
}
function instructionText(i) {
  if (i.op === 'CONST') return `r${i.out} = ${i.value}`;
  if (i.op === 'LOAD') return `r${i.out} = ${program.locals[i.slot].name}#${i.slot}`;
  if (['STORE', 'DECLARE'].includes(i.op))
    return `${program.locals[i.slot].name}#${i.slot} = r${i.a}`;
  if (i.op === 'PRINT') return `r${i.a} : ${i.type}`;
  if (i.op === 'JMP') return `${String(i.target).padStart(3, '0')}`;
  if (['JZ', 'JNZ'].includes(i.op)) return `r${i.a}, ${String(i.target).padStart(3, '0')}`;
  return `r${i.out} = r${i.a}${i.b === undefined ? '' : ', r' + i.b}`;
}
function renderIR() {
  const list = $('ir-list');
  list.replaceChildren();
  if (!program.code.length) {
    list.append(node('p', 'empty-artifact', 'Empty program. Both backends halt without effects.'));
    return;
  }
  program.code.slice(0, visibleInstructions).forEach((i, index) => {
    const row = button('', () => selectInstruction(index, true), 'ir-row');
    row.dataset.pc = index;
    const instruction = node('span', 'ir-code');
    instruction.append(
      node('span', 'ir-op', i.op + ' '),
      document.createTextNode(instructionText(i)),
    );
    row.append(
      node('span', 'ir-address', String(index).padStart(3, '0')),
      instruction,
      node('span', 'ir-source', i.token.line),
    );
    row.setAttribute('aria-label', `Instruction ${index}, ${i.op}, source line ${i.token.line}`);
    list.append(row);
  });
  $('more-ir').hidden = visibleInstructions >= program.code.length;
  updateIRSelection();
}
function updateIRSelection() {
  for (const row of document.querySelectorAll('.ir-row')) {
    row.classList.toggle('current', Number(row.dataset.pc) === machine?.pc && !machine?.error);
    row.classList.toggle('selected', Number(row.dataset.pc) === selected);
  }
}
function selectInstruction(index, focus = false) {
  selected = index;
  if (index >= visibleInstructions) {
    visibleInstructions = Math.min(program.code.length, Math.ceil((index + 1) / 120) * 120);
    renderIR();
  }
  updateIRSelection();
  renderHex();
  const instruction = program.code[index];
  if (instruction) {
    lineNumbers(instruction.token.line);
    if (focus) selectSource(instruction.token);
  }
  const row = document.querySelector(`.ir-row[data-pc="${index}"]`);
  const viewport = $('ir-artifact');
  if (row && !viewport.hidden) {
    const bounds = viewport.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) viewport.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) viewport.scrollTop += item.bottom - bounds.bottom;
  }
}
$('more-ir').onclick = () => {
  visibleInstructions += 120;
  renderIR();
};

function renderState() {
  const snapshot = machine?.snapshot();
  $('machine-state').textContent = worker
    ? 'Running'
    : snapshot?.error
      ? 'Stopped'
      : snapshot?.halted
        ? 'Halted'
        : snapshot
          ? 'Ready'
          : 'Idle';
  $('pc').textContent = snapshot ? String(snapshot.pc).padStart(3, '0') : '—';
  $('steps').textContent =
    `${(snapshot?.steps || 0).toLocaleString()} / ${Number($('fuel').value).toLocaleString()} steps`;
  $('variable-count').textContent = program?.locals.length || 0;
  const variables = $('variables');
  variables.replaceChildren();
  for (const local of program?.locals || []) {
    const row = node('div', 'variable-row' + (snapshot.initialized[local.slot] ? '' : ' pending'));
    const label = node('span', 'name', local.name);
    label.append(node('small', '', `#${local.slot} ${local.type}`));
    const value = snapshot.initialized[local.slot]
      ? local.type === 'bool'
        ? String(Boolean(snapshot.values[local.slot]))
        : String(snapshot.values[local.slot])
      : 'unset';
    row.append(label, node('strong', '', value));
    variables.append(row);
  }
  if (!program?.locals.length) variables.append(node('p', 'small', 'No declared variables.'));
  $('register-count').textContent = program?.registers.length || 0;
  const registers = $('registers');
  registers.replaceChildren();
  const previous = machine?.history.at(-1),
    changed =
      snapshot?.registers
        .map((value, index) => ({ index, value }))
        .filter((item) => previous && item.value !== previous.registers[item.index])
        .slice(0, 8) || [];
  for (const item of changed) {
    const row = node('div', 'register-row');
    row.append(node('span', '', 'r' + item.index), node('strong', '', item.value));
    registers.append(row);
  }
  if (!changed.length) registers.append(node('p', 'small', 'No changed values.'));
  $('output-count').textContent = snapshot?.output.length || 0;
  $('output').replaceChildren(
    ...(snapshot?.output.slice(-200) || []).map((item) => node('li', '', String(item.value))),
  );
  $('output-empty').hidden = Boolean(snapshot?.output.length);
  if (snapshot?.output.length > 200) {
    $('output-empty').textContent =
      `Showing the last 200 of ${snapshot.output.length} values. Report retains all output.`;
    $('output-empty').hidden = false;
  } else $('output-empty').textContent = 'No values printed.';
  updateIRSelection();
  if (snapshot?.error) showDiagnostic(snapshot.error);
  else $('diagnostic').hidden = true;
}

function step() {
  importRevision++;
  if (!machine || worker) return;
  machine.step();
  selectInstruction(Math.min(machine.pc, program.code.length - 1));
  renderState();
  controls();
  if (!machine.error)
    status(
      machine.halted
        ? 'Interpreter halted. Run both backends to verify this program.'
        : `Next instruction ${machine.pc}. Back restores the previous state.`,
    );
}
$('compile').onclick = compile;
$('step').onclick = step;
$('back').onclick = () => {
  importRevision++;
  machine?.back();
  if (machine) selectInstruction(machine.pc);
  renderState();
  controls();
  status('Restored previous interpreter state, including fuel and output.');
};
$('reset').onclick = () => {
  importRevision++;
  machine?.reset();
  if (machine) selectInstruction(0);
  renderState();
  controls();
  status('Interpreter reset. Compiled artifacts are unchanged.');
};
function runBoth() {
  importRevision++;
  if (!program || worker) return;
  const ticket = ++revision;
  clearProof();
  $('diagnostic').hidden = true;
  worker = new Worker('execution-worker.js', { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (ticket !== revision) return;
    worker.terminate();
    worker = null;
    if (data.type === 'error') {
      showDiagnostic(data.error);
      controls();
      return;
    }
    proof = data.evidence;
    for (const key of ['pc', 'registers', 'values', 'initialized', 'output', 'steps', 'error'])
      machine[key] = data.vm[key];
    machine.history = data.history || [];
    $('proof-dot').className = 'proof-dot ' + (proof.equal ? 'passed' : 'failed');
    $('proof-text').textContent = proof.equal
      ? `${proof.vm.steps.toLocaleString()} executed instructions. Outputs, variables, fuel and ${proof.vm.error ? 'the source-mapped fault' : 'completion'} agree. ${proof.binary_bytes.toLocaleString()} bytes executed as native Wasm.`
      : 'Backend mismatch. Save the execution report to inspect the differing results.';
    selectInstruction(Math.min(machine.pc, program.code.length - 1));
    renderState();
    controls();
    if (!machine.error)
      status(
        proof.equal
          ? 'Both backends completed with identical observable results.'
          : 'Backend mismatch detected.',
        !proof.equal,
      );
  };
  worker.onerror = (event) => {
    if (ticket !== revision) return;
    worker?.terminate();
    worker = null;
    showDiagnostic({ message: 'Execution worker failed: ' + event.message });
    controls();
  };
  worker.postMessage({
    source: program.source,
    optimize: program.optimized,
    fuel: Number($('fuel').value),
  });
  renderState();
  controls();
  status('Executing the interpreter and actual WebAssembly module…');
}
$('run').onclick = runBoth;
$('cancel').onclick = () => {
  revision++;
  importRevision++;
  worker?.terminate();
  worker = null;
  clearProof();
  machine?.reset();
  renderState();
  controls();
  status('Execution cancelled. No partial backend comparison is retained.');
};

function renderHex() {
  if (!binary) return;
  const map = binary.sourceMap[selected];
  const start = map ? Math.max(0, Math.floor((map.byte_offset - 32) / 16) * 16) : 0;
  const end = Math.min(binary.bytes.length, start + 320);
  const lines = [];
  if (map)
    lines.push(`IR ${map.pc} ${map.operation}`, `bytes ${map.byte_offset}–${map.byte_end - 1}`, '');
  for (let offset = start; offset < end; offset += 16)
    lines.push(
      `${offset.toString(16).padStart(6, '0')}  ${[...binary.bytes.slice(offset, offset + 16)].map((value) => value.toString(16).padStart(2, '0')).join(' ')}`,
    );
  lines.push('', `Showing ${end - start} / ${binary.bytes.length} module bytes.`);
  $('hex-view').textContent = lines.join('\n');
}
function renderGraph() {
  const target = $('graph');
  target.replaceChildren();
  if (!program.code.length) {
    target.append(node('p', 'empty-artifact', 'Empty control-flow graph.'));
    return;
  }
  const leaders = new Set([0]);
  program.code.forEach((i, pc) => {
    if (['JMP', 'JZ', 'JNZ'].includes(i.op)) {
      if (i.target < program.code.length) leaders.add(i.target);
      if (pc + 1 < program.code.length) leaders.add(pc + 1);
    }
  });
  const starts = [...leaders].sort((a, b) => a - b);
  const blocks = starts
    .slice(0, 60)
    .map((start, index) => ({ start, end: (starts[index + 1] || program.code.length) - 1 }));
  const namespace = 'http://www.w3.org/2000/svg';
  const svgNode = (tag, attrs = {}, text) => {
    const item = document.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const svg = svgNode('svg', {
    viewBox: `0 0 360 ${blocks.length * 104 + 30}`,
    role: 'img',
    'aria-label': `Control-flow graph with ${starts.length} basic blocks`,
  });
  blocks.forEach((block, index) => {
    const last = program.code[block.end];
    const destinations =
      last.op === 'JMP'
        ? [last.target]
        : ['JZ', 'JNZ'].includes(last.op)
          ? [last.target, block.end + 1]
          : [block.end + 1];
    for (const destination of destinations) {
      const next = blocks.findIndex((candidate) => candidate.start === destination);
      if (next < 0) continue;
      const y1 = 76 + index * 104,
        y2 = 18 + next * 104;
      const backwards = next <= index,
        side = backwards ? 18 : 340;
      const path =
        next === index + 1
          ? `M180 ${y1}V${y2}`
          : `M${backwards ? 60 : 300} ${y1 - 25}H${side}V${y2 + 25}H${backwards ? 60 : 300}`;
      svg.append(
        svgNode('path', {
          d: path,
          fill: 'none',
          stroke: backwards ? '#294cf2' : '#a5b2b8',
          'stroke-width': 1.5,
        }),
      );
    }
  });
  blocks.forEach((block, index) => {
    const group = svgNode('g', {
      class: 'graph-node',
      role: 'button',
      tabindex: 0,
      'aria-label': `Basic block instructions ${block.start} through ${block.end}`,
    });
    group.append(
      svgNode('rect', {
        x: 60,
        y: 18 + index * 104,
        width: 240,
        height: 58,
        rx: 2,
        fill: '#f7f9fe',
        stroke: '#c0cbe6',
      }),
      svgNode(
        'text',
        { x: 76, y: 42 + index * 104, fill: '#294cf2' },
        `B${index} / ${block.start}–${block.end}`,
      ),
      svgNode(
        'text',
        { x: 76, y: 61 + index * 104, fill: '#68757c' },
        `${block.end - block.start + 1} instructions / ${program.code[block.end].op}`,
      ),
    );
    group.onclick = () => selectInstruction(block.start, true);
    group.onkeydown = (event) => {
      if (['Enter', ' '].includes(event.key)) {
        event.preventDefault();
        selectInstruction(block.start, true);
      }
    };
    svg.append(group);
  });
  target.append(svg);
  if (starts.length > 60)
    target.append(
      node(
        'p',
        'small',
        `Showing the first 60 of ${starts.length} blocks. Full IR is available in the source-map export.`,
      ),
    );
}
for (const tab of document.querySelectorAll('[data-artifact]'))
  tab.onclick = () => {
    activeArtifact = tab.dataset.artifact;
    for (const item of document.querySelectorAll('[data-artifact]'))
      item.setAttribute('aria-pressed', String(item === tab));
    for (const name of ['ir', 'graph', 'wasm'])
      $(name + '-artifact').hidden = activeArtifact !== name;
  };

function download(name, bytes, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = node('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const jsonDownload = (name, value) =>
  download(name, JSON.stringify(value, null, 2) + '\n', 'application/json');
$('save-source').onclick = () => download('program.atelier', editor.value, 'text/plain');
$('download-wasm').onclick = () => {
  if (binary) download('program.wasm', binary.bytes, 'application/wasm');
};
$('download-map').onclick = () => {
  if (binary)
    jsonDownload('program-map.json', {
      source: program.source,
      optimized: program.optimized,
      locals: program.locals,
      registers: program.registers,
      code: program.code,
      map: binary.sourceMap,
    });
};
$('download-report').onclick = () => {
  if (proof) jsonDownload('execution-report.json', proof);
};
$('import-source').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++importRevision;
  try {
    if (file.size > 128000) throw Error('Source files are limited to 128 KB.');
    const raw = await file.arrayBuffer();
    if (raw.byteLength > 128000) throw Error('Source file exceeds the byte limit.');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    if (value.length > LIMITS.source) throw Error('Source exceeds 32,000 characters.');
    if (ticket !== importRevision) return;
    editor.value = value;
    $('file-name').textContent = file.name;
    invalidate('Source opened. Compile when ready; imports never execute automatically.');
    lineNumbers();
  } catch (error) {
    if (ticket === importRevision) status('Import failed: ' + error.message, true);
  }
};
for (const name of ['examples', 'language'])
  $(name + '-open').onclick = () => $(name + '-dialog').showModal();
for (const item of document.querySelectorAll('[data-close]'))
  item.onclick = () => $(item.dataset.close).close();
$('folds-open').onclick = () => {
  const list = $('fold-list');
  list.replaceChildren();
  for (const change of program?.changes || []) {
    const row = node('div', 'fold-row');
    row.append(
      node('span', '', `Line ${change.token.line}: ${change.operation} = ${change.value}`),
      button('Select', () => {
        $('folds-dialog').close();
        selectSource(change.token);
      }),
    );
    list.append(row);
  }
  if (!program?.changes.length)
    list.append(node('p', 'small', 'No literal operations were folded in this compilation.'));
  $('folds-dialog').showModal();
};
for (const example of EXAMPLES) {
  const row = button(
    '',
    () => {
      editor.value = example.source;
      $('file-name').textContent = example.file;
      invalidate('Example opened. Compile to inspect it.');
      lineNumbers();
      $('examples-dialog').close();
    },
    'example-row',
  );
  row.append(node('span', '', example.name), node('small', '', example.file));
  $('example-list').append(row);
}
editor.value = EXAMPLES[0].source;
lineNumbers();
compile();
