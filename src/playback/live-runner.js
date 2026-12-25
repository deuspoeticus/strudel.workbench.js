// Decides when to run the code again, and which code. No DOM and no Strudel.
//
// - Changes from a lens are heard at once: at most one run every 100 ms, and
//   always one with the final value. Faster is not heard, because Strudel only
//   looks for new notes every 100 ms (see prototypes/live-drag-test).
// - Two runs never overlap. Overlapping runs can make every track play twice.
// - Typing is not heard until the whole editor is run.
import { ChangeSet } from '@codemirror/state';
import { createPlayingCode } from './playing-code.js';

/** Follows the places of one run's code while the editor changes. */
function createTrail(edits) {
  return {
    changed: (changes) => (edits = edits.compose(changes)),
    /** Where a piece of that code is in the editor now, as `[from, to]`, or null if it was deleted. */
    locate(from, to) {
      const start = edits.mapPos(from, 1);
      const end = edits.mapPos(to, -1);
      return start < end ? [start, end] : null;
    },
  };
}

/**
 * @param {object} options
 * @param {() => import('@codemirror/state').Text} options.getDoc the code in the editor
 * @param {(code: string, whole: boolean, silent: boolean) => Promise<boolean>} options.evaluate
 *   runs the code and says if that worked. `whole` is false for a live change.
 *   `silent` is true for a run that must not start the player.
 * @param {() => boolean} options.isPlaying
 * @param {number} [options.interval] ms between two runs
 */
export function createLiveRunner({ getDoc, evaluate, isPlaying, interval = 100 }) {
  const code = createPlayingCode(getDoc());
  let wantWhole = false;
  let wantLive = false;
  let wantSilent = false;
  let busy = false;
  let heard = null; // the code of the last run that worked
  let newest = createTrail(ChangeSet.empty(getDoc().length)); // of the newest run, which may still be busy or fail
  let working = newest; // of the last run that worked
  let timer;
  let lastRun = -Infinity;

  async function runOnce(whole, silent) {
    const doc = whole ? getDoc() : code.doc;
    if (!whole && heard?.eq(doc)) return;
    if (whole) code.runStarted(doc);
    newest = createTrail(whole ? ChangeSet.empty(doc.length) : code.edits);
    lastRun = performance.now();
    let ok = false;
    try {
      ok = await evaluate(doc.toString(), whole, silent);
    } finally {
      if (whole) code.runEnded(ok);
    }
    if (ok) {
      heard = doc;
      working = newest;
    }
    // A drag that went on while the whole editor was starting up.
    if (ok && whole && !code.doc.eq(doc)) book();
  }

  async function work() {
    if (busy) return; // the loop below picks up what is wanted
    busy = true;
    try {
      while (wantWhole || wantLive || wantSilent) {
        const silent = wantSilent && !wantWhole;
        const whole = wantWhole || wantSilent;
        wantWhole = wantLive = wantSilent = false;
        if (whole || isPlaying()) await runOnce(whole, silent);
      }
    } finally {
      busy = false;
    }
  }

  /** Books a run, unless there is one already. It will use the newest code. */
  function book() {
    timer ??= setTimeout(
      () => {
        timer = undefined;
        wantLive = true;
        work();
      },
      Math.max(0, lastRun + interval - performance.now()),
    );
  }

  return {
    /** Runs everything in the editor. */
    runAll() {
      wantWhole = true;
      return work();
    },
    /** Runs everything without a sound, to have something to show before the first Play. */
    prepare() {
      wantSilent = true;
      return work();
    },
    /**
     * Call for every change to the editor, in order. `kind` is 'typed' (wait
     * for the next run), 'live' (let me hear it now) or 'heard' (it plays
     * already, so only remember it).
     */
    changed(changes, kind) {
      newest.changed(changes);
      if (working !== newest) working.changed(changes);
      if (kind === 'typed') code.typed(changes);
      else if (code.live(changes) && kind === 'live' && isPlaying()) book();
    },
    /** True if the editor holds changes that are not playing. */
    get hasEdits() {
      return !code.doc.eq(getDoc());
    },
    /**
     * The places of the newest run's code. It has `locate(from, to)`, which stays
     * right for as long as that run is the newest or the last one that worked.
     */
    get trail() {
      return newest;
    },
    destroy: () => clearTimeout(timer),
  };
}
