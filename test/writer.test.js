import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { redo, undo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { JSDOM } from 'jsdom';
import { addCall, formatNumber, isLiveChange, readAt, readChains, setValue, setWord, startAdd, startDrag } from '../src/code/index.js';
import { stateFrom } from './helpers.js';

const { window } = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost' });
for (const key of ['window', 'document', 'MutationObserver', 'HTMLElement', 'Node', 'getComputedStyle',
  'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, {
    configurable: true, writable: true, value: key === 'window' ? window : window[key],
  });
}
const { EditorView } = await import('@codemirror/view');

const open = (marked, extensions) => new EditorView({ state: stateFrom(marked, extensions) });
const text = (view) => view.state.doc.toString();
const valueAtCursor = (view) => readAt(view.state).value;
const insert = (view, from, insert) => view.dispatch({ changes: { from, insert }, userEvent: 'input.type' });

describe('setValue', () => {
  for (const [before, number, after] of [
    ['s("bd").lpf(4|00).gain(.5) // 400', 800, 's("bd").lpf(800).gain(.5) // 400'],
    ['lpf(4|00)', -12.5, 'lpf(-12.5)'],
    ['lpf(-4|00)', 5, 'lpf(5)'],
    ['lpf(0.2|5)', 0.1 + 0.2, 'lpf(0.3)'],
    ['lpf( /* a */ 4|00 /* b */ , 400 )', 1, 'lpf( /* a */ 1 /* b */ , 400 )'],
    ['$: s("bd").lpf(4|00\n$: s("hh', 1, '$: s("bd").lpf(1\n$: s("hh'],
    ['x\t.lpf(4|00) ;;  \n\n', 1, 'x\t.lpf(1) ;;  \n\n'],
  ]) {
    it(`${JSON.stringify(before)} to ${number}`, () => {
      const view = open(before);
      assert.deepEqual(setValue(view, valueAtCursor(view), number), { ok: true });
      assert.equal(text(view), after);
      undo(view);
      assert.equal(text(view), before.replace('|', ''));
      redo(view);
      assert.equal(text(view), after);
    });
  }

  it('keeps the spelling when the number is the same', () => {
    const view = open('gain(0.5|0)');
    setValue(view, valueAtCursor(view), 0.5);
    assert.equal(text(view), 'gain(0.50)');
    assert.equal(undoDepth(view.state), 0);
  });

  it('is a separate undo step from typing and from the next change', () => {
    const view = open('lpf(4|)');
    insert(view, 5, '0');
    setValue(view, readAt(view.state, 4).value, 7);
    setValue(view, readAt(view.state, 4).value, 8);
    const seen = [];
    while (undo(view)) seen.push(text(view));
    assert.deepEqual(seen, ['lpf(7)', 'lpf(40)', 'lpf(4)']);
  });

  it('refuses anything but numbers, and touches nothing', () => {
    for (const code of ['lpf("<4|00 800>")', "s('b|d')", 'lpf(4| * 2)', 'lpf(4|00 500)', 'lpf(x|)']) {
      const view = open(code);
      assert.deepEqual(setValue(view, valueAtCursor(view), 1), { ok: false, reason: 'read-only' });
      assert.equal(startDrag(view, valueAtCursor(view)), null);
      assert.equal(text(view), code.replace('|', ''));
    }
  });

  it('refuses a value read before the code changed', () => {
    const view = open('lpf(4|00)');
    const value = valueAtCursor(view);
    insert(view, 0, 's("bd").');
    assert.deepEqual(setValue(view, value, 1), { ok: false, reason: 'stale' });
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '' } });
    assert.deepEqual(setValue(view, value, 1), { ok: false, reason: 'stale' });
  });

  it('refuses NaN, infinity and a read-only editor', () => {
    const view = open('lpf(4|00)');
    for (const bad of [NaN, Infinity, 1e21]) {
      assert.deepEqual(setValue(view, valueAtCursor(view), bad), { ok: false, reason: 'not-a-number' });
    }
    const locked = open('lpf(4|00)', [EditorState.readOnly.of(true)]);
    assert.deepEqual(setValue(locked, valueAtCursor(locked), 1), { ok: false, reason: 'read-only' });
  });
});

