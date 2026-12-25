import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redo, undo } from '@codemirror/commands';
import { readTracks } from '../src/code/index.js';
import { focusMarks } from '../src/focus/highlight.js';
import { pinning, readPin, readPins, removePin, setPin } from '../src/focus/pins.js';
import { createLfoEditor, describeFilterLfo, readFilterLfo } from '../src/lens/filter-lfo.js';
import { stateFrom } from './helpers.js';

const BASS = '$: note("c2").s("saw").lpf(600)';
const PAD = 'pad: s("pad")\n  .lpf(900)';
const CODE = `${BASS}\n\n${PAD}\n`;

/** An editor with a tile pinned on the pad, and the cursor at the very start. */
function pinnedOnPad(before = '|') {
  const view = {
    state: stateFrom(before + CODE, [pinning]),
    dispatch(...specs) {
      for (const spec of specs.flat()) view.state = (spec.startState ? spec : view.state.update(spec)).state;
    },
  };
  setPin(view, 1, readFilterLfo(view.state, view.state.doc.toString().indexOf('.lpf(900)') + 1).sound);
  return view;
}
const text = (view) => view.state.doc.toString();
const change = (view, from, to, insert = '') => view.dispatch({ changes: { from, to, insert } });
const read = (state) => {
  const pin = readPin(state, 1);
  return pin.gone ? null : readFilterLfo(state, pin.from);
};
const cutoff = (view) => read(view.state)?.params.cutoff.value;

describe('pins', () => {
  it('stay on their sound while the cursor moves', () => {
    const view = pinnedOnPad();
    view.dispatch({ selection: { anchor: 5 } });
    assert.equal(cutoff(view), 900);
    assert.equal(readFilterLfo(view.state).params.cutoff.value, 600);
  });
  it('follow edits before, inside and after the sound', () => {
    const view = pinnedOnPad();
    change(view, 0, 0, '// intro\n');
    change(view, text(view).indexOf('s("pad")'), text(view).indexOf('s("pad")') + 1, 'sound');
    change(view, text(view).length, text(view).length, '$: s("bd").lpf(1)');
    assert.equal(cutoff(view), 900);
    change(view, text(view).indexOf('900'), text(view).indexOf('900') + 3, '70');
    assert.equal(cutoff(view), 70);
  });
  it('survive typing the first function again, one key at a time', () => {
    const view = pinnedOnPad();
    const at = text(view).indexOf('s("pad")');
    change(view, at, at + 1);
    [...'sound'].forEach((key, i) => change(view, at + i, at + i, key));
    assert.equal(cutoff(view), 900);
  });
  it('are lost with their sound, and come back with undo', () => {
    const view = pinnedOnPad();
    const at = text(view).indexOf(PAD);
    change(view, at, at + PAD.length);
    assert.equal(readPin(view.state, 1).gone, true);
    undo(view);
    assert.equal(cutoff(view), 900);
    redo(view);
    assert.equal(readPin(view.state, 1).gone, true);
    undo(view);
    assert.equal(cutoff(view), 900);
  });
  it('do not come back once they were removed or moved', () => {
    const view = pinnedOnPad();
    const at = text(view).indexOf(PAD);
    change(view, at, at + PAD.length);
    setPin(view, 1, readFilterLfo(view.state, 3).sound);
    undo(view);
    assert.equal(cutoff(view), 600);
    removePin(view, 1);
    assert.deepEqual(readPins(view.state), []);
  });
  it('choose the right sound inside a stack', () => {
    for (const [code, value] of [
      ['stack(s("a").lpf(1), s("b").lpf(|2)).lpf(3)', 2],
      ['stack(s("a").lpf(|1), s("b").lpf(2)).lpf(3)', 1],
      ['stack(s("a").lpf(1), s("b").lpf(2)).lpf(|3)', 3],
      ['stack(s("|a"), s("b").lpf(2)).lpf(3)', 3],
    ]) {
      const state = stateFrom(code);
      assert.equal(readFilterLfo(state, readFilterLfo(state).sound.from).params.cutoff.value, value, code);
    }
  });
  it('are where a pinned lens edits', () => {
    const view = pinnedOnPad();
    const lens = createLfoEditor(view, read);
    lens.edit({ key: 'cutoff', value: 500, phase: 'start' });
    lens.edit({ key: 'cutoff', value: 450, phase: 'end' });
    assert.equal(text(view), CODE.replace('900', '450'));
    lens.edit({ key: 'depth', value: 2, phase: 'start' });
    lens.edit({ key: 'depth', value: 2, phase: 'end' });
    lens.setShape('saw');
    assert.equal(text(view), CODE.replace('900)', '450)\n  .lpdepth(2)\n  .lpshape("saw")'));
    assert.equal(cutoff(view), 450);
  });
});

