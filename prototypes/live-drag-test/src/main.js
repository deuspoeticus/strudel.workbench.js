import { EditorView, basicSetup } from 'codemirror';
import { Annotation, Transaction, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import { isolateHistory } from '@codemirror/commands';
import {
  initStrudel, webaudioOutput, getAudioContext, getSuperdoughAudioController, initAudio,
} from '@strudel/web';
import { latestOnly, createDragTimer, RELEASE_ONLY } from './rerun-rule.js';
import { createPlayingCode } from './playing-code.js';
import { watchLfoNodes, noteStarted, updateHeldNotes } from './held-notes.js';
import { numberAt, toSlider, fromSlider } from './numbers.js';

const EXAMPLES = {
  long: {
    label: 'Long notes, filter LFO (8 s each)',
    target: 'lpsync(',
    code: `setcpm(30)
$: note("<c2 eb2>/4").s("sawtooth")
  .lpf(900).lpsync(4).lpdepth(0.7)
  .lpshape("sine").gain(0.6)`,
  },
  short: {
    label: 'Short notes, filter',
    target: 'lpf(',
    code: `setcpm(30)
$: note("c2 c3 eb2 g2 c2 bb2 c3 g2").fast(2).s("sawtooth")
  .lpf(900).decay(0.12).sustain(0).gain(0.6)
$: s("sbd*4").gain(0.8)`,
  },
  signal: {
    label: 'Signal: sine.range().slow()',
    target: 'range(200, ',
    code: `setcpm(30)
$: note("c2*16").s("sawtooth")
  .lpf(sine.range(200, 3000).slow(2)).gain(0.6)
$: s("sbd*4").gain(0.8)`,
  },
  reverb: {
    label: 'Reverb size (shared effect)',
    target: 'roomsize(',
    code: `setcpm(30)
$: note("c4 ~ eb4 ~").s("triangle").decay(0.15).sustain(0)
  .room(0.8).roomsize(4)`,
  },
  delay: {
    label: 'Delay time (shared effect)',
    target: 'delaytime(',
    code: `setcpm(30)
$: note("c4 ~ eb4 ~").s("triangle").decay(0.15).sustain(0)
  .delay(0.7).delaytime(0.3).delayfeedback(0.6)`,
  },
};

const $ = (id) => document.getElementById(id);
const picked = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const fromDrag = Annotation.define();

const stats = { runs: 0, dragRuns: 0, evalMs: [], late: 0, delay: null, heldUpdates: 0, errors: 0 };
let repl, view, playingCode, target, dragStart = 0;
let playing = false, dragging = false, waitingForNote = null, currentPattern = null;

// Strudel only reports late notes on the console, so count them there.
for (const level of ['log', 'warn']) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    if (/too late|sounds in the past/.test(String(args[0]))) { stats.late++; showStats(); }
    original(...args);
  };
}

const run = latestOnly(async ({ doc, drag }) => {
  const text = doc ? doc.toString() : playingCode.text;
  if (doc) playingCode.runStarted(doc);
  const asked = performance.now();
  await repl.evaluate(text, true);
  stats.evalMs.push(performance.now() - asked);
  stats.runs++;
  if (drag) stats.dragRuns++;
  const error = repl.state.evalError;
  if (doc) playingCode.runEnded(!error);
  if (error) {
    stats.errors++;
    say(`Not run: ${error.message}. The last working version keeps playing.`, true);
  } else {
    playing = true;
    currentPattern = repl.state.pattern;
    if ($('held').checked) stats.heldUpdates += updateHeldNotes(currentPattern, getAudioContext().currentTime);
    if (drag && waitingForNote) waitingForNote.ran = true;
    showState();
  }
  showStats();
});

const runEditor = () => run({ doc: view.state.doc });

function runForDrag() {
  if (!playing || !target) return;
  const other = picked('unfinished');
  if (other === 'all') return run({ doc: view.state.doc, drag: true });
  if (other === 'wait' && playingCode.hasEdits) return;
  if (!playingCode.locate(target.from, target.to)) return; // only in the editor, not in what plays
  run({ drag: true });
}
const timer = createDragTimer(runForDrag, () => ({
  mode: $('shared').checked && RELEASE_ONLY.has(target?.name) ? 'release' : picked('when'),
  interval: Number($('interval').value),
}));

