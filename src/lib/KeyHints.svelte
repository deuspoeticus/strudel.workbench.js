<!-- The bottom line: the keys that work where the keyboard is now. -->
<script>
  const EVERYWHERE = [['Ctrl+Enter', 'play or update'], ['Ctrl+.', 'stop']];
  const TILE = [['P', 'pin or unpin'], ['N', 'add tile'], ['X', 'close'], ['Esc', 'to the code']];
  const HINTS = {
    code: [...EVERYWHERE, ['F6', 'next tile']],
    rings: [['↑ ↓', 'track'], ['← →', 'note'], ['Enter', 'go to its code'], ['Esc', 'to the code'], ['F6', 'next tile']],
    wave: [['← →', 'handle'], ['↑ ↓', 'change'], ...TILE],
    tile: [...TILE, ['F6', 'next tile']],
    split: [['← →', 'resize'], ['F6', 'to a tile']],
    other: [...EVERYWHERE, ['F6', 'to a tile']],
  };

  let where = $state('other');
  let single = $state(true); // the last tile can't be closed

  function look() {
    const at = document.activeElement;
    single = document.querySelectorAll('section.tile').length < 2;
    const tile = at?.closest('[data-tile]')?.dataset.tile;
    if (at?.matches('[role="separator"]')) where = 'split';
    else if (tile === undefined) where = 'other';
    else if (tile === '') where = 'code';
    else if (tile === 'radial') where = 'rings';
    else where = at.matches('canvas') ? 'wave' : 'tile';
  }
</script>

<!-- When focus leaves, the next place has it only a moment later. -->
<svelte:window onfocusin={look} onfocusout={() => setTimeout(look)} />

<footer aria-label="Keys">
  {#each HINTS[where] as [key, does] (key)}
    {#if key !== 'X' || !single}<span><kbd>{key}</kbd> {does}</span>{/if}
  {/each}
</footer>

<style>
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 0 2ch;
    flex: none;
    height: 34px; /* one line: what doesn't fit is left out */
    padding: 5px 12px 0;
    overflow: hidden;
    border: solid transparent;
    border-width: 0 0 5px;
    box-shadow: inset 0 var(--px) var(--ui-line);
    color: var(--ui-muted);
  }

  span {
    white-space: nowrap;
  }

  kbd {
    padding: 0 0.5ch;
    background: var(--ui-raised);
    color: var(--ui-text);
    font: inherit;
  }
</style>
