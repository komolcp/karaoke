import assert from 'assert';
const T = await import('../src/tuner.js');
const sr = 48000, n = 4096;
let worst = 0;
for (const m of [38, 40, 45, 50, 55, 59, 64]) for (const det of [-30, 0, 12]) {
  const f = T.midiToHz(m) * 2 ** (det / 1200);
  const buf = new Float32Array(n);
  // plucked-string-like: strong 2nd/3rd harmonics, decay, a little noise
  for (let i = 0; i < n; i++) { const t = i / sr; buf[i] = Math.exp(-t * 2) * (0.5 * Math.sin(2 * Math.PI * f * t) + 0.8 * Math.sin(4 * Math.PI * f * t + 1) + 0.4 * Math.sin(6 * Math.PI * f * t + 2) + 0.2 * Math.sin(8 * Math.PI * f * t)) + (Math.random() - 0.5) * 0.02; }
  const r = T.detectPitch(buf, sr);
  assert.ok(r, 'detected ' + m);
  const cents = (T.hzToMidi(r.hz) - m) * 100;
  const err = Math.abs(cents - det); worst = Math.max(worst, err);
  const s = T.nearestString(r.hz, T.TUNINGS.std.notes);
  if (m !== 38) assert.strictEqual(T.TUNINGS.std.notes[s.i], m, 'string ' + m);
}
assert.ok(worst < 3, 'worst error ' + worst);
assert.strictEqual(T.detectPitch(new Float32Array(n), sr), null);
console.log('tuner worst error', worst.toFixed(2), 'cents'); console.log('TUNER TESTS PASSED');
