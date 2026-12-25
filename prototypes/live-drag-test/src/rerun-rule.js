// Decides WHEN to run the code again. No DOM, no Strudel: pass in a `run` function.

/**
 * Runs `run(job)` one at a time. If a run is still busy, only the newest waiting job is kept.
 * This matters because two overlapping Strudel evaluations register their tracks together
 * and every track then plays twice.
 */
export function latestOnly(run) {
  let busy = false;
  let waiting = null;
  return async function push(job) {
    if (busy) {
      waiting = job;
      return;
    }
    busy = true;
    try {
      while (job) {
        waiting = null;
        await run(job);
        job = waiting;
      }
    } finally {
      busy = false;
    }
  };
}

/**
 * These belong to an effect shared by all notes on an orbit. Strudel swaps the reverb or jumps the
 * delay line at once, which cuts into tails that are still sounding, so change them only once.
 */
export const RELEASE_ONLY = new Set([
  'roomsize', 'rsize', 'sz', 'size', 'roomfade', 'rfade', 'roomlp', 'rlp', 'roomdim', 'rdim',
  'delaytime', 'delayt', 'dt', 'delaysync', 'delays', 'ds',
]);

/**
 * @param fire called when the code should run
 * @param getRule returns { mode: 'release' | 'limited' | 'every', interval: ms }
 */
export function createDragTimer(fire, getRule) {
  let last = -Infinity;
  let timer = null;
  const go = () => {
    clearTimeout(timer);
    timer = null;
    last = performance.now();
    fire();
  };
  return {
    move() {
      const { mode, interval } = getRule();
      if (mode === 'release') return;
      if (mode === 'every') return go();
      if (timer !== null) return; // a run is already booked and will pick up the newest value
      const wait = last + interval - performance.now();
      if (wait <= 0) go();
      else timer = setTimeout(go, wait);
    },
    release() {
      go(); // always finish on the exact final value
    },
  };
}
