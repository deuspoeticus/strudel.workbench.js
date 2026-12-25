// SPDX-License-Identifier: AGPL-3.0-or-later
// A small stand-in for the project's shared code reader and writer.
// It finds the lowpass LFO values around the cursor and describes edits. It never changes code itself.
import { parser } from '@lezer/javascript';
import { SHAPES } from '../../../src/lens/lfo-model.js';

const CONTROLS = {
  lpf: 'cutoff', cutoff: 'cutoff', ctf: 'cutoff', lp: 'cutoff',
  lprate: 'rate', lpsync: 'sync', lpdepth: 'depth',
  lpdepthfrequency: 'depthfrequency', lpdepthfreq: 'depthfrequency',
  lpshape: 'shape', lpdc: 'dc', lpskew: 'skew',
};
const WRITE_AS = { cutoff: 'lpf', rate: 'lprate', sync: 'lpsync', depth: 'lpdepth', depthfrequency: 'lpdepthfrequency', shape: 'lpshape', dc: 'lpdc', skew: 'lpskew' };
const ENVELOPE = new Set(['lpenv', 'lpe', 'lpattack', 'lpa', 'lpdecay', 'lpd', 'lpsustain', 'lps', 'lprelease', 'lpr', 'lpadsr']);
const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

const children = (node) => {
  const out = [];
  for (let n = node.firstChild; n; n = n.nextSibling) if (!/Comment$/.test(n.name)) out.push(n);
  return out;
};
const broken = (node) => children(node).some((n) => n.type.isError);
const argsOf = (call) => {
  const list = call.getChild('ArgList');
  return list ? children(list).filter((n) => !['(', ')', ','].includes(n.name)) : [];
};

