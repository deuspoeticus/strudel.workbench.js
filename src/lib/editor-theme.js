// The look of the code: white for the values, which are what you change, and
// greys for the rest. Colour is left to the marks of ../focus/highlight.js.
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const WHITE = '#ffffff';
const NAME = '#c4c4c4';
const QUIET = '#8a8a8a';

/** For Strudel, which gives these to its own visuals, such as .pianoroll(). It needs plain colours. */
export const strudelColors = {
  background: '#000000',
  lineBackground: '#00000099',
  foreground: WHITE,
  muted: QUIET,
  caret: WHITE,
  selection: '#4d4d4d',
  selectionMatch: '#333333',
  lineHighlight: '#00000000',
  gutterBackground: 'transparent',
  gutterForeground: QUIET,
};

const look = EditorView.theme(
  {
    '&': { color: NAME, backgroundColor: '#000' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { lineHeight: '1.6' }, // room for the outlines of a group
    '.cm-gutters': { backgroundColor: '#000', // long lines scroll under it
      color: QUIET, border: '0' },
    '.cm-line': { paddingLeft: '10px' }, // the bar of a pin goes here
    '.cm-content': { caretColor: WHITE },
    '.cm-cursor, .cm-dropCursor': { borderLeft: `3px solid ${WHITE}`, marginLeft: '-1.5px' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionLayer .cm-selectionBackground, .cm-content ::selection': {
      background: '#4d4d4d !important',
    },
  },
  { dark: true },
);

// Every tag that Strudel's base style colours has to be named here.
const code = HighlightStyle.define([
  { tag: [t.variableName, t.propertyName, t.attributeName, t.definition(t.variableName), t.special(t.variableName)], color: NAME },
  { tag: [t.keyword, t.typeName, t.className, t.tagName, t.meta, t.invalid], color: NAME },
  { tag: [t.string, t.special(t.string), t.number, t.bool, t.atom, t.unit, t.labelName], color: WHITE },
  { tag: [t.bracket, t.punctuation, t.operator, t.comment], color: QUIET },
]);

export const editorTheme = [look, syntaxHighlighting(code)];
