// Plays the built app in Chromium, drags the filter lens and checks the code,
// the wave and the notes that Strudel starts. Real time, about half a minute.
//   npm run test:browser          (CHROME=/path/to/chrome to choose the browser)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

// Write down every filter LFO that Strudel starts, and listen to the output.
await page.addInitScript(() => {
  window.lfos = [];
  const Native = window.AudioWorkletNode;
  window.AudioWorkletNode = class extends Native {
    constructor(context, name, options) {
      super(context, name, options);
      if (name !== 'lfo-processor') return;
      const get = (key) => this.parameters.get(key).value;
      queueMicrotask(() => window.lfos.push({ at: performance.now(), hz: get('frequency'), depth: get('depth') }));
    }
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === this.context.destination && !window.tap && this.context instanceof AudioContext) {
      window.tap = this.context.createAnalyser();
      connect.call(this, window.tap);
    }
    return connect.call(this, to, ...rest);
  };
  window.loudness = () => {
    const data = new Float32Array(window.tap.fftSize);
    window.tap.getFloatTimeDomainData(data);
    return Math.max(...data.map(Math.abs));
  };
});
await page.goto(server.resolvedUrls.local[0]);

const lens = page.locator('.lens canvas');
const status = page.locator('header [role=status]');
const code = () => page.evaluate(() => document.querySelector('.cm-content').cmTile.view.state.doc.toString());
const setCode = (text, cursor = 0) =>
  page.evaluate(([insert, anchor]) => {
    const { view } = document.querySelector('.cm-content').cmTile;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor }, userEvent: 'input' });
  }, [text, cursor]);
const pixels = () => lens.evaluate((c) => c.toDataURL());
const lfosSince = (time) => page.evaluate((t) => window.lfos.filter((l) => l.at > t), time);
const now = () => page.evaluate(() => performance.now());
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

/** Orange handles, found by their colour: [x, y] from the left top of the page. */
async function handle(nth, axis = 'y') {
  const spots = await lens.evaluate((c) => {
    const { width, height } = c;
    const { data } = c.getContext('2d').getImageData(0, 0, width, height);
    const seen = new Uint8Array(width * height);
    const orange = (i) => data[i * 4] > 240 && data[i * 4 + 1] > 90 && data[i * 4 + 1] < 125 && data[i * 4 + 2] < 60;
    const found = [];
    for (let i = 0; i < seen.length; i++) {
      if (seen[i] || !orange(i)) continue;
      const todo = [i];
      seen[i] = 1;
      let n = 0, x = 0, y = 0;
      while (todo.length) {
        const j = todo.pop();
        n++; x += j % width; y += Math.floor(j / width);
        for (const k of [j - 1, j + 1, j - width, j + width]) if (k >= 0 && k < seen.length && !seen[k] && orange(k)) { seen[k] = 1; todo.push(k); }
      }
      if (n > 200) found.push([x / n / devicePixelRatio, y / n / devicePixelRatio]);
    }
    return found;
  });
  const box = await lens.boundingBox();
  spots.sort((a, b) => (axis === 'y' ? a[0] - b[0] : b[1] - a[1]));
  assert.ok(spots[nth], `handle ${nth} is on screen`);
  return [box.x + spots[nth][0], box.y + spots[nth][1]];
}
async function drag([x, y], dx, dy, { ms = 0, release = true } = {}) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(x + (dx * i) / 30, y + (dy * i) / 30);
    if (ms) await wait(ms / 30);
  }
  if (release) await page.mouse.up();
}

// ---- The lens follows the cursor ----
const start = await code();
await page.waitForFunction(() => document.querySelector('.lens h2').textContent.includes('line 5'));
await shot('start');
await setCode(start, 0);
await page.getByText('Put the cursor on a sound').waitFor();
await setCode(start, start.indexOf('lpsync'));
assert.equal(await page.locator('.stop').count(), 0);

// ---- Stopped: a drag changes the code only, as one undo step ----
await drag(await handle(0), 0, -40);
const dragged = await code();
assert.notEqual(dragged, start);
assert.equal(dragged.replace(/lpf\(\d+\)/, 'lpf(600)'), start, 'only the cutoff changed');
await page.keyboard.press('Control+z'); // the focus is on the lens now
assert.equal(await code(), start, 'one undo step');
assert.equal(await status.textContent(), 'Stopped');

// ---- Playing: a drag is heard without Update ----
await page.getByRole('button', { name: 'Play' }).click();
await page.waitForFunction(() => window.lfos.length > 4, null, { timeout: 20000 });
await wait(500);
assert.ok((await page.evaluate(() => window.loudness())) > 0.01, 'there is sound');
let since = await now();
await wait(1000);
const still = await lfosSince(since);
assert.ok(still.length >= 3 && still.every((l) => l.hz === 0.5 && l.depth === 1200), JSON.stringify(still));