function setValue(text) {
  if (!target || text === view.state.sliceDoc(target.from, target.to)) return;
  if (playing && !waitingForNote) waitingForNote = { since: getAudioContext().currentTime, ran: false };
  const first = !dragging;
  if (first) { dragging = true; dragStart = Date.now(); }
  view.dispatch({
    changes: { from: target.from, to: target.to, insert: text },
    annotations: [
      fromDrag.of(true),
      Transaction.time.of(dragStart), // same time for the whole drag, so undo takes it back in one step
      ...(first ? [isolateHistory.of('before')] : []),
    ],
  });
  timer.move();
}
function endDrag() {
  if (!dragging) return;
  dragging = false;
  view.dispatch({ annotations: isolateHistory.of('after') });
  timer.release();
}

const isNumber = (s) => /^\d*\.?\d+$/.test(s);
const onUpdate = EditorView.updateListener.of((update) => {
  if (update.docChanged) {
    for (const tr of update.transactions) {
      if (!tr.docChanged) continue;
      const parts = [];
      tr.changes.iterChanges((from, to, _fb, _tb, insert) => parts.push({ from, to, insert: insert.toString() }));
      const [c] = parts;
      const undoOfNumber = (tr.isUserEvent('undo') || tr.isUserEvent('redo')) && parts.length === 1
        && isNumber(tr.startState.sliceDoc(c.from, c.to)) && isNumber(c.insert);
      if (tr.annotation(fromDrag) || undoOfNumber) {
        const live = playingCode.dragged(c.from, c.to, c.insert, tr.changes);
        if (undoOfNumber && live) queueMicrotask(runForDrag); // undoing a drag should be heard too
      } else playingCode.typed(tr.changes);
      if (target) {
        target.to = tr.changes.mapPos(target.to, 1);
        target.from = tr.changes.mapPos(target.from, -1);
      }
    }
    showState();
  }
  if ((update.selectionSet || update.docChanged) && !dragging) {
    const found = numberAt(update.state, update.state.selection.main.head);
    if (found) target = found;
    else if (target && !isNumber(update.state.sliceDoc(target.from, target.to))) target = null;
  }
  showTarget();
});

function showTarget() {
  $('slider').disabled = !target;
  $('sweep').disabled = !target || !playing || sweeping;
  if (!target) { $('target').textContent = 'Click a number in the code'; $('value').textContent = ''; return; }
  const text = view.state.sliceDoc(target.from, target.to);
  $('target').textContent = target.name;
  $('value').textContent = text;
  if (!dragging) $('slider').value = toSlider(target, Number(text));
}
function say(text, bad = false) { $('state').textContent = text; $('state').className = bad ? 'bad' : ''; }
function showState() {
  $('sweep').disabled = !target || !playing || sweeping;
  if (!playing) return say('Stopped');
  if (!playingCode.hasEdits) return say('Playing. The editor and the sound match.');
  const live = target && playingCode.locate(target.from, target.to);
  if (picked('unfinished') === 'all') return say('Playing. You have edits that are not running yet; the next drag will run them.');
  if (picked('unfinished') === 'wait') return say('Playing. You have edits that are not running yet, so drags are silent until you press Run.');
  say(live
    ? 'Playing. You have edits that are not running yet. Dragging this number is still heard.'
    : 'Playing. This number is part of an edit that is not running yet. Press Run to hear it.');
}
function showStats() {
  const list = [...stats.evalMs].sort((a, b) => a - b);
  $('s-runs').textContent = stats.dragRuns;
  $('s-eval').textContent = list.length ? `${list[list.length >> 1].toFixed(1)} ms` : '–';
  $('s-delay').textContent = stats.delay == null ? '–' : `${stats.delay.toFixed(2)} s`;
  $('s-late').textContent = stats.late;
  $('s-held').textContent = stats.heldUpdates;
}

function onSchedule(hap, t, cps) {
  if (waitingForNote?.ran) {
    stats.delay = t - waitingForNote.since;
    waitingForNote = null;
    showStats();
  }
  const result = webaudioOutput(hap, t, cps);
  noteStarted(hap, t, cps, getAudioContext().currentTime);
  window.dragTest?.onNote?.(hap, t);
  return result;
}

