// Runs the real superdough and the built page in Chromium.
//   CHROME=/path/to/chrome npm run test:browser
// 1. Strudel plays notes offline; we record what it adds to the filter's cutoff and compare it with lfo-model.js.
// 2. A mouse drags every handle, and the code and the wave are checked against each other.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { resolveLfo, cutoffAtCycle, waveAt } from '../../../src/lens/lfo-model.js';

const { outputFiles } = await build({ entryPoints: ['test/strudel-entry.js'], bundle: true, format: 'iife', globalName: 'SD', write: false, define: { 'import.meta.url': '"http://localhost/"' }, logLevel: 'error' });
const server = createServer((q, s) => {
  s.setHeader('content-type', q.url === '/sd.js' ? 'text/javascript' : 'text/html');
  s.end(q.url === '/sd.js' ? outputFiles[0].text : q.url === '/lens' ? readFileSync('../../public/lfo-lens/index.html') : '<!DOCTYPE html><script src="/sd.js"></script>');
}).listen(0);
const url = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });

// ---- 1. The shape against Strudel ----
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(url);
const cases = [];
for (const shape of ['tri', 'triangle', 'sine', 'ramp', 'saw', 'square', 0, 3, 7, 'nonsense', undefined])
  cases.push({ cutoff: 800, sync: 4, depth: 0.9, shape });
cases.push(
  { cutoff: 800, sync: 2, skew: 0.2 }, { cutoff: 800, sync: 2, skew: 0.85, shape: 'square' },
  { cutoff: 800, sync: 2, dc: 0 }, { cutoff: 800, sync: 2, dc: -1, shape: 'sine' }, { cutoff: 800, dc: 0 },
  { cutoff: 500, rate: 3, depthfrequency: 900, dc: 0, shape: 'square' }, { cutoff: 500, rate: 3, sync: 5, depth: 2, depthfrequency: 200 },
  { cutoff: 400, sync: 2, depth: 3, shape: 'sine' }, { cutoff: 15000, sync: 2, depth: 1.5 }, { cutoff: 800, sync: 2, depth: -0.7, shape: 'ramp' },
  { cutoff: 800 }, { cutoff: 800, sync: 4, depth: 0 }, { cutoff: 800, depth: 0.5 }, { cutoff: 800, sync: 0, depth: 1 }, { cutoff: 800, rate: 0.7, skew: 0.3 },
);
const NAMES = { cutoff: 'cutoff', sync: 'lpsync', rate: 'lprate', depth: 'lpdepth', depthfrequency: 'lpdepthfrequency', dc: 'lpdc', skew: 'lpskew', shape: 'lpshape' };
const runs = cases.flatMap((p) => [[0.5, 0], [0.6, 2.375]].map(([cps, cycle]) => ({ p, cps, cycle })));
const START = 0.1, LENGTH = 1.2, RATE = 48000;
let worst = 0, still = 0;
for (const { p, cps, cycle } of runs) {
  const value = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => [NAMES[k], v]));
  await page.goto(url); // superdough keeps one audio context for life, so start fresh
  const got = await page.evaluate(async ({ value, cps, cycle, START, LENGTH, RATE }) => {
    const ac = new OfflineAudioContext(2, Math.ceil((START + LENGTH + 0.5) * RATE), RATE);
    SD.setAudioContext(ac);
    const tap = ac.createChannelMerger(1);
    const filters = [];
    const connect = AudioNode.prototype.connect, make = BaseAudioContext.prototype.createBiquadFilter;
    BaseAudioContext.prototype.createBiquadFilter = function () { const f = make.call(this); filters.push(f); return f; };
    let taps = 0;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to === ac.destination) return to; // silence everything but the tap
      if (to instanceof AudioParam && filters.some((f) => f.frequency === to)) { taps++; connect.call(this, tap); }
      return connect.call(this, to, ...rest);
    };
    try {
      await SD.loadWorklets();
      SD.registerSynthSounds();
      await SD.superdough({ s: 'triangle', note: 40, ...value }, START, LENGTH, cps, cycle);
      connect.call(tap, ac.destination);
      const out = (await ac.startRendering()).getChannelData(0);
      return { taps, base: filters[0]?.frequency.value, data: Array.from(out.filter((_, i) => i % 16 === 0)) };
    } finally { AudioNode.prototype.connect = connect; BaseAudioContext.prototype.createBiquadFilter = make; }
  }, { value, cps, cycle, START, LENGTH, RATE });
  const lfo = resolveLfo(p, cps);
  const label = `${JSON.stringify(value)} cps ${cps} cycle ${cycle}`;
  assert.equal(got.taps, lfo.active ? 1 : 0, `LFO started? ${label}`);
  if (!lfo.active) { still++; continue; }
  // Strudel's LFO waits for the first 128-sample block after the note starts, so allow that delay (up to 2 blocks)
  let best = Infinity, lag = 0;
  for (let d = 0; d <= 256; d += 8) {
    let err = 0, n = 0;
    for (let i = Math.ceil((START * RATE + 512) / 16); i * 16 < (START + LENGTH) * RATE - 512; i++) {
      const at = (o) => cutoffAtCycle(lfo, cycle + ((i * 16 + o - d) / RATE - START) * cps) - lfo.cutoff;
      const e = Math.min(...[-16, 0, 16].map((o) => Math.abs(at(o) - got.data[i]))); // a jump may land a sample either side
      err = Math.max(err, e); n++;
    }
    if (err < best) { best = err; lag = d; }
  }
  const share = best / Math.abs(lfo.depthHz);
  worst = Math.max(worst, share);
  assert.ok(share < 0.005, `${label}: off by ${(share * 100).toFixed(2)}% of the depth (lag ${lag})`);
}
console.log(`Strudel comparison: ${runs.length} notes, ${still} with no LFO in both, largest difference ${(worst * 100).toFixed(4)}% of the depth`);
assert.equal(waveAt('tri', 0.25, 0.5), 0.5);

