# Code reader and writer

Finds the Strudel function and value under the cursor, and replaces only that value. Plain JavaScript on top of CodeMirror, with no Svelte and no Strudel dependency.

```js
import { readAt, setValue, startDrag } from './src/code/index.js';

// `view` is the CodeMirror editor, such as `strudelMirror.editor`.
const found = readAt(view.state); // or readAt(view.state, position)
console.log(found?.fn?.name, found?.value?.text); // lpf 400

// One change, one undo step:
setValue(view, found.value, 800);

// Many changes, one undo step:
const drag = startDrag(view, found.value); // null if the value is read-only
drag.move(500); // on pointermove
drag.move(620);
drag.end(); // on pointerup and pointercancel; drag.cancel() puts 400 back
```

`readAt` returns `{ track, fn, args, value, to }`, or null. The comments in `src/` describe every field and every refusal.

For lenses that show several functions at once:

- `readChains(state)` lists every call in the chain around the cursor, and `findCalls(state, names)` finds calls anywhere.
- `readSameSound(state, accept)` finds the calls that shape the same sound as the one at the cursor, also across `stack(...)` and callbacks.
- `readTracks(state)` lists the tracks, with a title for each.
- `stringAt(state, position)` finds the string at a position, and the functions around it.
- `startAdd(view, call, 'lpdepth')` is a drag that adds a function which isn't there yet. `addCall` adds one in a single step.
- `setWord(view, value, 'saw')` replaces a word such as `"sine"`.
- `isLiveChange(transaction)` tells these changes, and undoing them, apart from typing.

The writer changes the text and nothing else. `src/playback` decides when it is heard.

## What can be edited

| Value | Example | Editable |
| --- | --- | --- |
| Plain decimal number | `400`, `-0.5`, `1e3` | yes |
| Number inside another call | the `100` in `lpf(sine.range(100, 2000))` | yes |
| Single number in quotes | `"400"` | yes, the quotes stay |
| Pattern string | `"<400 800>"`, `"400*2"` | no, `kind: 'pattern'` |
| Single word in quotes | `"sine"`, `'sine'` | only with `setWord` |
| Plain string | `'400'` | no, `kind: 'string'` |
| Anything else | `4 * 2`, `cutoff`, `[1, 2]`, `0xff` | no, `kind: 'code'` |

## Guesses to confirm

1. **Pattern strings are read-only for now**, apart from a single number or word. This is a working choice that can change later. The syntax tree sees `"<400 800>"` as one string.
2. **On the function's name, `value` is null.** The cursor has to touch the value itself. `args` still lists every value, so a lens can choose the first.
3. **New numbers are rounded to 3 decimals**, or to as many as the old number had if that is more. Pass `{ decimals }` to change it.
4. **If the value itself is edited during a drag, the drag stops** and the typed text wins. Undo then goes back to the last dragged number, not to the one before the drag.

## Known limits

- Function names are returned as written, so `cutoff` is not translated to `lpf`.
- A number held in a variable, as in `const cutoff = 400`, is not found.
- Use one copy of `@codemirror/state` in the app. CodeMirror breaks with two.

## Tests

Run `npm test` in the main folder. The tests include one run inside the real editor from `@strudel/codemirror` 1.4.0, in a simulated browser. They play no sound.
