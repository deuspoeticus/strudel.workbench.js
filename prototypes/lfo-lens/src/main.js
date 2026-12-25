// SPDX-License-Identifier: AGPL-3.0-or-later
// The standalone page: a CodeMirror editor, the lens, and nothing else holding values.
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, drawSelection, Decoration, ViewPlugin } from '@codemirror/view';
import { history, historyKeymap, defaultKeymap, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { SHAPES, resolveLfo, levels, usesSkew } from '../../../src/lens/lfo-model.js';
import { readFilterLfo, valuesOf } from './code-reader.js';
import { createLfoLens, formatHz } from '../../../src/lens/lfo-lens.js';
import { createDragWriter } from './drag-writer.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = {
  Triangle: `setcpm(30)\n\nnote("c2 eb2 g2 bb2").s("sawtooth")\n  .lpf(800).lpsync(4).lpdepth(0.9).lpshape("tri").lpskew(0.3)`,
  'Pulse in Hz': `setcpm(120/4)\n\nnote("<c2 ab1>").s("supersaw")\n  .lpf(500).lprate(3).lpdepthfrequency(900).lpdc(0).lpshape("square")`,
  'Hits the limit': `note("c2*8").s("sawtooth")\n  .lpf(400).lpsync(2).lpdepth(3).lpshape("sine")`,
  'Two tracks': `$: note("c2*4").s("sawtooth").lpf(600).lpsync(2).lpshape("saw")\n\n$: note("g4 bb4").s("square").lpf(2400).lpsync(1).lpdepth(0.5).lpshape("sine")`,
  Pattern: `note("c2*4").s("sawtooth")\n  .lpf(600).lpsync("<4 8 2 1>").lpdepth(0.8)`,
};
const read = () => readFilterLfo(editor.state.doc.toString(), editor.state.selection.main.head);

// Tint the values the lens is showing
const marks = ViewPlugin.fromClass(class {
  constructor(view) { this.set(view.state); }
  update(u) { if (u.docChanged || u.selectionSet) this.set(u.state); }
  set(state) {
    const r = readFilterLfo(state.doc.toString(), state.selection.main.head);
    const spans = r ? Object.values(r.params).filter((p) => p.to > p.from).sort((a, b) => a.from - b.from) : [];
    this.decorations = Decoration.set(spans.map((p) => Decoration.mark({ class: p.editable ? 'cm-live' : 'cm-fixed' }).range(p.from, p.to)));
  }
}, { decorations: (p) => p.decorations });

const editor = new EditorView({
  parent: $('code'),
  state: EditorState.create({
    doc: EXAMPLES.Triangle,
    extensions: [
      history(), drawSelection(), keymap.of([...defaultKeymap, ...historyKeymap]), javascript(), EditorView.lineWrapping, marks,
      syntaxHighlighting(HighlightStyle.define([
        { tag: tags.string, color: 'var(--string)' }, { tag: tags.comment, color: 'var(--dim)' },
      ])),
      EditorView.contentAttributes.of({ 'aria-label': 'Strudel code' }),
      EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet) refresh(); }),
    ],
  }),
});
const writer = createDragWriter(editor, read);

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const probe = document.createElement('i');
probe.hidden = true;
document.body.append(probe);
const colour = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
const lens = createLfoLens($('wave'), {
  onEdit: writer.edit,
  colors: () => ({ ink: colour('--ink'), dim: colour('--dim'), line: colour('--line'), fill: colour('--wash'), accent: colour('--accent'), ground: colour('--bg'), font: css('--font') }),
});

