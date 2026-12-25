// Everything that talks to Strudel lives here, in plain JavaScript with no
// Svelte, so the rest of the app never imports a Strudel package directly.

import * as codemirror from '@strudel/codemirror';
import * as core from '@strudel/core';
import * as draw from '@strudel/draw';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';
import { redo, undo } from '@codemirror/commands';
import { StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isLiveChange } from '../code/index.js';
import { focusHighlight } from '../focus/highlight.js';
import { pinning, readPins } from '../focus/pins.js';
import { createLiveRunner } from '../playback/live-runner.js';

const { getAudioContext, initAudio, webaudioOutput } = webaudio;

/** Makes Strudel's functions available to pattern code and loads the synths. */
async function prebake() {
  mini.miniAllStrings();
  await core.evalScope(core, codemirror, draw, mini, tonal, webaudio);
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
 * @param {(state: import('@codemirror/state').EditorState) => void} options.onEdit
 *   called when the code, the cursor or a pin changes
 * @param {(state: { started: boolean, pending: boolean, isDirty: boolean }) => void} options.onState
 * @param {(message: string) => void} options.onError called with '' when the error clears
 */
export function createWorkbenchEditor({ root, initialCode, initialCursor, onEdit, onState, onError }) {
  let runner;
  let marks = new Map(); // for the run that is busy
  let whole = false; // is that a run of everything in the editor?
  let liveError = false; // does the message on screen come from a live change?

  /** Strudel's transpiler, with positions moved to where that code is in the editor now. */
  function placedTranspiler(code, options) {
    const result = transpiler(code, options);
    marks = new Map();
    const miniLocations = result.miniLocations?.flatMap(([start, end]) => {
      const place = runner.locate(start, end);
      if (!place) return [];
      if (place[0] !== start || place[1] !== end) marks.set(`${start}:${end}`, { start: place[0], end: place[1] });
      return [place];
    });
    const widgets = result.widgets?.flatMap((widget) => {
      const place = runner.locate(widget.from, widget.to);
      return place ? [{ ...widget, from: place[0], to: place[1] }] : [];
    });
    return { ...result, miniLocations, widgets };
  }

  const reportState = () => {
    const { started, pending } = mirror.repl.state;
    // Live changes run many times a second, so they don't count as loading.
    onState({ started, pending: pending && whole, isDirty: runner.hasEdits });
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
      await unlockAudio();
    },
    afterEval: () => (mirror.marks = marks),
    onEvalError: (error) => {
      liveError = !whole;
      onError(error.message);
    },
    onUpdateState: () => runner && reportState(),
  });
  const view = mirror.editor;

  runner = createLiveRunner({
    getDoc: () => view.state.doc,
    isPlaying: () => mirror.repl.state.started,
    // Strudel returns nothing after an error, and refuses empty code. A live
    // change never starts the player, so it can't undo a Stop.
    evaluate: async (code, everything) => {
      whole = everything;
      return (await mirror.repl.evaluate(code || '\n', whole)) !== undefined;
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

  return {
    /** The CodeMirror view, for the lenses. */
    view,
    /** Puts the cursor at `position`, and the keyboard in the editor. */
    goTo(position) {
      view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
      view.focus();
    },
    undo: () => undo(view),
    redo: () => redo(view),
    /** Runs the current code. While playing, this swaps in the edited pattern. */
    play: () => mirror.evaluate(),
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
