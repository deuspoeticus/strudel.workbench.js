<script>
  import { onMount } from 'svelte';
  import { compact, stacked, touchedLast } from './screen.svelte.js';
  import { createWorkbenchEditor } from './strudel.js';

  let { initialCode, initialCursor, onReady, onEdit, onState, onScore, onError } = $props();
  let root;
  let editor = $state.raw(null);

  onMount(() => {
    editor = createWorkbenchEditor({
      root,
      initialCode,
      initialCursor,
      takesKeyboard: () => !touchedLast(),
      onEdit,
      onState,
      onScore,
      onError,
    });
    onReady(editor);
    return () => editor.destroy();
  });

  // Under 16px, Safari on iPhone zooms in when the keyboard opens. For these sizes, see app.css.
  $effect(() => editor?.setLook({ fontSize: compact.current ? 16.5 : 22, wrap: stacked.current }));
</script>

<div class="editor" data-tile bind:this={root}></div>

<style>
  .editor {
    height: 100%;
    overflow: hidden;
    --foreground: var(--ui-text); /* Strudel's outline around what is playing */
  }

  .editor :global(.cm-editor) {
    height: 100%;
  }

  .editor :global(.cm-scroller) {
    overscroll-behavior: contain;
  }
</style>
