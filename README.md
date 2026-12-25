# Strudel workbench (working title)

An open-source app for seeing and shaping sound in [Strudel](https://strudel.cc).
Code sits on one side and visual controls on the other. The full plan is in
[docs/plan.md](docs/plan.md).

This is milestone 2: put the cursor on a sound with a filter, such as
`.lpf(600)`, and its LFO appears as a wave. Drag the wave and the code and the
sound change. Edit the code and the wave changes.

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes a static site in `dist/`.

## Put it online with GitHub Pages

1. Make the repository public (Settings, General, Danger Zone). Pages on a free
   GitHub plan only works with public repositories.
2. In Settings, Pages, set the source to **GitHub Actions**.
3. In Actions, open **Site** and choose **Run workflow**.

After that, every push to `main` updates the site. While the repository is
private, pushes only check that the site builds.

## Test pages

These are the prototypes the app grew from. The site serves them next to it.

| Page | Source |
| --- | --- |
| `/live-drag-test/index.html`: how dragging a value sounds | `prototypes/live-drag-test` |
| `/lfo-lens/index.html`: the draggable filter LFO wave, silent | `prototypes/lfo-lens` |

Each is one built file in `public/`. After changing its source, run
`npm install && npm run build` in its folder (`prototypes/live-drag-test/src` for
the first) and commit the result. The LFO page shares its wave with the app, in
`src/lens`.

## Controls

| Action | Button or mouse | Keys |
| --- | --- | --- |
| Play, or apply edits while playing | Play / Update | Ctrl+Enter |
| Stop | Stop | Ctrl+. |
| Undo, redo (a whole drag is one step) | | Ctrl+Z, Ctrl+Shift+Z |
| Change the filter LFO | Drag an orange handle | Focus the wave, then left and right to choose, up and down to change |
| Speeds in between | Hold Shift while dragging Speed | |
| Cancel a drag | | Escape |
| Resize the split | Drag the divider | Focus the divider, then arrow keys, Home or End |

Only Strudel's built-in synths are loaded. For drum samples, add a line such as
`samples('github:tidalcycles/dirt-samples')` at the top of your code (needs a
network connection).

## Where things are

- `src/code/`: finds and changes values in the code ([README](src/code/README.md))
- `src/lens/`: the filter LFO lens. `lfo-model.js` is Strudel's LFO as maths,
  `lfo-lens.js` draws it, `filter-lfo.js` links it to the code
- `src/playback/`: decides when a drag runs the code again, and which code
- `src/lib/strudel.js`: all contact with Strudel, in plain JavaScript
- `src/lib/FilterLens.svelte`: the lens and its buttons
- `src/lib/CodeEditor.svelte`: mounts the editor
- `src/lib/VisualPanel.svelte`: the panel with the lens, and Strudel's own visuals below it
- `src/lib/SplitPane.svelte`: the resizable split
- `src/lib/starter-code.js`: the pattern shown on load

## Choices still open

These are guesses, easy to change:

- the name and the look, which are plain placeholders
- synths only at start, with no sample packs
- the starter pattern
- typed edits are heard only after Update or Ctrl+Enter, as on strudel.cc, while
  drags are heard at once
- a single number in quotes, such as `"600"`, can be dragged. Patterns such as
  `"<400 800>"` are never changed
- height is even in Hz, with "Space by pitch" as a switch
- dragging something the code doesn't have yet adds it, such as `.lpdepth(0.4)`
- a note that is already sounding keeps its LFO; the next note has the new one
- Strudel's own visuals, such as `.pianoroll()`, draw in the visual panel
- code and split position are not saved between visits

## Tests

```
npm test
CHROME=/path/to/chrome npm run test:browser
```

The second one plays the built app in Chromium and checks the notes Strudel
starts while the wave is dragged. `prototypes/lfo-lens` has another one, which
compares `lfo-model.js` with Strudel's real LFO.

## Updating Strudel

Direct dependencies are pinned to exact versions, and `package-lock.json` pins
the rest. Upgrade the `@strudel/*` packages together, then run all
three tests above.

## Licence

AGPL-3.0-or-later, the same as Strudel. See [LICENSE](LICENSE).
