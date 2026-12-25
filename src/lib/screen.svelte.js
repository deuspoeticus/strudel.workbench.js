// What kind of screen the app is on. The same widths and heights are in the
// `@media` rules of the components, so change them together.
import { MediaQuery } from 'svelte/reactivity';

/** A phone held upright: the code is above the visuals instead of beside them. */
export const stacked = new MediaQuery('(max-width: 540px)');

/** A phone either way up: one kind of tile at a time, and a shorter header. */
export const compact = new MediaQuery('(max-width: 540px), (max-height: 500px)');

/** Fingers, so there may be no keyboard for undo, and no mouse to hover with. */
export const touch = new MediaQuery('(pointer: coarse)');

let lastInput = '';
addEventListener('pointerdown', (event) => (lastInput = event.pointerType), { capture: true });
addEventListener('keydown', () => (lastInput = 'keyboard'), { capture: true });

/** Was the last thing the person did a touch? Then moving to the code shouldn't open the on-screen keyboard. */
export const touchedLast = () => lastInput === 'touch';

/**
 * Keeps an element the size of what can be seen. Safari on iPhone lays its
 * keyboard over the page, and pushes the page up, without telling the layout.
 */
export function fitVisible(element) {
  const { visualViewport } = window;
  if (!visualViewport) return;
  const fit = () => {
    // Zoomed in, a part of the page is meant to be out of view
    const covered = visualViewport.scale < 1.01 && innerHeight - visualViewport.height > 80;
    element.style.height = covered ? `${visualViewport.height}px` : '';
    element.style.top = covered ? `${visualViewport.offsetTop}px` : '';
  };
  fit();
  visualViewport.addEventListener('resize', fit);
  visualViewport.addEventListener('scroll', fit);
  return () => {
    visualViewport.removeEventListener('resize', fit);
    visualViewport.removeEventListener('scroll', fit);
  };
}
