// Checks the built app at the size of a phone, with touch: the layout both ways
// up, dragging, tapping, and what happens when the on-screen keyboard opens.
// Chromium only, so Safari's own keyboard is imitated.
//   npm run test:browser
import assert from 'node:assert/strict';
import { code, finish, handle, page, setCode, shot, wait } from './app-page.mjs';

page.setDefaultTimeout(8000);
const start = await code();
const cdp = await page.context().newCDPSession(page);
const touch = (type, ...points) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
async function swipe([x, y], dx, dy) {
  await touch('touchStart', [x, y]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [x + (dx * i) / 10, y + (dy * i) / 10]);
  await touch('touchEnd');
  await wait(400); // Chromium takes a tap right after a swipe for a way to stop the swipe
}
const box = (selector) => page.locator(selector).first().boundingBox();
const button = (name) => page.getByRole('button', { name, exact: true });
const typing = () => page.evaluate(() => document.activeElement.classList.contains('cm-content'));
const head = () => page.evaluate(() => document.querySelector('.cm-content').cmTile.view.state.selection.main.head);
const PANEL = 'section[aria-label="Visual panel"]';

/** Nothing sticks out at the sides, and every button in view is big enough for a finger. */
async function fits() {
  const wrong = await page.evaluate(() => {
    const out = [];
    for (const element of document.querySelectorAll('button, canvas, header')) {
      const { left, right, width, height } = element.getBoundingClientRect();
      if (!width) continue;
      const name = element.ariaLabel || element.textContent.trim().slice(0, 20) || element.tagName;
      if (left < 0 || right > innerWidth + 0.5) out.push(`${name} sticks out`);
      if (element.matches('button:not(.place)') && (width < 40 || height < 40)) out.push(`${name} is ${width} by ${height}`);
    }
    return out;
  });
  assert.deepEqual(wrong, []);
}

// ---- Upright: the code above the visuals ----
await fits();
let [editor, panel] = [await box('.editor'), await box(PANEL)];
assert.ok(editor.width === 390 && panel.width === 390 && editor.y + editor.height < panel.y);
await shot('phone');
await page.setViewportSize({ width: 320, height: 568 });
await fits();
await page.setViewportSize({ width: 390, height: 664 });

// ---- A finger on a handle drags it. A second one changes nothing. ----
const cutoff = await handle(0);
await touch('touchStart', cutoff);
await touch('touchMove', [cutoff[0], cutoff[1] - 15]);
const once = await code();
assert.notEqual(once, start);
await touch('touchStart', [cutoff[0], cutoff[1] - 15], [250, cutoff[1] + 40]);
await touch('touchMove', [cutoff[0], cutoff[1] - 15], [250, cutoff[1] + 10]);
assert.equal(await code(), once);
await touch('touchMove', [cutoff[0], cutoff[1] - 30], [250, cutoff[1] + 10]);
await touch('touchEnd');
assert.equal((await code()).replace(/lpf\(\d+\)/, 'lpf(600)'), start, 'only the cutoff changed');
assert.equal(await page.locator(PANEL).evaluate((p) => p.scrollTop), 0, 'the panel stayed where it was');
await button('Undo').tap();
assert.equal(await code(), start, 'a drag is one step');
await button('Redo').tap();
assert.notEqual(await code(), start);
await button('Undo').tap();

// Anywhere else on the wave, it scrolls
await swipe([200, cutoff[1] + 60], 0, -80);
await page.waitForFunction((selector) => document.querySelector(selector).scrollTop > 40, PANEL);
await button('square').tap();
assert.match(await code(), /lpshape\("square"\)/);
await button('Undo').tap();

// ---- Tracks: a tap goes to the code, and leaves the keyboard closed ----
await button('Tracks').tap();
await page.waitForFunction(() => /Tap an arc/.test(document.querySelector('.radial header p').textContent));
await fits();
await shot('phone-tracks');
const rings = await box('.radial canvas');
const [cx, cy, outer] = [rings.x + rings.width / 2, rings.y + rings.height / 2, Math.min(rings.width, rings.height) / 2 - 6];
// The note of the outer ring at 5/16 of the turn
const turn = (5 / 16) * 2 * Math.PI - Math.PI / 2;
await page.touchscreen.tap(cx + Math.cos(turn) * outer * 0.72, cy + Math.sin(turn) * outer * 0.72);
assert.match(await page.locator('.radial header p').textContent(), /^eb2, sawtooth, Track 1, line 3$/);
assert.equal(start.slice(await head()).slice(0, 3), 'eb2');
assert.equal(await typing(), false);
await page.locator('.radial li button').nth(1).tap();
assert.equal(start.slice(await head()).slice(0, 8), '$: note(');
assert.equal(await typing(), false);

// ---- Tiles ----
await button('Add tile').tap();
assert.equal(await page.locator('section.tile:visible').count(), 2, 'adding one shows the filters');
await button('Close').last().tap();

// ---- The split ----
const divider = await box('.divider');
await swipe([195, divider.y + 12], 0, 100);
assert.ok(Math.abs((await box('.divider')).y - divider.y - 100) < 3);
await swipe([195, divider.y + 112], 0, -100);

// ---- The keyboard: only the code stays, and it comes back after ----
await page.locator('.cm-line').nth(3).tap();
await page.waitForFunction(() => document.activeElement.classList.contains('cm-content'));
assert.ok(await page.locator(PANEL).isVisible(), 'a keyboard of its own leaves room for both');
await page.setViewportSize({ width: 390, height: 340 }); // as Chrome on Android does
await page.locator(PANEL).waitFor({ state: 'hidden' });
editor = await box('.editor');
assert.ok(editor.y + editor.height === 340 && editor.height > 270);
await shot('phone-typing');
await page.keyboard.type('// hi');
await button('Undo').tap();
assert.ok(await typing(), 'Undo keeps the keyboard open');
await page.evaluate(() => document.activeElement.blur());
await page.setViewportSize({ width: 390, height: 664 });
await page.locator(PANEL).waitFor();

// Safari covers the page and pushes it up
await page.evaluate(() => {
  Object.defineProperties(visualViewport, { height: { value: 330, configurable: true }, offsetTop: { value: 120, configurable: true } });
  visualViewport.dispatchEvent(new Event('resize'));
});
const app = await box('.app');
assert.deepEqual([app.y, app.height], [120, 330]);
await page.evaluate(() => {
  delete visualViewport.height;
  delete visualViewport.offsetTop;
  visualViewport.dispatchEvent(new Event('resize'));
});
assert.equal((await box('.app')).height, 664);

// ---- The links ----
const source = page.getByRole('link', { name: 'Source' });
assert.equal(await source.isVisible(), false);
await button('More').tap();
assert.ok(await source.isVisible());
await shot('phone-menu');
await page.touchscreen.tap(260, 26);
await source.waitFor({ state: 'hidden' });

// ---- Play ----
await setCode(start, start.indexOf('lpf'));
await button('Play').tap();
await page.getByText('Playing', { exact: true }).waitFor();
await setCode(start.replace('600', '700'), 0);
await page.getByText('Edits not applied').waitFor();
await button('Update').tap();
await page.getByText('Playing', { exact: true }).waitFor();
await fits();
await wait(300);
await button('Stop').tap();
await page.getByText('Stopped', { exact: true }).waitFor();

// ---- On its side: next to each other ----
await page.setViewportSize({ width: 750, height: 342 });
[editor, panel] = [await box('.editor'), await box(PANEL)];
assert.ok(editor.y === panel.y && editor.x + editor.width < panel.x);
await fits();
await shot('phone-side');

await finish('phone checks passed');
