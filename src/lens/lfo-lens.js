// SPDX-License-Identifier: AGPL-3.0-or-later
// The drawn wave and its handles, in Canvas 2D. It holds no musical data:
// update() tells it what the code says, and it asks for changes through onEdit.
import { cutoffAtCycle, cutoffAtPhase, levels, usesSkew } from './lfo-model.js';

const clamp = (n, a, b) => Math.min(Math.max(n, a), b);
const tidy = (n, digits) => Number(n.toFixed(digits)) + 0; // + 0 turns -0 into 0
const TOPS = [200, 500, 1000, 2000, 5000, 10000, 20000];
const RATES = [1 / 16, 1 / 8, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 32, 48, 64];
const EXTREMES = { // phase of the highest and lowest point
  tri: (s) => [s, 0], sine: () => [0.25, 0.75], ramp: () => [0.999, 0], saw: () => [0, 0.999], square: (s) => [s / 2, (1 + s) / 2],
};
export const formatHz = (hz) => (Math.abs(hz) >= 1000 ? `${tidy(hz / 1000, 2)} kHz` : `${tidy(hz, hz < 10 ? 1 : 0)} Hz`);
const roundHz = (hz) => (hz < 1000 ? Math.round(hz) : Math.round(hz / 10) * 10);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {(edit: {key: string, value: number, phase: 'start'|'move'|'end'|'cancel'}) => void} options.onEdit
 * @param {() => Record<string, string>} options.colors  ink, dim, line, fill, accent, ground, font
 */
