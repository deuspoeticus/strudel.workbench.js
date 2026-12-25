import { history } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';

/** `|` in the code marks the cursor. */
export function stateFrom(marked, extensions = []) {
  const pos = marked.indexOf('|');
  if (pos < 0) throw new Error('mark the cursor with |');
  return EditorState.create({
    doc: marked.slice(0, pos) + marked.slice(pos + 1),
    selection: { anchor: pos },
    extensions: [javascript(), history(), ...extensions],
  });
}
