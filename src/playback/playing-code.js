// Keeps two versions of the code apart: what is in the editor, and what is playing.
// `edits` is the difference between them. A drag changes the same place in both, so the
// sound follows the drag while unfinished typing elsewhere stays silent until it is run.
import { ChangeSet } from '@codemirror/state';

/** @param {import('@codemirror/state').Text} doc */
export function createPlayingCode(doc) {
  let playing = doc;
  let edits = ChangeSet.empty(doc.length);
  let nextRun = null; // follows what happens while a run of the whole editor is still busy

  /** Editor range -> range in the playing code, or null if typing has touched it. */
  const locate = (from, to) => {
    let touched = false;
    edits.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      if (fromB <= to && toB >= from) touched = true;
    });
    if (touched) return null;
    const back = edits.invertedDesc;
    return { from: back.mapPos(from, 1), to: back.mapPos(to, -1) };
  };

  return {
    get doc() {
      return playing;
    },
    /** The changes that turn the playing code into the code in the editor. */
    get edits() {
      return edits;
    },
    /** Ordinary typing: remember it, do not play it. */
    typed(changes) {
      nextRun?.typed(changes);
      edits = edits.compose(changes);
    },
    /** A change to be heard at once. Returns false if that place is not in the playing code. */
    live(changes) {
      nextRun?.live(changes);
      const parts = [];
      changes.iterChanges((from, to, _fromB, _toB, insert) => {
        const at = locate(from, to);
        parts.push(at && { ...at, insert });
      });
      if (parts.includes(null)) {
        edits = edits.compose(changes);
        return false;
      }
      const same = ChangeSet.of(parts, playing.length);
      playing = same.apply(playing);
      edits = edits.map(same);
      return true;
    },
    /** Call when a run of the whole editor begins... */
    runStarted(current) {
      nextRun = createPlayingCode(current);
    },
    /** ...and when it ends. After a failed run the old code is still the one playing. */
    runEnded(ok) {
      if (ok) ({ doc: playing, edits } = nextRun);
      nextRun = null;
    },
  };
}