describe('startDrag', () => {
  let view;
  beforeEach(() => {
    view = open('s("bd").lpf(4|00).gain(1)');
  });

  it('writes every move, and undoes them all at once', () => {
    const drag = startDrag(view, valueAtCursor(view));
    for (const number of [410, 1000, 5, -3.25]) {
      assert.deepEqual(drag.move(number), { ok: true });
      assert.equal(text(view), `s("bd").lpf(${number}).gain(1)`);
    }
    drag.end();
    assert.equal(text(view), 's("bd").lpf(-3.25).gain(1)');
    assert.equal(undoDepth(view.state), 1);
    undo(view);
    assert.equal(text(view), 's("bd").lpf(400).gain(1)');
    redo(view);
    assert.equal(text(view), 's("bd").lpf(-3.25).gain(1)');
  });

  it('stays one step when the drag pauses longer than the undo grouping time', async () => {
    const drag = startDrag(view, valueAtCursor(view));
    drag.move(500);
    await new Promise((resolve) => setTimeout(resolve, 600));
    drag.move(600);
    drag.end();
    undo(view);
    assert.equal(text(view), 's("bd").lpf(400).gain(1)');
  });

  it('makes two quick drags two steps', () => {
    for (const number of [500, 600]) {
      const drag = startDrag(view, valueAtCursor(view));
      drag.move(number);
      drag.end();
    }
    undo(view);
    assert.equal(text(view), 's("bd").lpf(500).gain(1)');
  });

  it('never shows the original text again while finishing', () => {
    const seen = [];
    const watched = open('lpf(4|00)', [EditorView.updateListener.of((u) => seen.push(u.state.doc.toString()))]);
    const drag = startDrag(watched, valueAtCursor(watched));
    drag.move(500);
    seen.length = 0;
    drag.end();
    assert.deepEqual(seen, ['lpf(500)']);
  });

  it('cancels, and leaves no undo step', () => {
    const drag = startDrag(view, valueAtCursor(view));
    drag.move(900);
    drag.cancel();
    assert.equal(text(view), 's("bd").lpf(400).gain(1)');
    assert.equal(undoDepth(view.state), 0);
  });

  it('leaves no undo step when dragged back to the start', () => {
    const drag = startDrag(view, valueAtCursor(view));
    drag.move(900);
    drag.move(400);
    drag.end();
    assert.equal(undoDepth(view.state), 0);
  });

  it('follows the value when code is edited elsewhere, as separate steps', () => {
    const drag = startDrag(view, valueAtCursor(view));
    drag.move(500);
    insert(view, 0, '$: ');
    assert.deepEqual(drag.move(600), { ok: true });
    drag.end();
    assert.equal(text(view), '$: s("bd").lpf(600).gain(1)');
    undo(view);
    assert.equal(text(view), '$: s("bd").lpf(400).gain(1)');
    undo(view);
    assert.equal(text(view), 's("bd").lpf(400).gain(1)');
  });

  it('stops when the value itself is edited', () => {
    for (const at of [12, 13, 15]) {
      const v = open('s("bd").lpf(4|00).gain(1)');
      const drag = startDrag(v, valueAtCursor(v));
      drag.move(500);
      insert(v, at, '7');
      const typed = text(v);
      assert.deepEqual(drag.move(600), { ok: false, reason: 'stale' });
      drag.end();
      assert.equal(text(v), typed);
    }
  });

  it('ignores moves after the end', () => {
    const drag = startDrag(view, valueAtCursor(view));
    drag.end();
    drag.end();
    assert.deepEqual(drag.move(900), { ok: false, reason: 'stale' });
    assert.equal(text(view), 's("bd").lpf(400).gain(1)');
  });

  it('keeps the cursor on the value', () => {
    for (const marked of ['f(1).lpf(|400)', 'f(1).lpf(4|00)', 'f(1).lpf(400|)']) {
      const v = open(marked);
      const drag = startDrag(v, valueAtCursor(v));
      drag.move(12000);
      drag.move(5);
      drag.end();
      assert.equal(valueAtCursor(v)?.text, '5', marked);
    }
  });
});

it('keeps the quotes around a single number', () => {
  const view = open('lpf("4|00")');
  const drag = startDrag(view, valueAtCursor(view));
  drag.move(500);
  drag.move(-6);
  drag.end();
  assert.equal(text(view), 'lpf("-6")');
  undo(view);
  assert.equal(text(view), 'lpf("400")');
});

describe('setWord', () => {
  it('replaces the word and keeps the quotes', () => {
    for (const [before, after] of [['lpshape("si|ne")', 'lpshape("saw")'], ["lpshape( 'si|ne' )", "lpshape( 'saw' )"]]) {
      const view = open(before);
      const value = valueAtCursor(view);
      assert.deepEqual(setWord(view, value, 'saw'), { ok: true });
      assert.equal(text(view), after);
      assert.deepEqual(setWord(view, value, 'tri'), { ok: false, reason: 'stale' });
      undo(view);
      assert.equal(text(view), before.replace('|', ''));
    }
  });
  it('refuses patterns', () => {
    const view = open('lpshape("<si|ne saw>")');
    assert.deepEqual(setWord(view, valueAtCursor(view), 'saw'), { ok: false, reason: 'read-only' });
  });
});

