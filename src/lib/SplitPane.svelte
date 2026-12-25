<script>
  const MIN = 15;
  const MAX = 85;
  const KEY_STEP = 2;

  let { left, right } = $props();

  let container;
  let size = $state(50); // width of the left side, in percent
  let dragging = $state(false);

  function resize(value) {
    size = Math.min(MAX, Math.max(MIN, value));
  }

  function onpointerdown(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging = true;
  }

  function onpointermove(event) {
    if (!dragging) return;
    const box = container.getBoundingClientRect();
    resize(((event.clientX - box.left) / box.width) * 100);
  }

  function onkeydown(event) {
    const target = {
      ArrowLeft: size - KEY_STEP,
      ArrowRight: size + KEY_STEP,
      Home: MIN,
      End: MAX,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    resize(target);
  }
</script>

<div class={['split', { dragging }]} bind:this={container} style:--left="{size}%">
  <div class="tile" id="split-left">{@render left()}</div>
  <!-- A focusable separator is the standard pattern for a resizable split. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="divider"
    role="separator"
    tabindex="0"
    aria-label="Resize panels"
    aria-orientation="vertical"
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
    grid-template-columns: minmax(0, var(--left)) 9px minmax(0, 1fr);
    height: 100%;
  }

  .dragging {
    cursor: col-resize;
    user-select: none;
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
</style>
