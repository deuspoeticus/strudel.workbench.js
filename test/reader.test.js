import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { findCalls, readAt, readChains } from '../src/code/index.js';
import { stateFrom } from './helpers.js';

const read = (marked) => readAt(stateFrom(marked));

/** [function, value text, kind], which is what most tests care about. */
const brief = (marked) => {
  const found = read(marked);
  return found && [found.fn?.name ?? null, found.value?.text ?? null, found.value?.kind ?? null];
};

const table = (rows) => {
  for (const [marked, ...expected] of rows) {
    it(JSON.stringify(marked), () => assert.deepEqual(brief(marked), expected));
  }
};

describe('reader: chained calls', () => {
  table([
    ['s("b|d").lpf(400).gain(.5)', 's', '"bd"', 'pattern'],
    ['s("bd").l|pf(400).gain(.5)', 'lpf', null, null],
    ['s("bd").|lpf(400).gain(.5)', 'lpf', null, null],
    ['s("bd").lpf(|400).gain(.5)', 'lpf', '400', 'number'],
    ['s("bd").lpf(4|00).gain(.5)', 'lpf', '400', 'number'],
    ['s("bd").lpf(400|).gain(.5)', 'lpf', '400', 'number'],
    ['s("bd").lpf(400).gain(.|5)', 'gain', '.5', 'number'],
    ['s("bd")\n  .lpf(400)\n  .lpsync(|2)', 'lpsync', '2', 'number'],
    ['s("bd")?.lpf(4|00)', 'lpf', '400', 'number'],
  ]);

  it('gives exact positions', () => {
    const { fn, value } = read('s("bd").lpf(4|00)');
    assert.deepEqual(fn, { name: 'lpf', from: 8, to: 11 });
    assert.deepEqual(value, {
      index: 0, kind: 'number', text: '400', from: 12, to: 15, editable: true, number: 400,
    });
  });
});

describe('reader: nested calls and several values', () => {
  table([
    ['s("bd").lpf(sine.range(1|00, 2000).slow(4))', 'range', '100', 'number'],
    ['s("bd").lpf(sine.range(100, |2000).slow(4))', 'range', '2000', 'number'],
    ['s("bd").lpf(sine.range(100, 2000).slow(|4))', 'slow', '4', 'number'],
    ['s("bd").lpf(si|ne.range(100, 2000).slow(4))', 'lpf', 'sine.range(100, 2000).slow(4)', 'code'],
    ['s("bd").every(4, x => x.lpf(4|00))', 'lpf', '400', 'number'],
    ['f(1,|2)', 'f', '2', 'number'],
    ['f(1|,2)', 'f', '1', 'number'],
  ]);

  it('lists every value, counting skipped ones', () => {
    const { args } = read('f|(1, , "a b", x)');
    assert.deepEqual(args.map((a) => [a.index, a.text, a.editable]), [
      [0, '1', true], [2, '"a b"', false], [3, 'x', false],
    ]);
  });
});

describe('reader: number formats', () => {
  for (const [text, number] of [
    ['-400', -400], ['- 4', -4], ['+3', 3], ['-0.25', -0.25], ['-.5', -0.5], ['.5', 0.5],
    ['4.', 4], ['0.50', 0.5], ['0', 0], ['1_000', 1000], ['1e3', 1000], ['2.5E-3', 0.0025],
  ]) {
    it(`edits ${text}`, () => {
      const { value } = read(`lpf(|${text})`);
      assert.equal(value.text, text);
      assert.equal(value.number, number);
      assert.equal(value.editable, true);
    });
  }
  it('has a negative number under the cursor on either side of the minus', () => {
    assert.equal(read('lpf(-|400)').value.text, '-400');
    assert.equal(read('lpf(|-400)').value.text, '-400');
  });
  for (const text of ['0xff', '4n', '0400', '--4', '~4', '4 * 2', '(4)', '-/* x */4', '[4]', '{ a: 4 }', '...x', '-x']) {
    it(`leaves ${text} read-only`, () => {
      const { value } = read(`lpf(|${text})`);
      assert.equal(value.kind, 'code');
      assert.equal(value.text, text);
      assert.equal(value.editable, false);
    });
  }
});