function explain(reading) {
  if (!reading) return { stop: 'No filter here yet. Add .lpf(800) to a sound to see its wave.' };
  const bad = Object.values(reading.params).find((p) => p.value === undefined);
  if (bad?.reason === 'unfinished') return { stop: `.${bad.name}( ) isn't finished. The wave comes back when it is.` };
  if (bad) return { stop: `${bad.name} changes over time here (${bad.raw}). This version only draws fixed values, so it leaves your pattern alone.` };
  const lfo = resolveLfo(valuesOf(reading), reading.cps.value);
  if (!lfo.supported) return { stop: 'Strudel can\'t run an LFO with this shape number or a negative speed.' };
  const notes = [];
  if (!lfo.active) notes.push('The filter is still. Drag Depth or pick a shape to start an LFO.');
  else {
    const { top, bottom } = levels(lfo);
    if (Math.min(top, bottom) < lfo.floor) notes.push('The bottom is flat because Strudel stops the cutoff at 30 Hz.');
    if (Math.max(top, bottom) > lfo.ceiling) notes.push('The top is flat because Strudel stops the cutoff at 20 kHz.');
    if (reading.params.sync && reading.params.rate) notes.push('lpsync is in charge here, so lprate does nothing.');
    if (reading.params.depth && reading.params.depthfrequency) notes.push('lpdepthfrequency is in charge here, so lpdepth does nothing.');
    if (reading.params.skew && !usesSkew(lfo.shape)) notes.push(`lpskew does nothing to a ${lfo.shape}.`);
  }
  if (reading.envelope) notes.push('This sound also has a filter envelope, which the wave leaves out.');
  if (reading.nested) notes.push('Another function in this chain also changes the filter, so the sound may differ from this wave.');
  if (reading.cps.source === 'unknown' && lfo.active) notes.push('The tempo isn\'t a fixed number, so this assumes 0.5 cycles per second.');
  return { lfo, notes };
}

function refresh() {
  const reading = read();
  const { stop, lfo, notes = [] } = explain(reading);
  lens.update({ lfo: lfo ?? null, params: reading?.params ?? {} });
  $('wave').classList.toggle('off', !!stop);
  $('stop').hidden = !stop;
  $('stop').textContent = stop ?? '';
  $('notes').textContent = notes.join(' ');
  const moving = lfo?.active;
  const seen = moving && lfo.hz > 0 ? `${Number(lfo.hz.toFixed(2))} ${lfo.hz === 1 ? 'sweep' : 'sweeps'} a second` : '';
  const ends = moving ? [levels(lfo).bottom, levels(lfo).top].map((v) => Math.min(Math.max(v, 30), 20000)).sort((a, b) => a - b) : [];
  $('range').textContent = moving ? `${formatHz(ends[0])} to ${formatHz(ends[1])}` : lfo ? formatHz(lfo.cutoff) : 'Not drawn';
  $('speed').textContent = seen;
  const shape = reading?.params.shape;
  for (const b of $('shapes').children) {
    b.setAttribute('aria-pressed', String(!!lfo?.active && lfo.shape === b.value));
    b.disabled = !lfo || (!!shape && !shape.editable);
  }
  $('undo').disabled = !undoDepth(editor.state);
  $('redo').disabled = !redoDepth(editor.state);
}

const icon = (s) => {
  const d = { tri: 'M1 13 9 3l8 10 8-10', sine: 'M1 8C4 0 7 0 10 8s6 8 9 0 4-6 6-6', ramp: 'M1 13 12 3v10L25 3', saw: 'M1 3l11 10V3l13 10', square: 'M1 13V3h8v10h8V3h8' }[s];
  return `<svg viewBox="0 0 26 16" width="26" height="16" aria-hidden="true"><path d="${d}"/></svg>`;
};
$('shapes').innerHTML = SHAPES.map((s) => `<button value="${s}">${icon(s)}<span>${s}</span></button>`).join('');
$('shapes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) writer.set('shape', b.value); });
$('example').innerHTML = Object.keys(EXAMPLES).map((k) => `<option>${k}</option>`).join('');
$('example').addEventListener('change', (e) => {
  const doc = EXAMPLES[e.target.value];
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: doc }, selection: { anchor: doc.indexOf('.lpf') } });
});
$('undo').addEventListener('click', () => undo(editor));
$('redo').addEventListener('click', () => redo(editor));
$('log').addEventListener('change', (e) => lens.setLog(e.target.checked));
const themeWatch = new MutationObserver(() => lens.redraw());
themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => lens.redraw());
document.fonts?.ready.then(() => lens.redraw());
refresh();
globalThis.lfoLensDemo = { editor, lens, read }; // for tests and for poking at in the console
