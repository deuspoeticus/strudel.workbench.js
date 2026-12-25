// SPDX-License-Identifier: AGPL-3.0-or-later
// The link between the code and the filter LFO lens: which values the lens
// shows, what to say about them, and how an edit in the lens changes the code.
// Knows CodeMirror through ../code only, and no Svelte.
import { addCall, findCalls, readChains, setValue, setWord, startAdd, startDrag } from '../code/index.js';
import { SHAPES, levels, resolveLfo, usesSkew } from './lfo-model.js';

const CONTROLS = {
  lpf: 'cutoff', cutoff: 'cutoff', ctf: 'cutoff', lp: 'cutoff',
  lprate: 'rate', lpsync: 'sync', lpdepth: 'depth',
  lpdepthfrequency: 'depthfrequency', lpdepthfreq: 'depthfrequency',
  lpshape: 'shape', lpdc: 'dc', lpskew: 'skew',
};
const WRITE_AS = {
  cutoff: 'lpf', rate: 'lprate', sync: 'lpsync', depth: 'lpdepth',
  depthfrequency: 'lpdepthfrequency', shape: 'lpshape', dc: 'lpdc', skew: 'lpskew',
};
const ENVELOPE = new Set([
  'lpenv', 'lpe', 'lpattack', 'lpa', 'lpdecay', 'lpd', 'lpsustain', 'lps', 'lprelease', 'lpr', 'lpadsr',
]);
const DECIMALS = 4; // enough for 1/16, the slowest speed the lens snaps to

const keyOf = (name) => (Object.hasOwn(CONTROLS, name) ? CONTROLS[name] : undefined);

/**
 * Reads the filter of the sound the cursor is in, or null if it has none.
 *
 * `params` holds one entry for each control in the code: `{ name, value,
 * editable, reason, text, source }`. `value` is undefined when the control
 * isn't one fixed value, and `reason` then says why: 'unfinished' or 'pattern'.
 * `sound` is where that sound is in the code. Reading at `sound.from` gives the
 * same sound again.
 */
export function readFilterLfo(state, pos = state.selection.main.head) {
  let chains = readChains(state, pos);
  if (!chains.length) chains = readChains(state, nextToCursor(state, pos));
  const index = chains.findIndex(({ calls }) => calls.some(({ fn }) => keyOf(fn.name) === 'cutoff'));
  if (index < 0) return null;

  const { from, to } = chains[index];
  const reading = { sound: { from, to }, params: {}, from: 0, last: null, envelope: false, elsewhere: false, tempo: readTempo(state) };
  for (const call of chains[index].calls) {
    const key = keyOf(call.fn.name);
    if (key) {
      reading.params[key] = readParam(key, call); // the last one wins, as in Strudel
      reading.last = call; // where a missing control is added
      if (key === 'cutoff') reading.from = call.fn.from;
    } else if (ENVELOPE.has(call.fn.name)) reading.envelope = true;
    if (call.mentions.some(keyOf)) reading.elsewhere = true;
  }
  // `stack(...).lpf(300)` overrides the filters inside the brackets.
  reading.elsewhere ||= chains.slice(index + 1).some(({ calls }) => calls.some(({ fn }) => keyOf(fn.name)));
  return reading;
}

/** On `$:`, or on the blank just after a chain: the position of that sound. */
function nextToCursor(state, pos) {
  const line = state.doc.lineAt(pos);
  const label = /^\s*[\w$]+\s*:\s*(?=\S)/.exec(line.text)?.[0].length ?? 0;
  if (pos < line.from + label) return line.from + label;
  const blank = /(?:\n[ \t]*|[ \t]+)$/.exec(state.sliceDoc(0, pos))?.[0].length ?? 0;
  return pos - blank;
}

