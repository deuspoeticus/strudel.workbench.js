<script>
  import { redoDepth, undoDepth } from '@codemirror/commands';
  import CodeEditor from './lib/CodeEditor.svelte';
  import SplitPane from './lib/SplitPane.svelte';
  import VisualPanel from './lib/VisualPanel.svelte';
  import { Focus } from './lib/focus.svelte.js';
  import { compact, fitVisible, touch } from './lib/screen.svelte.js';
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
    if (!playback.isDirty) return 'Playing';
    return compact.current ? 'Edits not applied' : 'Playing, with edits not applied yet';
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

<div class="app" {@attach fitVisible}>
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
    {#if compact.current || touch.current}
      <!-- Holding on to the press keeps the keyboard open while typing. -->
      <button
        class="icon"
        aria-label="Undo"
        disabled={!focus.code || !undoDepth(focus.code)}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => editor.undo()}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M7 3 3 7l4 4M3 7h8a5 5 0 0 1 0 10H7" /></svg>
      </button>
      <button
        class="icon"
        aria-label="Redo"
        disabled={!focus.code || !redoDepth(focus.code)}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => editor.redo()}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m13 3 4 4-4 4M17 7H9a5 5 0 0 0 0 10h4" /></svg>
      </button>
    {/if}
    <span role="status">{status}</span>
    {#if compact.current}
      <button class="icon" popovertarget="links" aria-label="More">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
      </button>
    {/if}
    <nav id="links" aria-label="Test pages" popover={compact.current ? 'auto' : undefined}>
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
    position: fixed;
    inset: 0 0 auto;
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

  .icon {
    display: grid;
    place-items: center;
    min-width: 40px;
    padding: 4px;
  }

  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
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
    overflow-wrap: anywhere;
  }

  @media (max-width: 540px), (max-height: 500px) {
    header {
      flex-wrap: nowrap;
      gap: 6px;
      padding: 6px 8px;
    }

    h1 {
      position: absolute;
      clip-path: inset(50%);
    }

    button {
      min-width: 64px;
      padding: 4px 8px;
    }

    .icon {
      min-width: 40px;
      padding: 4px;
    }

    [role='status'] {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-size: 12px;
    }

    nav {
      inset: 52px 8px auto auto;
      margin: 0;
      padding: 4px 0;
      border: 1px solid var(--ui-line);
      border-radius: 4px;
      background: var(--ui-panel);
    }

    nav:popover-open {
      display: block;
    }

    nav:not(:popover-open) {
      display: none;
    }

    nav a {
      display: block;
      padding: 12px 16px;
      color: var(--ui-text);
    }
  }

  /* No room for it: Play, Update and Stop say the same. Screen readers still get it. */
  @media (max-width: 370px) {
    [role='status'] {
      clip-path: inset(50%);
    }
  }
</style>
