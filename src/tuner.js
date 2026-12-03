// Guitar tuner: pitch detection (McLeod normalized square difference) + tunings.
export const TUNINGS = {
  std: { name: 'มาตรฐาน (E A D G B E)', notes: [40, 45, 50, 55, 59, 64] },
  dropd: { name: 'Drop D (D A D G B E)', notes: [38, 45, 50, 55, 59, 64] },
  half: { name: 'ลดครึ่งเสียง (Eb Ab Db Gb Bb Eb)', notes: [39, 44, 49, 54, 58, 63] },
  full: { name: 'ลดหนึ่งเสียง (D G C F A D)', notes: [38, 43, 48, 53, 57, 62] },
  openg: { name: 'Open G (D G D G B D)', notes: [38, 43, 50, 55, 59, 62] },
};
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const midiToHz = (m, a4 = 440) => a4 * 2 ** ((m - 69) / 12);
export const hzToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);

/** returns {hz, clarity} or null; buf = Float32Array time samples */
export function detectPitch(buf, sr, minHz = 60, maxHz = 1100) {
  const n = buf.length;
  let rms = 0; for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.008) return null;
  const maxLag = Math.min(Math.floor(sr / minHz), n >> 1), minLag = Math.floor(sr / maxHz);
  const W = n - maxLag;
  const nsdf = new Float32Array(maxLag + 1);
  for (let tau = minLag; tau <= maxLag; tau++) {
    let acf = 0, m = 0;
    for (let i = 0; i < W; i++) { const a = buf[i], b = buf[i + tau]; acf += a * b; m += a * a + b * b; }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }
  // key maxima: highest peak between each pair of positive-going zero crossings
  const peaks = [];
  let tau = minLag; while (tau < maxLag && nsdf[tau] > 0) tau++;
  while (tau < maxLag) {
    while (tau < maxLag && nsdf[tau] <= 0) tau++;
    let best = tau;
    while (tau < maxLag && nsdf[tau] > 0) { if (nsdf[tau] > nsdf[best]) best = tau; tau++; }
    if (best < maxLag) peaks.push(best);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  const p = peaks.find((q) => nsdf[q] >= 0.88 * top);
  if (nsdf[p] < 0.5) return null;
  const a = nsdf[p - 1] || 0, b = nsdf[p], c = nsdf[p + 1] || 0;
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return { hz: sr / (p + (Math.abs(shift) < 1 ? shift : 0)), clarity: b };
}

/** nearest string of a tuning for a frequency */
export function nearestString(hz, tuning, a4 = 440) {
  const m = hzToMidi(hz, a4);
  let best = 0; tuning.forEach((t, i) => { if (Math.abs(t - m) < Math.abs(tuning[best] - m)) best = i; });
  return { i: best, cents: (m - tuning[best]) * 100 };
}
