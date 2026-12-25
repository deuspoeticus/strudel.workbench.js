<!-- Says what the cursor is on. Tiles that aren't pinned follow the same thing. -->
<script>
  let { focus, onadd } = $props();

  const parts = $derived.by(() => {
    const { at } = focus;
    if (!at) return [];
    return [focus.trackTitle((at.fn ?? at.track).from), at.fn?.name, at.value?.text].filter(Boolean);
  });
</script>

<div class="bar">
  <span class="label">Cursor</span>
  <span class="path">{parts.length ? parts.join(' › ') : 'not on a sound'}</span>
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    padding: 4px 8px;
    font: inherit;
    white-space: nowrap;
  }
</style>
