// SPDX-License-Identifier: AGPL-3.0-or-later
// The drawings are made of square dots, the size of the dots in the letters.

/** One dot in device pixels, always a whole number so that its edges are sharp. About 1.5 CSS pixels. */
export const dotSize = () => Math.max(1, Math.round(1.5 * (globalThis.devicePixelRatio || 1)));

/** A checkerboard of one colour, for areas. It stays quiet next to a line, and needs no second colour. */
export function checkerboard(ctx, color, size) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = size * 2;
  const paint = tile.getContext('2d');
  paint.fillStyle = color;
  paint.fillRect(0, 0, size, size);
  paint.fillRect(size, size, size, size);
  return ctx.createPattern(tile, 'repeat');
}
