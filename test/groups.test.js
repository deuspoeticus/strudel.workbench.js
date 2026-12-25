import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as strudel from '@strudel/core';
import { byName, groupsOf, readGroup } from '../src/focus/groups.js';
import { stateFrom } from './helpers.js';

/** The group at `|`, as its calls in a row, or null. */
const group = (code) => {
  const state = stateFrom(code);
  return readGroup(state)?.calls.map(({ fn, to }) => state.sliceDoc(fn.from, to)).join(' ') ?? null;
};
const titles = (code) => readGroup(stateFrom(code))?.titles;

describe('groups of controls', () => {
  it('finds controls that are spread along a chain', () => {
    const code = (lpf) => `$: note("c2")\n  .s("saw")\n  .${lpf}\n  .gain(.5)\n  .lpq(6)\n  .attack(.1)\n  .lpdepth(2)`;
    assert.equal(group(code('lpf(6|00)')), 'lpf(600) lpq(6) lpdepth(2)');
    assert.deepEqual(titles(code('lpf(6|00)')), ['Low-pass filter']);
    assert.equal(group('s("a").attack(.1).lpattack(.2).release(.|3)'), 'attack(.1) release(.3)');
  });
  it('knows long and short names', () => {
    assert.equal(group('s("a").ct|f(600).resonance(5).lpe(2)'), 'ctf(600) resonance(5) lpe(2)');
    assert.equal(group('s("a").fm(4).fmh2(3).fmi|21(2)'), 'fm(4) fmh2(3) fmi21(2)');
  });
  it('shows nothing for a control that is alone or in no group', () => {
    for (const code of ['s("a").lpf(6|00).hpf(100)', 's("a").pan(|1).lpf(1).lpq(2)', '// |', '|', 's("a").ftype(|1)']) assert.equal(group(code), null, code);
  });
  it('gives a shared control to every filter that is there, and keeps the filters apart', () => {
    const code = 's("a").lpf(600).hpf(100).ftype(1)';
    assert.equal(group(code.replace('600', '6|00')), 'lpf(600) ftype(1)');
    assert.equal(group(code.replace('100', '1|00')), 'hpf(100) ftype(1)');
    assert.equal(group(code.replace('(1)', '(|1)')), 'lpf(600) hpf(100) ftype(1)');
    assert.deepEqual(titles(code.replace('(1)', '(|1)')), ['Low-pass filter', 'High-pass filter']);
  });
  it('works from inside a value', () => {
    assert.equal(group('s("a").lpf(sine.range(1|00, 900).slow(4)).lpq(5)'), 'lpf(sine.range(100, 900).slow(4)) lpq(5)');
  });
  it('puts lfo, env and bmod with what they move', () => {
    assert.equal(group('s("a").lpf(5|00).lfo({ s: 2 }).lfo().gain(1)'), 'lpf(500) lfo({ s: 2 }) lfo()');
    assert.equal(group('s("a").lpf(500).gain(1).env({ a: 1, c: "lpf" |})'), 'lpf(500) env({ a: 1, c: "lpf" })');
    assert.equal(group('s("a").lpf(5|00).gain(1).lfo()'), null);
    assert.equal(group('s("a").lpf(500).lfo({ c: "|s" })'), null);
  });
});

describe('groups across brackets', () => {
  it('a call after a stack goes with the sounds inside, and those stay apart', () => {
    const code = (a, b, q) => `stack(s("a").lpf(${a}), s("b").lpf(${b})).lpq(${q})`;
    assert.equal(group(code('|1', 2, 3)), 'lpf(1) lpq(3)');
    assert.equal(group(code(1, '|2', 3)), 'lpf(2) lpq(3)');
    assert.equal(group(code(1, 2, '|3')), 'lpf(1) lpf(2) lpq(3)');
  });
  it('a callback works on the sound before it', () => {
    assert.equal(group('s("a").lpf(1).superimpose(x => x.fast(2).lpq(|2)).lpe(3)'), 'lpf(1) lpq(2) lpe(3)');
    assert.equal(group('s("a").lpf(|1).superimpose(x => x.lpq(2)).off(1/8, (y) => y.lpe(3))'), 'lpf(1) lpq(2) lpe(3)');
    assert.equal(group('s("a").lpf(|1).layer(x => x.lpq(2), x => x.lpe(3))'), 'lpf(1) lpq(2) lpe(3)');
    assert.equal(group('s("a").lpf(1).layer(x => x.lpq(|2), x => x.lpe(3))'), 'lpf(1) lpq(2)');
    assert.equal(group('s("a").lpf(|1).every(2, x => stack(x.lpq(2), x.jux(y => y.lpe(3))).lpa(4))'), 'lpf(1) lpq(2) lpe(3) lpa(4)');
  });
  it('a new sound inside brackets does not get what came before', () => {
    assert.equal(group('s("a").lpf(|1).stack(s("b").lpq(2)).lpe(3)'), 'lpf(1) lpe(3)');
    assert.equal(group('s("a").lpf(|1).superimpose(x => stack(x, s("b").superimpose(y => y.lpq(2))))'), null);
  });
  it('tracks stay apart', () => {
    assert.equal(group('$: s("a").lpf(|1)\n$: s("b").lpq(2)'), null);
  });
  it('unfinished code still has its group', () => {
    assert.equal(group('$: s("a").lpf(1).lpq(|'), 'lpf(1) lpq(');
  });
});

describe('the list of groups', () => {
  const controls = [...new Set([...Object.keys(strudel), ...Object.getOwnPropertyNames(strudel.Pattern.prototype)])].filter(strudel.isControlName);
  it('has the long and short names of each control in the same groups', () => {
    assert.ok(controls.length > 300);
    // Strudel names `ds` twice, and the envelope one is the one that runs.
    for (const name of controls.filter((name) => name !== 'ds')) assert.deepEqual(groupsOf(name), groupsOf(strudel.getControlName(name)), name);
  });
  it('has no names that Strudel does not know', () => {
    const elsewhere = ['voicing']; // in @strudel/tonal
    const known = new Set([...Object.getOwnPropertyNames(strudel.Pattern.prototype), ...elsewhere]);
    for (const name of byName.keys()) assert.ok(known.has(name), name);
  });
});