describe('unfinished code', () => {
  const TYPED = '$: stack(note("<c3 [e3 g3]>*2").s(`saw`), s("hh*8")).lpf(sine.range(100, 2000)).lpdepth(-.5) /* hm */\n';
  it('never breaks a tile, wherever it is typed or deleted', () => {
    for (const place of [0, BASS.length + 1, BASS.length + 2, CODE.length]) {
      const view = pinnedOnPad();
      const look = () => {
        focusMarks(view.state); // reads the group too
        readTracks(view.state);
        describeFilterLfo(readFilterLfo(view.state));
        describeFilterLfo(read(view.state));
      };
      let unread = 0;
      [...TYPED].forEach((key, i) => {
        const at = place + i;
        view.dispatch({ changes: { from: at, insert: key }, selection: { anchor: at + 1 } });
        look();
        if (cutoff(view) !== 900) unread++;
      });
      assert.equal(cutoff(view), 900, `after typing at ${place}`);
      // An open ` or /* really does swallow what follows. Nothing else may hide the pinned sound.
      assert.ok(unread <= '`saw'.length + '/* hm '.length, `${unread} steps without the pinned sound`);
      for (let i = TYPED.length; i > 0; i--) {
        view.dispatch({ changes: { from: place + i - 1, to: place + i }, selection: { anchor: place + i - 1 } });
        look();
      }
      assert.equal(text(view), CODE);
      assert.equal(cutoff(view), 900, `after deleting at ${place}`);
    }
  });
});

describe('what the editor marks', () => {
  const marks = (state) => {
    const found = [];
    focusMarks(state).between(0, state.doc.length, (from, to, { spec }) => {
      found.push([spec.class, from === to ? state.doc.lineAt(from).text : state.sliceDoc(from, to)]);
    });
    return found;
  };
  it('marks the function and the value under the cursor', () => {
    assert.deepEqual(marks(stateFrom('s("a").lpf(6|00).gain(1)')), [
      ['cm-focused-function', 'lpf(600)'],
      ['cm-focused-value', '600'],
    ]);
    assert.deepEqual(marks(stateFrom('// |')), []);
  });
  it('marks every control of the group, and nothing between them', () => {
    assert.deepEqual(marks(stateFrom('s("a").lpf(600).gain(1).lpq(|5)')).filter(([name]) => name === 'cm-focused-group').map(([, code]) => code), [
      'lpf(600)', 'lpq(5)',
    ]);
  });
  it('marks every line of a pinned sound, with what a lens adds to it', () => {
    const view = pinnedOnPad();
    createLfoEditor(view, read).setShape('saw');
    assert.deepEqual(marks(view.state).filter(([name]) => name === 'cm-pinned-line').map(([, line]) => line), [
      'pad: s("pad")', '  .lpf(900)', '  .lpshape("saw")',
    ]);
  });
});

it('names the tracks', () => {
  const titles = (code) => readTracks(stateFrom(code)).map((track) => track.title);
  assert.deepEqual(titles('|setcpm(30)\n$: s("a")\nbass: s("b")\n$: s("c")\n_$: s("d")'), ['Track 1', 'bass', 'Track 3', 'Track 4']);
  assert.deepEqual(titles('|'), []);
});
