# Filter LFO lens

A drawn wave for Strudel's lowpass LFO. Drag it and the code changes. Edit the code and the wave changes. Open `public/lfo-lens/index.html` to try it. It makes no sound yet.

## Files

| File | Job |
| --- | --- |
| `src/lfo-model.js` | What Strudel's LFO does, as plain maths. No DOM. |
| `src/lfo-lens.js` | The Canvas 2D wave and handles. Holds no musical data. |
| `src/code-reader.js` | Finds the filter controls around the cursor. A stand-in, see below. |
| `src/drag-writer.js` | Makes a whole drag one undo step in CodeMirror. |
| `src/main.js`, `src/page.html` | The standalone page. `npm run build` packs it into `public/lfo-lens/index.html`. |

## Joining it to the app

```js
const lens = createLfoLens(canvas, { onEdit, colors });
lens.update({ lfo, params }); // on every document or cursor change; lfo: null hides the wave
```

`lfo` comes from `resolveLfo(values, cps)`. `params` says which values may be edited. `onEdit` receives `{ key, value, phase }`, where phase is `start`, `move`, `end` or `cancel`. `refresh()` in `src/main.js` shows the whole loop.

`code-reader-writer` can replace the stand-ins once it can do three things this lens needs: list the sibling calls in a chain, add a control that is not in the code yet, and replace a word such as `"tri"`.

## What Strudel 1.4.0 does

Read from superdough's `createFilter`, `getLfo` and `LFOProcessor`.

- `lpsync` wins over `lprate`. With neither, the LFO runs once per cycle.
- `lpdepthfrequency` (in Hz) wins over `lpdepth` (times the cutoff). Both are the full height of the wave, so `lpf(800).lpdepth(1)` moves from 400 to 1200 Hz.
- `lpdc` moves the wave up or down. -0.5 is centred on the cutoff, 0 puts it all above. On its own it does not start an LFO.
- `lpskew` bends `tri` and sets the width of `square`. The other shapes ignore it.
- An unknown shape name becomes a triangle.
- The moving cutoff stays between 30 Hz and 20 kHz.
- The LFO follows the song position and does not restart with each note. Its settings are fixed when a note starts.
- It stops at the end of the note, so the release plays at the plain cutoff. The wave does not show this.

## Guesses to confirm

1. Height is spaced evenly in Hz, as the LFO moves. "Space by pitch" shows it closer to how it sounds.
2. Dragging something that is not in the code adds it, such as `.lpdepth(0.4)`.
3. Speed snaps to useful values. Shift gives in-between ones.
4. A single value in quotes, such as `"600"`, can be edited. Patterns such as `"<400 800>"` are not drawn or changed. `code-reader-writer` currently treats both as read-only.

## Not covered

Filter envelopes (`lpenv` and friends) are mentioned but not drawn. Values held in variables, and values that other functions change, are not followed.

## Tests

```sh
npm install
npm test
CHROME=/path/to/chrome npm run test:browser
```

The browser test plays 52 notes through the real superdough, records what its LFO adds to the cutoff, and compares that with `lfo-model.js`. Run it after every Strudel upgrade.

Licensed AGPL-3.0-or-later, like Strudel, because `lfo-model.js` is ported from it.
