import { ensureSyntaxTree, language } from '@codemirror/language';

// Plain decimal numbers only: 400, -.5, 1_000, 1e3. Not 0xff, 4n or 0400.
const DECIMAL = /^[+-]?\s*(?:(?:0|[1-9](?:_?\d)*)(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d+)?$/;
const COMMENTS = new Set(['LineComment', 'BlockComment']);

/**
 * Finds what the cursor is on.
 *
 * Returns null when the cursor is in neither a track nor a function call.
 * Otherwise returns `{ track, fn, args, value }`:
 *
 * - `track`: `{ name, from, to }` for `$: ...` or `drums: ...`, or null
 * - `fn`: `{ name, from, to }`, the position of the function's name, or null
 * - `args`: every value passed to that function
 * - `value`: the one of `args` that the cursor touches, or null
 *
 * Each value is `{ index, kind, text, from, to, editable }`. `kind` is
 * 'number', 'pattern' ("..." or `...`), 'string' ('...') or 'code' (the rest).
 * Only numbers are editable, and only they carry `number`.
 */
export function readAt(state, pos = state.selection.main.head) {
  const tree = fullTree(state);
  if (!tree) return null;

  let call = findCall(state, tree, pos);
  if (!call && /^\s?$/.test(state.sliceDoc(pos, pos + 1))) {
    // `lpf(400, |`: the cursor sits in the blank space after an unclosed call.
    const back = pos - /\s*$/.exec(state.sliceDoc(0, pos))[0].length;
    const before = back < pos ? findCall(state, tree, back) : null;
    if (before && !before.closed && back >= before.argsFrom) call = before;
  }

  const track = findTrack(state, tree, pos) ?? (call && findTrack(state, tree, call.fn.from));
  if (!call) return track ? { track, fn: null, args: [], value: null } : null;

  const args = readArgs(state, call.argList);
  const value = args.find((arg) => arg.from <= pos && pos <= arg.to) ?? null;
  return { track, fn: call.fn, args, value };
}

function fullTree(state) {
  const lang = state.facet(language);
  if (!lang) return null;
  // The editor parses long documents in the background. A half-parsed tree
  // would give wrong answers, so finish the job if it ran out of time.
  return ensureSyntaxTree(state, state.doc.length, 50) ?? lang.parser.parse(state.doc.toString());
}

/** Both sides of the cursor count, so `400|)` is on 400. */
function* ancestors(tree, pos) {
  for (const side of [-1, 1]) {
    for (let node = tree.resolveInner(pos, side); node; node = node.parent) yield node;
  }
}

/** The innermost call whose name or brackets contain `pos`. */
function findCall(state, tree, pos) {
  let best = null;
  for (const node of ancestors(tree, pos)) {
    if (node.name !== 'CallExpression') continue;
    const call = describeCall(state, node);
    // In `s("bd").lpf(400)` the lpf call also spans `s("bd")`. Measuring from
    // the function's name keeps chained calls apart.
    if (!call || pos < call.fn.from || pos > call.argsTo) continue;
    if (!best || call.fn.from > best.fn.from) best = call;
  }
  return best;
}

function describeCall(state, node) {
  const argList = node.getChild('ArgList');
  const callee = node.firstChild;
  const name = callee?.name === 'MemberExpression' ? callee.getChild('PropertyName') : callee;
  if (!argList || !['VariableName', 'PropertyName'].includes(name?.name)) return null;
  const closed = argList.getChild(')') !== null;
  // An unclosed list can run on to the start of the next track. Drop the blanks.
  const argsTo = closed ? argList.to : argList.from + state.sliceDoc(argList.from, argList.to).trimEnd().length;
  return {
    fn: { name: state.sliceDoc(name.from, name.to), from: name.from, to: name.to },
    argList,
    argsFrom: argList.from + 1,
    argsTo,
    closed,
  };
}

function findTrack(state, tree, pos) {
  for (const node of ancestors(tree, pos)) {
    if (node.name !== 'LabeledStatement') continue;
    const label = node.getChild('Label');
    if (label) return { name: state.sliceDoc(label.from, label.to), from: node.from, to: node.to };
  }
  return null;
}

function readArgs(state, argList) {
  const args = [];
  let index = 0;
  let nodes = [];
  const flush = () => {
    if (nodes.length) args.push(describeValue(state, nodes, index));
    nodes = [];
  };
  for (let node = argList.firstChild; node; node = node.nextSibling) {
    if (node.name === ',') {
      flush();
      index++;
    } else if (node.name !== '(' && node.name !== ')' && !COMMENTS.has(node.name) && node.from < node.to) {
      // Empty nodes are the parser marking something missing, such as `)`.
      nodes.push(node);
    }
  }
  flush();
  return args;
}

function describeValue(state, nodes, index) {
  const from = nodes[0].from;
  const to = nodes[nodes.length - 1].to;
  const text = state.sliceDoc(from, to);
  const kind = nodes.length === 1 ? kindOf(nodes[0], text) : 'code';
  const value = { index, kind, text, from, to, editable: kind === 'number' };
  if (value.editable) value.number = Number(text.replace(/[\s_]/g, ''));
  return value;
}

function kindOf(node, text) {
  if (node.name === 'Number' || node.name === 'UnaryExpression') return DECIMAL.test(text) ? 'number' : 'code';
  if (node.name === 'TemplateString') return 'pattern';
  // Strudel reads "..." as mini-notation and leaves '...' as a plain string.
  if (node.name === 'String') return text[0] === '"' ? 'pattern' : 'string';
  return 'code';
}
