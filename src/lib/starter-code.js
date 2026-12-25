// Uses only Strudel's built-in synths, so it plays without loading samples.
// The bass has the filter LFO that the first lens (milestone 2) will edit.
export const starterCode = `setcpm(30)

$: note("<c2 c2 eb2 bb1>*8")
  .s("sawtooth")
  .lpf(600)
  .lpq(6)
  .lpsync(1)
  .lpdepth(2)
  .lpshape("sine")
  .gain(.6)

$: note("<[c4,eb4,g4] [bb3,d4,g4]>/2")
  .s("triangle")
  .attack(.2)
  .release(.4)
  .gain(.3)
`;
