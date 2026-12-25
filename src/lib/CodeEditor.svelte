<script>
  import { onMount } from 'svelte';
  import { createWorkbenchEditor } from './strudel.js';

  let { initialCode, initialCursor, onReady, onEdit, onState, onScore, onError } = $props();
  let root;

  onMount(() => {
    const editor = createWorkbenchEditor({ root, initialCode, initialCursor, onEdit, onState, onScore, onError });
    onReady(editor);
    return () => editor.destroy();
  });
</script>

<div class="editor" data-tile bind:this={root}></div>

<style>
  .editor {
    height: 100%;
    overflow: hidden;
  }

  .editor :global(.cm-editor) {
    height: 100%;
  }
</style>
