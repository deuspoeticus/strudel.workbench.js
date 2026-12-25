// Moving the keyboard between tiles. A tile is any element with `data-tile`.

const allTiles = () => 
  [...document.querySelectorAll('[data-tile]')].filter((tile) => tile.getClientRects().length); // some are hidden on a small screen;

/** Goes to the part of the tile that takes keys, or to the tile itself. */
export function focusTile(tile) {
  (tile.querySelector('.cm-content, canvas[tabindex="0"]') ?? tile).focus();
}

/** Goes to the next tile (1) or the one before (-1), and round at the ends. */
export function stepTile(step) {
  const tiles = allTiles();
  const now = tiles.findIndex((tile) => tile.contains(document.activeElement));
  const next = now < 0 ? (step > 0 ? 0 : -1) : (now + step) % tiles.length;
  const tile = tiles.at(next);
  if (tile) focusTile(tile);
}
