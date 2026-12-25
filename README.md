# Strudel workbench (working title)

An open-source app for seeing and shaping sound in [Strudel](https://strudel.cc).
Code sits on one side and visual controls on the other. The full plan is in
[docs/plan.md](docs/plan.md).

This is milestone 1, the base: the Strudel editor and an empty visual panel in a
resizable split, with play and stop.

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

These are prototypes, not joined to the app yet. The site serves them next to it.

| Page | Source |
| --- | --- |
| `/live-drag-test/index.html`: how dragging a value sounds | `prototypes/live-drag-test` |
| `/lfo-lens/index.html`: the draggable filter LFO wave, silent | `prototypes/lfo-lens` |

Each is one built file in `public/`. After changing its source, run
`npm install && npm run build` in its folder (`prototypes/live-drag-test/src` for
the first) and commit the result. `prototypes/code-reader-writer` is a module with
no page.

| Action | Button | Keys, in the editor |
| --- | --- | --- |
| Play, or apply edits while playing | Play / Update | Ctrl+Enter |
| Stop | Stop | Ctrl+. |
| Resize the split | Drag the divider | Focus the divider, then arrow keys, Home or End |

Only Strudel's built-in synths are loaded. For drum samples, add a line such as
`samples('github:tidalcycles/dirt-samples')` at the top of your code (needs a
network connection).

## Where things are

- `src/lib/strudel.js`: all contact with Strudel, in plain JavaScript
- `src/lib/CodeEditor.svelte`: mounts the editor
- `src/lib/VisualPanel.svelte`: the empty panel where lenses will go
- `src/lib/SplitPane.svelte`: the resizable split
- `src/lib/starter-code.js`: the pattern shown on load

## Choices still open

These are guesses, easy to change:

- the name and the look, which are plain placeholders
- synths only at start, with no sample packs
- the starter pattern
- edits are heard only after Update or Ctrl+Enter, as on strudel.cc
- Strudel's own visuals, such as `.pianoroll()`, draw in the visual panel
- code and split position are not saved between visits

## Updating Strudel

Direct dependencies are pinned to exact versions, and `package-lock.json` pins
the rest. Upgrade the `@strudel/*` packages together, then check play, stop and
editing.

## Licence

AGPL-3.0-or-later, the same as Strudel. See [LICENSE](LICENSE).
