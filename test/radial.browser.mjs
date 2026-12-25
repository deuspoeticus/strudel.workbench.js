// Checks the rings in the built app in Chromium: clicks on arcs and waves, the
// marks for the cursor, the keys and the playhead. Plays for a few seconds.
//   npm run test:browser
import assert from 'node:assert/strict';
import { code, errors, finish, page, setCode, shot, wait } from './app-page.mjs';

page.setDefaultTimeout(8000);
const canvas = page.locator('.radial canvas');
const said = () => page.locator('.radial header p').textContent();
const status = page.locator('header [role=status]');
/** The text right after the cursor. */
const after = (length) =>
  page.evaluate((n) => {
    const { state } = document.querySelector('.cm-content').cmTile.view;
    const { head } = state.selection.main;
    return state.sliceDoc(head, head + n);
  }, length);
const ready = () => page.waitForFunction(() => /One turn/.test(document.querySelector('.radial header p').textContent));

/** Moves the mouse from the edge to the middle, at a part of the turn, until the text matches. */
async function find(part, pattern) {
  const box = await canvas.boundingBox();
  const turn = part * 2 * Math.PI - Math.PI / 2;
  for (let r = box.height / 2; r > 10; r -= 2) {
    const spot = (at) => [box.x + box.width / 2 + Math.cos(turn) * at, box.y + box.height / 2 + Math.sin(turn) * at];
    await page.mouse.move(...spot(r));
    // A little further in, because clicks are rounded to whole pixels
    if (pattern.test(await said())) return spot(r - 3);
  }
  assert.fail(`${pattern} is not at ${part}`);
}
const clickOn = async (part, pattern) => page.mouse.click(...(await find(part, pattern)));

// ---- Before the first Play ----
await ready();
assert.equal(await status.textContent(), 'Stopped');
assert.deepEqual(await page.locator('.radial .title').allTextContents(), ['Track 1', 'Track 2']);
await clickOn(5 / 16, /^eb2, sawtooth, Track 1, line 3$/);
assert.equal(await after(3), 'eb2');
assert.ok(await page.evaluate(() => document.activeElement.classList.contains('cm-content')));
await clickOn(0.4, /^g4, triangle, Track 2/);
assert.equal(await after(10), 'g4] [bb3,d');
assert.equal(await page.locator('.radial [aria-current] .title').textContent(), 'Track 2');
await clickOn(0.4, /filter LFO, line 5/);
assert.equal(await after(8), 'lpf(600)');
await page.locator('.radial li button').nth(1).click();
assert.equal(await after(8), '$: note(');

// ---- Typing above moves the places along, and a new track has an empty ring ----
const start = await code();
await page.locator('.cm-content').focus();
await page.keyboard.press('Control+Home');
await page.keyboard.type('// one\n// two\n');
await clickOn(1 / 16, /^c2, sawtooth, Track 1, line 5$/);
assert.equal(await after(2), 'c2');
await page.keyboard.press('Control+End');
await page.keyboard.type('$: s("sine*4").note(', { delay: 5 });
assert.equal(await page.locator('.radial li').count(), 3);
await page.mouse.move(5, 400);
assert.match(await said(), /Press Play/);
await find(1 / 16, /^c2, sawtooth, Track 1, line 5$/);

// ---- Playing ----
const all = `setcps(1)
const tune = "c4 e4"
drums: s("sbd*4, white(3,8)").decay(.05)
$: note(tune).s("sine").room("<.1 .2>")
_$: note("c5").s("square")
$: stack(note("c2*2").s("sawtooth").lpf(500).lprate(8), note(60).s("sine").struct("x ~"))
all(x => x.gain(.3))
`;
await setCode(all, all.indexOf('tune)'));
await page.getByRole('button', { name: 'Play' }).click();
await page.waitForFunction(() => document.querySelector('header [role=status]').textContent === 'Playing', null, { timeout: 20000 });
await ready();
assert.deepEqual(await page.locator('.radial .title').allTextContents(), ['drums', 'Track 2', 'Track 3', 'Track 4']);
assert.equal(await page.locator('.radial .line').nth(2).textContent(), 'muted');
await clickOn(0.7, /^e4, sine, Track 2, line 2$/);
assert.equal(await after(3), 'e4"');
await clickOn(1 / 16, /^white, drums/);
assert.equal(await after(5), 'white');
await clickOn(0.1, /^note 60, sine/);
await clickOn(0.1, /Track 4, filter LFO/);
assert.equal(await after(8), 'lpf(500)');
const look = () => canvas.evaluate((c) => c.toDataURL());
const before = await look();
await wait(200);
assert.notEqual(await look(), before, 'the playhead moves');
await shot('rings');

// A run that fails leaves the notes that still play
await page.keyboard.press('Control+End');
await page.keyboard.type('$: nope()');
await page.getByRole('button', { name: 'Update' }).click();
await page.locator('[role=alert]').waitFor();
await clickOn(0.7, /^e4, sine, Track 2, line 2$/);
assert.equal(await after(3), 'e4"');
await page.getByRole('button', { name: 'Stop' }).click();
await wait(200);
assert.notEqual(await look(), before);
const stopped = await look();
await wait(200);
assert.equal(await look(), stopped);

// ---- Keys ----
await setCode(start, 0);
await page.getByRole('button', { name: 'Play' }).click();
await ready();
await page.getByRole('button', { name: 'Stop' }).click();
await canvas.focus();
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowRight');
assert.match(await said(), /^(c4|eb4|g4), triangle, Track 2/);
await page.keyboard.press('ArrowUp');
for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
assert.match(await said(), /^eb2, sawtooth/);
await page.keyboard.press('Enter');
assert.equal(await after(3), 'eb2');
await page.getByRole('button', { name: 'Hide' }).click();
assert.equal(await canvas.count(), 0);
await page.getByRole('button', { name: 'Show' }).click();
await find(1 / 16, /^c2/);
await setCode('', 0);
await page.mouse.move(5, 400);
assert.match(await said(), /Write a track/);

errors.splice(0, errors.length, ...errors.filter((message) => !/nope is not defined/.test(message))); // the run that had to fail
await finish('ring checks passed');
