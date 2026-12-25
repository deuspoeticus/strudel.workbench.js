<!--
  The frame of a tile: its title, the sound it shows, and pinning. The lens
  inside decides what `sound` is, and reads at the pin when there is one.
-->
<script>
  import { removePin, setPin } from '../focus/pins.js';

  let {
    id,
    title,
    editor,
    focus,
    sound, // { from, to } of the sound on show, or null
    line, // position in the code to go to, or null
    onadd,
    onclose, // left out for the last tile, which can't be closed
    children,
  } = $props();

  const pin = $derived(focus.pin(id));
  const place = $derived(
    line == null
      ? ''
      : [focus.trackTitle(line), `line ${focus.code.doc.lineAt(line).number}`].filter(Boolean).join(', '),
  );

  function togglePin() {
    if (pin) removePin(editor.view, id);
    else if (sound) setPin(editor.view, id, sound);
  }

  function onkeydown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'p') togglePin();
    else if (key === 'n') onadd();
    else if (key === 'x') onclose?.();
    else if (key === 'escape') editor.view.focus();
    else return;
    event.preventDefault();
  }
</script>

<!-- Keys work anywhere in the tile, so they are caught here. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class={['tile', { pinned: pin }]} aria-label={title} tabindex="-1" data-tile={id} {onkeydown}>
  <header>
    <h2>{title}</h2>
    {#if place}
      <button class="place" onclick={() => editor.goTo(line)} title="Go to this code">{place}</button>
    {/if}
    <div class="actions">
      <button
        aria-pressed={!!pin}
        disabled={!pin && !sound}
        onclick={togglePin}
        title={pin ? 'Follow the cursor again (P)' : 'Stay on this sound when the cursor moves (P)'}
      >
        {pin ? 'Pinned' : 'Pin'}
      </button>
      {#if onclose}
        <button onclick={onclose} title="Close this tile (X)">Close</button>
      {/if}
    </div>
  </header>
  {@render children()}
</section>

<style>
  .tile {
    display: flex;
    flex: 3 0 auto;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-bottom: 1px solid var(--ui-line);
  }

  .tile:focus-visible {
    outline: 2px solid var(--ui-text);
    outline-offset: -2px;
  }

  /* The same bar as on the pinned lines in the editor. */
  .pinned {
    box-shadow: inset 3px 0 var(--ui-accent);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }

  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  button {
    padding: 4px 8px;
    font: inherit;
  }

  .place {
    padding: 0;
    border: 0;
    background: none;
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
    text-decoration: underline;
    cursor: pointer;
  }

  .actions {
    display: flex;
    gap: 6px;
    margin-left: auto;
  }

  [aria-pressed='true'] {
    border-color: var(--ui-accent);
    background: var(--ui-wash);
    color: var(--ui-text);
  }

  @media (max-width: 540px), (max-height: 500px) {
    .tile {
      gap: 4px;
      padding: 6px 8px;
    }
  }

  @media (pointer: coarse) {
    .actions button {
      min-width: 64px;
    }
  }
</style>
