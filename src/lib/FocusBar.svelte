<!-- Says what the cursor is on. Tiles that aren't pinned follow the same thing. -->
<script>
  import { compact } from './screen.svelte.js';

  let { focus, onadd, show = $bindable() } = $props();

  const parts = $derived.by(() => {
    const { at } = focus;
    if (!at) return [];
    return [focus.trackTitle((at.fn ?? at.track).from), at.fn?.name, at.value?.text].filter(Boolean);
  });
  const group = $derived(focus.group && `${focus.group.titles.join(' + ')} ×${focus.group.calls.length}`);
</script>

<div class="frame"><div class="bar">
  {#if compact.current}
    <div class="kinds" role="group" aria-label="Show">
      <button aria-pressed={show === 'filters'} onclick={() => (show = 'filters')}>Filters</button>
      <button aria-pressed={show === 'tracks'} onclick={() => (show = 'tracks')}>Tracks</button>
    </div>
  {/if}
  <span class="label">Cursor</span>
  <span class="path">{parts.length ? parts.join(' › ') : 'not on a sound'}</span>
  {#if group}<span class="group" title="{focus.group.calls.length} controls work together. They are outlined in the code.">{group}</span>{/if}
  <button class="add" onclick={onadd} title="N, when the keyboard is in a tile">Add tile</button>
</div></div>

<style>
  /* Stays in view when the tiles below it scroll. */
  .frame {
    position: sticky;
    top: 0;
    z-index: 1;
    flex: none;
    container-type: inline-size;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 1ch;
    padding: 6px 12px;
    border-bottom: var(--px) solid var(--ui-line);
    background: var(--ui-bg);
  }

  /* The colour that the cursor's function has in the code */
  .label {
    padding: 0 0.5ch;
    background: var(--ui-focus);
    color: var(--ui-bg);
  }

  .path {
    flex: 1 0 auto;
    max-width: 24ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group {
    margin: 0 2px 0 auto;
    padding: 0 0.5ch;
    outline: var(--px) solid var(--ui-focus); /* the same as in the code */
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .add {
    margin-left: auto;
  }

  .group + .add {
    margin-left: 0;
  }

  .kinds {
    display: flex;
  }

  .kinds button + button {
    margin-left: calc(-1 * var(--px));
  }

  /* Less room: first the word goes and leaves its colour, then the group, which the code shows too */
  @container (max-width: 680px) {
    .label {
      width: 12px;
      height: 24px;
      overflow: hidden;
      color: transparent;
    }
  }

  @container (max-width: 520px) {
    .group {
      display: none;
    }

    .path {
      flex-shrink: 1;
    }

    .group + .add {
      margin-left: auto;
    }
  }

  @media (max-width: 540px), (max-height: 500px) {
    .bar {
      padding: 4px 8px;
    }

    /* No room for these. The code marks both, and each tile says its track. */
    .label,
    .path,
    .group {
      display: none;
    }

    .group + .add {
      margin-left: auto;
    }
  }
</style>
