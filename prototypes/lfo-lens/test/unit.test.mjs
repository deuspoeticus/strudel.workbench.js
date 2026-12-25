import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLfo, cutoffAtCycle, levels } from '../../../src/lens/lfo-model.js';
import { readFilterLfo, valuesOf, editFor } from '../src/code-reader.js';

const vals = (code, at) => valuesOf(readFilterLfo(code, at));
const change = (code, key, v) => { const e = editFor(readFilterLfo(code, 0), key, v); return e && code.slice(0, e.from) + e.insert + code.slice(e.to); };

test('reads every lowpass LFO control and its other names', () => {
  assert.deepEqual(vals('s("x").cutoff(600).lprate(2).lpsync(4).lpdepth(.5).lpdepthfreq(200).lpshape("saw").lpdc(-0.2).lpskew("0.3")'),
    { cutoff: 600, rate: 2, sync: 4, depth: 0.5, depthfrequency: 200, shape: 'saw', dc: -0.2, skew: 0.3 });
});
test('an edit replaces only that value', () => {
  assert.equal(change('s("x") . lpf( 600 /* hi */ ).gain(1)', 'cutoff', 900), 's("x") . lpf( 900 /* hi */ ).gain(1)');
  assert.equal(change('s("x").lpf("600:5")', 'cutoff', 900), 's("x").lpf("900:5")');
  assert.equal(change('s("x").lpf(1).lpdc(-0.5)', 'dc', 0.2), 's("x").lpf(1).lpdc(0.2)');
  assert.equal(change('s("x").lpf(1).lpshape("tri")', 'shape', 'saw'), 's("x").lpf(1).lpshape("saw")');
  assert.equal(change('s("x").lpf(1).lpshape(0)', 'shape', 'saw'), 's("x").lpf(1).lpshape(3)');
});
test('a missing control is added after the last filter control', () => {
  assert.equal(change('s("x").lpf(600).lpsync(2).gain(1)', 'depth', 0.4), 's("x").lpf(600).lpsync(2).lpdepth(0.4).gain(1)');
  assert.equal(change('s("x").lpf(600)', 'shape', 'saw'), 's("x").lpf(600).lpshape("saw")');
});
test('patterns, sums and variables are never rewritten', () => {
  for (const a of ['"<400 800>"', '"600 800"', '"~"', 'x', 'sine.range(1,2)', '`${a}`']) {
    const r = readFilterLfo(`s("x").lpf(${a})`);
    assert.equal(r.params.cutoff.value, undefined, a);
    assert.equal(editFor(r, 'cutoff', 1), null, a);
  }
  assert.equal(vals('s("x").lpf(300*2)').cutoff, 600);
  assert.equal(change('s("x").lpf(300*2)', 'cutoff', 1), null);
});
test('unfinished code is tolerated', () => {
  const full = 'setcpm(120/4)\n$: note("c2").s("saw").lpf(800).lpsync(4).lpshape("tri")\n$: s("bd")';
  for (let i = 0; i <= full.length; i++) assert.doesNotThrow(() => readFilterLfo(full.slice(0, i), i));
  assert.equal(readFilterLfo('s("x").lpf(').params.cutoff.reason, 'unfinished');
});
test('the cursor picks the track, the last value wins, tempo is read', () => {
  const code = '$: s("a").lpf(100)\n$: s("b").lpf(200).lpf(300)';
  assert.equal(vals(code, 3).cutoff, 100);
  assert.equal(vals(code, code.length - 2).cutoff, 300);
  assert.equal(vals('stack(s("a").lpf(100), s("b").lpf(200)).lpf(300)', 38).cutoff, 200);
  assert.equal(readFilterLfo('setcpm(120/4)\ns("a").lpf(1)').cps.value, 0.5);
});
test('controls hidden in other functions are flagged', () => {
  assert.equal(readFilterLfo('s("a").lpf(1).sometimes(x=>x.lpf(5))').nested, true);
  assert.equal(readFilterLfo('s("a").lpf(1).fast(2)').nested, false);
});
test('Strudel rules: what starts an LFO and what wins', () => {
  assert.equal(resolveLfo({ cutoff: 600 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, dc: 0 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, skew: 0.2 }).active, true);
  assert.equal(resolveLfo({ cutoff: 600, depth: 0, sync: 4 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, sync: 4, rate: 9 }, 0.5).hz, 2);
  assert.equal(resolveLfo({ cutoff: 600, depth: 1, depthfrequency: 100 }).depthHz, 100);
  const l = resolveLfo({ cutoff: 600, sync: 1 });
  assert.deepEqual(levels(l), { top: 900, bottom: 300, middle: 600 });
  assert.equal(cutoffAtCycle(l, 0.5), 900);
});
