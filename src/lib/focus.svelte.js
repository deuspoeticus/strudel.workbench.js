import { readAt, readTracks } from '../code/index.js';
import { readGroup } from '../focus/groups.js';
import { readPin } from '../focus/pins.js';

/**
 * What the whole app is looking at. The editor sets `code`, and every tile
 * reads the rest from here. Nothing in it is a copy: it all comes from the code.
 */
export class Focus {
  /** The editor's CodeMirror state, which never changes in place. Null until the editor is ready. */
  code = $state.raw(null);
  /** The track, function and value under the cursor, as `readAt` gives them. */
  at = $derived(this.code && readAt(this.code));
  /** The controls that work together with the one under the cursor, as `readGroup` gives them. */
  group = $derived(this.code && readGroup(this.code));
  tracks = $derived(this.code ? readTracks(this.code) : []);

  /** The name to show for the track at a position, or '' outside a track. */
  trackTitle(position) {
    return this.tracks.find(({ from, to }) => from <= position && position <= to)?.title ?? '';
  }

  /** The pin of one tile, or null if that tile follows the cursor. */
  pin(id) {
    return this.code && readPin(this.code, id);
  }
}
