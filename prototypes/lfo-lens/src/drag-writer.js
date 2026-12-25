// SPDX-License-Identifier: AGPL-3.0-or-later
// Puts lens edits into a CodeMirror editor so that a whole drag is one undo step.
import { Transaction } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { editFor } from './code-reader.js';

export function createDragWriter(view, read) {
  let before = null; // the text and cursor when the drag began
  const quiet = Transaction.addToHistory.of(false);
  const apply = (key, value, annotations) => {
    const reading = read();
    const change = reading && editFor(reading, key, value);
    if (change) view.dispatch({ changes: change, annotations });
  };
  return {
    edit({ key, value, phase }) {
      if (phase === 'start') before = { reading: read(), doc: view.state.doc, selection: view.state.selection };
      if (!before) return;
      if (phase === 'start' || phase === 'move') return apply(key, value, quiet);
      // Go back quietly, then make the final change once, with history on
      const { reading, doc, selection } = before;
      const now = view.state.doc.toString(), was = doc.toString();
      let a = 0, z = 0;
      while (a < now.length && a < was.length && now[a] === was[a]) a++;
      while (z < now.length - a && z < was.length - a && now[now.length - 1 - z] === was[was.length - 1 - z]) z++;
      before = null;
      view.dispatch({ changes: { from: a, to: now.length - z, insert: was.slice(a, was.length - z) }, selection, annotations: quiet });
      const change = phase === 'end' && editFor(reading, key, value);
      if (change && was.slice(change.from, change.to) !== change.insert) view.dispatch({ changes: change, annotations: isolateHistory.of('full') });
    },
    /** One click, one undo step. */
    set(key, value) { apply(key, value, isolateHistory.of('full')); },
  };
}
