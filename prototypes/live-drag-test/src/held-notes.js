// EXPERIMENT: change notes that are already sounding.
// Strudel fixes a note's filter LFO when the note starts and offers no way to change it later.
// This watches the LFO nodes Strudel creates (by wrapping AudioWorkletNode, so no fork), then
// moves their settings when the same note in the re-run pattern has different values.
// It relies on Strudel internals (checked with 1.4.0), so pin the version if you use it.

const SMOOTH = 0.015; // seconds; avoids a jump in the filter
const fresh = []; // LFO nodes not yet matched to a note
const held = [];

export function watchLfoNodes() {
  const Native = window.AudioWorkletNode;
  window.AudioWorkletNode = class extends Native {
    constructor(ctx, name, options) {
      super(ctx, name, options);
      if (name === 'lfo-processor') fresh.push({ node: this, target: null });
    }
    connect(target, ...rest) {
      const entry = fresh.find((f) => f.node === this);
      if (entry && target instanceof AudioParam) entry.target = target;
      return super.connect(target, ...rest);
    }
  };
}

const lfoOf = (v, cps) => {
  if (v.cutoff === undefined) return null;
  const rate = v.lpsync != null ? cps * v.lpsync : v.lprate;
  if ([rate, v.lpdepth, v.lpdepthfrequency, v.lpshape, v.lpskew].every((x) => x === undefined)) return null;
  return {
    cutoff: v.cutoff,
    hz: rate ?? cps,
    depth: v.lpdepthfrequency ?? (v.lpdepth ?? 1) * v.cutoff,
  };
};
const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b));

export function noteStarted(hap, t, cps, now) {
  for (let i = held.length - 1; i >= 0; i--) if (held[i].end < now) held.splice(i, 1);
  const lfo = lfoOf(hap.value, cps);
  if (!lfo) return;
  const { s, note, n, freq, orbit } = hap.value;
  held.push({
    key: JSON.stringify([s, note, n, freq, orbit]),
    begin: hap.whole.begin, t, end: t + hap.duration / cps, cps, lfo, nodes: null,
  });
}

function claimNodes(note) {
  if (note.nodes) return;
  note.nodes = [];
  const wanted = (f) => {
    const p = (k) => f.node.parameters.get(k).value;
    return f.target && near(p('begin'), note.t) && near(p('frequency'), note.lfo.hz) && near(p('depth'), note.lfo.depth);
  };
  for (let i = fresh.length - 1; i >= 0; i--) {
    if (wanted(fresh[i])) note.nodes.push(...fresh.splice(i, 1));
  }
}

/** After a re-run: find each sounding note in the new pattern and move its LFO to the new values. */
export function updateHeldNotes(pattern, now) {
  let changed = 0;
  for (const note of held) {
    if (note.end < now) continue;
    claimNodes(note);
    const matches = pattern
      .queryArc(note.begin, note.begin.add(1e-4))
      .filter((h) => h.hasOnset() && h.whole.begin.equals(note.begin))
      .filter((h) => {
        const { s, note: nn, n, freq, orbit } = h.value;
        return JSON.stringify([s, nn, n, freq, orbit]) === note.key;
      });
    if (matches.length !== 1) continue; // unclear which note this is: leave it alone
    const next = lfoOf(matches[0].value, note.cps);
    if (!next || (near(next.cutoff, note.lfo.cutoff) && near(next.hz, note.lfo.hz) && near(next.depth, note.lfo.depth))) continue;
    const hasEnvelope = ['lpenv', 'lpattack', 'lpdecay', 'lpsustain', 'lprelease'].some((k) => matches[0].value[k] !== undefined);
    const cutoff = hasEnvelope ? note.lfo.cutoff : next.cutoff; // an envelope already owns the cutoff
    const at = Math.max(now, note.t);
    for (const { node, target } of note.nodes) {
      const glide = (param, value) => param.setTargetAtTime(value, at, SMOOTH);
      const p = (k) => node.parameters.get(k);
      glide(p('frequency'), next.hz);
      glide(p('depth'), next.depth);
      if (!near(cutoff, note.lfo.cutoff)) {
        glide(target, cutoff);
        glide(p('min'), 30 - cutoff);
        glide(p('max'), 20000 - cutoff);
      }
    }
    if (note.nodes.length) changed++;
    note.lfo = { ...next, cutoff };
  }
  // forget nodes whose note is over
  for (let i = fresh.length - 1; i >= 0; i--) if (fresh[i].node.parameters.get('end').value < now) fresh.splice(i, 1);
  return changed;
}

export const heldCount = (now) => held.filter((n) => n.t <= now && n.end > now).length;
