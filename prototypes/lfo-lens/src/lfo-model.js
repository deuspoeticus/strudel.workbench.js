// SPDX-License-Identifier: AGPL-3.0-or-later
// What Strudel's lowpass LFO does, as plain maths. No DOM, no parser.
//
// Ported from superdough 1.4.0:
//   createFilter, getParamLfo, getLfo  (helpers.mjs)
//   LFOProcessor, waveshapes           (worklets.mjs)
// test/browser.mjs compares this file with the real package. Run it after every Strudel upgrade.

export const SHAPES = ['tri', 'sine', 'ramp', 'saw', 'square'];
const SHAPE_INDEX = { tri: 0, triangle: 0, sine: 1, ramp: 2, saw: 3, square: 4 };

/** Which shapes lpskew changes. The others ignore it. */
export const usesSkew = (shape) => shape === 'tri' || shape === 'square';

const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

const waves = {
  tri: (p, skew) => (p >= skew ? (1 - p) / (1 - skew) : p / skew),
  sine: (p) => Math.sin(2 * Math.PI * p) * 0.5 + 0.5,
  ramp: (p) => p,
  saw: (p) => 1 - p,
  square: (p, skew) => (p >= skew ? 0 : 1),
};

/** The raw wave, 0 to 1, at a phase from 0 to 1. */
export const waveAt = (shape, phase, skew = 0.5) => waves[shape](phase, skew);

/** Strudel takes a name or a number. An unknown name quietly becomes a triangle. */
export function shapeName(value) {
  if (value === undefined) return 'tri';
  if (typeof value === 'number') return SHAPES[value % 5]; // undefined for 1.5 or -1: Strudel's LFO fails on those
  return SHAPES[SHAPE_INDEX[value] ?? 0];
}

/**
 * Turn the values written in the code into the LFO that Strudel would start.
 * @param {object} p   cutoff, depth, depthfrequency, dc, skew, shape, rate, sync. Leave out what the code leaves out.
 * @param {number} cps cycles per second
 */
export function resolveLfo(p, cps = 0.5) {
  const { cutoff } = p;
  const hz = p.sync !== undefined ? cps * p.sync : p.rate; // lpsync wins over lprate
  // lpdc is missing from this list in Strudel too: on its own it does not start an LFO
  const wanted = [p.depth, p.depthfrequency, p.skew, p.shape, hz].some((v) => v !== undefined);
  const depthHz = p.depthfrequency ?? (p.depth ?? 1) * cutoff; // lpdepthfrequency wins over lpdepth
  const shape = shapeName(p.shape);
  const frequency = hz ?? cps;
  return {
    cutoff,
    cps,
    active: wanted && depthHz !== 0,
    supported: shape !== undefined && frequency >= 0,
    shape,
    depthHz,
    dc: p.dc ?? -0.5,
    skew: p.skew ?? 0.5,
    hz: frequency,
    perCycle: frequency / cps,
    // Strudel keeps the moving cutoff between these two
    floor: 30,
    ceiling: 20000,
  };
}

/** Cutoff in Hz at a phase from 0 to 1. */
export function cutoffAtPhase(lfo, phase) {
  if (!lfo.active) return lfo.cutoff;
  const move = (waveAt(lfo.shape, phase, lfo.skew) + lfo.dc) * lfo.depthHz;
  return lfo.cutoff + clamp(move, lfo.floor - lfo.cutoff, lfo.ceiling - lfo.cutoff);
}

/**
 * Phase at a point in the song. A note starts its LFO at the phase that matches the note's position,
 * so at a steady tempo all notes share one long wave and it does not restart on each note.
 */
export function phaseAtCycle(lfo, cycle) {
  const x = cycle * lfo.perCycle;
  return x - Math.floor(x);
}

export const cutoffAtCycle = (lfo, cycle) => cutoffAtPhase(lfo, phaseAtCycle(lfo, cycle));

/** Highest and lowest points before Strudel's limits, and the middle between them. */
export function levels(lfo) {
  const at = (w) => lfo.cutoff + (w + lfo.dc) * lfo.depthHz;
  return { top: at(1), bottom: at(0), middle: at(0.5) };
}