/** Plain arithmetic such as 120/4. Returns undefined for anything else. */
function constant(node, code) {
  const text = code.slice(node.from, node.to);
  if (node.name === 'Number') return Number(text.replace(/_/g, ''));
  const kids = children(node);
  if (kids.some((n) => n.type.isError)) return undefined;
  if (node.name === 'ParenthesizedExpression') return constant(kids[1], code);
  if (node.name === 'UnaryExpression') {
    const v = constant(kids[1], code);
    const op = code.slice(kids[0].from, kids[0].to);
    return v === undefined ? v : op === '-' ? -v : op === '+' ? v : undefined;
  }
  if (node.name === 'BinaryExpression') {
    const a = constant(kids[0], code), b = constant(kids[2], code);
    if (a === undefined || b === undefined) return undefined;
    return { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[code.slice(kids[1].from, kids[1].to)];
  }
  return undefined;
}

/** One argument: its value if it is fixed, and the characters to replace if it is safe to edit. */
function readValue(call, key, name, code) {
  const args = argsOf(call);
  const list = call.getChild('ArgList');
  const base = { key, name, from: call.from, to: call.to, editable: false, value: undefined };
  if (!list || broken(list)) return { ...base, reason: 'unfinished' };
  if (args.length !== 1) return { ...base, reason: args.length ? 'pattern' : 'unfinished' };
  const arg = args[0];
  const raw = code.slice(arg.from, arg.to);
  Object.assign(base, { from: arg.from, to: arg.to, raw });

  if (arg.name === 'String' || (arg.name === 'TemplateString' && !arg.getChild('Interpolation'))) {
    if (arg.to - arg.from < 2 || broken(arg)) return { ...base, reason: 'unfinished' };
    const inner = raw.slice(1, -1);
    let word = inner.trim();
    // lpf("600:5") means cutoff 600 and resonance 5
    if (key === 'cutoff' && word.split(':').every((w) => NUMBER.test(w))) word = word.split(':')[0];
    const from = arg.from + 1 + inner.indexOf(word);
    const range = { from, to: from + word.length };
    if (NUMBER.test(word)) {
      const mini = raw[0] !== "'"; // Strudel leaves single quotes alone, so '1' stays text
      return { ...base, ...range, editable: true, value: key === 'shape' && !mini ? word : Number(word) };
    }
    if (key === 'shape' && /^[a-z]\w*$/i.test(word)) return { ...base, ...range, editable: true, value: word };
    return { ...base, reason: word ? 'pattern' : 'unfinished' };
  }
  const value = constant(arg, code);
  if (value === undefined || !Number.isFinite(value)) return { ...base, reason: 'pattern' };
  const editable = NUMBER.test(raw);
  return { ...base, value, editable, reason: editable ? undefined : 'sum' };
}

/** All calls in one method chain, first to last, starting from its outermost call. */
function chainOf(outer) {
  const calls = [];
  for (let n = outer; n; ) {
    if (n.name === 'CallExpression') { calls.unshift(n); n = n.firstChild; }
    else if (n.name === 'MemberExpression') n = n.firstChild;
    else break;
  }
  return calls;
}
function callName(call, code) {
  const callee = call.firstChild;
  const id = callee.name === 'MemberExpression' ? callee.getChild('PropertyName') : callee.name === 'VariableName' ? callee : null;
  return id ? code.slice(id.from, id.to) : '';
}
const isInnerLink = (call) => {
  const up = call.parent;
  return up?.name === 'MemberExpression' && up.firstChild.from === call.from && up.firstChild.to === call.to;
};

function readChain(outer, code) {
  const params = {};
  const chain = { from: outer.from, to: outer.to, params, envelope: false, nested: false };
  for (const call of chainOf(outer)) {
    const name = callName(call, code);
    if (Object.hasOwn(CONTROLS, name)) {
      const key = CONTROLS[name];
      params[key] = readValue(call, key, name, code); // the last one wins, as in Strudel
      chain.insertAt = call.to;
    } else if (ENVELOPE.has(name)) chain.envelope = true;
    else {
      // lp controls inside another function, such as .sometimes(x => x.lpf(200)), can override what we read
      call.getChild('ArgList')?.cursor().iterate((n) => {
        if ((n.name === 'VariableName' || n.name === 'PropertyName') && Object.hasOwn(CONTROLS, code.slice(n.from, n.to))) chain.nested = true;
      });
    }
    // .lpf.mul(2) and friends
    const callee = call.firstChild;
    const inner = callee.name === 'MemberExpression' && callee.firstChild;
    if (inner?.name === 'MemberExpression') {
      const p = inner.getChild('PropertyName');
      if (p && Object.hasOwn(CONTROLS, code.slice(p.from, p.to))) chain.nested = true;
    }
  }
  return params.cutoff ? chain : null;
}

/**
 * Read the filter LFO nearest the cursor.
 * @returns {null | {from, to, params, envelope, nested, insertAt, cps}}
 */
export function readFilterLfo(code, cursor = 0) {
  const tree = parser.parse(code);
  const chains = [];
  const cps = { value: 0.5, source: 'default' };
  tree.iterate({
    enter({ node }) {
      if (node.name !== 'CallExpression') return;
      const name = callName(node, code);
      if (/^setcp[sm]$/i.test(name)) {
        const arg = argsOf(node)[0];
        const v = arg && constant(arg, code);
        if (v > 0) Object.assign(cps, { value: /m$/i.test(name) ? v / 60 : v, source: 'code' });
        else cps.source = 'unknown';
      }
      if (!isInnerLink(node)) {
        const chain = readChain(node, code);
        if (chain) chains.push(chain);
      }
    },
  });
  if (!chains.length) return null;
  const around = chains.filter((c) => c.from <= cursor && cursor <= c.to).sort((a, b) => a.to - a.from - (b.to - b.from));
  const distance = (c) => Math.min(Math.abs(c.from - cursor), Math.abs(c.to - cursor));
  const chain = around[0] ?? chains.sort((a, b) => distance(a) - distance(b))[0];
  return { ...chain, cps };
}

/** Values only, ready for resolveLfo. */
export const valuesOf = (reading) => Object.fromEntries(Object.entries(reading.params).map(([k, p]) => [k, p.value]));

/** The smallest text change that sets one value, or null when that value must not be touched. */
export function editFor(reading, key, value) {
  const p = reading.params[key];
  const isText = typeof value === 'string';
  if (key === 'shape' && typeof p?.value === 'number') value = SHAPES.indexOf(value); // keep lpshape(1) a number
  if (p) return p.editable ? { from: p.from, to: p.to, insert: String(value) } : null;
  return { from: reading.insertAt, to: reading.insertAt, insert: `.${WRITE_AS[key]}(${isText ? `"${value}"` : value})` };
}
