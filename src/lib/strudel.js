// Everything that talks to Strudel lives here, in plain JavaScript with no
// Svelte, so the rest of the app never imports a Strudel package directly.

import * as codemirror from '@strudel/codemirror';
import * as core from '@strudel/core';
import * as draw from '@strudel/draw';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';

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
 * Creates the Strudel editor and player inside `root`.
 *
 * @param {object} options
 * @param {HTMLElement} options.root element that will hold the editor
 * @param {string} options.initialCode
 * @param {(state: { started: boolean, pending: boolean, isDirty: boolean }) => void} options.onState
 * @param {(message: string) => void} options.onError called with '' when the error clears
 */
export function createWorkbenchEditor({ root, initialCode, onState, onError }) {
  const mirror = new codemirror.StrudelMirror({
    id: 'workbench',
    root,
    initialCode,
    prebake,
    transpiler,
    getTime: () => getAudioContext().currentTime,
    onSchedule: webaudioOutput,
    // Used by Strudel's own visuals, such as .pianoroll(). Same range as strudel.cc.
    drawContext: draw.getDrawContext(),
    drawTime: [-2, 2],
    beforeEval: async () => {
      onError('');
      await unlockAudio();
    },
    onEvalError: (error) => onError(error.message),
    onUpdateState: ({ started, pending, isDirty }) => onState({ started, pending, isDirty }),
  });

  // Errors during playback, such as an unknown sound name, only reach the log.
  const onLog = ({ detail }) => {
    if (/\berror: /.test(detail.message)) onError(detail.message);
  };
  document.addEventListener(core.logger.key, onLog);

  return {
    /** The CodeMirror view, for the code reader and writer to come. */
    view: mirror.editor,
    /** Runs the current code. While playing, this swaps in the edited pattern. */
    play: () => mirror.evaluate(),
    stop: () => mirror.stop(),
    destroy() {
      document.removeEventListener(core.logger.key, onLog);
      mirror.stop();
      mirror.clear();
      mirror.editor.destroy();
    },
  };
}
