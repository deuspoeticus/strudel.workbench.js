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
  /* A frame with its title in the top line, as programs in a terminal have. */
  .tile {
    display: flex;
    flex: 3 0 auto;
    flex-direction: column;
    gap: 8px;
    margin: 27px 12px 12px;
    padding: 0 12px 8px;
    border: var(--px) solid var(--ui-line);
  }

  .tile:focus-within,
  .tile:focus-visible {
    border-color: var(--ui-text);
    outline: none;
  }

  /* The colour of the bar on the pinned lines in the code, here and on everything inside. */
  .pinned,
  .pinned:focus-within {
    --ui-accent: var(--ui-pin);
    border-color: var(--ui-pin);
  }

  .pinned:focus-within {
    box-shadow: 0 0 0 var(--px) var(--ui-pin);
  }

  header {
    display: flex;
    align-items: center;
    margin-top: -15px;
  }

  h2,
  .place {
    background: var(--ui-bg);
  }

  h2 {
    margin-left: -1ch;
    padding: 0 1ch;
    white-space: nowrap;
  }

  .place {
    min-width: 0;
    min-height: 0;
    padding: 0 1ch 0 0;
    overflow: hidden;
    border: 0;
    color: var(--ui-muted);
    text-decoration: underline;
    text-overflow: ellipsis;
    text-underline-offset: 4px;
  }

  .place:hover {
    color: var(--ui-text);
  }

  .actions {
    display: flex;
    gap: 6px;
    margin-left: auto;
    padding: 0 6px;
    background: var(--ui-bg);
  }

  .actions [aria-pressed='true'] {
    border-color: var(--ui-pin);
    background: var(--ui-pin);
  }

  @media (max-width: 540px), (max-height: 500px) {
    .tile {
      gap: 4px;
      margin: 26px 6px 8px;
      padding: 0 6px 6px;
    }
  }

  @media (pointer: coarse) {
    header {
      margin-top: -20px;
    }

    .actions button {
      min-width: 56px;
    }
  }
</style>
