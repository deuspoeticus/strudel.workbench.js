// What the radial view shows, read from the code: one ring for each track, with
// its notes and its filter LFOs. No DOM and no Strudel.
import { findCalls, readTracks, stringAt } from '../code/index.js';
import { describeFilterLfo, readFilterLfo } from '../lens/filter-lfo.js';

const CUTOFFS = ['lpf', 'cutoff', 'ctf', 'lp'];
const PITCHES = ['note', 'n', 'freq', 'chord', 'i'];
const SOUNDS = ['s', 'sound'];

/**
 * One ring for each track, the first track first: `{ title, from, to, muted, waves }`.
 * `waves` are its filter LFOs, as `{ lfo, from }`, with `from` on the filter in the code.
 * Code without any track plays as one pattern, so it gets one ring.
 */
export function readRings(state) {
  const tracks = readTracks(state);
  if (!tracks.length) {
    if (!state.doc.toString().trim()) return [];
    tracks.push({ name: '', title: 'Pattern', from: 0, to: state.doc.length });
  }
  const cutoffs = findCalls(state, CUTOFFS);
  return tracks.map(({ name, title, from, to }) => {
    const waves = new Map(); // by where the filter is, because lpf(1).lpf(2) is one filter
    for (const { fn } of cutoffs) {
      if (fn.from < from || fn.from > to) continue;
      const reading = readFilterLfo(state, fn.from);
      const lfo = reading && describeFilterLfo(reading).lfo;
      if (lfo?.active) waves.set(reading.from, { lfo, from: reading.from });
    }
    return { title, from, to, muted: /^_|_$/.test(name), waves: [...waves.values()] };
  });
}

/**
 * The notes of one cycle, sorted into the rings. Returns a list for each ring, of
 * `{ from, to, begin, end, lane, lanes, label, place }`:
 *
 * - `from` and `to`: the part of the cycle it takes, 0 to 1
 * - `begin` and `end`: the same in cycles, also outside this one
 * - `lane` and `lanes`: its place across the ring, from `laneOf`
 * - `place`: `{ from, to }` of the code that made it, or null if that can't be told
 */
export function readNotes(state, score, cycle, rings) {
  const lists = rings.map(() => []);
  const places = new Map();
  for (const note of score.notesIn(cycle)) {
    const track = note.track && score.locate(...note.track);
    // Without tracks there is one ring. With tracks, a note of none has no ring.
    const ring = note.track ? (track ? rings.findIndex(({ from, to }) => from <= track[0] && track[0] <= to) : -1) : rings.length === 1 ? 0 : -1;
    if (ring < 0) continue;
    const key = `${note.pitch !== null}:${note.locations.join()}`;
    if (!places.has(key)) places.set(key, findPlace(state, note, score.locate));
    const { at, of } = score.laneOf(note);
    lists[ring].push({
      from: Math.max(0, note.begin - cycle),
      to: Math.min(1, note.end - cycle),
      begin: note.begin,
      end: note.end,
      lane: at,
      lanes: of,
      label: note.label,
      place: places.get(key),
    });
  }
  return lists;
}

/**
 * Strudel knows every piece of a string that shaped a note, such as the `c2`,
 * the `8` and the `sawtooth` of `note("c2*8").s("sawtooth")`. The one that made
 * the note is the first piece in the string with its pitch, or with its sound if
 * it has no pitch.
 */
function findPlace(state, note, locate) {
  const pieces = [];
  for (const [from, to] of note.locations) {
    const now = locate(from, to);
    const string = now && stringAt(state, now[0]);
    if (string) pieces.push({ from: now[0], to: now[1], string });
  }
  const inside = (names) => pieces.find(({ string }) => string.inside.some((name) => names.includes(name)));
  const main =
    inside(note.pitch !== null ? PITCHES : SOUNDS) ??
    pieces.find(({ string }) => !string.inside.length) ?? // in a variable, or "c e".note()
    pieces.at(-1); // the string at the start of the chain, which Strudel lists last
  if (!main) return null;
  const { from, to } = pieces
    .filter(({ string }) => string.from === main.string.from)
    .reduce((a, b) => (b.from < a.from ? b : a));
  return { from, to };
}
