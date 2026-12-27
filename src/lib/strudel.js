// Everything that talks to Strudel lives here, in plain JavaScript with no
// Svelte, so the rest of the app never imports a Strudel package directly.

import * as codemirror from '@strudel/codemirror';
import * as core from '@strudel/core';
import * as draw from '@strudel/draw';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { registerTranspilerPlugin, transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';
import { redo, undo } from '@codemirror/commands';
import { StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isLiveChange } from '../code/index.js';
import { focusHighlight } from '../focus/highlight.js';
import { pinning, readPins } from '../focus/pins.js';
import { createLiveRunner } from '../playback/live-runner.js';
import { createScore } from '../radial/score.js';
import { editorTheme, strudelColors } from './editor-theme.js';

const { getAudioContext, initAudio, webaudioOutput } = webaudio;

// Strudel finds a theme by its name, in these two lists.
const LOOK = 'workbench';
codemirror.themes[LOOK] = editorTheme;
codemirror.settings[LOOK] = strudelColors;

// Strudel's notes don't say which track they are from. So before the code runs,
// `$: note("c")` becomes `$: _inTrack(note("c"), 3, 12)`, with its place in the code.
const IN_TRACK = '_inTrack';
const inTrack = (pattern, from, to) =>
  core.isPattern(pattern) ? pattern.withContext((context) => ({ ...context, track: [from, to] })) : pattern;

registerTranspilerPlugin({
  walk: () => ({
    enter(node) {
      if (node.type !== 'LabeledStatement' || node.body.type !== 'ExpressionStatement') return;
      const { expression } = node.body;
      const { start, end } = expression;
      const number = (value) => ({ type: 'Literal', value, raw: String(value), start, end });
      node.body.expression = {
        type: 'CallExpression',
        callee: { type: 'Identifier', name: IN_TRACK, start, end },
        arguments: [expression, number(start), number(end)],
        optional: false,
        start,
        end,
      };
    },
  }),
});

/** One of Strudel's notes, as src/radial/score.js wants it. */
function describeHap({ whole, endClipped, value, context }) {
  const { note, freq, n, s } = Object(value);
  let pitch = null;
  if (typeof note === 'number') pitch = note;
  else if (core.isNote(note)) pitch = core.noteToMidi(note);
  else if (freq > 0) pitch = core.freqToMidi(freq);
  const name = note ?? (freq > 0 ? `${Math.round(freq)} Hz` : undefined);
  const sound = [s, n].filter((part) => part !== undefined).join(':');
  return {
    track: context.track ?? null,
    locations: (context.locations ?? []).map(({ start, end }) => [start, end]),
    begin: Number(whole.begin),
    end: Number(endClipped),
    pitch,
    sound: sound || String(typeof value === 'object' ? '' : value),
    label: [typeof note === 'number' ? `note ${note}` : name, sound].filter(Boolean).join(', '),
  };
}

/** Makes Strudel's functions available to pattern code and loads the synths. */
async function prebake() {
  mini.miniAllStrings();
  await core.evalScope(core, codemirror, draw, mini, tonal, webaudio, { [IN_TRACK]: inTrack });
  webaudio.registerSynthSounds();
}

let audioReady;

/** Browsers only allow sound after a click or key press, so call this on play. */
async function unlockAudio() {
  audioReady ??= initAudio();
  await audioReady;
  await getAudioContext().resume();
}

/**
 * Strudel's editor assumes that the code in it is the code that plays. While a
 * lens is dragged that isn't always so, and these two methods allow for it.
 */
class WorkbenchMirror extends codemirror.StrudelMirror {
  /** Set after construction. Strudel's own key bindings call `evaluate`. */
  runAll = null;
  /** Position in the playing code -> position the mark was given in the editor. */
  marks = new Map();

  async evaluate() {
    this.flash();
    await this.runAll();
  }

  highlight(haps, time) {
    if (!this.marks.size) return super.highlight(haps, time);
    const moved = haps.map((hap) => ({
      whole: hap.whole,
      value: hap.value,
      context: {
        locations: hap.context?.locations?.map((place) => this.marks.get(`${place.start}:${place.end}`) ?? place),
      },
    }));
    super.highlight(moved, time);
  }
}

/** Strudel's inline sliders write their number without any label, and are heard by themselves. */
function isSliderChange(tr) {
  if (tr.annotation(Transaction.userEvent)) return false;
  let numbers = true;
  tr.changes.iterChanges((from, to, _fromB, _toB, insert) => {
    numbers &&= isNumber(tr.startState.sliceDoc(from, to)) && isNumber(insert.toString());
  });
  return numbers;
}
const isNumber = (text) => text.trim() !== '' && Number.isFinite(Number(text));

/**
 * Creates the Strudel editor and player inside `root`.
 *
 * @param {object} options
 * @param {HTMLElement} options.root element that will hold the editor
 * @param {string} options.initialCode
 * @param {number} options.initialCursor
 * @param {() => boolean} options.takesKeyboard
 *   asked when the cursor is sent to a place: should the keyboard go to the editor too?
 * @param {(state: import('@codemirror/state').EditorState) => void} options.onEdit
 *   called when the code, the cursor or a pin changes
 * @param {(state: { started: boolean, pending: boolean, isDirty: boolean }) => void} options.onState
 * @param {(score: ReturnType<typeof createScore>) => void} options.onScore
 *   called with the notes of the code after each run that worked, also before the first Play
 * @param {(message: string) => void} options.onError called with '' when the error clears
 */
export function createWorkbenchEditor({ root, initialCode, initialCursor, takesKeyboard, onEdit, onState, onScore, onError }) {
  let runner;
  let marks = new Map(); // for the run that is busy
  let whole = false; // is that a run of everything in the editor?
  let silent = false; // is it only to have something to show?
  let liveError = false; // does the message on screen come from a live change?

  /** Strudel's transpiler, with positions moved to where that code is in the editor now. */
  function placedTranspiler(code, options) {
    const result = transpiler(code, options);
    marks = new Map();
    const miniLocations = result.miniLocations?.flatMap(([start, end]) => {
      const place = runner.trail.locate(start, end);
      if (!place) return [];
      if (place[0] !== start || place[1] !== end) marks.set(`${start}:${end}`, { start: place[0], end: place[1] });
      return [place];
    });
    const widgets = result.widgets?.flatMap((widget) => {
      const place = runner.trail.locate(widget.from, widget.to);
      return place ? [{ ...widget, from: place[0], to: place[1] }] : [];
    });
    return { ...result, miniLocations, widgets };
  }

  const reportState = () => {
    const { started, pending } = mirror.repl.state;
    // Live changes run many times a second, so they don't count as loading.
    onState({ started, pending: pending && whole && !silent, isDirty: runner.hasEdits });
  };

  const mirror = new WorkbenchMirror({
    id: 'workbench',
    root,
    initialCode,
    prebake,
    transpiler: placedTranspiler,
    getTime: () => getAudioContext().currentTime,
    onSchedule: webaudioOutput,
    // Used by Strudel's own visuals, such as .pianoroll(). Same range as strudel.cc.
    drawContext: draw.getDrawContext(),
    drawTime: [-2, 2],
    beforeEval: async () => {
      if (whole || liveError) onError('');
      liveError = false;
      if (!silent) await unlockAudio();
    },
    afterEval: ({ pattern }) => {
      mirror.marks = marks;
      const query = (cycle) =>
        pattern
          .queryArc(cycle, cycle + 1, { _cps: mirror.repl.scheduler.cps, cyclist: 'cyclist' })
          .filter(({ whole }) => whole) // the rest are signals, which have no notes
          .map(describeHap);
      onScore(createScore({ query, locate: runner.trail.locate }));
    },
    onEvalError: (error) => {
      liveError = !whole;
      onError(error.message);
    },
    onUpdateState: () => runner && reportState(),
  });
  const view = mirror.editor;
  mirror.reconfigureExtension('theme', LOOK);
  mirror.setFontFamily('var(--font)');

  runner = createLiveRunner({
    getDoc: () => view.state.doc,
    isPlaying: () => mirror.repl.state.started,
    // Strudel returns nothing after an error, and refuses empty code. A live
    // change never starts the player, so it can't undo a Stop.
    evaluate: async (code, everything, unheard) => {
      whole = everything;
      silent = unheard;
      return (await mirror.repl.evaluate(code || '\n', whole && !silent)) !== undefined;
    },
  });
  mirror.runAll = async () => {
    await runner.runAll();
    reportState();
  };

  const watch = EditorView.updateListener.of((update) => {
    for (const tr of update.transactions) {
      if (!tr.docChanged) continue;
      runner.changed(tr.changes, isLiveChange(tr) ? 'live' : isSliderChange(tr) ? 'heard' : 'typed');
    }
    if (update.docChanged) reportState();
    const pinsChanged = readPins(update.startState) !== readPins(update.state);
    if (update.docChanged || update.selectionSet || pinsChanged) onEdit(update.state);
  });
  view.dispatch({ effects: StateEffect.appendConfig.of([pinning, focusHighlight, watch]), selection: { anchor: initialCursor } });

  // Errors during playback, such as an unknown sound name, only reach the log.
  const onLog = ({ detail }) => {
    if (/\berror: /.test(detail.message)) onError(detail.message);
  };
  document.addEventListener(core.logger.key, onLog);

  runner.prepare();

  return {
    /** The CodeMirror view, for the lenses. */
    view,
    /** Puts the cursor at `position`, and the keyboard in the editor unless that would open an on-screen one. */
    goTo(position) {
      view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
      if (takesKeyboard()) view.focus();
    },
    /** Where the player is, in cycles. 0 while it is stopped. */
    now: () => Math.max(0, mirror.repl.scheduler.now()),
    undo: () => undo(view),
    redo: () => redo(view),
    /** Runs the current code. While playing, this swaps in the edited pattern. */
    play() {
      // Safari only allows this right in the tap, not after the synths have loaded.
      getAudioContext().resume();
      return mirror.evaluate();
    },
    setLook({ fontSize, wrap }) {
      mirror.setFontSize(fontSize);
      mirror.setLineWrappingEnabled(wrap);
    },
    stop: () => mirror.stop(),
    destroy() {
      document.removeEventListener(core.logger.key, onLog);
      runner.destroy();
      mirror.stop();
      mirror.clear();
      view.destroy();
    },
  };
}
