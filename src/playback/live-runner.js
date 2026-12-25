// Decides when to run the code again, and which code. No DOM and no Strudel.
//
// - Changes from a lens are heard at once: at most one run every 100 ms, and
//   always one with the final value. Faster is not heard, because Strudel only
//   looks for new notes every 100 ms (see prototypes/live-drag-test).
// - Two runs never overlap. Overlapping runs can make every track play twice.
// - Typing is not heard until the whole editor is run.
import { ChangeSet } from '@codemirror/state';
import { createPlayingCode } from './playing-code.js';

/**
 * @param {object} options
 * @param {() => import('@codemirror/state').Text} options.getDoc the code in the editor
 * @param {(code: string, whole: boolean) => Promise<boolean>} options.evaluate
 *   runs the code and says if that worked. `whole` is false for a live change.
 * @param {() => boolean} options.isPlaying
 * @param {number} [options.interval] ms between two runs
 */
export function createLiveRunner({ getDoc, evaluate, isPlaying, interval = 100 }) {
  const code = createPlayingCode(getDoc());
  let wantWhole = false;
  let wantLive = false;
  let busy = false;
  let heard = null; // the code of the last run that worked
  let sinceRun = ChangeSet.empty(getDoc().length); // from the code of the newest run to the editor
  let timer;
  let lastRun = -Infinity;

  async function runOnce(whole) {
    const doc = whole ? getDoc() : code.doc;
    if (!whole && heard?.eq(doc)) return;
    if (whole) code.runStarted(doc);
    sinceRun = whole ? ChangeSet.empty(doc.length) : code.edits;
    lastRun = performance.now();
    let ok = false;
    try {
      ok = await evaluate(doc.toString(), whole);
    } finally {
      if (whole) code.runEnded(ok);
    }
    if (ok) heard = doc;
    // A drag that went on while the whole editor was starting up.
    if (ok && whole && !code.doc.eq(doc)) book();
  }

  async function work() {
    if (busy) return; // the loop below picks up what is wanted
    busy = true;
    try {
      while (wantWhole || wantLive) {
        const whole = wantWhole;
        wantWhole = wantLive = false;
        if (whole || isPlaying()) await runOnce(whole);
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
    /**
     * Call for every change to the editor, in order. `kind` is 'typed' (wait
     * for the next run), 'live' (let me hear it now) or 'heard' (it plays
     * already, so only remember it).
     */
    changed(changes, kind) {
      sinceRun = sinceRun.compose(changes);
      if (kind === 'typed') code.typed(changes);
      else if (code.live(changes) && kind === 'live' && isPlaying()) book();
    },
    /** True if the editor holds changes that are not playing. */
    get hasEdits() {
      return !code.doc.eq(getDoc());
    },
    /**
     * Where a piece of the newest run's code is in the editor now, as
     * `[from, to]`, or null if it was deleted.
     */
    locate(from, to) {
      const start = sinceRun.mapPos(from, 1);
      const end = sinceRun.mapPos(to, -1);
      return start < end ? [start, end] : null;
    },
    destroy: () => clearTimeout(timer),
  };
}
