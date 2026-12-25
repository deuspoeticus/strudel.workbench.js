// Which controls work together. The rule is Strudel's own: two controls are in
// one group when its sound engine feeds them into the same part, such as one
// filter or one envelope. Names alone would miss some: `lpf` goes with `ftype`,
// and `lpattack` doesn't go with `attack`.
import { readSameSound } from '../code/index.js';

/** The controls of one filter. All three filters have the same ones. */
const filter = (p, cutoff, resonance) => `${cutoff} ${resonance} ${p}env ${p}e ${p}attack ${p}a ${p}decay ${p}d
  ${p}sustain ${p}s ${p}release ${p}r ${p}rate ${p}sync ${p}depth ${p}depthfrequency ${p}depthfreq
  ${p}shape ${p}dc ${p}skew ftype fanchor`;

/** The controls that move a value over time in Strudel's wavetable synth. */
const moving = (p, short) => `${p}env ${p}attack ${short}att ${p}decay ${short}dec ${p}sustain ${short}sus
  ${p}release ${short}rel ${p}rate ${p}sync ${p}depth ${p}shape ${p}dc ${p}skew`;

// Long and short names. A control in more than one group is shared, such as `ftype`.
// test/groups.test.js checks this list against the Strudel version in use.
const GROUPS = {
  'Low-pass filter': `${filter('lp', 'cutoff ctf lpf lp', 'resonance lpq')} drive`, // only its ladder type has drive
  'High-pass filter': filter('hp', 'hcutoff hpf hp', 'hresonance hpq'),
  'Band-pass filter': filter('bp', 'bandf bpf bp', 'bandq bpq'),
  'Volume envelope': 'attack att decay dec sustain sus release rel adsr ad ds ar', // `ds` was once a name for `delaysync`
  'Pitch envelope': 'penv pattack patt pdecay pdec psustain psus prelease prel pcurve panchor',
  Vibrato: 'vib vibrato v vibmod vmod',
  Volume: 'gain velocity vel',
  Tremolo: `tremolo trem tremolosync tremsync tremolodepth tremdepth tremoloskew tremskew
    tremolophase tremphase tremoloshape tremshape`,
  Phaser: 'phaserrate ph phaser phasersweep phs phasercenter phc phaserdepth phd phasdp',
  Delay: 'delay delaytime delayt dt delayfeedback delayfb dfb delaysync delays',
  Reverb: `room roomsize size sz rsize roomfade rfade roomlp rlp roomdim rdim
    ir iresponse irspeed irbegin`,
  Distortion: `distort dist distortvol distvol distorttype disttype
    soft hard cubic diode asym fold sinefold chebyshev`,
  Compressor: 'compressor compressorKnee compressorRatio compressorAttack compressorRelease',
  Ducking: 'duckorbit duck duckdepth duckonset duckons duckattack duckatt datt',
  'Pulse width': 'pw pwrate pwr pwsweep pws',
  Unison: 'unison spread detune det',
  'Wavetable position': `wt wavetablePosition ${moving('wt', 'wt')}`,
  'Wavetable warp': `warp wavetableWarp warpmode wavetableWarpMode ${moving('warp', 'warp')}`,
  'Sample playback': 'begin end speed unit loop loopBegin loopb loopEnd loope',
  'Byte beat': 'byteBeatExpression bbexpr bb byteBeatStartTime bbst',
  Chord: 'chord dictionary dict anchor offset octaves mode voicing',
};
const FM = 'FM';
const FM_NAME = /^fm(?:[ih]|env|e|wave|attack|att|decay|dec|sustain|sus|release|rel)?\d{0,2}$/; // fm, fmh2, fmi21

/** Every listed control. Only the tests read this directly. */
export const byName = new Map();
for (const [title, names] of Object.entries(GROUPS)) {
  for (const name of names.split(/\s+/)) byName.set(name, [...(byName.get(name) ?? []), title]);
}

/** The titles of the groups that a control is in, by its long or short name. */
export const groupsOf = (name) => (FM_NAME.test(name) ? [FM] : (byName.get(name) ?? []));

const MODULATORS = ['lfo', 'env', 'bmod'];
const TARGET = /[{,]\s*(?:control|c)\s*:\s*(["'`])\s*(\w+)\s*\1/;

/** `lfo`, `env` and `bmod` belong to what they move: `c` if it is given, or else the control right before. */
function groupsOfCall({ fn, args, before }) {
  if (!MODULATORS.includes(fn.name)) return groupsOf(fn.name);
  const target = TARGET.exec(args[0]?.text ?? '')?.[2] ?? before.find((name) => !MODULATORS.includes(name));
  return target ? groupsOf(target) : [];
}

/**
 * The group of controls that the cursor is in, or null if it is in none or if
 * the control is alone. Otherwise `{ titles, calls }`: `titles` has more than
 * one name only for a shared control, such as `ftype` with two filters, and
 * `calls` are the group's calls, as `readSameSound` gives them.
 */
export function readGroup(state, pos = state.selection.main.head) {
  const found = readSameSound(state, (call) => groupsOfCall(call).length > 0, pos);
  if (!found) return null;
  const others = found.calls.filter((call) => call !== found.at);
  const titles = groupsOfCall(found.at).filter((title) => others.some((call) => groupsOfCall(call).includes(title)));
  if (!titles.length) return null;
  const calls = found.calls.filter((call) => groupsOfCall(call).some((title) => titles.includes(title)));
  return { titles, calls };
}