export function createLfoLens(canvas, { onEdit, colors }) {
  const ctx = canvas.getContext('2d');
  let state = null; // { lfo, params } from the last update
  let view = null; // what the axes show; kept still during a drag
  let log = false;
  let drag = null, hover = null, picked = null;
  let W = 0, H = 0;

  const box = () => ({ l: W < 520 ? 46 : 64, r: W - (W < 520 ? 24 : 40), t: 26, b: H - 78 });

  function fitView() {
    const { lfo } = state;
    const peak = Math.min(Math.max(lfo.cutoff, lfo.active ? levels(lfo).top : 0, lfo.active ? levels(lfo).bottom : 0), 20000);
    const top = TOPS.find((t) => t >= peak * 1.12) ?? 20000;
    let cycles = 1;
    const n = lfo.active ? lfo.perCycle : 1;
    if (n > 0) {
      while (cycles * n < 1 && cycles < 64) cycles *= 2;
      while (cycles * n > 16) cycles /= 2;
    }
    view = { top, cycles };
  }

  const LOW = 30;
  const y = (hz) => {
    const { t, b } = box();
    const f = log ? Math.log(Math.max(hz, LOW) / LOW) / Math.log(view.top / LOW) : hz / view.top;
    return b - f * (b - t);
  };
  const hzAt = (py) => {
    const { t, b } = box();
    const f = (b - py) / (b - t);
    return log ? LOW * (view.top / LOW) ** f : f * view.top;
  };
  const x = (cycle) => { const { l, r } = box(); return l + (cycle / view.cycles) * (r - l); };
  const cycleAt = (px) => { const { l, r } = box(); return ((px - l) / (r - l)) * view.cycles; };

  /** Every handle: where it is, which value it sets, and how a pointer position becomes a value. */
  function handles(s = state) {
    if (!s?.lfo) return [];
    const { lfo, params } = s;
    const { l, r, t, b } = box();
    const inY = (hz) => clamp(y(hz), t, b);
    const locked = (key) => !!params[key] && !params[key].editable;
    const out = [{
      id: 'cutoff', key: 'cutoff', label: 'Cutoff', x: l, y: inY(lfo.cutoff), axis: 'y', text: formatHz(lfo.cutoff),
      value: (px, py) => clamp(roundHz(hzAt(py)), 20, 20000), nudge: (d) => clamp(roundHz(lfo.cutoff + d * (lfo.cutoff < 1000 ? 10 : 100)), 20, 20000),
    }];
    const dkey = params.depthfrequency ? 'depthfrequency' : 'depth';
    const asDepth = (hz) => dkey === 'depth' ? tidy(hz / lfo.cutoff, 2) : roundHz(hz);
    const period = lfo.perCycle > 0 ? 1 / lfo.perCycle : 0;

    // Depth sits on whichever end of the wave is further from the cutoff
    const useTop = Math.abs(1 + lfo.dc) >= Math.abs(lfo.dc);
    const reach = useTop ? 1 + lfo.dc : lfo.dc;
    const sign = lfo.depthHz < 0 ? -1 : 1;
    const [hi, lo] = EXTREMES[lfo.shape](lfo.skew);
    const nth = period ? Math.floor(view.cycles / period / 2) : 0;
    const depthX = lfo.active && period ? x((nth + (useTop ? hi : lo)) * period) : (l + r) / 2;
    const max = dkey === 'depth' ? 20 : 20000;
    out.push({
      id: 'depth', key: dkey, label: 'Depth', axis: 'y', x: clamp(depthX, l, r),
      y: lfo.active ? inY(cutoffAtPhase(lfo, useTop ? hi : lo)) : inY(lfo.cutoff),
      text: dkey === 'depth' ? `${tidy(lfo.active ? lfo.depthHz / lfo.cutoff : 0, 2)} × cutoff` : formatHz(lfo.depthHz),
      value: (px, py) => sign * clamp(asDepth((sign * (hzAt(py) - lfo.cutoff)) / reach), 0, max),
      nudge: (d) => tidy((lfo.active ? asDepth(lfo.depthHz) : 0) + d * (dkey === 'depth' ? 0.05 : 10), 2),
    });
    if (lfo.active) {
      out.push({
        id: 'dc', key: 'dc', label: 'Offset', axis: 'y', x: r, y: inY(levels(lfo).middle), text: String(tidy(lfo.dc, 2)),
        value: (px, py) => clamp(tidy((hzAt(py) - lfo.cutoff) / lfo.depthHz - 0.5, 2), -2, 1), nudge: (d) => tidy(lfo.dc + d * 0.05, 2),
      });
      if (period) {
        const rkey = params.sync || !params.rate ? 'sync' : 'rate';
        const now = rkey === 'sync' ? lfo.perCycle : lfo.hz;
        out.push({
          id: 'rate', key: rkey, label: 'Speed', axis: 'x', x: clamp(x(period), l, r), y: b + 50,
          text: rkey === 'sync' ? `${tidy(now, 2)} per cycle` : `${tidy(now, 2)} Hz`,
          value: (px, py, fine) => {
            const n = clamp(1 / Math.max(cycleAt(px), 1e-4), 1 / 16, 64);
            if (rkey === 'rate') return Math.max(tidy(n * lfo.cps, 2), 0.01);
            return fine ? Math.max(tidy(n, 2), 0.01) : tidy(RATES.reduce((a, c) => (Math.abs(Math.log(c / n)) < Math.abs(Math.log(a / n)) ? c : a)), 4);
          },
          nudge: (d) => {
            if (rkey === 'rate') return Math.max(tidy(now + d * 0.1, 2), 0.01);
            return tidy((d > 0 ? RATES.find((c) => c > now + 1e-6) : RATES.findLast((c) => c < now - 1e-6)) ?? now, 4);
          },
        });
        if (usesSkew(lfo.shape)) out.push({
          id: 'skew', key: 'skew', label: lfo.shape === 'square' ? 'Width' : 'Skew', axis: 'x', x: clamp(x(lfo.skew * period), l, r), y: b + 22,
          text: String(tidy(lfo.skew, 2)),
          value: (px) => clamp(tidy(cycleAt(px) / period, 2), 0.01, 0.99), nudge: (d) => clamp(tidy(lfo.skew + d * 0.05, 2), 0.01, 0.99),
        });
      }
    }
    for (const h of out) h.locked = locked(h.key);
    return out;
  }

  function draw() {
    const dpr = globalThis.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!state?.lfo) return;
    const c = colors();
    const { lfo } = state;
    const { l, r, t, b } = box();
    ctx.font = `13px ${c.font}`;
    ctx.lineWidth = 1;

    // Frequency lines
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const marks = log ? [30, 100, 300, 1000, 3000, 10000, 20000].filter((m) => m <= view.top) : [0, 0.25, 0.5, 0.75, 1].map((f) => f * view.top);
    const cy = y(lfo.cutoff);
    for (const m of marks) {
      const py = Math.round(y(m)) + 0.5;
      ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(l, py); ctx.lineTo(r, py); ctx.stroke();
      if (Math.abs(py - cy) > 16) { ctx.fillStyle = c.dim; ctx.fillText(m >= 1000 ? `${tidy(m / 1000, 2)}k` : tidy(m, 1), l - 14, py); }
    }
    // Quarter-cycle lines
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const px = Math.round(l + ((r - l) * i) / 4) + 0.5;
      ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(px, t); ctx.lineTo(px, b); ctx.stroke();
    }
    ctx.fillStyle = c.dim; ctx.textAlign = 'right';
    ctx.fillText(view.cycles === 1 ? '1 cycle' : `${view.cycles} cycles`, r, t - 13);
    ctx.textAlign = 'left'; ctx.fillText('Hz', l, t - 13);

    // The wave, filled towards the cutoff line
    ctx.save();
    ctx.beginPath(); ctx.rect(l, t - 2, r - l, b - t + 4); ctx.clip();
    const path = () => {
      ctx.beginPath();
      for (let px = l; px <= r; px += 0.5) {
        const py = y(cutoffAtCycle(lfo, cycleAt(px)));
        px === l ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
    };
    path(); ctx.lineTo(r, cy); ctx.lineTo(l, cy); ctx.closePath();
    ctx.fillStyle = c.fill; ctx.fill();
    ctx.setLineDash([5, 5]); ctx.strokeStyle = c.ink; ctx.beginPath(); ctx.moveTo(l, cy); ctx.lineTo(r, cy); ctx.stroke(); ctx.setLineDash([]);
    path(); ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();

    const hs = handles();
    // Rulers under the wave: first period, and the corner inside it
    for (const h of hs.filter((h) => h.axis === 'x')) {
      ctx.strokeStyle = c.dim; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(l, h.y - 5); ctx.lineTo(l, h.y + 5); ctx.moveTo(l, h.y); ctx.lineTo(h.x, h.y); ctx.stroke();
      ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x, h.id === 'skew' ? y(cutoffAtPhase(lfo, lfo.skew * 0.999)) : b); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const h of hs) {
      const on = drag?.id === h.id || hover === h.id || (document.activeElement === canvas && picked === h.id);
      const R = on ? 9 : 7;
      ctx.beginPath(); ctx.arc(h.x, h.y, R, 0, 7);
      ctx.fillStyle = h.locked ? c.ground : c.accent; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = h.locked ? c.dim : c.ground; ctx.stroke();
      // Labels keep clear of the wave: plain for the rulers, on a patch for the rest
      const label = `${h.label} ${h.text}${h.locked ? ' (read-only)' : ''}`;
      const w = ctx.measureText(label).width;
      let lx = h.x + 16, ly = h.y;
      if (h.id === 'depth') { lx = h.x - w / 2; ly = h.y + (h.y - cy < 0 || h.y > b - 30 ? -20 : 20); if (ly < t + 8) ly = h.y + 22; }
      if (h.id === 'cutoff') ly = h.y + (h.y > b - 24 ? -20 : 20);
      if (h.id === 'dc') { lx = h.x - w - 16; ly = h.y + (h.y < t + 24 ? 20 : -20); }
      if (lx + w > W - 6) lx = h.x - w - 16;
      lx = Math.max(lx, 6);
      ctx.fillStyle = c.ground; ctx.globalAlpha = 0.86; ctx.fillRect(lx - 4, ly - 9, w + 8, 18); ctx.globalAlpha = 1;
      ctx.fillStyle = c.ink; ctx.textAlign = 'left'; ctx.fillText(label, lx, ly);
    }
  }

  const at = (e) => { const q = canvas.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
  const hit = (px, py, reach) => handles().map((h) => [Math.hypot(h.x - px, h.y - py), h]).filter(([d]) => d <= reach).sort((a, b) => a[0] - b[0])[0]?.[1];

  function finish(phase) {
    if (!drag) return;
    const { key, last, moved } = drag;
    drag = null;
    if (moved) onEdit({ key, value: last, phase });
    if (state?.lfo) fitView();
    draw();
  }
  const listeners = {
    pointerdown(e) {
      if (drag || e.button) return;
      const p = at(e), h = hit(...p, e.pointerType === 'touch' ? 30 : 18);
      if (!h || h.locked) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      // The handle is worked out once, from the values at the start, so a drag never chases itself
      drag = { pointer: e.pointerId, id: h.id, key: h.key, handle: h, dx: h.x - p[0], dy: h.y - p[1], moved: false };
      picked = h.id;
      draw();
    },
    pointermove(e) {
      const p = at(e);
      if (!drag) {
        const h = hit(...p, 18);
        canvas.style.cursor = !h ? '' : h.locked ? 'not-allowed' : h.axis === 'x' ? 'ew-resize' : 'ns-resize';
        if (hover !== (h?.id ?? null)) { hover = h?.id ?? null; draw(); }
        return;
      }
      if (e.pointerId !== drag.pointer) return; // another finger
      const value = drag.handle.value(p[0] + drag.dx, p[1] + drag.dy, e.shiftKey) + 0;
      if (!Number.isFinite(value) || value === drag.last) return;
      const phase = drag.moved ? 'move' : 'start';
      drag.moved = true; drag.last = value;
      onEdit({ key: drag.key, value, phase });
    },
    pointerup: (e) => { if (e.pointerId === drag?.pointer) finish('end'); },
    pointercancel: (e) => { if (e.pointerId === drag?.pointer) finish('cancel'); },
    pointerleave: () => { if (!drag && hover) { hover = null; draw(); } },
    keydown(e) {
      if (e.key === 'Escape' && drag) { e.preventDefault(); return finish('cancel'); }
      const list = handles().filter((h) => !h.locked);
      if (drag || !list.length) return;
      const i = list.findIndex((h) => h.id === picked);
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], move = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (step) picked = list[(Math.max(i, 0) + (i < 0 ? 0 : step) + list.length) % list.length].id;
      else if (move && i >= 0) {
        const value = list[i].nudge(move);
        onEdit({ key: list[i].key, value, phase: 'start' });
        onEdit({ key: list[i].key, value, phase: 'end' });
      } else return;
      e.preventDefault();
      announce(); draw();
    },
    focus() { picked ??= handles().find((h) => !h.locked)?.id ?? null; announce(); draw(); },
    blur: draw,
  };
  function announce() {
    const h = handles().find((k) => k.id === picked);
    canvas.setAttribute('aria-label', `Filter LFO wave. ${h ? `${h.label}, ${h.text}. ` : ''}Left and right arrows choose a handle, up and down change it.`);
  }
  for (const [type, fn] of Object.entries(listeners)) canvas.addEventListener(type, fn);
  // A finger on a handle drags it; anywhere else it still scrolls the page
  const holdTouch = (e) => { const h = e.touches.length === 1 && hit(...at(e.touches[0]), 30); if (h && !h.locked) e.preventDefault(); };
  canvas.addEventListener('touchstart', holdTouch, { passive: false });
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);

  return {
    /** Show this LFO. Pass lfo: null when the code can't be drawn. */
    update(next) {
      state = next;
      if (state?.lfo) { if (!drag || !view) fitView(); } else hover = null;
      if (document.activeElement === canvas) announce();
      draw();
    },
    setLog(on) { log = on; draw(); },
    redraw: draw,
    handles, // for tests
    destroy() {
      resize.disconnect();
      canvas.removeEventListener('touchstart', holdTouch);
      for (const [type, fn] of Object.entries(listeners)) canvas.removeEventListener(type, fn);
    },
  };
}
