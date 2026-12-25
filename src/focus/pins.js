// Pins: places in the code that a tile stays on while the cursor moves away.
// They live in the editor's own state, so they move along when code is edited.
import { invertedEffects } from '@codemirror/commands';
import { StateEffect, StateField } from '@codemirror/state';

/** Keeps tile `id` on the sound at `from`..`to`, such as a chain from `readChains`. */
export function setPin(view, id, { from, to }) {
  view.dispatch({ effects: put.of({ id, from, to }) });
}

export function removePin(view, id) {
  if (readPin(view.state, id)) view.dispatch({ effects: drop.of(id) });
}

/** All pins, as `{ id, from, to, gone }`. The same list as long as nothing changed. */
export const readPins = (state) => state.field(pins, false) ?? NONE;

/** The pin of one tile, or null. `gone` is true while the pinned code is deleted. */
export const readPin = (state, id) => readPins(state).find((pin) => pin.id === id) ?? null;

const NONE = [];

function movePlace(place, changes) {
  // Typing right before or after the sound doesn't become part of it.
  return { ...place, from: changes.mapPos(place.from, 1), to: changes.mapPos(place.to, -1) };
}

const put = StateEffect.define({ map: movePlace });
const drop = StateEffect.define();
const restore = StateEffect.define({ map: movePlace });

function movePin(pin, changes) {
  if (pin.gone) return pin;
  const moved = movePlace(pin, changes);
  return moved.from < moved.to ? moved : { ...pin, gone: true };
}

export const pins = StateField.define({
  create: () => NONE,
  update(list, tr) {
    let next = tr.docChanged && list.length ? list.map((pin) => movePin(pin, tr.changes)) : list;
    for (const effect of tr.effects) {
      if (effect.is(put)) next = [...next.filter(({ id }) => id !== effect.value.id), { ...effect.value, gone: false }];
      if (effect.is(drop)) next = next.filter(({ id }) => id !== effect.value);
      // Only while it is still missing: it may be unpinned or pinned elsewhere by now.
      if (effect.is(restore)) next = next.map((pin) => (pin.gone && pin.id === effect.value.id ? { ...effect.value, gone: effect.value.from >= effect.value.to } : pin));
    }
    return next;
  },
});

/** Undoing the change that deleted a pinned sound brings its pin back too. */
const undoable = invertedEffects.of((tr) =>
  readPins(tr.startState)
    .filter((pin) => !pin.gone && movePin(pin, tr.changes).gone)
    .map(({ id, from, to }) => restore.of({ id, from, to })),
);

/** The editor extension. The other functions here need it. */
export const pinning = [pins, undoable];
