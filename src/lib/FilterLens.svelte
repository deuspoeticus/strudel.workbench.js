<!-- The filter LFO of the sound the cursor is in, or of the pinned one. The drawing is in ../lens/lfo-lens.js. -->
<script>
  import { onMount, untrack } from 'svelte';
  import { readPin } from '../focus/pins.js';
  import { createLfoEditor, describeFilterLfo, readFilterLfo } from '../lens/filter-lfo.js';
  import { createLfoLens, formatHz } from '../lens/lfo-lens.js';
  import { SHAPES, levels } from '../lens/lfo-model.js';
  import Tile from './Tile.svelte';

  // How high each dot of the icon is, from left to right. One and a half turns of the wave.
  const ICONS = {
    tri: [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0, 1, 2, 3, 4, 5],
    sine: [2, 4, 5, 5, 4, 2, 1, 0, 0, 1, 2, 4, 5, 5, 4, 2],
    ramp: [0, 1, 1, 2, 3, 4, 4, 5, 0, 1, 1, 2, 3, 4, 4, 5],
    saw: [5, 4, 4, 3, 2, 1, 1, 0, 5, 4, 4, 3, 2, 1, 1, 0],
    square: [5, 5, 5, 5, 0, 0, 0, 0, 5, 5, 5, 5, 0, 0, 0, 0],
  };
  /** Each dot reaches to the one before it, so that jumps are drawn too. */
  const icon = (heights) =>
    heights
      .map((height, x) => {
        const before = heights[x - 1] ?? height;
        const reach = Math.max(Math.abs(height - before), 1);
        const top = 5 - (height >= before ? height : before - 1);
        return `M${x} ${top}h1v${reach}h-1z`;
      })
      .join('');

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
      fill: get('--ui-line'),
      accent: get('--ui-accent'),
      ground: get('--ui-bg'),
      font: style.fontFamily,
      size: style.fontSize,
    };
  }

  onMount(() => {
    lens = createLfoLens(canvas, { onEdit: (edit) => edits.edit(edit), colors });
    document.fonts.ready.then(() => lens.redraw());
    return () => lens.destroy();
  });

  $effect(() => lens?.setLog(byPitch));
  $effect(() => lens?.update({ lfo: lfo ?? null, params: reading?.params ?? {} }));
  // A pin changes the colour of the handles
  $effect(() => {
    void pin;
    lens?.redraw();
  });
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

  <div class="shapes" role="group" aria-label="Wave shape">
    {#each SHAPES as shape (shape)}
      <button
        aria-pressed={!!lfo?.active && lfo.shape === shape}
        disabled={shapeLocked}
        onclick={() => edits.setShape(shape)}
        aria-label={shape}
      >
        <svg viewBox="0 0 16 6" width="24" height="9" aria-hidden="true"><path d={icon(ICONS[shape])} /></svg>
        <span class="name">{shape}</span>
      </button>
    {/each}
  </div>

  <div class="bar">
    <p class="notes">{shown.notes?.join(' ') ?? ''}</p>
    <label><input type="checkbox" bind:checked={byPitch} disabled={!lfo} /> Space by pitch</label>
  </div>
</Tile>

<style>
  .values,
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 2ch;
  }

  .values {
    min-height: 30px;
    margin: 0;
    color: var(--ui-muted);
  }

  .range {
    color: var(--ui-text);
    font-size: var(--text-big);
    line-height: 30px;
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
  }

  /* The handle that has the keys is marked too. */
  canvas:focus-visible {
    outline-width: var(--px);
    outline-offset: 0;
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
    display: flex;
    flex: 1;
  }

  .shapes button {
    display: flex;
    flex: 1 0 auto;
    align-items: center;
    justify-content: center;
    gap: 1ch;
  }

  .shapes button + button {
    margin-left: calc(-1 * var(--px)); /* one line between them */
  }

  .bar {
    flex-wrap: nowrap;
    align-items: start;
    min-height: 48px;
  }

  label {
    display: flex;
    flex: none;
    align-items: center;
    gap: 1ch;
    cursor: pointer;
  }

  [type='checkbox'] {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
    border: var(--px) solid var(--ui-muted);
    appearance: none;
  }

  [type='checkbox']:checked {
    background: var(--ui-text);
    background-clip: content-box;
    padding: 3px;
  }

  .notes {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--ui-muted);
  }

  @media (pointer: coarse) {
    label {
      min-height: 40px;
    }
  }

  @media (max-width: 540px), (max-height: 500px) {
    .range {
      font-size: var(--text);
    }

    .stage {
      flex-basis: 220px;
    }

    .shapes button {
      flex-basis: 0;
    }

    .name {
      display: none;
    }
  }
</style>
