// Finds the number at a position in the code, and a sensible slider range for it.
import { syntaxTree } from '@codemirror/language';

const RANGES = {
  lpf: [50, 8000, 'log'], cutoff: [50, 8000, 'log'], hpf: [20, 8000, 'log'], bpf: [50, 8000, 'log'],
  lpsync: [0.25, 16], lprate: [0.1, 16], lpdepth: [0, 1], lpshape: [0, 4], lpq: [0, 30], lpskew: [0, 1],
  range: [50, 8000, 'log'], slow: [0.25, 16], fast: [0.25, 16], gain: [0, 1], velocity: [0, 1],
  room: [0, 1], roomsize: [0.5, 10], delay: [0, 1], delaytime: [0.02, 0.8], delayfeedback: [0, 0.9],
  attack: [0, 1], decay: [0, 1], sustain: [0, 1], release: [0, 2], setcpm: [10, 60],
};

export function numberAt(state, pos) {
  let node = syntaxTree(state).resolveInner(pos, -1);
  if (node.name !== 'Number') node = syntaxTree(state).resolveInner(pos, 1);
  let from, to;
  if (node.name === 'Number') ({ from, to } = node);
  else if (node.name === 'String') {
    // numbers inside mini-notation, such as "<400 1600>"; skip note names like c2
    const text = state.sliceDoc(node.from, node.to);
    for (const m of text.matchAll(/(?<![\w.])\d+(\.\d+)?(?![\w.])/g)) {
      if (node.from + m.index <= pos && pos <= node.from + m.index + m[0].length) {
        from = node.from + m.index;
        to = from + m[0].length;
      }
    }
  }
  if (from === undefined) return null;
  let call = node;
  while (call && call.name !== 'CallExpression') call = call.parent;
  const callee = call?.firstChild;
  const nameNode = callee?.name === 'MemberExpression' ? callee.lastChild : callee;
  const name = nameNode ? state.sliceDoc(nameNode.from, nameNode.to) : 'number';
  const value = Number(state.sliceDoc(from, to));
  const [min, max, scale] = RANGES[name] ?? [0, Math.max(1, value * 2)];
  return { from, to, value, name, min: Math.min(min, value), max: Math.max(max, value), log: scale === 'log' };
}

export const toSlider = (t, v) =>
  t.log ? Math.log(v / t.min) / Math.log(t.max / t.min) : (v - t.min) / (t.max - t.min);
export const fromSlider = (t, x) => {
  const v = t.log ? t.min * (t.max / t.min) ** x : t.min + (t.max - t.min) * x;
  return v >= 100 ? String(Math.round(v)) : String(Number(v.toFixed(v >= 10 ? 1 : 2)));
};