describe('adding a function', () => {
  const lastCall = (view) => readChains(view.state)[0].calls.at(-1);

  it('adds it once per drag, and undoes the whole addition', () => {
    const view = open('$: s("bd").lpf(4|00) // x');
    const drag = startAdd(view, lastCall(view), 'lpdepth');
    assert.equal(text(view), '$: s("bd").lpf(400) // x');
    drag.move(0.5);
    drag.move(1 / 3);
    assert.equal(text(view), '$: s("bd").lpf(400).lpdepth(0.333) // x');
    drag.end();
    assert.equal(undoDepth(view.state), 1);
    undo(view);
    assert.equal(text(view), '$: s("bd").lpf(400) // x');
    redo(view);
    assert.equal(text(view), '$: s("bd").lpf(400).lpdepth(0.333) // x');
  });
  it('leaves nothing behind when cancelled', () => {
    const view = open('s("bd").lpf(4|00)');
    const drag = startAdd(view, lastCall(view), 'lpdepth');
    drag.move(0.5);
    drag.cancel();
    assert.equal(text(view), 's("bd").lpf(400)');
    assert.equal(undoDepth(view.state), 0);
  });
  it('gives it its own line if the others have one', () => {
    const view = open('$: s("bd")\n    .lpf(4|00)\n$: s("hh")');
    addCall(view, lastCall(view), 'lpshape', '"saw"');
    assert.equal(text(view), '$: s("bd")\n    .lpf(400)\n    .lpshape("saw")\n$: s("hh")');
  });
  it('keeps a comment with its own line', () => {
    const view = open('s("bd")\n  .lpf(4|00) // warm');
    addCall(view, lastCall(view), 'lpsync', 2);
    assert.equal(text(view), 's("bd")\n  .lpf(400).lpsync(2) // warm');
  });
  it('refuses unfinished code and code that has moved', () => {
    const unfinished = open('s("bd").lpf(4|00');
    assert.equal(startAdd(unfinished, lastCall(unfinished), 'lpdepth'), null);
    const view = open('s("bd").lpf(4|00)');
    const call = lastCall(view);
    insert(view, 0, '$: ');
    assert.deepEqual(addCall(view, call, 'lpsync', 2), { ok: false, reason: 'stale' });
  });
  it('stops when someone types inside the addition', () => {
    const view = open('s("bd").lpf(4|00)');
    const drag = startAdd(view, lastCall(view), 'lpdepth');
    drag.move(0.5);
    insert(view, 26, '1');
    const typed = text(view);
    assert.deepEqual(drag.move(0.7), { ok: false, reason: 'stale' });
    drag.end();
    assert.equal(text(view), typed);
  });
});

it('marks its own changes as live, and undoing and redoing them, but not typing', () => {
  const seen = [];
  const watch = EditorView.updateListener.of((u) => {
    for (const tr of u.transactions) if (tr.docChanged) seen.push(isLiveChange(tr));
  });
  const view = open('lpf(4|00)', [watch]);
  const run = (action) => {
    seen.length = 0;
    action();
    return seen.length > 0 && (seen.every(Boolean) || (seen.some(Boolean) ? 'mixed' : false));
  };
  const drag = startDrag(view, valueAtCursor(view));
  assert.equal(run(() => drag.move(500)), true);
  assert.equal(run(() => drag.end()), true);
  assert.equal(run(() => insert(view, 0, 'x.')), false);
  assert.equal(run(() => undo(view)), false);
  assert.equal(run(() => undo(view)), true);
  assert.equal(run(() => redo(view)), true);
  assert.equal(run(() => redo(view)), false);
});

describe('formatNumber', () => {
  it('rounds to 3 decimals unless told otherwise', () => {
    assert.equal(formatNumber(812.34567), '812.346');
    assert.equal(formatNumber(812.34567, 0), '812');
    assert.equal(formatNumber(100, 0), '100');
    assert.equal(formatNumber(-0.0001), '0');
    assert.equal(formatNumber(1e20), '100000000000000000000');
  });
  it('keeps extra precision that was already in the code', () => {
    const view = open('lpf(0.0001|5)');
    setValue(view, valueAtCursor(view), 0.00025);
    assert.equal(text(view), 'lpf(0.00025)');
  });
});

describe('inside the real Strudel editor', () => {
  it('reads, drags and undoes', async () => {
    const { initEditor } = await import('@strudel/codemirror');
    let code;
    const view = initEditor({
      initialCode: '$: s("bd*4").lpf(400).lpsync(2)',
      root: document.body,
      onChange: (update) => (code = update.state.doc.toString()),
    });
    const { track, fn, value } = readAt(view.state, 18);
    assert.deepEqual([track.name, fn.name, value.number], ['$', 'lpf', 400]);
    const drag = startDrag(view, value);
    drag.move(700);
    drag.move(800);
    drag.end();
    assert.equal(code, '$: s("bd*4").lpf(800).lpsync(2)');
    undo(view);
    assert.equal(code, '$: s("bd*4").lpf(400).lpsync(2)');
    view.destroy();
  });
});
