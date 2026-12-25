import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createScore } from '../src/radial/score.js';
import { readNotes, readRings } from '../src/radial/rings.js';
import { stateFrom } from './helpers.js';

const rings = (code) => readRings(stateFrom(`|${code}`));

/** Reads one note that Strudel made from these pieces of the code, listed as Strudel does. */
function placeOf(code, pieces, pitch = null) {
  const state = stateFrom(`|${code}`);
  const locations = pieces.map((piece) => [code.indexOf(piece), code.indexOf(piece) + piece.length]);
  const start = code.indexOf('$: ') + 3;
  const note = { track: [start, code.length], locations, begin: 0, end: 1, pitch, sound: 'x', label: '' };
  const score = createScore({ query: () => [note], locate: (from, to) => [from, to] });
  const { place } = readNotes(state, score, 0, readRings(state))[0][0];
  return place && code.slice(place.from, place.to);
}

describe('rings', () => {
  it('gives each track a ring, and code without tracks one', () => {
    assert.deepEqual(rings('$: s("a")\n_$: s("b")\nbass: s("c")').map(({ title, muted }) => [title, muted]), [
      ['Track 1', false],
      ['Track 2', true],
      ['bass', false],
    ]);
    assert.deepEqual(rings('note("c")').map(({ title }) => title), ['Pattern']);
    assert.deepEqual(rings('  \n'), []);
  });
  it('finds the filter LFOs of a track, also inside a stack', () => {
    const code = '$: stack(s("a").lpf(100).lpsync(2), s("b").lpf(200)).gain(1)\n$: s("c").lpf(300).lprate(3)';
    assert.deepEqual(rings(code).map(({ waves }) => waves.map(({ lfo }) => lfo.cutoff)), [[100], [300]]);
  });
  it('leaves out filters it can not read, and survives unfinished code', () => {
    assert.deepEqual(rings('$: s("a").lpf("<1 2>").lpsync(2)')[0].waves, []);
    assert.equal(rings('$: s("a").lpf(100\n$: note("c').length > 0, true);
    assert.equal(rings('$: s("a").lpf(100).lpf(200).lpsync(1)')[0].waves.length, 1);
  });
});

describe('the code that made a note', () => {
  it('is its pitch, not its speed or sound', () => {
    assert.equal(placeOf('$: note("c2*8").s("saw")', ['saw', 'c2', '8'], 36), 'c2');
    assert.equal(placeOf('$: s("saw").note("eb*2").room("<.1>")', ['.1', 'eb', '2', 'saw'], 40), 'eb');
    assert.equal(placeOf('$: n("0 [2 4]").scale("C:minor")', ['minor', 'C', '4'], 40), '4');
  });
  it('is the sound when there is no pitch', () => {
    assert.equal(placeOf('$: s("bd(3,8)").speed("2")', ['2', 'bd', '3', '8']), 'bd');
  });
  it('is a string in a variable', () => {
    assert.equal(placeOf('const m = "c4 e4"\n$: note(m).s("saw").room("1")', ['1', 'saw', 'e4'], 64), 'e4');
  });
  it('can be unknown', () => assert.equal(placeOf('$: note(60)', [], 60), null));
});

describe('notes', () => {
  const at = (begin, end, more) => ({ track: [3, 9], locations: [], begin, end, pitch: null, sound: 'x', label: '', ...more });
  const read = (notes, cycle, locate = (from, to) => [from, to], code = '|$: s("bd")\n$: s("hh")') => {
    const state = stateFrom(code);
    return readNotes(state, createScore({ query: (n) => notes.filter(({ begin, end }) => begin < n + 1 && end > n), locate }), cycle, readRings(state));
  };
  it('cuts long notes at the edges of the cycle', () => {
    const [[note]] = read([at(0.5, 3)], 1);
    assert.deepEqual([note.from, note.to, note.begin, note.end], [0, 1, 0.5, 3]);
  });
  it('follows its track when code moves, and goes when the track is deleted', () => {
    assert.deepEqual(read([at(0, 1)], 0, (from, to) => [from + 11, to + 11]).map((list) => list.length), [0, 1]);
    assert.deepEqual(read([at(0, 1)], 0, () => null).map((list) => list.length), [0, 0]);
  });
  it('puts higher notes further out, looking a few cycles ahead', () => {
    const [[note]] = read([at(0, 1, { pitch: 40 }), at(2, 3, { pitch: 52 })], 0);
    assert.deepEqual([note.lane, note.lanes], [0, 13]);
  });
  it('gives sounds without pitch a lane each', () => {
    const [list] = read([at(0, 0.5, { sound: 'bd' }), at(0.5, 1, { sound: 'sd' })], 0);
    assert.deepEqual(list.map(({ lane, lanes }) => [lane, lanes]), [[0, 2], [1, 2]]);
  });
});