describe('reader: strings', () => {
  table([
    ['lpf("<4|00 800>")', 'lpf', '"<400 800>"', 'pattern'],
    ['lpf("4|00 800")', 'lpf', '"400 800"', 'pattern'],
    ['lpf("4|00:5")', 'lpf', '"400:5"', 'pattern'],
    ['lpf("4|00*2")', 'lpf', '"400*2"', 'pattern'],
    ['lpf("~|")', 'lpf', '"~"', 'pattern'],
    ['lpf("0400|")', 'lpf', '"0400"', 'pattern'],
    ['lpf(`${x|}`)', 'lpf', '`${x}`', 'pattern'],
    ['lpf(`<4|00 800>`)', 'lpf', '`<400 800>`', 'pattern'],
    ["s('b|d')", 's', "'bd'", 'string'],
  ]);
  it('never marks a pattern or a plain string editable', () => {
    for (const code of ['lpf("<4|00 800>")', 'lpf(`4|00 800`)', "lpf('4|00')", 's("b|d")']) {
      assert.equal(read(code).value.editable, false, code);
    }
  });
  it('edits a single number in quotes, without the quotes', () => {
    for (const code of ['lpf("4|00")', 'lpf(`4|00`)', 'lpf(|"400")']) {
      const { value } = read(code);
      assert.deepEqual([value.kind, value.text, value.number, value.from, value.editable], ['number', '400', 400, 5, true], code);
    }
    assert.equal(read('lpf(" -0.|5 ")').value.from, 6);
    assert.equal(read('lpf(" -0.|5 ")').value.number, -0.5);
  });
  it('gives the word when there is only one', () => {
    assert.equal(read('lpshape("si|ne")').value.word, 'sine');
    assert.equal(read("lpshape('si|ne')").value.word, 'sine');
    assert.equal(read('lpshape("<si|ne tri>")').value.word, undefined);
    assert.equal(read('lpshape("si|ne').value.word, undefined);
  });
  it('works out sums, but does not edit them', () => {
    for (const [text, number] of [['120 / 4', 30], ['-(2 + 3) * 2', -10], ['3 - /* x */ 1', 2]]) {
      const { value } = read(`setcpm(|${text})`);
      assert.deepEqual([value.number, value.editable], [number, false], text);
    }
    for (const text of ['x', '4 * x', '4 *', '2 ** 3', 'sine.range(1, 2)']) {
      assert.equal(read(`setcpm(|${text})`).value.number, undefined, text);
    }
  });
});

describe('reader: comments', () => {
  table([
    ['lpf(/* cutoff */ 4|00 /* Hz */)', 'lpf', '400', 'number'],
    ['lpf(/* cut|off 9 */ 400)', 'lpf', null, null],
    ['s("bd")\n  // was .lpf(200)\n  .lpf(4|00) // louder', 'lpf', '400', 'number'],
    ['lpf(\n  // 300\n  4|00, // 500\n)', 'lpf', '400', 'number'],
  ]);
  it('ignores commented-out code', () => {
    assert.equal(read('// s("bd").lpf(4|00)'), null);
    assert.equal(read('/* lpf(4|00) */ s("bd")'), null);
    assert.equal(read('$: s("bd")\n  // .lpf(4|00)\n  .gain(1)').fn, null);
  });
});

describe('reader: unfinished code', () => {
  table([
    ['s("bd").lpf(4|00', 'lpf', '400', 'number'],
    ['lpf(4|00 gain(3)', 'lpf', '400', 'number'],
    ['s("bd").lpf(400\n  |\n$: s("hh")', 'lpf', null, null],
    ['s("bd").lpf(|', 'lpf', null, null],
    ['s("bd").lpf(|)', 'lpf', null, null],
    ['s("bd").lpf(400, |', 'lpf', null, null],
    ['s("bd").lpf(-|)', 'lpf', '-', 'code'],
    ['s("bd").lpf(4|00).', 'lpf', '400', 'number'],
    ['s("bd").lpf(4|00).gain(', 'lpf', '400', 'number'],
    ['s("bd").lpf("<4|00 800>', 'lpf', '"<400 800>', 'pattern'],
    ['stack(s("bd").lpf(4|00), s("hh"', 'lpf', '400', 'number'],
  ]);
  it('keeps neighbouring tracks working', () => {
    const found = read('$: s("bd").lpf(400\n$: s("hh").gain(.|5)');
    assert.equal(found.fn.name, 'gain');
    assert.equal(found.value.text, '.5');
    assert.equal(found.track.from, 19);
    assert.equal(read('$: s("bd").lpf(400\n|$: s("hh")').fn, null);
  });
  it('refuses to edit when the parser had to guess where a value ends', () => {
    for (const code of ['lpf(4|00 500)', 'lpf(4|00abc)', 'lpf(4|00 .gain(3)', 'lpf(1|e)']) {
      assert.notEqual(read(code)?.value?.editable, true, code);
    }
  });
  it('never throws, wherever typing stops and wherever the cursor is', () => {
    const code = '$: s("bd*4").lpf(-400.5, sine.range(1, 2)) // hi\n_drums: note(`c ${x(3)}`).every(4, x => x.gain(.5))';
    for (let end = 0; end <= code.length; end++) {
      const state = EditorState.create({ doc: code.slice(0, end), extensions: javascript() });
      for (let pos = 0; pos <= end; pos++) {
        const value = readAt(state, pos)?.value;
        if (value) assert.equal(state.sliceDoc(value.from, value.to), value.text);
      }
    }
  });
});