// ---- 2. The page ----
const lens = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = [];
lens.on('pageerror', (e) => errors.push(e.message));
await lens.route(/fonts\.g/, (r) => r.abort());
await lens.goto(`${url}/lens`);
const code = () => lens.evaluate(() => lfoLensDemo.editor.state.doc.toString());
const setCode = (c, at = 0) => lens.evaluate(([c, at]) => { const e = lfoLensDemo.editor; e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: c }, selection: { anchor: at } }); }, [c, at]);
const handles = () => lens.evaluate(() => lfoLensDemo.lens.handles().map(({ id, x, y, text, locked }) => ({ id, x, y, text, locked })));
const pixels = () => lens.evaluate(() => document.getElementById('wave').toDataURL());
async function drag(id, dx, dy, { release = true } = {}) {
  await lens.locator('#wave').scrollIntoViewIfNeeded();
  const b = await lens.locator('#wave').boundingBox();
  const h = (await handles()).find((k) => k.id === id);
  await lens.mouse.move(b.x + h.x, b.y + h.y); await lens.mouse.down();
  for (let i = 1; i <= 10; i++) await lens.mouse.move(b.x + h.x + (dx * i) / 10, b.y + h.y + (dy * i) / 10);
  if (release) await lens.mouse.up();
}
const START_CODE = 'setcpm(30)\ns("sawtooth").lpf(800).lpsync(4).lpdepth(0.9).lpshape("tri")';
for (const [id, dx, dy, name] of [['cutoff', 0, 40, 'lpf'], ['depth', 0, 30, 'lpdepth'], ['rate', 90, 0, 'lpsync'], ['skew', 40, 0, 'lpskew'], ['dc', 0, -40, 'lpdc']]) {
  await setCode(START_CODE);
  const before = await pixels();
  await drag(id, dx, dy);
  const after = await code();
  const strip = (c) => c.replace(new RegExp(`\\.${name}\\([^)]*\\)`), '');
  assert.notEqual(after, START_CODE, id);
  assert.equal(strip(after), strip(START_CODE), `${id} changed only ${name}: ${after}`);
  assert.notEqual(await pixels(), before, `${id} redrew`);
  await lens.click('#undo');
  assert.equal(await code(), START_CODE, `${id}: one undo step`);
  await lens.click('#redo');
  assert.equal(await code(), after, `${id}: redo`);
  console.log(`drag ${id.padEnd(6)} ${after.match(new RegExp(`\\.${name}\\([^)]*\\)`))[0]}`);
}
// The handle ends up under the pointer
await setCode(START_CODE);
const h0 = (await handles()).find((h) => h.id === 'depth');
await drag('depth', 0, 35, { release: false });
const h1 = (await handles()).find((h) => h.id === 'depth');
assert.ok(Math.abs(h1.y - (h0.y + 35)) < 3, `handle follows the pointer: ${h1.y - h0.y}`);
await lens.keyboard.press('Escape'); await lens.mouse.up();
assert.equal(await code(), START_CODE, 'Escape cancels');
// Typing changes the wave, unfinished code hides it, patterns are left alone
const p0 = await pixels();
await lens.evaluate((n) => lfoLensDemo.editor.dispatch({ selection: { anchor: n } }), START_CODE.indexOf('800') + 3);
await lens.focus('.cm-content'); await lens.keyboard.press('Backspace'); await lens.keyboard.type('5');
assert.ok((await code()).includes('lpf(805)')); assert.notEqual(await pixels(), p0, 'typing redraws');
await setCode('s("sawtooth").lpf(80'); assert.match(await lens.textContent('#stop'), /finished/);
await setCode('s("sawtooth").lpf("<400 800>")'); assert.match(await lens.textContent('#stop'), /pattern/); assert.equal((await handles()).length, 0);
await setCode('s("sawtooth").lpf(300*2).lpsync(2)'); assert.equal((await handles()).find((h) => h.id === 'cutoff').locked, true);
await setCode('s("sawtooth").lpf(600)'); await lens.click('#shapes button[value=saw]'); assert.equal(await code(), 's("sawtooth").lpf(600).lpshape("saw")');
await setCode('s("sawtooth").lpf(600)'); await drag('depth', 0, -60); assert.match(await code(), /\.lpf\(600\)\.lpdepth\(\d/);
await setCode('s("sawtooth").lpf(500).lprate(3).lpdepthfrequency(900)'); await drag('depth', 0, 30); await drag('rate', 60, 0); assert.match(await code(), /^s\("sawtooth"\)\.lpf\(500\)\.lprate\([\d.]+\)\.lpdepthfrequency\(\d+\)$/);
await setCode(START_CODE); await lens.focus('#wave'); await lens.keyboard.press('ArrowUp'); assert.match(await code(), /lpsync\(5\)/); // Speed was the last handle used
assert.deepEqual(errors, []);
console.log('page checks passed');

const shots = process.env.SHOTS;
if (shots) {
  mkdirSync(shots, { recursive: true });
  for (const [name, w, h, scheme] of [['wide', 1100, 860, 'light'], ['dark', 720, 860, 'dark'], ['phone', 390, 900, 'light']]) {
    await lens.setViewportSize({ width: w, height: h }); await lens.emulateMedia({ colorScheme: scheme });
    for (const ex of ['Triangle', ...(name === 'wide' ? ['Pulse in Hz', 'Hits the limit', 'Pattern'] : [])]) {
      await lens.selectOption('#example', 'Two tracks'); await lens.selectOption('#example', ex); await lens.waitForTimeout(100);
      await lens.screenshot({ path: `${shots}/${name}-${ex.replaceAll(' ', '')}.png` });
    }
    const over = await lens.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `no sideways scroll at ${w}`);
  }
}
await browser.close(); server.close();
