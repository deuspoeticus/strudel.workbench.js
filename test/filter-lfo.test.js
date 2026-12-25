import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { undo } from '@codemirror/commands';
import { createLfoEditor, describeFilterLfo, readFilterLfo } from '../src/lens/filter-lfo.js';
import { cutoffAtCycle, levels, resolveLfo } from '../src/lens/lfo-model.js';
import { stateFrom } from './helpers.js';

const read = (marked) => readFilterLfo(stateFrom(marked));
const values = (marked) => {
  const reading = read(marked);
  return reading && Object.fromEntries(Object.entries(reading.params).map(([key, param]) => [key, param.value]));
};
const stop = (marked) => describeFilterLfo(read(marked)).stop;
const notes = (marked) => describeFilterLfo(read(marked)).notes.join(' ');

/** Enough of an editor view for the writer. */
function fakeView(marked) {
  const view = {
    state: stateFrom(marked),
    dispatch(...specs) {
      for (const spec of specs.flat()) view.state = (spec.startState ? spec : view.state.update(spec)).state;
    },
  };
  return view;
}
const text = (view) => view.state.doc.toString();

describe('reading the filter', () => {
  it('reads every control and its other names', () => {
    assert.deepEqual(
      values('s("x").cutoff(6|00).lprate(2).lpsync(4).lpdepth(.5).lpdepthfreq(200).lpshape("saw").lpdc(-0.2).lpskew("0.3")'),
      { cutoff: 600, rate: 2, sync: 4, depth: 0.5, depthfrequency: 200, shape: 'saw', dc: -0.2, skew: 0.3 },
    );
  });
  it('follows the cursor', () => {
    const code = (a, b) => `${a}$: s("a").lpf(100)\n${b}$: s("b").lpf(200).lpf(300)`;
    assert.equal(values(code('|', '')).cutoff, 100);
    assert.equal(values(code('', '|')).cutoff, 300);
    assert.equal(values('$: s("a").lpf(100)\n  |').cutoff, 100);
    assert.equal(values('$|: s("a").lpf(100)').cutoff, 100);
    assert.equal(values('stack(s("a").lpf(100), s("b").lpf(2|00)).lpf(300)').cutoff, 200);
    assert.equal(values('stack(s("|a"), s("b").lpf(200)).lpf(300)').cutoff, 300);
  });
  it('shows nothing where there is no filter', () => {
    for (const code of ['|setcpm(30)\n$: s("a").lpf(1)', '$: s("a|")\n$: s("b").lpf(1)', '|', 'stack(s("|a"), s("b").lpf(200))', '$: s("a").lpf(1)\n|$: s("b")']) {
      assert.equal(read(code), null, code);
    }
    assert.match(stop('|'), /Put the cursor/);
  });
  it('reads the tempo', () => {
    assert.deepEqual(read('setcpm(120/4)\ns("|a").lpf(1)').tempo, { cps: 0.5, known: true });
    assert.deepEqual(read('setcps(0.6)\ns("|a").lpf(1)').tempo, { cps: 0.6, known: true });
    assert.deepEqual(read('setcpm(x)\ns("|a").lpf(1)').tempo, { cps: 0.5, known: false });
  });
  it('explains what it does not draw', () => {
    assert.match(stop('s("x").lpf("<4|00 800>")'), /lpf isn’t one fixed value here: "<400 800>"/);
    assert.match(stop('s("x").lpf(s|ine.range(1, 2))'), /one fixed value/);
    assert.match(stop('s("x").lpf(4|00, 800)'), /one fixed value/);
    assert.match(stop('s("x").lpf(4|00).lpsync()'), /\.lpsync\( \) isn’t finished/);
    assert.match(stop('s("x").lpf(4|00'), /isn’t finished/);
  });
  it('mentions other code that changes the filter', () => {
    assert.match(notes('s("a|").lpf(1).sometimes(x => x.lpf(5))'), /Other code/);
    assert.match(notes('stack(s("a|").lpf(1)).lpf(5)'), /Other code/);
    assert.match(notes('s("a|").lpf(1).lpenv(5)'), /envelope/);
    assert.doesNotMatch(notes('s("a|").lpf(1).fast(2)'), /Other code/);
  });
  it('never throws on unfinished code', () => {
    const full = 'setcpm(120/4)\n$: note("c2").s("saw").lpf(800).lpsync(4).lpshape("tri")\n$: s("bd")';
    for (let i = 0; i <= full.length; i++) {
      assert.doesNotThrow(() => describeFilterLfo(read(`${full.slice(0, i)}|`)));
      assert.doesNotThrow(() => describeFilterLfo(read(`${full.slice(0, i)}|${full.slice(i)}`)));
    }
  });
});

