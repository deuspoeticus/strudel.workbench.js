import { isolateHistory } from '@codemirror/commands';
import { StateEffect, StateField, Transaction } from '@codemirror/state';
import { readAt } from './reader.js';

/**
 * Replaces one value from `readAt`, as its own undo step.
 *
 * Returns `{ ok: true }`, or `{ ok: false, reason }` with the code untouched.
 * Reasons: 'read-only' (the value or the editor), 'stale' (the code changed
 * since the value was read) and 'not-a-number'.
 */
export function setValue(view, value, number, options) {
  const problem = check(view.state, value, number);
  if (problem) return { ok: false, reason: problem };
  const insert = nextText(value, number, options);
  if (insert !== value.text) view.dispatch(undoableChange(value, insert));
  return { ok: true };
}

/**
 * Starts a drag on one value from `readAt`. However long it takes, the whole
 * drag is one undo step.
 *
 * Returns null if the value can't be edited. Otherwise returns:
 *
 * - `move(number)`: writes the value now, and returns the same as `setValue`
 * - `end()`: finishes, and records the undo step
 * - `cancel()`: finishes, and puts the original text back
 *
 * Always finish a drag, on `pointercancel` too: until then it can't be undone.
 */
export function startDrag(view, value, options) {
  if (check(view.state, value, 0)) return null;
  const id = {};
  let written = value.text;
  let open = true;

  view.dispatch({
    effects: [
      ...(view.state.field(dragRanges, false) ? [] : [StateEffect.appendConfig.of(dragRanges)]),
      addRange.of({ id, from: value.from, to: value.to }),
    ],
  });

  // Where the value is now, or null if someone else changed it.
  const current = () => {
    const range = view.state.field(dragRanges, false)?.find((r) => r.id === id);
    const now = range && { ...value, from: range.from, to: range.to, text: written };
    return now && !check(view.state, now, 0) ? now : null;
  };

  const finish = (keep) => {
    if (!open) return;
    open = false;
    const now = current();
    const effects = removeRange.of(id);
    if (!now || written === value.text) {
      view.dispatch({ effects });
      return;
    }
    // The moves stayed out of the undo history. Go back to the original text
    // and make the whole change once, in a single update of the editor.
    const back = view.state.update({
      changes: { from: now.from, to: now.to, insert: value.text },
      annotations: Transaction.addToHistory.of(false),
      effects,
    });
    if (!keep) {
      view.dispatch(back);
      return;
    }
    const original = { from: now.from, to: now.from + value.text.length };
    view.dispatch([back, back.state.update(undoableChange(original, written))]);
  };

  return {
    move(number) {
      const now = open ? current() : null;
      const problem = now ? check(view.state, now, number) : 'stale';
      if (problem) return { ok: false, reason: problem };
      const insert = nextText(value, number, options);
      if (insert !== written) {
        written = insert;
        view.dispatch({
          changes: { from: now.from, to: now.to, insert },
          annotations: Transaction.addToHistory.of(false),
        });
      }
      return { ok: true };
    },
    end: () => finish(true),
    cancel: () => finish(false),
  };
}

/** Rounds, and never writes `0.30000000000000004`, `1e-7` or `-0`. */
export function formatNumber(number, decimals = 3) {
  const text = number.toFixed(decimals);
  const short = text.includes('.') ? text.replace(/\.?0+$/, '') : text;
  return short === '-0' ? '0' : short;
}

function check(state, value, number) {
  if (!value.editable || state.readOnly) return 'read-only';
  // toFixed switches to exponents at 1e21.
  if (!Number.isFinite(number) || Math.abs(number) >= 1e21) return 'not-a-number';
  if (value.to > state.doc.length) return 'stale';
  const now = readAt(state, value.from)?.value;
  const same = now?.editable && now.from === value.from && now.to === value.to && now.text === value.text;
  return same ? null : 'stale';
}

function nextText(value, number, { decimals } = {}) {
  // Same number, same spelling: 0.50 stays 0.50.
  if (number === value.number) return value.text;
  const written = /\.(\d*)/.exec(value.text)?.[1].length ?? 0;
  return formatNumber(number, decimals ?? Math.min(100, Math.max(3, written)));
}

function undoableChange({ from, to }, insert) {
  return { changes: { from, to, insert }, annotations: isolateHistory.of('full') };
}

const addRange = StateEffect.define();
const removeRange = StateEffect.define();

/** The values being dragged, kept in place while other code is edited. */
const dragRanges = StateField.define({
  create: () => [],
  update(ranges, tr) {
    let next = ranges;
    if (tr.docChanged && next.length) {
      next = next.map(({ id, from, to }) => {
        // A move replaces exactly this range, so its new text is the range.
        let replaced = null;
        tr.changes.iterChanges((fromA, toA, fromB, toB) => {
          if (fromA === from && toA === to) replaced = { id, from: fromB, to: toB };
        });
        return replaced ?? { id, from: tr.changes.mapPos(from, 1), to: tr.changes.mapPos(to, -1) };
      });
    }
    for (const effect of tr.effects) {
      if (effect.is(addRange)) next = [...next, effect.value];
      if (effect.is(removeRange)) next = next.filter((range) => range.id !== effect.value);
    }
    return next;
  },
});
