// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the rings in Canvas 2D, and says which one was clicked. One turn is one
// cycle, clockwise from the top. It holds no musical data: update() tells it
// what the code says.
import { cutoffAtCycle, levels } from '../lens/lfo-model.js';

const TURN = 2 * Math.PI;
const GAP = 3; // between rings, in px
const REACH = 5; // how far from an arc a click still counts, in px
const FINGER_REACH = 14;
const DENSE = 48; // waves in one turn, from where they are drawn as a band
const clamp = (n, a, b) => Math.min(Math.max(n, a), b);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {(target: { ring: number, note?: object, wave?: object }) => void} options.onPick a click, or Enter
 * @param {(target: object | null) => void} options.onHover the same under the mouse or the arrow keys
 * @param {() => Record<string, string>} options.colors  ink, dim, line, fill, accent, ground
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
    const thick = Math.min(room, clamp(room / lanes, 4, room / 2));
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

  function ringPath(low, high, from = 0, to = 1) {
    ctx.beginPath();
    ctx.arc(0, 0, high, angle(from), angle(to));
    ctx.arc(0, 0, low, angle(to), angle(from), true);
    ctx.closePath();
  }

  function drawWave(ring, wave, cycle) {
    const { perCycle } = wave.lfo;
    const [low, high] = shape(ring).wave;
    if (perCycle > DENSE) {
      ringPath(low + (high - low) * 0.12, high - (high - low) * 0.12);
      ctx.fillStyle = c.fill;
      return ctx.fill();
    }
    const steps = Math.ceil(clamp(perCycle * 32, 360, 1440));
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      // Just short of the end, where the next cycle's wave may begin with a jump
      const part = Math.min(i / steps, 1 - 1e-6);
      const r = waveRadius(ring, wave, cycle + part);
      ctx.lineTo(Math.cos(angle(part)) * r, Math.sin(angle(part)) * r);
    }
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.arc(0, 0, low, angle(1), angle(0), true);
    ctx.closePath();
    ctx.fillStyle = c.fill;
    ctx.fill();
  }

  const isMarked = ({ place }) => !!place && !!state.cursor && place.from <= state.cursor.to && place.to >= state.cursor.from;
  const isKeyed = (ring, index) => document.activeElement === canvas && keyed?.ring === ring && keyed.index === index;

  function draw() {
    const dpr = globalThis.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H || !c) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!state.rings.length) return;
    ctx.translate(W / 2, H / 2);
    const cycle = Math.floor(time);

    for (const [ring, { waves }] of state.rings.entries()) {
      const { low, high } = shape(ring);
      ringPath(low, high);
      ctx.fillStyle = c.line;
      ctx.globalAlpha = hover?.ring === ring ? 0.6 : 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
      for (const wave of waves) drawWave(ring, wave, cycle);
    }

    // Quarters of the cycle
    const last = shape(state.rings.length - 1).low;
    const first = shape(0).high;
    ctx.strokeStyle = c.ground;
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const [x, y] = [Math.cos(angle(i / 4)), Math.sin(angle(i / 4))];
      ctx.beginPath();
      ctx.moveTo(x * last, y * last);
      ctx.lineTo(x * first, y * first);
      ctx.stroke();
    }

    for (const [ring, notes] of state.notes.entries()) {
      if (!state.rings[ring]) continue;
      for (const [index, note] of notes.entries()) {
        const [low, high] = noteRadii(ring, note);
        // A little shorter than the note, so that repeated notes stay apart
        const gap = Math.min(1.5 / high / TURN, (note.to - note.from) / 4);
        ringPath(low, high, note.from, note.to - gap);
        const playing = state.playing && note.begin <= time && time < note.end;
        ctx.fillStyle = isMarked(note) ? c.accent : playing ? c.ink : c.dim;
        ctx.fill();
        if (playing || hover?.note === note || isKeyed(ring, index)) {
          ctx.strokeStyle = c.ink;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    if (state.rings[state.focused]) outline(state.focused, c.accent, 1.5);
    if (state.rings[keyed?.ring] && isKeyed(keyed.ring, -1)) outline(keyed.ring, c.ink, 2);

    const now = angle(time - cycle);
    ctx.beginPath();
    ctx.moveTo(Math.cos(now) * last, Math.sin(now) * last);
    ctx.lineTo(Math.cos(now) * (first + 4), Math.sin(now) * (first + 4));
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function outline(ring, color, width) {
    const { low, high } = shape(ring);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const r of [low, high]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TURN);
      ctx.stroke();
    }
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
