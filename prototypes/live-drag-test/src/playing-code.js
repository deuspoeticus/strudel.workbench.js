// Keeps two versions of the text apart: what is in the editor, and what is playing.
// `edits` is the difference between them. A drag changes the same number in both, so the
// sound follows the drag while unfinished typing elsewhere stays silent until it is run.
import { ChangeSet, Text } from '@codemirror/state';

export function createPlayingCode(source) {
  let playing = typeof source === 'string' ? Text.of(source.split('\n')) : source;
  let edits = ChangeSet.empty(playing.length);
  let nextRun = null; // follows what happens while a whole-editor run is still busy

  /** Editor range -> range in the playing text, or null if typing has touched it. */
  const locate = (from, to) => {
    let touched = false;
    edits.iterChangedRanges((_fa, _ta, fromB, toB) => {
      if (fromB <= to && toB >= from) touched = true;
    });
    if (touched) return null;
    const back = edits.invertedDesc;
    return { from: back.mapPos(from, 1), to: back.mapPos(to, -1) };
  };

  return {
    get text() {
      return playing.toString();
    },
    get hasEdits() {
      return !edits.empty;
    },
    get parts() {
      return { playing, edits };
    },
    locate,
    /** Ordinary typing: remember it, do not play it. */
    typed(changes) {
      nextRun?.typed(changes);
      edits = edits.compose(changes);
    },
    /** A number changed by a drag. Returns false if that number is not in the playing text. */
    dragged(from, to, insert, changes) {
      nextRun?.dragged(from, to, insert, changes);
      const at = locate(from, to);
      if (!at) {
        edits = edits.compose(changes);
        return false;
      }
      const same = ChangeSet.of({ from: at.from, to: at.to, insert }, playing.length);
      playing = same.apply(playing);
      edits = edits.map(same);
      return true;
    },
    /** Call when a run of the whole editor text begins... */
    runStarted(doc) {
      nextRun = createPlayingCode(doc);
    },
    /** ...and when it ends. After a failed run the old text is still the one playing. */
    runEnded(ok) {
      if (ok) ({ playing, edits } = nextRun.parts);
      nextRun = null;
    },
  };
}
