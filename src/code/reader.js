import { ensureSyntaxTree, language } from '@codemirror/language';

// Plain decimal numbers only: 400, -.5, 1_000, 1e3. Not 0xff, 4n or 0400.
const DECIMAL = /^[+-]?\s*(?:(?:0|[1-9](?:_?\d)*)(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d+)?$/;
// What may stand alone inside quotes as one number, as mini-notation reads it.
const QUOTED_NUMBER = /^-?(?:(?:0|[1-9]\d*)(?:\.\d+)?|\.\d+)$/;
const QUOTED_WORD = /^[A-Za-z]\w*$/;
const COMMENTS = new Set(['LineComment', 'BlockComment']);

/**
 * Finds what the cursor is on.
 *
 * Returns null when the cursor is in neither a track nor a function call.
 * Otherwise returns `{ track, fn, args, value, to }`:
 *
 * - `track`: `{ name, from, to }` for `$: ...` or `drums: ...`, or null
 * - `fn`: `{ name, from, to }`, the position of the function's name, or null
 * - `args`: every value passed to that function
 * - `value`: the one of `args` that the cursor touches, or null
 * - `to`: where the function's call ends, or null
 *
 * Each value is `{ index, kind, text, from, to, editable }`. `kind` is
 * 'number', 'pattern' ("..." or `...`), 'string' ('...') or 'code' (the rest).
 * Only numbers are editable. A single number in quotes, such as "600", is a
 * number too, and its position leaves out the quotes.
 *
 * Two fields appear only where they apply: `number` on every value that is
 * fixed, so also on sums such as `120 / 4`, and `word` on a pattern or string
 * that holds one plain word, such as "sine".
 */
export function readAt(state, pos = state.selection.main.head) {
  const tree = fullTree(state);
  if (!tree) return null;

  const call = callsAround(state, tree, pos)[0]?.call;
  const track = findTrack(state, tree, pos) ?? (call && findTrack(state, tree, call.fn.from));
  if (!call) return track ? { track, fn: null, args: [], value: null, to: null } : null;

  const args = readArgs(state, call.argList);
  const value = args.find((arg) => arg.from <= pos && pos <= arg.to)?.value ?? null;
  return { track, fn: call.fn, args: args.map((arg) => arg.value), value, to: call.argsTo };
}

/**
 * Lists the method chains around the cursor, innermost first. In
 * `stack(s("bd"), note("c2").lpf(400)).gain(1)` with the cursor on 400, that is
 * the `note` chain and then the `stack` chain.
 *
 * Each chain is `{ from, to, calls }`, with the calls from first to last. Each
 * call is `{ fn, args, from, to, finished, mentions }`:
 *
 * - `fn` and `args`: as in `readAt`
 * - `to`: where the call ends, so where another one can be added
 * - `finished`: false while a bracket or a value is still missing
 * - `mentions`: names used inside its brackets, or before it without brackets
 *   of their own, such as `lpf` in `.lpf.mul(2)`
 */
export function readChains(state, pos = state.selection.main.head) {
  const tree = fullTree(state);
  if (!tree) return [];
  const found = new Map();
  for (const node of ancestors(tree, pos)) {
    if (node.name === 'CallExpression' && !isInnerLink(node)) found.set(`${node.from}:${node.to}`, node);
  }
  return [...found.values()]
    .sort((a, b) => a.to - a.from - (b.to - b.from))
    .map((node) => ({ from: node.from, to: node.to, calls: chainCalls(state, node) }));
}

/**
 * Finds the calls that shape the same sound as the one at the cursor.
 *
 * It starts from the innermost call around the cursor that `accept` returns
 * true for, so in `lpf(sine.range(1|00, 900))` that can be `lpf`. The answer is
 * `{ at, calls }`: that call, and all accepted calls that work on its sound,
 * itself included, from first to last. Null if there is nothing to start from.
 *
 * Calls work on the same sound when they are in one chain, however far apart.
 * A call after brackets works on the sounds inside them, so in
 * `stack(a.lpf(1), b.lpf(2)).lpq(3)` the `lpq` goes with both, but the two `lpf`
 * don't go together. Inside a callback, `x => x.lpq(3)` goes with the calls
 * before it, because `x` is the sound so far.
 *
 * `accept` gets `{ fn, args, before }`. `before` holds the names of the calls
 * earlier in the chain, nearest first. The answer holds the same objects, with
 * `to` for where each call ends.
 */
export function readSameSound(state, accept, pos = state.selection.main.head) {
  const tree = fullTree(state);
  if (!tree) return null;
  const describe = (node, call = describeCall(state, node)) =>
    call && { fn: call.fn, args: readArgs(state, call.argList).map((arg) => arg.value), before: namesBefore(state, node), to: call.argsTo };

  let at = null;
  let start = null;
  for (const { node, call } of callsAround(state, tree, pos)) {
    const found = describe(node, call);
    if (!accept(found)) continue;
    [at, start] = [found, node];
    break;
  }
  if (!at) return null;

  const path = pathOf(state, start);
  const outermost = path.at(-1).chain;
  const calls = [];
  tree.iterate({
    from: outermost.from,
    to: outermost.to,
    enter({ node }) {
      if (node.name !== 'CallExpression') return;
      const call = describe(node);
      if (!call) return;
      if (call.fn.from === at.fn.from) calls.push(at);
      else if (accept(call) && onSameSound(state, path, pathOf(state, node))) calls.push(call);
    },
  });
  return { at, calls: calls.sort((a, b) => a.fn.from - b.fn.from) };
}

/** Every call to one of these functions, anywhere in the code, from top to bottom. */
export function findCalls(state, names) {
  const calls = [];
  fullTree(state)?.iterate({
    enter({ node }) {
      const call = node.name === 'CallExpression' && describeCall(state, node);
      if (call && names.includes(call.fn.name)) calls.push(publicCall(state, node, call));
    },
  });
  return calls;
}

/**
 * Every track, from top to bottom, as `{ name, title, from, to }`. `title` is
 * for people: tracks that are all called `$` get their place in the list instead.
 */
export function readTracks(state) {
  const tracks = [];
  for (let node = fullTree(state)?.topNode.firstChild; node; node = node.nextSibling) {
    const label = node.name === 'LabeledStatement' && node.getChild('Label');
    if (!label) continue;
    const name = state.sliceDoc(label.from, label.to);
    const title = /^[_$]+$/.test(name) ? `Track ${tracks.length + 1}` : name;
    tracks.push({ name, title, from: node.from, to: node.to });
  }
  return tracks;
}

/**
 * The string at a position, as `{ from, to, inside }` with its quotes, or null.
 * `inside` holds the names of the functions around it, innermost first.
 */
export function stringAt(state, pos) {
  const tree = fullTree(state);
  if (!tree) return null;
  for (const node of ancestors(tree, pos)) {
    if (node.name !== 'String' && node.name !== 'TemplateString') continue;
    const inside = callsTouching(state, tree, pos).map(({ call }) => call.fn.name);
    return { from: node.from, to: node.to, inside };
  }
  return null;
}

/** True for `s("bd")` in `s("bd").lpf(400)`: a longer chain goes on from here. */
function isInnerLink(node) {
  const up = node.parent;
  return up?.name === 'MemberExpression' && up.firstChild.from === node.from && up.firstChild.to === node.to;
}

function chainCalls(state, outer) {
  const calls = [];
  for (let node = outer; node; node = node.firstChild) {
    if (node.name === 'CallExpression') {
      const call = describeCall(state, node);
      if (call) calls.unshift(publicCall(state, node, call));
    } else if (node.name !== 'MemberExpression') break;
  }
  return calls;
}

function publicCall(state, node, { fn, argList, argsTo, closed }) {
  const mentions = [];
  let broken = false;
  argList.cursor().iterate((inner) => {
    if (inner.type.isError) broken = true;
    if (inner.name === 'VariableName' || inner.name === 'PropertyName') mentions.push(state.sliceDoc(inner.from, inner.to));
  });
  const callee = node.firstChild;
  for (let link = callee.name === 'MemberExpression' ? callee.firstChild : null; link?.name === 'MemberExpression'; link = link.firstChild) {
    const name = link.getChild('PropertyName');
    if (name) mentions.push(state.sliceDoc(name.from, name.to));
  }
  const args = readArgs(state, argList).map((arg) => arg.value);
  return { fn, args, from: node.from, to: argsTo, finished: closed && !broken, mentions };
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

/** The calls whose name or brackets contain `pos`, innermost first, as `{ node, call }`. */
function callsAround(state, tree, pos) {
  const calls = callsTouching(state, tree, pos);
  if (calls.length || !/^\s?$/.test(state.sliceDoc(pos, pos + 1))) return calls;
  // `lpf(400, |`: the cursor sits in the blank space after an unclosed call.
  const back = pos - /\s*$/.exec(state.sliceDoc(0, pos))[0].length;
  const before = back < pos ? callsTouching(state, tree, back) : [];
  return before.length && !before[0].call.closed && back >= before[0].call.argsFrom ? before : [];
}

function callsTouching(state, tree, pos) {
  const found = new Map();
  for (const node of ancestors(tree, pos)) {
    if (node.name !== 'CallExpression') continue;
    const call = describeCall(state, node);
    // In `s("bd").lpf(400)` the lpf call also spans `s("bd")`. Measuring from
    // the function's name keeps chained calls apart.
    if (!call || pos < call.fn.from || pos > call.argsTo) continue;
    found.set(call.fn.from, { node, call });
  }
  return [...found.values()].sort((a, b) => b.call.fn.from - a.call.fn.from);
}

function namesBefore(state, node) {
  const names = [];
  for (let link = node.firstChild; link; link = link.firstChild) {
    if (link.name === 'CallExpression') names.push(describeCall(state, link)?.fn.name ?? '');
    else if (link.name !== 'MemberExpression') break;
  }
  return names;
}

/**
 * The way from a call out to the code around it. One step for each chain, as
 * `{ chain, link, binds }`: the whole chain, the call in it that we are in, and
 * the names of callback parameters between this chain and the next one out.
 */
function pathOf(state, node) {
  const path = [];
  let link = node;
  while (link) {
    let chain = link;
    while (['CallExpression', 'MemberExpression'].includes(chain.parent?.name) && chain.parent.firstChild.from === chain.from && chain.parent.firstChild.to === chain.to) {
      chain = chain.parent;
    }
    const step = { chain, link, binds: new Set() };
    path.push(step);
    link = null;
    for (let up = chain.parent; up && !link; up = up.parent) {
      if (up.name === 'CallExpression') link = up;
      for (const param of up.getChild('ParamList')?.getChildren('VariableDefinition') ?? []) {
        step.binds.add(state.sliceDoc(param.from, param.to));
      }
    }
  }
  return path;
}

function onSameSound(state, pathA, pathB) {
  for (const [a, stepA] of pathA.entries()) {
    const b = pathB.findIndex(({ chain }) => chain.from === stepA.chain.from && chain.to === stepA.chain.to);
    if (b < 0) continue;
    // Both are in this chain. The later one has to get the sound of the earlier one.
    const order = stepA.link.to - pathB[b].link.to;
    if (order === 0) return false; // side by side in the same brackets
    return order > 0 ? getsSound(state, pathA, a) : getsSound(state, pathB, b);
  }
  return false;
}

/** Does the call at the start of `path` work on the sound that step `end` is given? */
function getsSound(state, path, end) {
  let at = 0;
  while (at < end) {
    // Up to here in its own chain, is the sound made from a callback's parameter?
    const { from, to } = path[at].link.firstChild;
    const used = new Set();
    path[at].chain.cursor().iterate((node) => {
      if (node.from >= to) return false;
      if (node.name === 'VariableName' && node.from >= from) used.add(state.sliceDoc(node.from, node.to));
    });
    while (at < end && ![...path[at].binds].some((name) => used.has(name))) at++;
    if (at === end) return false;
    at++;
  }
  return true;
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

/** Each value with its own full position, which for "600" includes the quotes. */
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
  const only = nodes.length === 1 ? nodes[0] : null;
  const kind = only ? kindOf(only, text) : 'code';
  const value = { index, kind, text, from, to, editable: kind === 'number' };
  if (kind === 'number') value.number = Number(text.replace(/[\s_]/g, ''));
  if (kind === 'code' && only) {
    const number = constant(state, only);
    if (Number.isFinite(number)) value.number = number;
  }
  if (kind === 'pattern' || kind === 'string') {
    const inside = text.slice(1, -1).trim();
    const closed = text.length > 1 && text.at(-1) === text[0];
    if (closed && QUOTED_WORD.test(inside)) value.word = inside;
    if (closed && kind === 'pattern' && QUOTED_NUMBER.test(inside)) {
      const start = from + text.indexOf(inside);
      Object.assign(value, {
        kind: 'number', text: inside, from: start, to: start + inside.length, editable: true, number: Number(inside),
      });
    }
  }
  return { from, to, value };
}

function kindOf(node, text) {
  if (node.name === 'Number' || node.name === 'UnaryExpression') return DECIMAL.test(text) ? 'number' : 'code';
  if (node.name === 'TemplateString') return 'pattern';
  // Strudel reads "..." as mini-notation and leaves '...' as a plain string.
  if (node.name === 'String') return text[0] === '"' ? 'pattern' : 'string';
  return 'code';
}

/** Works out sums of plain numbers, such as `120 / 4`. NaN for anything else. */
function constant(state, node) {
  const text = state.sliceDoc(node.from, node.to);
  if (node.name === 'Number') return DECIMAL.test(text) ? Number(text.replaceAll('_', '')) : NaN;
  const parts = [];
  for (let part = node.firstChild; part; part = part.nextSibling) if (!COMMENTS.has(part.name)) parts.push(part);
  if (parts.some((part) => part.type.isError)) return NaN;
  const operator = (part) => state.sliceDoc(part.from, part.to);
  if (node.name === 'ParenthesizedExpression') return constant(state, parts[1]);
  if (node.name === 'UnaryExpression') {
    const number = constant(state, parts[1]);
    return { '-': -number, '+': number }[operator(parts[0])] ?? NaN;
  }
  if (node.name === 'BinaryExpression') {
    const a = constant(state, parts[0]);
    const b = constant(state, parts[2]);
    return { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[operator(parts[1])] ?? NaN;
  }
  return NaN;
}
