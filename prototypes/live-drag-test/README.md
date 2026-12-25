# Live drag test

Open `public/live-drag-test/index.html` in Chrome (one file, no install, works offline). Press Run, click a number, drag the slider.
"Drag it for me" repeats the same 6-second movement, so you can compare rules by ear.

## Recommended rule

1. **During a drag, run the code again at most every 100 ms, and once more on release.**
2. **Never let two runs overlap.** If one is busy, keep only the newest value and run that next.
3. **With unfinished edits, change only the dragged number in the last code that ran.** Other edits stay silent until Run. If the dragged number is itself an unfinished edit, change the text only and say so.
4. **For reverb size/fade/filter and delay time, wait for release.**
5. **Long notes:** by default a drag is heard from the next note. For the LFO lens, also moving the notes already sounding is worth it, if your ears agree (see below).

One drag is one undo step, and undoing it while playing is heard too.

## Evidence

Measured in headless Chromium with `@strudel/web` 1.4.0, on the real audio output. Each figure comes from one or two runs, so treat it as a clear direction, not a precise value.

**When to run** (6 s drag of `lpf`, 8 notes per second)

| Rule | Runs | Different values heard | First changed note |
| --- | --- | --- | --- |
| On release | 1 | 1 | after the drag ends |
| Every 250 ms | 25 | 25 | 0.43 s |
| **Every 100 ms** | **59** | **46–48** | **0.42 s** |
| Every 50 ms | 116 | 49 | 0.42 s |
| Every movement | 373 | 49 | 0.42 s |

- No rule lost, doubled or delayed a note at normal speed. Strudel looks for new notes only every 100 ms and prepares them ahead, so running more often gains almost nothing and does not shorten the delay.
- With the processor slowed 6 times, there were 1 (100 ms) and 2 (every movement) late warnings, and no missing notes.
- One run takes about 2 ms for 1–2 tracks, 12 ms for 10 and 30 ms for 40.
- Overlap is a real bug: four overlapping runs of code containing `await` made every note play 4 times (32 instead of 8 per second). With rule 2 it stayed at 8.

**Unfinished edits**

| Choice | A new track, not run yet | A missing bracket |
| --- | --- | --- |
| **Only the dragged number** | drag heard, new track silent | drag heard |
| Run the whole editor | new track starts because of the drag | error, drag not heard |
| Wait for Run | drag not heard | drag not heard |

**Long notes.** Strudel fixes the filter LFO when a note starts. Dragging `lpsync` from 4 to 12 left a sounding note at 2 Hz. With the experiment on, the same note moved to 6 Hz.

**Clicks**

- `lpf`, `gain`, `room` amount: no added clicks found. `delayfeedback` was tried once, also without a click.
- Moving sounding notes: a trace far below the note's level, with a 15 ms glide.
- `delaytime`: 49 bursts in one 6 s drag, none without dragging.
- `roomsize`: the ringing tail is cut to silence as soon as the next note is prepared, about a quarter of a second before you hear that note.
- Waiting for release does not remove these two effects. It makes them happen once.

## Needs your ears

1. **Short notes, 100 ms:** does the filter move smoothly enough, or do you hear steps?
2. **Long notes, experiment on and off:** does the sounding note feel right while you drag `lpsync` and `lpdepth`?
3. **Reverb size and delay time:** untick the wait and drag. Is that unpleasant, or an effect you want?

Not tested: Firefox, Safari, real speakers or sound cards, samples, and other people's large patterns.

## Guesses

- 100 ms suits every pattern. It follows from Strudel's own timing, not from listening.
- Hearing only the dragged number is what you expect when other edits are unfinished.
- The next note after a changed `lpsync` returns to the cycle's own LFO phase, so there may be a small jump between notes.

## For the app

- `src/rerun-rule.js` (timing, no overlap) and `src/playing-code.js` (unfinished edits) do not depend on the page and can move into the app. `code-reader-writer` can replace `src/numbers.js`; its changes must also be passed to `playing-code.js`.
- `src/held-notes.js` is the experiment. It wraps `AudioWorkletNode` and relies on Strudel internals, so it can break on an upgrade. It covers `lpf` with an LFO only.
- `@strudel/web` 1.4.0 closes its own audio context at startup and stays silent. Pass `audioContext: new AudioContext()` to `initStrudel`, as `src/main.js` does.
- Code that calls `samples('github:…')` downloads its sample list again on every run. That is from reading the source, not measured, and is another reason to limit runs.

Rebuild: `cd src && npm install && npm run build`. Licence: AGPL-3.0-or-later, like Strudel.
