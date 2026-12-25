<script>
  import { stacked } from './screen.svelte.js';

  const MIN = 15;
  const MAX = 85;
  const KEY_STEP = 2;

  let { left, right } = $props();

  let container;
  let height = $state(0);
  // How much the first side gets, in percent: its width beside the other, or its height above it
  let sizes = $state({ beside: 50, above: 40 });
  const way = $derived(stacked.current ? 'above' : 'beside');
  const size = $derived(sizes[way]);
  let dragging = $state(false);
  let grip = 0; // from the edge of the divider to where it was grabbed, in px

  function resize(value) {
    sizes[way] = Math.min(MAX, Math.max(MIN, value));
  }

  function onpointerdown(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const edge = event.currentTarget.getBoundingClientRect();
    grip = stacked.current ? event.clientY - edge.top : event.clientX - edge.left;
    dragging = true;
  }

  function onpointermove(event) {
    if (!dragging) return;
    const box = container.getBoundingClientRect();
    const part = stacked.current
      ? (event.clientY - grip - box.top) / box.height
      : (event.clientX - grip - box.left) / box.width;
    resize(part * 100);
  }

  function onkeydown(event) {
    const target = {
      [stacked.current ? 'ArrowUp' : 'ArrowLeft']: size - KEY_STEP,
      [stacked.current ? 'ArrowDown' : 'ArrowRight']: size + KEY_STEP,
      Home: MIN,
      End: MAX,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    resize(target);
  }
</script>

<div
  class={['split', { dragging, stacked: stacked.current, short: stacked.current && height < 360 }]}
  bind:this={container}
  bind:clientHeight={height}
  style:--first="{size}%"
>
  <div class="tile" id="split-left">{@render left()}</div>
  <!-- A focusable separator is the standard pattern for a resizable split. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="divider"
    role="separator"
    tabindex="0"
    aria-label="Resize panels"
    aria-orientation={stacked.current ? 'horizontal' : 'vertical'}
    aria-controls="split-left"
    aria-valuemin={MIN}
    aria-valuemax={MAX}
    aria-valuenow={Math.round(size)}
    {onpointerdown}
    {onpointermove}
    onlostpointercapture={() => (dragging = false)}
    {onkeydown}
  ></div>
  <div class="tile">{@render right()}</div>
</div>

<style>
  .split {
    display: grid;
    --bar: 9px;
    grid-template: minmax(0, 1fr) / minmax(0, var(--first)) var(--bar) minmax(0, 1fr);
    height: 100%;
  }

  .stacked {
    grid-template: minmax(0, var(--first)) var(--bar) minmax(0, 1fr) / minmax(0, 1fr);
  }

  /* With an on-screen keyboard there is only room for the code. */
  .short:has(#split-left:focus-within) {
    grid-template-rows: minmax(0, 1fr);
  }

  .short:has(#split-left:focus-within) > :not(#split-left) {
    display: none;
  }

  .dragging {
    cursor: col-resize;
    user-select: none;
  }

  .stacked.dragging,
  .stacked .divider {
    cursor: row-resize;
  }

  .tile {
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .divider {
    background: var(--ui-line);
    background-clip: content-box;
    padding: 0 4px;
    cursor: col-resize;
    touch-action: none;
  }

  .divider:hover,
  .divider:focus-visible,
  .dragging .divider {
    background-color: var(--ui-muted);
    outline: none;
    padding: 0 2px;
  }

  .stacked .divider,
  .stacked .divider:hover,
  .stacked .divider:focus-visible {
    padding: 4px 0;
  }

  /* A wide bar with a grip, for a finger */
  @media (pointer: coarse) {
    .split {
      --bar: 24px;
    }

    .split .divider {
      display: grid;
      place-items: center;
      padding: 0;
      background: var(--ui-bg);
      border: solid var(--ui-line);
      border-width: 0 1px;
    }

    .split.stacked .divider {
      padding: 0;
      border-width: 1px 0;
    }

    .divider::before {
      content: '';
      width: 4px;
      height: 40px;
      border-radius: 2px;
      background: var(--ui-muted);
    }

    .stacked .divider::before {
      width: 40px;
      height: 4px;
    }

    .dragging .divider::before,
    .divider:focus-visible::before {
      background: var(--ui-text);
    }
  }
</style>
