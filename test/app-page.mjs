// Opens the built app in Chromium, with what the browser tests share. With
// `--phone` it is the size of a phone, and has touch.
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--autoplay-policy=no-user-gesture-required'],
});
export const page = await browser.newPage(
  process.argv.includes('--phone') ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
);
export const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(server.resolvedUrls.local[0]);

export const lens = page.locator('section.tile canvas').first();
export const code = () => page.evaluate(() => document.querySelector('.cm-content').cmTile.view.state.doc.toString());
export const setCode = (text, cursor = 0) =>
  page.evaluate(([insert, anchor]) => {
    const { view } = document.querySelector('.cm-content').cmTile;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor }, userEvent: 'input' });
  }, [text, cursor]);
export const wait = (ms) => page.waitForTimeout(ms);
export const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

/** The handles, found by their colour, which is that of the cursor or of a pin: [x, y] from the left top of the page. */
export async function handle(nth, axis = 'y') {
  const spots = await lens.evaluate((c) => {
    const { width, height } = c;
    const { data } = c.getContext('2d').getImageData(0, 0, width, height);
    const seen = new Uint8Array(width * height);
    const is = (i, ...color) => color.every((part, n) => Math.abs(data[i * 4 + n] - part) < 8);
    const marked = (i) => is(i, 255, 216, 0) || is(i, 0, 224, 255);
    const found = [];
    for (let i = 0; i < seen.length; i++) {
      if (seen[i] || !marked(i)) continue;
      const todo = [i];
      seen[i] = 1;
      let n = 0, x = 0, y = 0;
      while (todo.length) {
        const j = todo.pop();
        n++; x += j % width; y += Math.floor(j / width);
        for (const k of [j - 1, j + 1, j - width, j + width]) if (k >= 0 && k < seen.length && !seen[k] && marked(k)) { seen[k] = 1; todo.push(k); }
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
export async function drag([x, y], dx, dy, { ms = 0, release = true } = {}) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) {
    await page.mouse.move(x + (dx * i) / 30, y + (dy * i) / 30);
    if (ms) await wait(ms / 30);
  }
  if (release) await page.mouse.up();
}

export async function finish(message) {
  assert.deepEqual(errors, []);
  console.log(message);
  await browser.close();
  await server.close();
}