since = await now();
await page.evaluate(() => {
  window.statuses = new Set();
  new MutationObserver(() => window.statuses.add(document.querySelector('header [role=status]').textContent))
    .observe(document.querySelector('header'), { subtree: true, characterData: true, childList: true });
});
await drag(await handle(0), 0, -50, { ms: 3000 });
await wait(700);
const during = await lfosSince(since);
const depths = new Set(during.map((l) => l.depth));
const cutoff = Number(/lpf\((\d+)\)/.exec(await code())[1]);
assert.ok(depths.size >= 6, `the drag was heard in ${depths.size} steps`);
assert.equal(during.at(-1).depth, cutoff * 2, 'the last note has the final value');
// 8 notes a cycle, 2 seconds a cycle: none lost, none doubled
const perSecond = during.length / ((during.at(-1).at - during[0].at) / 1000);
assert.ok(perSecond > 3.3 && perSecond < 5, `${perSecond.toFixed(2)} bass notes a second`);
assert.deepEqual(await page.evaluate(() => [...window.statuses]), [], 'the status never flickers');
console.log(`cutoff drag: ${during.length} notes, ${depths.size} different values, ends on ${cutoff} Hz`);
await shot('playing');

// Undo is heard too
since = await now();
await page.keyboard.press('Control+z');
await wait(900);
assert.equal(await code(), start);
assert.equal((await lfosSince(since)).at(-1).depth, 1200, 'undo is heard');

// Speed and shape
await drag(await handle(0, 'x'), -200, 0, { ms: 300 });
const sync = Number(/lpsync\(([\d.]+)\)/.exec(await code())[1]);
assert.ok(sync > 1);
await wait(900);
assert.equal((await lfosSince(since)).at(-1).hz, sync * 0.5, 'the new speed is heard');
await page.getByRole('button', { name: 'square' }).click();
assert.match(await code(), /lpshape\("square"\)/);

// ---- Unfinished typing elsewhere stays silent, and the drag is still heard ----
await page.locator('.cm-content').focus();
await page.keyboard.press('Control+Home');
await page.keyboard.type('// new line\n');
await page.keyboard.press('Control+End');
await page.keyboard.type('$: note("c5").s("sq', { delay: 5 });
const at = (await code()).indexOf('lpf');
await page.evaluate((anchor) => document.querySelector('.cm-content').cmTile.view.dispatch({ selection: { anchor } }), at);
assert.match(await status.textContent(), /edits not applied/);
since = await now();
await drag(await handle(0), 0, 30, { ms: 600 });
await wait(900);
const low = Number(/lpf\((\d+)\)/.exec(await code())[1]);
assert.equal((await lfosSince(since)).at(-1).depth, low * 2, 'heard next to unfinished code');
assert.match(await status.textContent(), /edits not applied/);
assert.equal(await page.locator('[role=alert]').count(), 0);
// Strudel outlines the notes that are playing, at the right place
const outlined = await page.evaluate(async () => {
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    for (const el of document.querySelectorAll('.cm-content [style*=outline]')) seen.add(el.textContent);
    await new Promise((r) => setTimeout(r, 50));
  }
  return [...seen];
});
assert.ok(outlined.length && outlined.every((t) => /^([a-g]b?\d|8|2|square|sawtooth|triangle)$/.test(t)), `outlined: ${outlined}`);

// ---- A missing control is added; patterns are left alone ----
await setCode('$: note("c2*8").s("sawtooth")\n  .lpf("600")\n', 35);
await drag(await handle(1), 0, -60);
assert.match(await code(), /\.lpf\("600"\)\n  \.lpdepth\([\d.]+\)\n$/);
await page.keyboard.press('Control+z');
assert.equal(await code(), '$: note("c2*8").s("sawtooth")\n  .lpf("600")\n');
const before = await pixels();
await page.getByLabel('Space by pitch').check();
assert.notEqual(await pixels(), before);
await page.getByLabel('Space by pitch').uncheck();
await setCode('$: note("c2*8").s("sawtooth").lpf("<400 800>")', 35);
await page.getByText('isn’t one fixed value here').waitFor();
await shot('pattern');

// ---- Stop stays stopped, also after a drag ----
await setCode(start, start.indexOf('lpf'));
await page.keyboard.press('Control+Enter');
await wait(500);
const [x, y] = await handle(0);
await drag([x, y], 0, -30, { release: false });
await page.keyboard.press('Control+.');
await page.mouse.move(x, y - 60);
await page.mouse.up();
await wait(600);
assert.equal(await status.textContent(), 'Stopped');

assert.deepEqual(errors, []);
console.log('app checks passed');
await page.setViewportSize({ width: 700, height: 600 });
await shot('small');
await browser.close();
await server.close();
