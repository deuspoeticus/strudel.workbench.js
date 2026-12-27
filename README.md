# Strudel workbench (working title)

An open-source app for seeing and shaping sound in [Strudel](https://strudel.cc).
Code sits on one side and visual controls on the other. The full plan is in
[docs/plan.md](docs/plan.md).

This is milestone 4. Put the cursor on a sound with a filter, such as
`.lpf(600)`, and its LFO appears as a wave. Drag the wave and the code and the
sound change. Edit the code and the wave changes.

Every tile follows the cursor. Pin one to keep it on its sound while you work on
another, so two filters can be side by side. The function and value under the
cursor are marked in the code, and pinned sounds have a bar beside their lines.

Controls that work together are outlined as a group. With the cursor on `lpf`,
that is also `lpq`, `lpdepth` and the rest of that filter, wherever they are in
the chain. Two controls are a group when Strudel's sound engine feeds them into
the same part, such as one filter or one envelope, on the same sound.

Every track is a ring. One turn is one cycle, and the arcs are its notes, with
higher notes further out. A filter LFO runs along the outside of its ring. Click
an arc or a wave and the cursor goes to the code that made it.

It works on phones too. Held upright, the code is above the visuals, and on its
side they are next to each other. **Filters** and **Tracks** choose which tiles
to see. Undo and Redo have buttons, because there are no keys for them.

## How it looks, and what it means

A terminal in black, white and grey, with letters and drawings made of square
dots. Colour is only used where it says something, and it says the same thing in
the code and in the pictures:

| Look | Meaning |
| --- | --- |
| Yellow | what the cursor is on: its function, the group around it, its ring, and the handles that change it |
| Cyan | pinned: the tile, its handles, and the lines of its sound in the code |
| Red | an error |
| White notes and outlines | sounding now |
| A white button | what is chosen, or edits waiting for Update |

An arrow on each side of a handle shows which way it goes. The line at the bottom
lists the keys that work where the keyboard is now. The colours and sizes are in
`src/app.css`, and the look of the code in `src/lib/editor-theme.js`.

The letters are [Departure Mono](https://departuremono.com) by Helena Zhang, under
the [SIL Open Font License](public/departure-mono-license.txt).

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
`src/lens`. The built page still has the look from before the terminal one.

## Controls

| Action | Button or mouse | Keys |
| --- | --- | --- |
| Play, or apply edits while playing | Play / Update | Ctrl+Enter |
| Stop | Stop | Ctrl+. |
| Undo, redo (a whole drag is one step) | Arrows, on touch screens | Ctrl+Z, Ctrl+Shift+Z |
| Change the filter LFO | Drag a yellow or cyan handle | Focus the wave, then left and right to choose, up and down to change |
| Speeds in between | Hold Shift while dragging Speed | |
| Cancel a drag | | Escape |
| Go to the code of a note, a filter LFO or a track | Click its arc, wave or ring | Focus the rings, then up and down for a track, left and right for a note, Enter |
| Hide or show the rings | Hide / Show | |
| Next tile, tile before | Click it | F6, Shift+F6 |
| Pin a tile to its sound, or let it follow the cursor again | Pin | P, in a tile |
| Add a tile | Add tile | N, in a tile |
| Close a tile | Close | X, in a tile |
| Go to the code a tile shows | Click its track and line | |
| Back to the code | | Escape, in a tile |
| Resize the split | Drag the divider | Focus the divider, then arrow keys, Home or End |
| Test pages and source, on a phone | The button with three lines | |

Only Strudel's built-in synths are loaded. For drum samples, add a line such as
`samples('github:tidalcycles/dirt-samples')` at the top of your code (needs a
network connection).

## Where things are

- `src/code/`: finds and changes values in the code ([README](src/code/README.md))
- `src/lens/`: the filter LFO lens. `lfo-model.js` is Strudel's LFO as maths,
  `lfo-lens.js` draws it, `filter-lfo.js` links it to the code, and `dots.js` has the
  size of the dots in every drawing
- `src/radial/`: the rings. `score.js` holds the notes of the playing code,
  `rings.js` links them to the code, `radial-view.js` draws them
- `src/focus/`: pins, which move along with edits, the marks in the code, and
  `groups.js`, the list of which controls work together
- `src/playback/`: decides when a drag runs the code again, and which code
- `src/lib/strudel.js`: all contact with Strudel, in plain JavaScript
- `src/lib/focus.svelte.js`: the shared focus that every tile reads
- `src/lib/Tile.svelte`: the frame of a tile, with its title, pin and keys
- `src/lib/FilterLens.svelte`: the lens and its buttons
- `src/lib/RadialView.svelte`: the rings, their text and the list of tracks
- `src/lib/KeyHints.svelte`: the line with the keys that work now
- `src/lib/CodeEditor.svelte`: mounts the editor
- `src/lib/VisualPanel.svelte`: the panel with the lens, and Strudel's own visuals below it
- `src/lib/SplitPane.svelte`: the resizable split
- `src/lib/screen.svelte.js`: what counts as a phone or a touch screen, and room for
  the on-screen keyboard
- `src/lib/starter-code.js`: the pattern shown on load

## Choices still open

These are guesses, easy to change:

- the name, which is a placeholder
- the look has no light version, and no colours for kinds of code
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
- F6 and single letters for tiles, chosen to stay clear of Strudel's own keys
- a new tile follows the cursor, and tiles are stacked and scroll
- a pin whose sound is deleted waits, and comes back with undo
- a group shows only at the cursor, and a control that is alone has no outline
- groups don't follow a sound through a variable, or a change to all tracks such
  as `all(x => x.lpq(5))`
- the rings show the cycle that is playing, so a slow pattern changes at the top.
  They show edits to notes after Update or Play
- rings are told apart by their place and the list beside them, not by colour.
  From about 10 tracks they get thin
- on load, the starter code is run once in silence, so that its notes can be shown
- a note goes to its pitch in the code, or to its sound if it has no pitch.
  A note without quotes, such as `note(60)`, goes to its track
- on a phone, filters are shown first, and tapping a note or a track moves the
  cursor without opening the keyboard. While you type, only the code is shown
- code, tiles and split position are not saved between visits

## Tests

```
npm test
CHROME=/path/to/chrome npm run test:browser
```

The second one opens the built app in Chromium. It checks tiles, pins, groups, rings and keys,
then plays and checks the notes Strudel starts while the wave is dragged. `test/phone.browser.mjs`
does the same at the size of a phone, with touch. `prototypes/lfo-lens` has another one, which
compares `lfo-model.js` with Strudel's real LFO.

## Updating Strudel

Direct dependencies are pinned to exact versions, and `package-lock.json` pins
the rest. Upgrade the `@strudel/*` packages together, then run all
three tests above.

## Licence

AGPL-3.0-or-later, the same as Strudel. See [LICENSE](LICENSE).
