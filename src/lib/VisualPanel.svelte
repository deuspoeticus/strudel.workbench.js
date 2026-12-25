<script>
  import { onMount, tick } from 'svelte';
  import { removePin } from '../focus/pins.js';
  import FilterLens from './FilterLens.svelte';
  import FocusBar from './FocusBar.svelte';
  import RadialView from './RadialView.svelte';
  import { focusTile } from './tiles.js';

  let { editor, focus, score, playback } = $props();
  let panel;
  let canvas;
  let tiles = $state([1]); // their ids, from top to bottom
  let lastId = 1;

  const goToTile = (id) => focusTile(panel.querySelector(`[data-tile="${id}"]`));

  async function add() {
    tiles.push(++lastId);
    await tick();
    goToTile(lastId);
  }

  async function close(id) {
    const index = tiles.indexOf(id);
    tiles.splice(index, 1);
    removePin(editor.view, id);
    await tick();
    goToTile(tiles[Math.min(index, tiles.length - 1)]);
  }

  onMount(() => {
    const observer = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth * devicePixelRatio;
      canvas.height = canvas.clientHeight * devicePixelRatio;
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  });
</script>

<section aria-label="Visual panel" bind:this={panel}>
  {#if editor}
    <FocusBar {focus} onadd={add} />
    <RadialView {editor} {focus} {score} {playback} />
    {#each tiles as id (id)}
      <FilterLens {id} {editor} {focus} onadd={add} onclose={tiles.length > 1 ? () => close(id) : undefined} />
    {/each}
  {/if}
  <!--
    Strudel's own visuals, such as .pianoroll(), draw on the canvas with this id.
    Without it, Strudel adds one that covers the whole page.
  -->
  <canvas id="test-canvas" bind:this={canvas}></canvas>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: auto;
    scroll-padding-top: 48px; /* the bar at the top */
    background: var(--ui-panel);
  }

  canvas {
    display: block;
    flex: 1 0 120px;
    width: 100%;
    min-height: 0;
  }
</style>
