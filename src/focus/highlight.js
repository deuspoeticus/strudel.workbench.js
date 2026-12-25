// Marks in the editor: the function and value under the cursor, the controls
// that work together with it, and the lines of every pinned sound.
import { Decoration, EditorView } from '@codemirror/view';
import { readAt, readChains } from '../code/index.js';
import { readGroup } from './groups.js';
import { pins, readPins } from './pins.js';

const inFunction = Decoration.mark({ class: 'cm-focused-function' });
const onValue = Decoration.mark({ class: 'cm-focused-value' });
const inGroup = Decoration.mark({ class: 'cm-focused-group' });
const pinnedLine = Decoration.line({ class: 'cm-pinned-line' });

/** The marks for an editor state, as a CodeMirror decoration set. */
export function focusMarks(state) {
  const marks = [];
  const at = readAt(state);
  if (at?.fn) marks.push(inFunction.range(at.fn.from, at.to));
  if (at?.value) marks.push(onValue.range(at.value.from, at.value.to));
  for (const { fn, to } of readGroup(state)?.calls ?? []) marks.push(inGroup.range(fn.from, to));

  const lines = new Set();
  for (const pin of readPins(state)) {
    if (pin.gone) continue;
    // Read the sound again, because functions may have been added at its end.
    const to = readChains(state, pin.from).find((chain) => chain.from === pin.from)?.to ?? pin.to;
    const last = state.doc.lineAt(to).number;
    for (let n = state.doc.lineAt(pin.from).number; n <= last; n++) lines.add(state.doc.line(n).from);
  }
  for (const from of lines) marks.push(pinnedLine.range(from));
  return Decoration.set(marks, true);
}

const look = EditorView.baseTheme({
  '.cm-focused-function': { backgroundColor: 'var(--ui-wash, #ff6a2633)', borderRadius: '2px' },
  '.cm-focused-value': { boxShadow: 'inset 0 -2px var(--ui-accent, #ff6a26)' },
  // An outline, because its room is not taken from the text and it can go round other marks.
  '.cm-focused-group': { outline: '1px solid var(--ui-accent, #ff6a26)', outlineOffset: '1px', borderRadius: '2px' },
  '.cm-pinned-line': { boxShadow: 'inset 3px 0 var(--ui-accent, #ff6a26)' },
});

/** The editor extension. */
export const focusHighlight = [EditorView.decorations.compute(['doc', 'selection', pins], focusMarks), look];
