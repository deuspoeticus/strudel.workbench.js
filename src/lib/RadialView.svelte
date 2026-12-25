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
      line: get('--ui-line'),
      fill: get('--ui-wash'),
      accent: get('--ui-accent'),
      ground: get('--ui-panel'),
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
<section class="radial" aria-label="Tracks" tabindex="-1" data-tile="radial" {onkeydown}>
  <header>
    <h2>Tracks</h2>
    <p>{open ? said || hint : ''}</p>
    {#if !compact.current}
      <button aria-expanded={open} onclick={() => (wanted = !wanted)}>{open ? 'Hide' : 'Show'}</button>
    {/if}
  </header>
  {#if open}
    <div class="body">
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
    padding: 12px;
    border-bottom: 1px solid var(--ui-line);
  }

  .radial:focus-visible {
    outline: 2px solid var(--ui-text);
    outline-offset: -2px;
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  p {
    flex: 1;
    margin: 0;
    overflow: hidden;
    color: var(--ui-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    padding: 4px 8px;
    font: inherit;
  }

  .body {
    display: flex;
    gap: 12px;
  }

  canvas {
    flex: 1 1 200px;
    min-width: 0;
    height: 280px;
    border-radius: 4px;
  }

  canvas:focus-visible {
    outline: 2px solid var(--ui-text);
  }

  ol {
    flex: 0 1 180px;
    min-width: 0;
    max-height: 280px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  li button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    border: 0;
    background: none;
    color: var(--ui-text);
    text-align: left;
    cursor: pointer;
  }

  li button:hover {
    background: var(--ui-line);
  }

  [aria-current] {
    box-shadow: inset 3px 0 var(--ui-accent);
  }

  .title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line {
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  svg {
    flex: none;
  }

  circle {
    fill: none;
    stroke: var(--ui-line);
    stroke-width: 1;
  }

  .this {
    stroke: var(--ui-text);
    stroke-width: 2.5;
  }

  @media (max-width: 540px), (max-height: 500px) {
    .radial {
      padding: 8px;
    }

    header p {
      white-space: normal;
    }

    .body {
      gap: 8px;
    }

    canvas {
      flex-basis: 0;
      height: 230px;
    }

    ol {
      flex: 0 0 124px;
      max-height: 230px;
    }

    li button {
      flex-wrap: wrap;
      gap: 0 8px;
      padding: 4px;
    }

    .title {
      flex-basis: calc(100% - 28px); /* the line goes below it */
    }

    .line {
      margin-left: 28px;
      font-size: 12px;
    }
  }
</style>
