<!-- Says what the cursor is on. Tiles that aren't pinned follow the same thing. -->
<script>
  import { compact } from './screen.svelte.js';

  let { focus, onadd, show = $bindable() } = $props();

  const parts = $derived.by(() => {
    const { at } = focus;
    if (!at) return [];
    return [focus.trackTitle((at.fn ?? at.track).from), at.fn?.name, at.value?.text].filter(Boolean);
  });
  const group = $derived(focus.group && `${focus.group.titles.join(' + ')}, ${focus.group.calls.length} controls`);
</script>

<div class="bar">
  {#if compact.current}
    <div class="kinds" role="group" aria-label="Show">
      <button aria-pressed={show === 'filters'} onclick={() => (show = 'filters')}>Filters</button>
      <button aria-pressed={show === 'tracks'} onclick={() => (show = 'tracks')}>Tracks</button>
    </div>
  {/if}
  <span class="label">Cursor</span>
  <span class="path">{parts.length ? parts.join(' › ') : 'not on a sound'}</span>
  {#if group}<span class="group" title="These controls work together. They are outlined in the code.">{group}</span>{/if}
  <button onclick={onadd} title="N, when the keyboard is in a tile">Add tile</button>
</div>

<style>
  /* Stays in view when the tiles below it scroll. */
  .bar {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--ui-line);
    background: var(--ui-panel);
  }

  .label {
    color: var(--ui-muted);
  }

  .path {
    flex: 1;
    min-width: 12ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group {
    padding: 0 6px;
    border-radius: 2px;
    outline: 1px solid var(--ui-accent); /* the same as in the code */
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    padding: 4px 8px;
    font: inherit;
    white-space: nowrap;
  }

  .kinds {
    display: flex;
    gap: 4px;
  }

  [aria-pressed='true'] {
    border-color: var(--ui-accent);
    background: var(--ui-wash);
    color: var(--ui-text);
  }

  @media (max-width: 540px), (max-height: 500px) {
    .bar {
      padding: 4px 8px;
    }

    .path {
      min-width: 0;
    }

    /* The group is outlined in the code as well. */
    .label,
    .group {
      display: none;
    }
  }
</style>
