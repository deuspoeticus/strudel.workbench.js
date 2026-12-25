<script>
  import { onMount } from 'svelte';
  import FilterLens from './FilterLens.svelte';

  let { editor, revision } = $props();
  let canvas;

  onMount(() => {
    const observer = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth * devicePixelRatio;
      canvas.height = canvas.clientHeight * devicePixelRatio;
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  });
</script>

<section aria-label="Visual panel">
  {#if editor}
    <FilterLens {editor} {revision} />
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
    background: var(--ui-panel);
  }

  canvas {
    display: block;
    flex: 1 0 120px;
    width: 100%;
    min-height: 0;
  }
</style>
