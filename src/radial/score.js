// The notes of the code that is playing, one cycle at a time. No DOM and no
// Strudel: src/lib/strudel.js passes the notes in as plain objects.

const FIRST_LOOK = 4; // cycles to look at for the lowest and highest note
const KEEP = 8; // cycles to remember

/**
 * One run of the code.
 *
 * @param {object} options
 * @param {(cycle: number) => object[]} options.query the notes that sound in one cycle, as
 *   `{ track, locations, begin, end, pitch, sound, label }`. `begin` and `end` are in cycles,
 *   `pitch` is a MIDI number or null, and `track` and `locations` are ranges in the code that ran.
 * @param {(from: number, to: number) => [number, number] | null} options.locate
 *   where a range of the code that ran is in the editor now
 */
export function createScore({ query, locate }) {
  const cycles = new Map();
  const lanes = new Map(); // track -> what its notes have been so far

  function look(cycle) {
    const notes = query(cycle);
    for (const { track, pitch, sound } of notes) {
      const key = keyOf(track);
      if (!lanes.has(key)) lanes.set(key, { low: Infinity, high: -Infinity, sounds: [] });
      const lane = lanes.get(key);
      if (pitch !== null) {
        lane.low = Math.min(lane.low, pitch);
        lane.high = Math.max(lane.high, pitch);
      } else if (!lane.sounds.includes(sound)) lane.sounds.push(sound);
    }
    return notes;
  }

  return {
    locate,
    /** The notes of one cycle, in order of time. */
    notesIn(cycle) {
      if (!cycles.has(cycle)) {
        // Look ahead once, so that the first notes don't move when a higher one comes.
        if (!cycles.size) for (let next = 1; next < FIRST_LOOK; next++) look(cycle + next);
        cycles.set(cycle, look(cycle).sort((a, b) => a.begin - b.begin));
        if (cycles.size > KEEP) cycles.delete(cycles.keys().next().value);
      }
      return cycles.get(cycle);
    },
    /**
     * Where a note goes across the width of its ring, as `{ at, of }`: lane `at`
     * out of `of`, from the inside out. Pitch decides, or else the kind of sound.
     */
    laneOf({ track, pitch, sound }) {
      const { low, high, sounds } = lanes.get(keyOf(track));
      const pitches = high >= low ? high - low + 1 : 0;
      return { at: pitch === null ? sounds.indexOf(sound) : sounds.length + pitch - low, of: sounds.length + pitches };
    },
  };
}

const keyOf = (track) => track?.[0] ?? null;
