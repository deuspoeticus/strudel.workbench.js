// Checks shared focus in the built app in Chromium: tiles that follow the cursor,
// pins, marks in the code and the keyboard. Silent, a few seconds.
//   npm run test:browser
import assert from 'node:assert/strict';
import { code, drag, finish, handle, page, setCode, shot } from './app-page.mjs';

const start = await code();

// ---- Focus: tiles follow the cursor, and a pinned one stays ----
const two = `${start}
pad: note("c3*4")
  .s("square")
  .lpf(900)
`;
const tiles = page.locator('section.tile');
const places = () => page.locator('section.tile .place').allTextContents();
const path = page.locator('.bar .path');
const moveTo = (text) => page.evaluate((anchor) => document.querySelector('.cm-content').cmTile.view.dispatch({ selection: { anchor } }), two.indexOf(text));
await setCode(two, two.indexOf('600'));
assert.equal(await path.textContent(), 'Track 1 › lpf › 600');
await page.getByRole('button', { name: 'Add tile' }).click();
assert.deepEqual(await places(), ['Track 1, line 5', 'Track 1, line 5']);
await moveTo('900');
assert.deepEqual(await places(), ['pad, line 20', 'pad, line 20'], 'every tile follows');
assert.equal(await path.textContent(), 'pad › lpf › 900');
assert.equal(await page.locator('.cm-focused-function').textContent(), 'lpf(900)');
assert.equal(await page.locator('.cm-focused-value').textContent(), '900');

// The controls that work with the one under the cursor
const group = () => page.locator('.cm-focused-group').allTextContents();
assert.deepEqual(await group(), [], 'a lone filter has no group');
await moveTo('6)');
assert.deepEqual(await group(), ['lpf(600)', 'lpq(6)', 'lpsync(1)', 'lpdepth(2)', 'lpshape("sine")']);
assert.equal(await page.locator('.bar .group').textContent(), 'Low-pass filter ×5');
await shot('group');
await moveTo('.4');
assert.deepEqual(await group(), ['attack(.2)', 'release(.4)'], 'not the gain, nor the other track');
await moveTo('900');

await tiles.first().getByRole('button', { name: 'Pin' }).click();
await moveTo('600');
assert.deepEqual(await places(), ['pad, line 20', 'Track 1, line 5'], 'the pinned tile stays');
assert.equal(await page.locator('.cm-pinned-line').count(), 3);
await shot('pinned');
await drag(await handle(0), 0, -40); // in the pinned tile, with the cursor on the bass
assert.notEqual(await code(), two);
assert.equal((await code()).replace(/lpf\(\d+\)\n$/, 'lpf(900)\n'), two, 'only the pinned sound changed');
await page.keyboard.press('Control+z');
assert.equal(await code(), two);

// Unfinished code above it, typed for real
await moveTo('$: note("<[c4');
await page.keyboard.press('Shift+F6'); // tile 1 -> rings
assert.equal(await page.evaluate(() => document.activeElement.closest('[data-tile]').dataset.tile), 'radial');
const keys = page.locator('footer');
assert.match(await keys.textContent(), /track.*note/);
await page.keyboard.press('F6');
assert.match(await keys.textContent(), /handle.*close/, 'the bottom line follows the keyboard');
await page.keyboard.press('F6'); // tile 1 -> tile 2
await page.keyboard.press('F6'); // tile 2 -> code
assert.ok(await page.evaluate(() => document.activeElement.classList.contains('cm-content')), 'F6 goes round to the code');
await page.keyboard.type('$: s("hh*8").gain(', { delay: 5 });
assert.equal((await places())[0], 'pad, line 20');
await page.keyboard.press('Control+z');
await setCode(two, two.indexOf('600'));
await page.getByText('The pinned sound was deleted').waitFor();
await page.locator('.cm-content').focus();
await page.keyboard.press('Control+z');
await page.waitForFunction(() => document.querySelector('section.tile .place')?.textContent.startsWith('pad'));

// ---- Tiles by keyboard ----
await setCode(two, two.indexOf('600'));
const inTile = () => page.evaluate(() => [...document.querySelectorAll('section.tile')].indexOf(document.activeElement.closest('section.tile')));
await page.locator('.cm-content').focus();
await page.keyboard.press('F6'); // code -> rings
await page.keyboard.press('F6');
assert.equal(await inTile(), 0);
await page.keyboard.press('p'); // it was pinned to deleted code
assert.deepEqual(await places(), ['Track 1, line 5', 'Track 1, line 5']);
await page.keyboard.press('p');
await moveTo('900');
assert.deepEqual(await places(), ['Track 1, line 5', 'pad, line 20']);
await page.keyboard.press('n');
assert.equal(await tiles.count(), 3);
assert.equal(await inTile(), 2);
await page.keyboard.press('Shift+F6');
assert.equal(await inTile(), 1);
await page.keyboard.press('x');
assert.equal(await tiles.count(), 2);
assert.equal(await inTile(), 1);
await page.keyboard.press('x');
await page.keyboard.press('x'); // the last one can't be closed
assert.equal(await tiles.count(), 1);
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowUp');
assert.notEqual(await code(), two, 'the wave still has its own keys');
await page.keyboard.press('Escape');
await page.keyboard.type('pnx');
assert.equal(await tiles.count(), 1, 'typing in the code is only typing');
await page.locator('.place').click();
assert.ok(await page.evaluate(() => document.activeElement.classList.contains('cm-content')));

await finish('focus checks passed');
