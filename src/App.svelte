<script>
  import { redoDepth, undoDepth } from '@codemirror/commands';
  import CodeEditor from './lib/CodeEditor.svelte';
  import KeyHints from './lib/KeyHints.svelte';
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
      class={{ waiting: playback.started && playback.isDirty }}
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
        <svg viewBox="0 0 12 12" width="18" height="18" aria-hidden="true"><path d="M3 1h1v1h-1zM2 2h2v1h-2zM1 3h8v1h-8zM2 4h2v1h-2zM3 5h1v1h-1zM9 4h1v1h-1zM10 5h1v4h-1zM9 9h1v1h-1zM4 10h5v1h-5z" /></svg>
      </button>
      <button
        class="icon"
        aria-label="Redo"
        disabled={!focus.code || !redoDepth(focus.code)}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => editor.redo()}
      >
        <svg viewBox="0 0 12 12" width="18" height="18" aria-hidden="true"><path d="M8 1h1v1h-1zM8 2h2v1h-2zM3 3h8v1h-8zM8 4h2v1h-2zM8 5h1v1h-1zM2 4h1v1h-1zM1 5h1v4h-1zM2 9h1v1h-1zM3 10h5v1h-5z" /></svg>
      </button>
    {/if}
    <span role="status" class={{ started: playback.started }}>{status}</span>
    {#if compact.current}
      <button class="icon" popovertarget="links" aria-label="More">
        <svg viewBox="0 0 12 12" width="18" height="18" aria-hidden="true"><path d="M1 2h10v1h-10zM1 5h10v1h-10zM1 8h10v1h-10z" /></svg>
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
    <p class="error" role="alert"><b>Error</b>{error}</p>
  {/if}
  {#if !compact.current && !touch.current}
    <KeyHints />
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
    border-bottom: var(--px) solid var(--ui-line);
  }

  h1 {
    margin-right: 1ch;
  }

  header button {
    min-width: 8ch;
  }

  /* What is typed is not heard yet, and this button is how to hear it. */
  .waiting {
    border-color: var(--ui-text);
    background: var(--ui-text);
    color: var(--ui-bg);
  }

  .waiting:hover {
    background: var(--ui-muted);
  }

  header .icon {
    display: grid;
    place-items: center;
    min-width: 40px;
    padding: 4px;
  }

  [role='status'] {
    margin-left: 1ch;
    color: var(--ui-muted);
  }

  /* A square for stopped and a triangle for playing, as on a tape deck */
  [role='status']::before {
    content: '';
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-right: 1ch;
    background: currentColor;
  }

  .started {
    color: var(--ui-text);
  }

  .started::before {
    clip-path: polygon(
      0 0, 25% 0, 25% 12.5%, 50% 12.5%, 50% 25%, 75% 25%, 75% 37.5%, 100% 37.5%,
      100% 62.5%, 75% 62.5%, 75% 75%, 50% 75%, 50% 87.5%, 25% 87.5%, 25% 100%, 0 100%
    );
  }

  nav {
    display: flex;
    gap: 2ch;
    margin-left: auto;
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
    border-top: var(--px) solid var(--ui-error);
    color: var(--ui-error);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .error b {
    margin-right: 1ch;
    padding: 0 1ch;
    background: var(--ui-error);
    color: var(--ui-bg);
    font-weight: inherit;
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

    header button {
      min-width: 0;
    }

    header .icon {
      min-width: 40px;
    }

    [role='status'] {
      flex: 1;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      font-size: 11px;
      line-height: 14px;
    }

    [role='status']::before {
      display: none;
    }

    nav {
      inset: 52px 8px auto auto;
      margin: 0;
      padding: 0;
      border: var(--px) solid var(--ui-text);
      background: var(--ui-bg);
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