describe('reader: tracks', () => {
  it('names the track the cursor is in', () => {
    assert.deepEqual(read('$: s("bd").lpf(4|00)').track, { name: '$', from: 0, to: 19 });
    assert.equal(read('drums: s("bd").lpf(4|00)').track.name, 'drums');
    assert.equal(read('_$: s("bd").lpf(4|00)').track.name, '_$');
    assert.equal(read('s("bd").lpf(4|00)').track, null);
  });
  it('gives the track alone when the cursor is on no function', () => {
    const { track, fn, args, value } = read('dr|ums: s("bd")');
    assert.equal(track.name, 'drums');
    assert.deepEqual([fn, args, value], [null, [], null]);
  });
  it('returns null outside everything, and without JavaScript support', () => {
    assert.equal(read('|'), null);
    assert.equal(read('const cutoff = 4|00'), null);
    assert.equal(readAt(EditorState.create({ doc: 'lpf(400)' }), 5), null);
  });
  it('reads the end of a long document', () => {
    const found = read('$: s("bd").lpf(400)\n'.repeat(5000) + '$: s("hh").gain(.|5)');
    assert.equal(found.value.text, '.5');
  });
});

describe('readChains', () => {
  const chains = (marked) =>
    readChains(stateFrom(marked)).map(({ calls }) => calls.map(({ fn }) => fn.name).join(' '));

  it('lists the calls of the chain around the cursor, innermost first', () => {
    assert.deepEqual(chains('$: note("c2").s("saw").lpf(4|00).lpsync(1)'), ['note s lpf lpsync']);
    assert.deepEqual(chains('stack(s("bd"), note("c2").lpf(4|00)).gain(1)'), ['note lpf', 'stack gain']);
    assert.deepEqual(chains('s("bd").every(4, x => x.lpf(4|00).lpdepth(1)).gain(1)'), ['lpf lpdepth', 's every gain']);
    assert.deepEqual(chains('s("bd")\n  .lpf(400)|'), ['s lpf']);
    assert.deepEqual(chains('s("bd")\n\n|\n\ns("hh")'), []);
  });
  it('says where each call ends, and whether it is finished', () => {
    const [{ calls }] = readChains(stateFrom('s("bd").lpf(4|00).lpsync()'));
    assert.deepEqual(calls.map((c) => [c.to, c.finished, c.args.length]), [[7, true, 1], [16, true, 1], [25, true, 0]]);
    for (const code of ['s("bd").lpf(4|00', 's("bd").lpf(-|)', 's("bd").lpf(4|00 500)']) {
      assert.equal(readChains(stateFrom(code))[0].calls.at(-1).finished, false, code);
    }
  });
  it('gives the names mentioned inside a call, or before it', () => {
    const [{ calls }] = readChains(stateFrom('s("b|d").sometimes(x => x.lpf(200)).lpf.mul(2)'));
    assert.deepEqual(calls.map((c) => c.mentions), [[], ['x', 'lpf'], ['lpf']]);
  });
});

it('findCalls finds calls by name, in order', () => {
  const calls = findCalls(stateFrom('setcpm(30)\n// setcpm(1)\n$: s("bd|")\nsetcps(120/4)'), ['setcpm', 'setcps']);
  assert.deepEqual(calls.map((c) => [c.fn.name, c.args[0].number]), [['setcpm', 30], ['setcps', 30]]);
});
