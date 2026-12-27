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

const FOCUS = 'var(--ui-focus, #ffd800)';
const look = EditorView.baseTheme({
  '.cm-focused-function': { backgroundColor: `color-mix(in srgb, ${FOCUS} 28%, transparent)` },
  '.cm-focused-value': { boxShadow: `inset 0 -3px ${FOCUS}` },
  // An outline, because its room is not taken from the text and it can go round other marks.
  '.cm-focused-group': { outline: `1.5px solid ${FOCUS}`, outlineOffset: '1px' },
  '.cm-pinned-line': { boxShadow: 'inset 4.5px 0 var(--ui-pin, #00e0ff)' },
});

/** The editor extension. */
export const focusHighlight = [EditorView.decorations.compute(['doc', 'selection', pins], focusMarks), look];
