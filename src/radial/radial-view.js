// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the rings as square dots in Canvas 2D, and says which one was clicked. One turn is one
// cycle, clockwise from the top. It holds no musical data: update() tells it
// what the code says.
import { dotSize } from '../lens/dots.js';
import { cutoffAtCycle, levels } from '../lens/lfo-model.js';

const TURN = 2 * Math.PI;
const GAP = 3; // between rings, in px
const REACH = 5; // how far from an arc a click still counts, in px
const FINGER_REACH = 14;
const DENSE = 48; // waves in one turn, from where they are drawn as a band
const STEPS = 1440; // in one turn, for the shape of a wave
const THIN = 40; // px of a ring, below which its notes are finer and the dots smaller
const clamp = (n, a, b) => Math.min(Math.max(n, a), b);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {(target: { ring: number, note?: object, wave?: object }) => void} options.onPick a click, or Enter
 * @param {(target: object | null) => void} options.onHover the same under the mouse or the arrow keys
 * @param {() => Record<string, string>} options.colors  ink, dim, line, fill, accent
 */
export function createRadialView(canvas, { onPick, onHover, colors }) {
  const ctx = canvas.getContext('2d');
  let state = { rings: [], notes: [], focused: -1, cursor: null };
  let c = null;
  let time = 0;
  let W = 0;
  let H = 0;
  let hover = null;
  let keyed = null; // { ring, index } chosen with the keys. Index -1 is the ring itself.

  const angle = (part) => part * TURN - Math.PI / 2;

  /** Where a ring is: its edges, and the parts for the notes and for the wave. */
  function shape(index) {
    const outer = Math.min(W, H) / 2 - 6;
    const inner = outer * 0.2;
    const width = (outer - inner) / state.rings.length;
    const high = outer - index * width;
    const low = high - width + Math.min(GAP, width / 4);
    const split = state.rings[index].waves.length ? low + (high - low) * 0.62 : high;
    return { low, high, notes: [low, split], wave: [split, high] };
  }

  function noteRadii(ring, { lane, lanes }) {
    const [low, high] = shape(ring).notes;
    const room = (high - low) * 0.84;
    const whole = shape(ring);
    const least = whole.high - whole.low < THIN ? 4 : 6;
    const thick = Math.min(room, clamp(room / lanes, least, room / 2));
    const from = low + (high - low) * 0.08 + (lanes > 1 ? ((room - thick) * lane) / (lanes - 1) : (room - thick) / 2);
    return [from, from + thick];
  }

  /** The radius of a filter LFO's wave at a moment in cycles. */
  function waveRadius(ring, { lfo }, cycle) {
    const ends = levels(lfo);
    const [a, b] = [ends.top, ends.bottom].map((hz) => clamp(hz, lfo.floor, lfo.ceiling)).sort((x, y) => x - y);
    const [low, high] = shape(ring).wave;
    const level = b > a ? (cutoffAtCycle(lfo, cycle) - a) / (b - a) : 0.5;
    return low + (high - low) * (0.12 + 0.76 * level);
  }

  /** The radius of a filter LFO's line at every step of the turn, or the band it fills. */
  function waveLine(ring, wave, cycle) {
    const [low, high] = shape(ring).wave;
    if (wave.lfo.perCycle > DENSE) {
      const edge = (high - low) * 0.12;
      return { band: [low + edge, high - edge] };
    }
    // Just short of the end, where the next cycle's wave may begin with a jump
    const radii = Array.from({ length: STEPS + 1 }, (_, i) => waveRadius(ring, wave, cycle + Math.min(i / STEPS, 1 - 1e-6)));
    return { radii };
  }

  const isMarked = ({ place }) => !!place && !!state.cursor && place.from <= state.cursor.to && place.to >= state.cursor.from;
  const isKeyed = (ring, index) => document.activeElement === canvas && keyed?.ring === ring && keyed.index === index;

  // The dots: a small picture, one pixel for each, that is shown enlarged.
  const picture = document.createElement('canvas');
  const paint = picture.getContext('2d');
  let lines = null; // from `waveLine`, for every ring
  let grid = null; // { size, data, colors, radius, part } for the current size of the canvas

  function makeGrid(dpr, dot) {
    const size = 2 * Math.floor(Math.min(canvas.width, canvas.height) / dot / 2);
    if (grid?.size === size && grid.dot === dot) return;
    picture.width = picture.height = size;
    const data = paint.createImageData(size, size);
    grid = { size, dot, data, colors: new Uint32Array(data.data.buffer), radius: new Float32Array(size * size), part: new Float32Array(size * size) };
    for (let i = 0; i < size * size; i++) {
      const x = (((i % size) + 0.5 - size / 2) * dot) / dpr;
      const y = ((Math.floor(i / size) + 0.5 - size / 2) * dot) / dpr;
      grid.radius[i] = Math.hypot(x, y);
      grid.part[i] = (Math.atan2(y, x) / TURN + 1.25) % 1;
    }
  }

  /** A CSS colour as one number, the way the picture stores it. */
  const packed = new Map();
  function pack(color) {
    if (!packed.has(color)) {
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      packed.set(color, new Uint32Array(paint.getImageData(0, 0, 1, 1).data.buffer)[0]);
    }
    return packed.get(color);
  }

  function draw() {
    const dpr = globalThis.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H || !c) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.rings.length) return;

    const { low: lowest, high: ringTop } = shape(0);
    makeGrid(dpr, dotSize() * (ringTop - lowest < THIN ? 1 : 2));
    const { size, dot, colors: dots, radius, part } = grid;
    const wide = dot / dpr; // one dot in CSS pixels
    const [ink, dim, line, fill, accent] = [c.ink, c.dim, c.line, c.fill, c.accent].map(pack);
    const cycle = Math.floor(time);
    const first = shape(0).high;
    const last = shape(state.rings.length - 1).low;

    // The waves only change with the code, the cycle or the size, and not with the playhead
    const key = `${cycle} ${W} ${H}`;
    if (lines?.key !== key) lines = { key, rings: state.rings.map(({ waves }, ring) => waves.map((wave) => waveLine(ring, wave, cycle))) };

    const rings = state.rings.map((_, ring) => ({
      ...shape(ring),
      ground: hover?.ring === ring ? fill : line,
      edge: isKeyed(ring, -1) ? ink : ring === state.focused ? accent : 0,
      waves: lines.rings[ring],
      notes: (state.notes[ring] ?? []).map((note, index) => {
        const [low, high] = noteRadii(ring, note);
        const playing = state.playing && note.begin <= time && time < note.end;
        return {
          low, high, from: note.from,
          // A little shorter than the note, so that repeated notes stay apart
          to: note.to - Math.min((wide * 1.2) / high / TURN, (note.to - note.from) / 4),
          color: isMarked(note) ? accent : playing ? ink : dim,
          rim: playing || hover?.note === note || isKeyed(ring, index),
        };
      }),
    }));

    const now = (time - cycle) % 1;
    const pitch = rings.length > 1 ? first - rings[1].high : first; // from one ring to the next
    for (let i = 0; i < size * size; i++) {
      const r = radius[i];
      const turn = part[i];
      dots[i] = 0;
      if (r > first + 4 || r < last) continue;
      const fromHand = Math.abs(((turn - now + 1.5) % 1) - 0.5) * TURN * r;
      if (fromHand < wide * 0.75) { dots[i] = ink; continue; }
      const index = clamp(Math.floor((first - r) / pitch), 0, rings.length - 1);
      const ring = rings[index];
      if (r >= ring.low && r <= ring.high) dots[i] = dotColor(ring, r, turn, i);
    }

    function dotColor(ring, r, turn, i) {
      if (ring.edge && (r - ring.low < wide || ring.high - r < wide)) return ring.edge;
      for (const { low, high, from, to, color, rim } of ring.notes) {
        if (r < low || r > high || turn < from || turn > to) continue;
        const inside = Math.min(r - low, high - r, (turn - from) * TURN * r, (to - turn) * TURN * r);
        return rim && inside < wide ? ink : color;
      }
      const checked = ((i % size) + Math.floor(i / size)) % 2 ? fill : ring.ground;
      let ground = ring.ground;
      for (const { radii, band } of ring.waves) {
        if (band) {
          if (r > band[0] && r < band[1]) ground = checked;
          continue;
        }
        const reach = Math.max(1, Math.ceil(((wide / 2) / r / TURN) * STEPS));
        let least = Infinity;
        let most = 0;
        const step = Math.round(turn * STEPS);
        for (let n = Math.max(step - reach, 0); n <= Math.min(step + reach, STEPS); n++) {
          least = Math.min(least, radii[n]);
          most = Math.max(most, radii[n]);
        }
        if (r > least - wide / 2 && r < most + wide / 2) return dim; // white is for what sounds
        if (r < least && r > ring.wave[0]) ground = checked;
      }
      // Quarters of the cycle
      const fromQuarter = Math.abs(((turn * 4 + 0.5) % 1) - 0.5) * (TURN / 4) * r;
      return fromQuarter < wide / 2 + 0.01 ? 0 : ground;
    }

    paint.putImageData(grid.data, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const edge = (length) => Math.round((length - size * dot) / 2);
    ctx.drawImage(picture, edge(canvas.width), edge(canvas.height), size * dot, size * dot);
  }

  /** What is at a place on the page: a note, or else a wave, or else the ring. */
  function hit({ clientX, clientY, pointerType }) {
    const box = canvas.getBoundingClientRect();
    const x = clientX - box.left - W / 2;
    const y = clientY - box.top - H / 2;
    const r = Math.hypot(x, y);
    const part = (((Math.atan2(y, x) + Math.PI / 2) / TURN) % 1 + 1) % 1;
    const ring = state.rings.findIndex((_, index) => r >= shape(index).low - GAP / 2 && r <= shape(index).high + GAP / 2);
    if (ring < 0) return null;

    let best = null;
    let nearest = pointerType === 'touch' ? FINGER_REACH : REACH;
    for (const note of state.notes[ring] ?? []) {
      const [low, high] = noteRadii(ring, note);
      const across = Math.max(low - r, r - high, 0);
      const along = Math.max(note.from - part, part - note.to, 0) * TURN * r;
      const distance = Math.hypot(across, along);
      if (distance < nearest) [best, nearest] = [note, distance];
    }
    const inWave = r > shape(ring).wave[0];
    if (best && (!inWave || nearest === 0)) return { ring, note: best };
    const { waves } = state.rings[ring];
    if (!inWave || !waves.length) return { ring };
    const away = (wave) => Math.abs(waveRadius(ring, wave, Math.floor(time) + part) - r);
    return { ring, wave: waves.reduce((a, b) => (away(b) < away(a) ? b : a)) };
  }

  function keyTarget() {
    if (!state.rings[keyed?.ring]) return null;
    const note = state.notes[keyed.ring]?.[keyed.index];
    return note ? { ring: keyed.ring, note } : { ring: keyed.ring };
  }

  const listeners = {
    click(event) {
      const target = hit(event);
      if (!target) return;
      onPick(target);
      if (event.pointerType !== 'touch') return;
      // A finger can't hover, so say and mark what it hit
      keyed = { ring: target.ring, index: (state.notes[target.ring] ?? []).indexOf(target.note) };
      onHover(target);
      draw();
    },
    pointermove(event) {
      if (event.pointerType === 'touch') return;
      hover = hit(event);
      canvas.style.cursor = hover ? 'pointer' : '';
      onHover(hover);
      draw();
    },
    pointerleave() {
      hover = null;
      onHover(null);
      draw();
    },
    keydown(event) {
      if (!state.rings.length || event.ctrlKey || event.metaKey || event.altKey) return;
      const across = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      const along = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (across) {
        keyed = { ring: clamp((keyed?.ring ?? 0) + across, 0, state.rings.length - 1), index: -1 };
      } else if (along) {
        const ring = keyed?.ring ?? 0;
        const count = state.notes[ring]?.length ?? 0;
        if (count) keyed = { ring, index: keyed?.index >= 0 ? (keyed.index + along + count) % count : along > 0 ? 0 : count - 1 };
      } else if (event.key === 'Enter' && keyTarget()) onPick(keyTarget());
      else return;
      event.preventDefault();
      onHover(keyTarget());
      draw();
    },
    focus() {
      keyed = { ring: Math.max(state.focused, 0), index: -1 };
      onHover(keyTarget());
      draw();
    },
    blur() {
      onHover(null);
      draw();
    },
  };
  for (const [type, listener] of Object.entries(listeners)) canvas.addEventListener(type, listener);
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);

  return {
    /**
     * @param {object} next
     * @param {object[]} next.rings from `readRings`
     * @param {object[][]} next.notes from `readNotes`
     * @param {number} next.focused the ring that the cursor is in, or -1
     * @param {{ from: number, to: number } | null} next.cursor the selection in the code
     * @param {boolean} next.playing
     */
    update(next) {
      state = next;
      lines = null;
      c = colors();
      // What the mouse was on may be gone or replaced
      if (hover) hover = state.rings[hover.ring] ? { ring: hover.ring } : null;
      draw();
    },
    /** Moves the playhead. `cycles` is the time since the start, in cycles. */
    setTime(cycles) {
      time = cycles;
      draw();
    },
    destroy() {
      resize.disconnect();
      for (const [type, listener] of Object.entries(listeners)) canvas.removeEventListener(type, listener);
    },
  };
}
