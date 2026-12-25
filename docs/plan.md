# Strudel visual workbench: project plan

Dec 25, 2026 · @deuspoeticus

An open-source app for seeing and shaping sound in Strudel. Code sits on one side and visual controls on the other, and the two always stay in sync. The name is a placeholder.

## Scope

Version 1 does one thing well: you put the cursor on a filter, LFO or signal, see its shape, and drag it.

- **In version 1:** tiling layout, radial view, whole-track view, and lenses for filters, LFOs and signals.
- **Version 2:** oscillator and envelope lenses.
- **Version 3:** sample bench, for trimming, slicing and processing sounds.
- **Later experiments:** the two-axes view and performance mode.
- **Out of scope:** a mixer, VST plugins, and generic knobs for every function.

## Technical approach

Build a separate web app with Svelte and Vite, using Strudel’s npm packages. Svelte handles the interface; the code reader, writer and lens drawing stay in plain JavaScript modules that other projects can reuse. Avoid forking Strudel, so its updates stay easy to adopt.

- **Editor and sound:** `@strudel/codemirror` for the editor, `@strudel/webaudio` for playback.
- **Code reader:** use the syntax tree CodeMirror already keeps. It tolerates unfinished code and gives the exact position of every value.
- **Focus:** one small shared Svelte state holding the selected track, function and value. Every tile reacts to it.
- **Writer:** a drag replaces only the characters of that value, as a single undo step.
- **Views:** Canvas 2D inside Svelte components for the radial view and lenses. Each lens is its own module, so contributors can add one without touching the rest.

The code is the only source of truth. No view stores musical data of its own. Rust is an option for later: compiled to WebAssembly for the version 3 sample bench if JavaScript is too slow, or through Tauri for a desktop app.

## Roadmap

The hardest part comes first: if the LFO lens works, the rest is mostly more of the same. Milestones have finish lines instead of dates.

| Milestone | What you build | Done when |
| --- | --- | --- |
| 1. Base | Svelte and Vite project with the Strudel editor in a two-tile split | A pattern plays and stops, and the split can be resized |
| 2. LFO lens | Code reader, writer and one lens for `lpf` with `lpsync`, `lpdepth`, `lpshape` | Dragging changes the code and the sound, and typing changes the lens |
| 3. Focus | Shared focus, code highlights, pinning, keyboard control of tiles | Moving the cursor updates every tile, and unfinished code breaks nothing |
| 4. Radial view | One ring per track, playhead, clickable arcs, LFOs drawn on the rings | Clicking an arc moves the cursor to the code that made it |
| 5. More lenses | Filter curves for `lpf`, `hpf`, `bpf`, and signals such as `sine.range().slow()` | Stepped and continuous modulation look clearly different |
| 6. Track view | Signal-flow diagram shown when no lens applies | Every block opens its code, in the real audio order |
| 7. Version 1 release | README, short demo video, licence, live page | A stranger can open the page and use a lens without help |

Use it for your own music from milestone 2 onwards. What annoys you there should decide the details of the next milestones.

## Risks

- **Code too complex to edit visually.** Show it as read-only and never rewrite it.
- **Clicks or gaps while dragging.** Limit how often the pattern is re-evaluated, and test this in milestone 2.
- **The picture doesn’t match the sound.** Browser filters can report their own curve, but Strudel’s ladder filter (`ftype(1)`) can’t, so its curve will be an approximation. Compare LFO timing with a recording.
- **Strudel updates break the app.** Pin exact package versions and upgrade on purpose.
- **Scope grows.** New ideas go to a list for after version 1.

Strudel is licensed under AGPL-3.0, so publish under the same licence.

## First steps

- [ ] Create the repository with the AGPL-3.0 licence and this plan
- [ ] Get the Strudel editor playing a pattern inside a Svelte component
- [ ] Print the function and value under the cursor to the console
- [ ] Change one number in the code with a plain slider while the pattern plays
- [ ] Replace that slider with a drawn, draggable LFO wave
- [ ] Choose a name and a visual style before the version 1 release