function readParam(key, call) {
  const param = { name: call.fn.name, value: undefined, editable: false, reason: undefined, text: '', source: null };
  if (!call.finished || !call.args.length) return { ...param, reason: 'unfinished' };
  const [source] = call.args;
  Object.assign(param, { source, text: source.text });
  if (call.args.length > 1) return { ...param, reason: 'pattern' };
  if (source.number !== undefined) return { ...param, value: source.number, editable: source.editable };
  if (key === 'shape' && source.word) return { ...param, value: source.word, editable: true };
  if (key === 'cutoff') {
    // lpf("600:5") is cutoff 600 with resonance 5
    const [, cutoff] = /^["'`]\s*(\d+(?:\.\d+)?)(?::\d+(?:\.\d+)?)+\s*["'`]$/.exec(source.text) ?? [];
    if (cutoff) return { ...param, value: Number(cutoff) };
  }
  return { ...param, reason: 'pattern' };
}

/** Cycles per second, as set in the code. `known` is false if it isn't a fixed number. */
function readTempo(state) {
  const call = findCalls(state, ['setcpm', 'setCpm', 'setcps', 'setCps']).at(-1);
  if (!call) return { cps: 0.5, known: true };
  const number = call.args[0]?.number;
  if (!(number > 0)) return { cps: 0.5, known: false };
  return { cps: /m$/.test(call.fn.name) ? number / 60 : number, known: true };
}

/**
 * What the lens should show for a reading: `{ lfo, notes }`, or `{ stop }`
 * with the reason why there is no wave.
 */
export function describeFilterLfo(reading) {
  if (!reading) return { stop: 'Put the cursor on a sound with a filter, such as .lpf(600), to see its wave.' };
  const { params, tempo } = reading;
  const missing = Object.values(params).filter((param) => param.value === undefined);
  const unfinished = missing.find((param) => param.reason === 'unfinished');
  if (unfinished) return { stop: `.${unfinished.name}( ) isn’t finished. The wave comes back when it is.` };
  if (missing.length) {
    const [{ name, text }] = missing;
    return { stop: `${name} isn’t one fixed value here: ${text}. This lens only draws fixed values, so it leaves your code alone.` };
  }
  const lfo = resolveLfo(Object.fromEntries(Object.entries(params).map(([key, param]) => [key, param.value])), tempo.cps);
  if (!lfo.supported) return { stop: 'Strudel can’t run an LFO with this shape number or a negative speed.' };

  const notes = [];
  if (!lfo.active) notes.push('The filter is still. Drag Depth or pick a shape to start an LFO.');
  else {
    const { top, bottom } = levels(lfo);
    if (Math.min(top, bottom) < lfo.floor) notes.push('The bottom is flat because Strudel stops the cutoff at 30 Hz.');
    if (Math.max(top, bottom) > lfo.ceiling) notes.push('The top is flat because Strudel stops the cutoff at 20 kHz.');
    if (params.sync && params.rate) notes.push('lpsync is in charge here, so lprate does nothing.');
    if (params.depth && params.depthfrequency) notes.push('lpdepthfrequency is in charge here, so lpdepth does nothing.');
    if (params.skew && !usesSkew(lfo.shape)) notes.push(`lpskew does nothing to a ${lfo.shape}.`);
    if (!tempo.known) notes.push('The tempo isn’t a fixed number, so this assumes 0.5 cycles per second.');
  }
  if (reading.envelope) notes.push('This sound also has a filter envelope, which the wave leaves out.');
  if (reading.elsewhere) notes.push('Other code also changes this filter, so the sound may differ from this wave.');
  return { lfo, notes };
}

/**
 * Turns edits from the lens into changes to the code.
 * `edit` takes what createLfoLens passes to `onEdit`. A whole drag is one undo step.
 * `read` finds the filter to change. Without it, that is the one at the cursor.
 */
export function createLfoEditor(view, read = readFilterLfo) {
  let drag = null;
  return {
    edit({ key, value, phase }) {
      if (phase === 'start') {
        drag?.end();
        const reading = read(view.state);
        const source = reading?.params[key]?.source;
        const options = { decimals: DECIMALS };
        drag = reading && (source ? startDrag(view, source, options) : startAdd(view, reading.last, WRITE_AS[key], options));
      }
      if (phase === 'cancel') drag?.cancel();
      else drag?.move(value);
      if (phase === 'end') drag?.end();
      if (phase === 'end' || phase === 'cancel') drag = null;
    },
    /** One click, one undo step. */
    setShape(shape) {
      const reading = read(view.state);
      if (!reading) return;
      const { shape: param } = reading.params;
      if (!param) addCall(view, reading.last, WRITE_AS.shape, `"${shape}"`);
      else if (typeof param.value === 'number') setValue(view, param.source, SHAPES.indexOf(shape)); // keep lpshape(1) a number
      else setWord(view, param.source, shape);
    },
  };
}
