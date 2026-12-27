<!-- Every track as a ring, with its notes and its filter LFO. The drawing is in ../radial/radial-view.js. -->
<script>
  import { createRadialView } from '../radial/radial-view.js';
  import { readNotes, readRings } from '../radial/rings.js';
  import { compact, touch } from './screen.svelte.js';

  let { editor, focus, score, playback } = $props();

  let canvas = $state.raw(null);
  let view = $state.raw(null);
  let wanted = $state(true);
  const open = $derived(wanted || compact.current); // there, it has a tab of its own
  let cycle = $state(0); // the one on show
  let under = $state.raw(null); // what the mouse or the keys are on

  const lineOf = (position) => focus.code.doc.lineAt(Math.min(position, focus.code.doc.length)).number;
  const rings = $derived(focus.code ? readRings(focus.code) : []);
  const notes = $derived(focus.code && score ? readNotes(focus.code, score, cycle, rings) : []);
  const cursor = $derived(focus.code?.selection.main ?? null);
  const focused = $derived(cursor ? rings.findIndex(({ from, to }) => from <= cursor.head && cursor.head <= to) : -1);

  const said = $derived.by(() => {
    const ring = rings[under?.ring];
    if (!ring) return '';
    if (under.wave) return `${ring.title}, filter LFO, line ${lineOf(under.wave.from)}`;
    if (!under.note) return `${ring.title}, line ${lineOf(ring.from)}`;
    const { label, place } = under.note;
    return [label, ring.title, place && `line ${lineOf(place.from)}`].filter(Boolean).join(', ');
  });
  const hint = $derived.by(() => {
    if (!rings.length) return 'Write a track, such as $: note("c2*4"), to see its ring.';
    if (!score) return 'Loading the notes';
    if (playback.isDirty) return `${playback.started ? 'Press Update' : 'Press Play'} to see the notes of your edits.`;
    return `One turn is one cycle. ${touch.current ? 'Tap' : 'Click'} an arc to go to its code.`;
  });

  function go({ ring, note, wave }) {
    // A note without a place of its own, such as note(60), goes to its track.
    editor.goTo(note?.place?.from ?? wave?.from ?? rings[ring].from);
  }

  function colors() {
    const style = getComputedStyle(canvas);
    const get = (name) => style.getPropertyValue(name).trim();
    return {
      ink: get('--ui-text'),
      dim: get('--ui-muted'),
      line: get('--ui-faint'),
      fill: get('--ui-line'),
      accent: get('--ui-focus'),
    };
  }

  function onkeydown(event) {
    if (event.defaultPrevented || event.key !== 'Escape') return;
    event.preventDefault();
    editor.view.focus();
  }

  $effect(() => {
    if (!canvas) return;
    const created = createRadialView(canvas, { onPick: go, onHover: (target) => (under = target), colors });
    view = created;
    return () => {
      created.destroy();
      view = null;
      under = null;
    };
  });
  $effect(() => view?.update({ rings, notes, focused, cursor, playing: playback.started }));

  // The playhead
  $effect(() => {
    if (!view) return;
    let frame;
    const tick = () => {
      const now = editor.now();
      cycle = Math.floor(now);
      view.setTime(now);
      if (playback.started) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- Keys work anywhere in the tile, so they are caught here. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class={['radial', { closed: !open }]} aria-label="Tracks" tabindex="-1" data-tile="radial" {onkeydown}>
  <header>
    <h2>Tracks</h2>
    {#if !compact.current}
      <button aria-expanded={open} onclick={() => (wanted = !wanted)}>{open ? 'Hide' : 'Show'}</button>
    {/if}
  </header>
  {#if open}
    <div class="body">
      <p>{said || hint}</p>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        tabindex={rings.length ? 0 : -1}
        role="application"
        aria-label={`${said ? `${said}. ` : ''}Tracks as rings. Up and down arrows choose a track, left and right a note, Enter goes to its code.`}
      ></canvas>
      <ol>
        {#each rings as ring, index (index)}
          <li>
            <button aria-current={index === focused ? 'true' : undefined} onclick={() => editor.goTo(ring.from)} title="Go to this code">
              <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
                {#each rings as _, other (other)}
                  <circle cx="10" cy="10" r={9 - (other * 7) / rings.length} class={{ this: other === index }} />
                {/each}
              </svg>
              <span class="title">{ring.title}</span>
              <span class="line">{ring.muted ? 'muted' : `line ${lineOf(ring.from)}`}</span>
            </button>
          </li>
        {/each}
      </ol>
    </div>
  {/if}
</section>

<style>
  .radial {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 8px;
    margin: 27px 12px 0;
    padding: 0 12px 12px;
    border: var(--px) solid var(--ui-line);
  }

  .radial:focus-within,
  .radial:focus-visible {
    border-color: var(--ui-text);
    outline: none;
  }

  .radial.closed {
    padding-bottom: 0;
    border-width: var(--px) 0 0;
  }

  header {
    display: flex;
    align-items: center;
    gap: 1ch;
    margin-top: -15px;
  }

  h2 {
    margin-left: -1ch;
    padding: 0 1ch;
    background: var(--ui-bg);
  }

  header button {
    margin-left: auto;
    box-shadow: 0 0 0 6px var(--ui-bg);
  }

  /* The rings, and beside them the list of tracks with the text below it */
  .body {
    display: grid;
    grid-template: 'rings list' minmax(0, 1fr) 'rings text' 96px / minmax(0, 1fr) minmax(0, min(24ch, 45%));
    gap: 8px 12px;
    height: 280px;
  }

  p {
    grid-area: text;
    align-self: end;
    margin: 0;
    color: var(--ui-muted);
    overflow-wrap: anywhere;
  }

  canvas {
    grid-area: rings;
    width: 100%;
    height: 280px;
  }

  canvas:focus-visible {
    outline-width: var(--px);
    outline-offset: 0;
  }

  ol {
    grid-area: list;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  li button {
    display: flex;
    align-items: center;
    gap: 1ch;
    width: 100%;
    padding: 2px 1ch;
    border: 0;
    text-align: left;
  }

  li button:focus-visible {
    outline-offset: calc(-2 * var(--px));
  }

  /* The track that the cursor is in, in the colour of its ring */
  [aria-current] {
    box-shadow: inset 4.5px 0 var(--ui-focus);
  }

  .title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line {
    color: var(--ui-muted);
    white-space: nowrap;
  }

  circle {
    fill: none;
    stroke: var(--ui-line);
    stroke-width: 1.5;
  }

  .this {
    stroke: var(--ui-text);
    stroke-width: 3;
  }

  @media (max-width: 540px), (max-height: 500px) {
    .radial {
      margin: 18px 6px 8px;
      padding: 0 6px 6px;
    }

    .body {
      grid-template: 'text text' 48px 'rings list' 230px / minmax(0, 1fr) 124px;
      gap: 8px;
      height: auto;
    }

    p {
      align-self: start;
    }

    canvas {
      height: 230px;
    }

    li button {
      flex-wrap: wrap;
      gap: 0 8px;
      padding: 4px 8px;
    }

    .title {
      flex-basis: calc(100% - 28px); /* the line goes below it */
    }

    .line {
      margin-left: 28px;
    }
  }
</style>
