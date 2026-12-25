<script>
  import CodeEditor from './lib/CodeEditor.svelte';
  import SplitPane from './lib/SplitPane.svelte';
  import VisualPanel from './lib/VisualPanel.svelte';
  import { Focus } from './lib/focus.svelte.js';
  import { starterCode, starterCursor } from './lib/starter-code.js';
  import { stepTile } from './lib/tiles.js';

  const focus = new Focus();

  let editor = $state.raw(null);
  let playback = $state.raw({ started: false, pending: false, isDirty: false });
  let score = $state.raw(null); // the notes of the last run
  let error = $state('');

  let status = $derived.by(() => {
    if (playback.pending) return 'Loading';
    if (!playback.started) return 'Stopped';
    return playback.isDirty ? 'Playing, with edits not applied yet' : 'Playing';
  });

  /** The editor handles its own keys. These make the same ones work on a lens or a button. */
  function onkeydown(event) {
    if (event.key === 'F6' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); // browsers use it for the address bar
      stepTile(event.shiftKey ? -1 : 1);
      return;
    }
    if (!editor || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (editor.view.dom.contains(event.target)) return;
    const key = event.key.toLowerCase();
    if (key === 'enter') editor.play();
    else if (key === '.') editor.stop();
    else if (key === 'y' || (key === 'z' && event.shiftKey)) editor.redo();
    else if (key === 'z') editor.undo();
    else return;
    event.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

<div class="app">
  <header>
    <h1>Strudel workbench</h1>
    <button
      onclick={() => editor.play()}
      disabled={!editor || playback.pending}
      title="Ctrl+Enter"
    >
      {playback.started ? 'Update' : 'Play'}
    </button>
    <button
      onclick={() => editor.stop()}
      disabled={!playback.started}
      title="Ctrl+."
    >
      Stop
    </button>
    <span role="status">{status}</span>
    <nav aria-label="Test pages">
      <a href="./live-drag-test/index.html">Live drag test</a>
      <a href="./lfo-lens/index.html">LFO lens</a>
      <a href="https://github.com/deuspoeticus/strudel.workbench.js">Source</a>
    </nav>
  </header>

  <main>
    <SplitPane>
      {#snippet left()}
        <CodeEditor
          initialCode={starterCode}
          initialCursor={starterCursor}
          onEdit={(state) => (focus.code = state)}
          onReady={(created) => (editor = created)}
          onState={(state) => (playback = state)}
          onScore={(created) => (score = created)}
          onError={(message) => (error = message)}
        />
      {/snippet}
      {#snippet right()}
        <VisualPanel {editor} {focus} {score} {playback} />
      {/snippet}
    </SplitPane>
  </main>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--ui-line);
  }

  h1 {
    margin: 0 8px 0 0;
    font-size: 14px;
    font-weight: 600;
  }

  button {
    min-width: 72px;
    padding: 4px 12px;
    font: inherit;
  }

  [role='status'] {
    color: var(--ui-muted);
  }

  nav {
    display: flex;
    gap: 16px;
    margin-left: auto;
  }

  a {
    color: var(--ui-muted);
  }

  main {
    flex: 1;
    min-height: 0;
  }

  .error {
    margin: 0;
    max-height: 30%;
    overflow: auto;
    padding: 8px 12px;
    border-top: 1px solid var(--ui-line);
    color: var(--ui-error);
    white-space: pre-wrap;
  }
</style>
