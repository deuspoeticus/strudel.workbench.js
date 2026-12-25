<!-- Empty on purpose. The first lens goes here in milestone 2. -->
<script>
  import { onMount } from 'svelte';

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
  <p>Visual panel</p>
  <!--
    Strudel's own visuals, such as .pianoroll(), draw on the canvas with this id.
    Without it, Strudel adds one that covers the whole page.
  -->
  <canvas id="test-canvas" bind:this={canvas}></canvas>
</section>

<style>
  section {
    position: relative;
    display: grid;
    place-items: center;
    height: 100%;
    background: var(--ui-panel);
    color: var(--ui-muted);
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
