import { invertedEffects, isolateHistory } from '@codemirror/commands';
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
  return writeOnce(view, value, nextText(value, number, options));
}

/** Replaces the word in a value that has a `word`, such as "sine". Its own undo step, and the quotes stay. */
export function setWord(view, value, word) {
  if (!value.word || view.state.readOnly) return { ok: false, reason: 'read-only' };
  if (!isStill(view.state, value)) return { ok: false, reason: 'stale' };
  return writeOnce(view, value, value.text.replace(value.word, () => word));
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
  return drag(view, value, {
    problem: (now, number) => check(view.state, { ...value, ...now }, number),
    textFor: (number) => nextText(value, number, options),
  });
}

/**
 * Adds `.name(argument)` after a call from `readChains`, as its own undo step.
 * The argument is code, so a word needs its quotes. Returns the same as `setValue`.
 */
export function addCall(view, call, name, argument) {
  const problem = checkAdd(view.state, call);
  if (problem) return { ok: false, reason: problem };
  return writeOnce(view, { from: call.to, to: call.to, text: '' }, `${leadIn(view.state, call)}.${name}(${argument})`);
}

/**
 * Like `startDrag`, for a function that isn't in the code yet. The first `move`
 * adds `.name(number)` after `call`, and later ones change its number. Undo
 * takes the whole addition away.
 */
export function startAdd(view, call, name, { decimals } = {}) {
  if (checkAdd(view.state, call)) return null;
  const lead = leadIn(view.state, call);
  return drag(view, { from: call.to, to: call.to, text: '' }, {
    problem: (now, number) => {
      if (view.state.readOnly) return 'read-only';
      if (!isNumber(number)) return 'not-a-number';
      return isStill(view.state, now) ? null : 'stale';
    },
    textFor: (number) => `${lead}.${name}(${formatNumber(number, decimals)})`,
  });
}

/**
 * True for a change made with this module, and for undoing or redoing one.
 * Such a change is meant to be heard at once, while typing waits to be run.
 */
export function isLiveChange(transaction) {
  return transaction.effects.some((effect) => effect.is(live));
}

function drag(view, { from, to, text: original }, { problem, textFor }) {
  prepare(view);
  const id = {};
  let written = original;
  let open = true;
  view.dispatch({ effects: addRange.of({ id, from, to }) });

  // Where the text is now, or null if someone else changed it.
  const current = (number) => {
    const range = view.state.field(dragRanges).find((r) => r.id === id);
    const now = range && { from: range.from, to: range.to, text: written };
    if (!now) return { reason: 'stale' };
    const reason = problem(now, number);
    return reason ? { reason } : { now };
  };

  const finish = (keep) => {
    if (!open) return;
    open = false;
    const { now } = current(0);
    const effects = removeRange.of(id);
    if (!now || written === original) {
      view.dispatch({ effects });
      return;
    }
    // The moves stayed out of the undo history. Go back to the original text
    // and make the whole change once, in a single update of the editor.
    const back = view.state.update({
      changes: { from: now.from, to: now.to, insert: original },
      annotations: Transaction.addToHistory.of(false),
      effects: [effects, live.of(null)],
    });
    if (!keep) {
      view.dispatch(back);
      return;
    }
    const start = { from: now.from, to: now.from + original.length };
    view.dispatch([back, back.state.update(undoableChange(start, written))]);
  };

  return {
    move(number) {
      const { now, reason } = open ? current(number) : { reason: 'stale' };
      if (!now) return { ok: false, reason };
      const insert = textFor(number);
      if (insert !== written) {
        written = insert;
        view.dispatch({
          changes: { from: now.from, to: now.to, insert },
          annotations: Transaction.addToHistory.of(false),
          effects: live.of(null),
        });
      }
      return { ok: true };
    },
    end: () => finish(true),
    cancel: () => finish(false),
  };
}

function writeOnce(view, range, insert) {
  if (insert !== range.text) {
    prepare(view);
    view.dispatch(undoableChange(range, insert));
  }
  return { ok: true };
}

/** Rounds, and never writes `0.30000000000000004`, `1e-7` or `-0`. */
export function formatNumber(number, decimals = 3) {
  const text = number.toFixed(decimals);
  const short = text.includes('.') ? text.replace(/\.?0+$/, '') : text;
  return short === '-0' ? '0' : short;
}

// toFixed switches to exponents at 1e21.
const isNumber = (number) => Number.isFinite(number) && Math.abs(number) < 1e21;

const isStill = (state, { from, to, text }) => to <= state.doc.length && from <= to && state.sliceDoc(from, to) === text;

function check(state, value, number) {
  if (!value.editable || state.readOnly) return 'read-only';
  if (!isNumber(number)) return 'not-a-number';
  if (value.to > state.doc.length) return 'stale';
  const now = readAt(state, value.from)?.value;
  const same = now?.editable && now.from === value.from && now.to === value.to && now.text === value.text;
  return same ? null : 'stale';
}

function checkAdd(state, call) {
  if (state.readOnly || !call.finished) return 'read-only';
  // Reading again is the only sure way to know that the call still ends here.
  const now = readAt(state, call.fn.from);
  const same = now?.fn?.from === call.fn.from && now.fn.name === call.fn.name && state.sliceDoc(call.to - 1, call.to) === ')';
  return same ? null : 'stale';
}

/** If every call has its own line, a new one gets its own line too. */
function leadIn(state, call) {
  const line = state.doc.lineAt(call.fn.from);
  const end = state.doc.lineAt(call.to);
  const indent = /^(\s*)\??\.$/.exec(state.sliceDoc(line.from, call.fn.from))?.[1];
  const alone = state.sliceDoc(call.to, end.to).trim() === '';
  return indent !== undefined && alone ? `\n${indent}` : '';
}

function nextText(value, number, { decimals } = {}) {
  // Same number, same spelling: 0.50 stays 0.50.
  if (number === value.number) return value.text;
  const written = /\.(\d*)/.exec(value.text)?.[1].length ?? 0;
  return formatNumber(number, decimals ?? Math.min(100, Math.max(3, written)));
}

function undoableChange({ from, to }, insert) {
  return { changes: { from, to, insert }, annotations: isolateHistory.of('full'), effects: live.of(null) };
}

/** Adds what this module needs to the editor, the first time it is used. */
function prepare(view) {
  if (view.state.field(dragRanges, false)) return;
  view.dispatch({ effects: StateEffect.appendConfig.of([dragRanges, rememberLive]) });
}

const addRange = StateEffect.define();
const removeRange = StateEffect.define();
const live = StateEffect.define();

/** Puts the `live` mark on the undo step too, so undoing it carries the mark. */
const rememberLive = invertedEffects.of((tr) => tr.effects.filter((effect) => effect.is(live)));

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