let sweeping = false;
/** The same 6 second movement every time, so rules can be compared by ear. */
async function sweep(seconds = 6) {
  if (sweeping || !target) return;
  sweeping = true;
  showTarget();
  const home = view.state.sliceDoc(target.from, target.to);
  const x0 = toSlider(target, Number(home));
  const start = performance.now();
  await new Promise((done) => {
    const id = setInterval(() => {
      const p = (performance.now() - start) / 1000 / seconds;
      if (p >= 1) { clearInterval(id); return done(); }
      const wave = 0.5 - 0.5 * Math.cos(p * 4 * Math.PI); // out and back, twice
      const x = x0 + (x0 < 0.5 ? 1 - x0 : -x0) * wave;
      $('slider').value = x;
      setValue(fromSlider(target, x));
    }, 16);
  });
  setValue(home);
  sweeping = false;
  endDrag();
  showTarget();
}

function load(name) {
  const { code, target: marker } = EXAMPLES[name];
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } });
  view.dispatch({ selection: { anchor: code.indexOf(marker) + marker.length } });
  if (playing) runEditor();
}

function drawScope() {
  const canvas = $('scope');
  const ctx2d = canvas.getContext('2d');
  let analyser, data;
  const draw = () => {
    requestAnimationFrame(draw);
    const w = (canvas.width = canvas.clientWidth * devicePixelRatio);
    const h = (canvas.height = canvas.clientHeight * devicePixelRatio);
    if (!playing) return;
    if (!analyser) {
      analyser = getAudioContext().createAnalyser();
      analyser.fftSize = 2048;
      data = new Uint8Array(analyser.frequencyBinCount);
      getSuperdoughAudioController().output.destinationGain.connect(analyser);
    }
    analyser.getByteFrequencyData(data);
    ctx2d.fillStyle = getComputedStyle(canvas).color;
    const bars = 96;
    for (let i = 0; i < bars; i++) {
      const bin = Math.floor(2 * (data.length / 2) ** (i / bars));
      const v = (data[bin] / 255) * h;
      ctx2d.fillRect((i * w) / bars, h - v, w / bars - devicePixelRatio, v);
    }
  };
  draw();
}

async function boot() {
  watchLfoNodes();
  const { code } = EXAMPLES.long;
  playingCode = createPlayingCode(code);
  view = new EditorView({
    doc: code,
    parent: $('editor'),
    extensions: [
      Prec.highest(keymap.of([
        { key: 'Mod-Enter', run: () => (start(), true) },
        { key: 'Mod-.', run: () => (stop(), true) },
      ])),
      basicSetup, javascript(), onUpdate,
      EditorView.contentAttributes.of({ 'aria-label': 'Strudel code' }),
    ],
  });
  // Pass our own context: without it, @strudel/web 1.4.0 closes the context it just made and stays silent.
  repl = await initStrudel({ onSchedule, audioContext: new AudioContext() });
  for (const [key, { label }] of Object.entries(EXAMPLES)) $('example').add(new Option(label, key));
  $('example').onchange = (e) => load(e.target.value);
  $('run').onclick = start;
  $('stop').onclick = stop;
  $('sweep').onclick = () => sweep();
  $('slider').oninput = (e) => setValue(fromSlider(target, Number(e.target.value)));
  $('slider').onchange = endDrag;
  $('interval').oninput = () => ($('interval-text').textContent = `${$('interval').value} ms`);
  document.querySelectorAll('input[type=radio]').forEach((r) => (r.onchange = showState));
  $('run').disabled = false;
  load('long');
  drawScope();
  say('Ready. Press Run.');
}
async function start() {
  await initAudio();
  await getAudioContext().resume();
  runEditor();
}
function stop() {
  repl.stop();
  playing = false;
  waitingForNote = null;
  showState();
  showTarget();
}

boot();
window.dragTest = {
  stats, setValue, endDrag, sweep, load, start, stop, runEditor,
  get view() { return view; }, get repl() { return repl; }, get playingCode() { return playingCode; },
  get target() { return target; }, getAudioContext, getSuperdoughAudioController, onNote: null,
};
