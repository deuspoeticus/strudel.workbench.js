<!-- The filter LFO of the sound the cursor is in, or of the pinned one. The drawing is in ../lens/lfo-lens.js. -->
<script>
  import { onMount, untrack } from 'svelte';
  import { readPin } from '../focus/pins.js';
  import { createLfoEditor, describeFilterLfo, readFilterLfo } from '../lens/filter-lfo.js';
  import { createLfoLens, formatHz } from '../lens/lfo-lens.js';
  import { SHAPES, levels } from '../lens/lfo-model.js';
  import Tile from './Tile.svelte';

  const ICONS = {
    tri: 'M1 13 9 3l8 10 8-10',
    sine: 'M1 8C4 0 7 0 10 8s6 8 9 0 4-6 6-6',
    ramp: 'M1 13 12 3v10L25 3',
    saw: 'M1 3l11 10V3l13 10',
    square: 'M1 13V3h8v10h8V3h8',
  };

  let { id, editor, focus, onadd, onclose } = $props();

  let canvas;
  let lens = $state.raw(null);
  let byPitch = $state(false);

  /** The filter this tile is about: at its pin if it has one, or else at the cursor. */
  function read(state) {
    const pin = readPin(state, id);
    if (pin?.gone) return null;
    return pin ? readFilterLfo(state, pin.from) : readFilterLfo(state);
  }

  const edits = untrack(() => createLfoEditor(editor.view, read)); // there is one editor for the life of the page
  const reading = $derived(read(focus.code));
  const pin = $derived(focus.pin(id));
  const line = $derived(reading?.from ?? (pin && !pin.gone ? pin.from : null));
  const shown = $derived.by(() => {
    if (pin?.gone) return { stop: 'The pinned sound was deleted. Undo brings it back, or unpin this tile.' };
    if (pin && !reading) return { stop: 'No filter can be read in the pinned sound right now. The wave comes back when the code is finished and has one.' };
    return describeFilterLfo(reading);
  });
  const lfo = $derived(shown.lfo);
  const shapeLocked = $derived(!lfo || (!!reading.params.shape && !reading.params.shape.editable));

  const range = $derived.by(() => {
    if (!lfo) return '';
    if (!lfo.active) return formatHz(lfo.cutoff);
    const { top, bottom } = levels(lfo);
    const [low, high] = [top, bottom]
      .map((hz) => Math.min(Math.max(hz, lfo.floor), lfo.ceiling))
      .sort((a, b) => a - b);
    return `${formatHz(low)} to ${formatHz(high)}`;
  });
  const speed = $derived(lfo?.active && lfo.hz > 0 ? `${Number(lfo.hz.toFixed(2))} per second` : '');

  function colors() {
    const style = getComputedStyle(canvas);
    const get = (name) => style.getPropertyValue(name).trim();
    return {
      ink: get('--ui-text'),
      dim: get('--ui-muted'),
      line: get('--ui-line'),
      fill: get('--ui-wash'),
      accent: get('--ui-accent'),
      ground: get('--ui-panel'),
      font: style.fontFamily,
    };
  }

  onMount(() => {
    lens = createLfoLens(canvas, { onEdit: (edit) => edits.edit(edit), colors });
    return () => lens.destroy();
  });

  $effect(() => lens?.setLog(byPitch));
  $effect(() => lens?.update({ lfo: lfo ?? null, params: reading?.params ?? {} }));
</script>

<Tile {id} title="Filter LFO" {editor} {focus} sound={reading?.sound} {line} {onadd} {onclose}>
  <p class="values">
    <span class="range">{range}</span>
    <span>{speed}</span>
  </p>

  <div class="stage">
    <!-- The lens gives the canvas its label and its keys. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_interactive_element_to_noninteractive_role -->
    <canvas bind:this={canvas} class={{ off: !lfo }} tabindex={lfo ? 0 : -1} role="application"></canvas>
    {#if shown.stop}<p class="stop">{shown.stop}</p>{/if}
  </div>

  <div class="bar">
    <div class="shapes" role="group" aria-label="Wave shape">
      {#each SHAPES as shape (shape)}
        <button
          aria-pressed={!!lfo?.active && lfo.shape === shape}
          disabled={shapeLocked}
          onclick={() => edits.setShape(shape)}
          aria-label={shape}
        >
          <svg viewBox="0 0 26 16" width="26" height="16" aria-hidden="true"><path d={ICONS[shape]} /></svg>
          <span class="name">{shape}</span>
        </button>
      {/each}
    </div>
    <label><input type="checkbox" bind:checked={byPitch} disabled={!lfo} /> Space by pitch</label>
  </div>

  <p class="notes">{shown.notes?.join(' ') ?? ''}</p>
</Tile>

<style>
  .values,
  .bar,
  .shapes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }

  .values {
    min-height: 26px;
    margin: 0;
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
  }

  .range {
    color: var(--ui-text);
    font-size: 18px;
  }

  .stage {
    position: relative;
    flex: 1 0 240px;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: 4px;
  }

  canvas:focus-visible {
    outline: 2px solid var(--ui-text);
  }

  .off {
    visibility: hidden;
  }

  .stop {
    position: absolute;
    inset: 0;
    height: max-content;
    max-width: 48ch;
    margin: auto;
    padding: 0 12px;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .shapes {
    flex: 1 1 auto;
    gap: 6px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    font: inherit;
  }

  [aria-pressed='true'] {
    border-color: var(--ui-accent);
    background: var(--ui-wash);
    color: var(--ui-text);
  }

  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  label {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .notes {
    min-height: 2.8em;
    margin: 0;
    color: var(--ui-muted);
  }

  @media (pointer: coarse) {
    label {
      min-height: 40px;
    }

    [type='checkbox'] {
      width: 20px;
      height: 20px;
    }
  }

  @media (max-width: 540px), (max-height: 500px) {
    .values {
      min-height: 22px;
    }

    .range {
      font-size: 16px;
    }

    .stage {
      flex-basis: 210px;
    }

    .shapes {
      flex-wrap: nowrap;
    }

    .shapes button {
      flex: 1;
      justify-content: center;
    }

    .name {
      display: none;
    }
  }
</style>
