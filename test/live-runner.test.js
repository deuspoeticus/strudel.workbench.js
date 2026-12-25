import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { ChangeSet, Text } from '@codemirror/state';
import { createLiveRunner } from '../src/playback/live-runner.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let doc, runs, playing, runner, evaluate, overlap;

/** Replaces the only `find` in the editor. */
function change(find, insert, kind) {
  const from = doc.toString().indexOf(find);
  assert.ok(from >= 0, find);
  const changes = ChangeSet.of({ from, to: from + find.length, insert }, doc.length);
  doc = changes.apply(doc);
  runner.changed(changes, kind);
}

beforeEach(async () => {
  doc = Text.of(['a(1)', 'b(2)']);
  runs = [];
  playing = false;
  let busy = 0;
  overlap = false;
  evaluate = async () => true;
  runner = createLiveRunner({
    getDoc: () => doc,
    isPlaying: () => playing,
    interval: 30,
    evaluate: async (code, whole) => {
      overlap ||= busy > 0;
      busy++;
      runs.push(code);
      const ok = await evaluate(code);
      busy--;
      if (ok && whole) playing = true;
      return ok;
    },
  });
  await runner.runAll();
});

describe('live runner', () => {
  it('limits the runs of a drag, and ends on the final value', async () => {
    for (let i = 10; i < 30; i++) {
      change(i === 10 ? 'a(1)' : `a(${i - 1})`, `a(${i})`, 'live');
      await sleep(5);
    }
    await sleep(60);
    assert.equal(runs.at(-1), 'a(29)\nb(2)');
    assert.ok(runs.length >= 3 && runs.length <= 8, `${runs.length} runs`);
    assert.equal(runner.hasEdits, false);
  });
  it('keeps typing silent until everything is run', async () => {
    change('b(2)', 'b(2', 'typed');
    await sleep(50);
    assert.equal(runs.length, 1);
    change('a(1)', 'a(7).c(3)', 'live');
    await sleep(50);
    assert.equal(runs.at(-1), 'a(7).c(3)\nb(2)');
    assert.equal(runner.hasEdits, true);
    change('b(2', 'b(5)', 'typed');
    await runner.runAll();
    assert.equal(runs.at(-1), 'a(7).c(3)\nb(5)');
    assert.equal(runner.hasEdits, false);
  });
  it('stays silent when the changed place is itself unfinished typing', async () => {
    change('b(2)', 'b(2)\nc(3)', 'typed');
    change('c(3)', 'c(4)', 'live');
    await sleep(50);
    assert.equal(runs.length, 1);
    assert.equal(runner.hasEdits, true);
  });
  it('does not run after a stop', async () => {
    change('a(1)', 'a(2)', 'live');
    playing = false;
    await sleep(50);
    assert.equal(runs.length, 1);
    change('a(2)', 'a(3)', 'live');
    await runner.runAll();
    assert.equal(runs.at(-1), 'a(3)\nb(2)');
  });
  it('never overlaps, and does not lose an Update asked for during a drag', async () => {
    evaluate = async () => (await sleep(40), true);
    change('a(1)', 'a(2)', 'live');
    await sleep(35);
    change('b(2)', 'b(9)', 'typed');
    runner.runAll();
    change('a(2)', 'a(3)', 'live');
    await sleep(250);
    assert.equal(overlap, false);
    assert.equal(runs.at(-1), 'a(3)\nb(9)');
  });
  it('catches up with a drag that went on while the editor was starting', async () => {
    evaluate = async () => (await sleep(40), true);
    const done = runner.runAll();
    change('a(1)', 'a(2)', 'live');
    await done;
    await sleep(100);
    assert.equal(runs.at(-1), 'a(2)\nb(2)');
  });
  it('keeps playing the old code after a failed run', async () => {
    change('b(2)', 'b(', 'typed');
    evaluate = async () => false;
    await runner.runAll();
    evaluate = async () => true;
    change('a(1)', 'a(5)', 'live');
    await sleep(50);
    assert.equal(runs.at(-1), 'a(5)\nb(2)');
  });
  it('remembers a change that is heard already, without a run', async () => {
    change('a(1)', 'a(4)', 'heard');
    await sleep(50);
    assert.equal(runs.length, 1);
    assert.equal(runner.hasEdits, false);
    change('b(2)', 'b(3)', 'live');
    await sleep(50);
    assert.equal(runs.at(-1), 'a(4)\nb(3)');
  });
  it('says where the code of the last run is in the editor', async () => {
    change('a(1)', '// hi\na(1)', 'typed');
    assert.deepEqual(runner.trail.locate(5, 9), [11, 15]);
    change('b(2)', '', 'typed');
    assert.equal(runner.trail.locate(5, 9), null);
  });

  it('keeps the places of the last run that worked, also after one that failed', async () => {
    const { trail } = runner;
    evaluate = async () => false;
    change('a(1)', 'long(1)', 'typed');
    await runner.runAll();
    change('long(1)', 'longer(1)', 'typed');
    assert.deepEqual(trail.locate(5, 9), [10, 14]);
  });

  it('can run without starting, and Play still starts it', async () => {
    const silents = [];
    const quiet = createLiveRunner({
      getDoc: () => doc,
      isPlaying: () => false,
      evaluate: async (_code, _whole, silent) => (silents.push(silent), await sleep(5), true),
    });
    quiet.prepare();
    await sleep(1);
    await quiet.runAll();
    await sleep(20);
    assert.deepEqual(silents, [true, false]);
  });
});