describe('editing from the lens', () => {
  const edited = (marked, key, ...moves) => {
    const view = fakeView(marked);
    const { edit } = createLfoEditor(view);
    moves.forEach((value, i) => edit({ key, value, phase: i ? 'move' : 'start' }));
    edit({ key, value: moves.at(-1), phase: 'end' });
    const after = text(view);
    undo(view);
    assert.equal(text(view), marked.replace('|', ''), 'one undo step');
    return after;
  };
  it('changes only that value', () => {
    assert.equal(edited('s("x") . lpf( 6|00 /* hi */ ).gain(1)', 'cutoff', 700, 900), 's("x") . lpf( 900 /* hi */ ).gain(1)');
    assert.equal(edited('s("x").lpf("6|00")', 'cutoff', 700, 900), 's("x").lpf("900")');
    assert.equal(edited('s("x").lpf(1|).lpsync(1)', 'sync', 0.0625), 's("x").lpf(1).lpsync(0.0625)');
  });
  it('adds a missing control after the last filter control', () => {
    assert.equal(edited('s("x").lpf(6|00).lpsync(2).gain(1)', 'depth', 0.1, 0.4), 's("x").lpf(600).lpsync(2).lpdepth(0.4).gain(1)');
  });
  it('leaves patterns alone', () => {
    const view = fakeView('s("x").lpf("<4|00 800>")');
    const { edit } = createLfoEditor(view);
    for (const phase of ['start', 'move', 'end']) edit({ key: 'cutoff', value: 1, phase });
    assert.equal(text(view), 's("x").lpf("<400 800>")');
  });
  it('cancels', () => {
    const view = fakeView('s("x").lpf(6|00)');
    const { edit } = createLfoEditor(view);
    for (const phase of ['start', 'move', 'cancel']) edit({ key: 'depth', value: 1, phase });
    assert.equal(text(view), 's("x").lpf(600)');
  });
  it('sets the shape as a word or as a number, as it was written', () => {
    for (const [before, after] of [
      ['s("x").lpf(6|00)', 's("x").lpf(600).lpshape("saw")'],
      ['s("x").lpf(6|00).lpshape("tri")', 's("x").lpf(600).lpshape("saw")'],
      ['s("x").lpf(6|00).lpshape(0)', 's("x").lpf(600).lpshape(3)'],
    ]) {
      const view = fakeView(before);
      createLfoEditor(view).setShape('saw');
      assert.equal(text(view), after);
    }
  });
});

it('follows Strudel in what starts an LFO and what wins', () => {
  assert.equal(resolveLfo({ cutoff: 600 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, dc: 0 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, depth: 0, sync: 4 }).active, false);
  assert.equal(resolveLfo({ cutoff: 600, sync: 4, rate: 9 }, 0.5).hz, 2);
  assert.equal(resolveLfo({ cutoff: 600, depth: 1, depthfrequency: 100 }).depthHz, 100);
  const lfo = resolveLfo({ cutoff: 600, sync: 1 });
  assert.deepEqual(levels(lfo), { top: 900, bottom: 300, middle: 600 });
  assert.equal(cutoffAtCycle(lfo, 0.5), 900);
});
