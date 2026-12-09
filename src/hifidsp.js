// Hi-Fi sound processor (like a high-end AV amplifier): 10-band EQ with presets, sound fields (hall, jazz club…),
// compressed-music enhancer, loudness, bass extension, stereo width, vocal cut, Pure Direct and a safety limiter.
// One instance per AudioContext; the music player and (optionally) the karaoke music feed into .input.
export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_LABELS = ['31', '62', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
export const EQ_PRESETS = {
  flat: ['เรียบ (Flat)', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  pop: ['ป๊อป', [-1, 1, 3, 2, 0, -1, 0, 2, 3, 3]],
  rock: ['ร็อก', [4, 3, 1, -1, -2, -1, 1, 3, 4, 4]],
  luktung: ['ลูกทุ่ง', [3, 3, 2, 0, 1, 3, 3, 2, 1, 0]],
  molam: ['หมอลำ', [5, 4, 2, 0, -1, 1, 2, 4, 4, 3]],
  jazz: ['แจ๊ส', [2, 2, 1, 2, -1, -1, 0, 1, 2, 3]],
  classical: ['คลาสสิก', [0, 0, 0, 0, 0, 0, -1, -1, 1, 2]],
  vocal: ['เน้นเสียงร้อง', [-2, -2, -1, 1, 3, 4, 3, 2, 0, -1]],
  bass: ['เบสหนัก', [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  night: ['ฟังยามดึก', [-3, -2, -1, 0, 1, 1, 1, 0, -1, -2]],
};
export const FIELDS = [
  ['off', 'ปิด', 'STRAIGHT'],
  ['hall', 'คอนเสิร์ตฮอลล์', 'HALL'],
  ['jazz', 'แจ๊สคลับ', 'JAZZ CLUB'],
  ['live', 'ไลฟ์คอนเสิร์ต', 'LIVE'],
  ['stadium', 'สนามกีฬา', 'STADIUM'],
  ['church', 'โบสถ์', 'CHURCH'],
  ['studio', 'สตูดิโอ', 'STUDIO'],
  ['karaoke', 'ห้องคาราโอเกะ', 'KTV ROOM'],
];
// len = reverb time (s), wet = amount, pre = pre-delay (s), damp = how fast highs die (Hz), er = early reflections
const FIELD_P = {
  hall: { len: 2.6, wet: 0.32, pre: 0.025, damp: 5500, er: 6 },
  jazz: { len: 0.9, wet: 0.24, pre: 0.008, damp: 8000, er: 8 },
  live: { len: 1.8, wet: 0.3, pre: 0.035, damp: 6500, er: 5 },
  stadium: { len: 4.2, wet: 0.3, pre: 0.09, damp: 4000, er: 3 },
  church: { len: 5.5, wet: 0.34, pre: 0.04, damp: 3000, er: 4 },
  studio: { len: 0.45, wet: 0.14, pre: 0.004, damp: 10000, er: 10 },
  karaoke: { len: 1.2, wet: 0.22, pre: 0.012, damp: 7000, er: 7 },
};
export const DEFAULT_STATE = { pure: false, preset: 'flat', eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], field: 'off', enhancer: false, loudness: false, bassExt: false, width: 1, vocalCut: false, vol: 0.7 };

const irCache = new Map();
/** synthesised impulse response: early reflections + a decaying, darkening noise tail (stereo-decorrelated) */
function makeIR(ctx, key) {
  const p = FIELD_P[key], k = key + ctx.sampleRate;
  if (irCache.has(k)) return irCache.get(k);
  const rate = ctx.sampleRate, n = Math.floor(rate * p.len), buf = ctx.createBuffer(2, n, rate);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, env = Math.exp((-6.9 * t) / p.len);
      const a = Math.min(1, (2 * Math.PI * p.damp * Math.exp(-t * 1.5)) / rate); // highs fade faster as time goes on
      y += a * (rnd() - y);
      d[i] = y * env * (t < 0.004 ? t / 0.004 : 1);
    }
    for (let e = 0; e < p.er; e++) { // early reflections, different on each side
      const i = Math.floor(rate * (0.006 + 0.011 * e + (ch ? 0.0037 : 0) + 0.002 * Math.abs(rnd())));
      if (i < n) d[i] += (0.7 - e * 0.06) * (rnd() > 0 ? 1 : -1);
    }
  }
  irCache.set(k, buf);
  return buf;
}

export class HiFiDSP {
  constructor(ctx) {
    this.ctx = ctx;
    const G = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const F = (type, f, q, gain) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; if (gain != null) b.gain.value = gain; return b; };
    this.input = G(); this.output = G();
    this.direct = G(0); this.proc = G(1);
    this.input.connect(this.direct); this.direct.connect(this.output);
    // enhancer: a little harmonic "air" added back to restore what MP3 compression removes
    this.eqIn = G();
    this.input.connect(this.eqIn);
    const exHp = F('highpass', 3500, 0.7), sh = ctx.createWaveShaper(), c = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; c[i] = Math.tanh(x * 3); }
    sh.curve = c; this.exGain = G(0);
    this.input.connect(exHp); exHp.connect(sh); sh.connect(this.exGain); this.exGain.connect(this.eqIn);
    // 10-band EQ (shelves at both ends)
    this.bands = EQ_FREQS.map((f, i) => F(i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking', f, 1.1, 0));
    let node = this.eqIn;
    for (const b of this.bands) { node.connect(b); node = b; }
    // loudness + bass extension
    this.loudLo = F('lowshelf', 90, null, 0); this.loudHi = F('highshelf', 9000, null, 0); this.bassX = F('peaking', 48, 0.8, 0);
    node.connect(this.loudLo); this.loudLo.connect(this.loudHi); this.loudHi.connect(this.bassX);
    // mid/side matrix: stereo width + vocal cut (removes what is in the centre, keeps the bass)
    const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
    this.bassX.connect(split);
    const mid = G(0.5), sP = G(0.5), sN = G(-0.5), side = G(1);
    split.connect(mid, 0); split.connect(mid, 1); split.connect(sP, 0); split.connect(sN, 1); sP.connect(side); sN.connect(side);
    this.midFull = G(1); this.midLow = G(0); const midLp = F('lowpass', 160, 0.7);
    const midOut = G(1); mid.connect(this.midFull); this.midFull.connect(midOut); mid.connect(midLp); midLp.connect(this.midLow); this.midLow.connect(midOut);
    this.sideW = G(1); const sideNeg = G(-1); side.connect(this.sideW); this.sideW.connect(sideNeg);
    const L = G(1), R = G(1); midOut.connect(L); midOut.connect(R); this.sideW.connect(L); sideNeg.connect(R);
    L.connect(merge, 0, 0); R.connect(merge, 0, 1);
    // sound field
    this.dry = G(1); this.wet = G(0); this.pre = ctx.createDelay(0.5); this.conv = ctx.createConvolver();
    merge.connect(this.dry); merge.connect(this.pre); this.pre.connect(this.conv); this.conv.connect(this.wet);
    this.dry.connect(this.proc); this.wet.connect(this.proc); this.proc.connect(this.output);
    // safety limiter after everything
    this.head = G(0.89); this.lim = ctx.createDynamicsCompressor();
    this.lim.threshold.value = -1.5; this.lim.knee.value = 0; this.lim.ratio.value = 20; this.lim.attack.value = 0.002; this.lim.release.value = 0.12;
    this.output.connect(this.head); this.head.connect(this.lim);
    this.out = this.lim; // connect this to the speakers
    this.state = { ...DEFAULT_STATE };
    this.field = '';
  }
  ramp(p, v, tc = 0.03) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  /** apply the whole state (only what changed matters to the ear; everything is smoothed) */
  set(st) {
    const s = (this.state = { ...this.state, ...st });
    this.ramp(this.direct.gain, s.pure ? 1 : 0); this.ramp(this.proc.gain, s.pure ? 0 : 1);
    this.ramp(this.exGain.gain, s.enhancer ? 0.22 : 0);
    s.eq.forEach((g, i) => this.ramp(this.bands[i].gain, s.eqOn === false ? 0 : g));
    const lk = s.loudness ? Math.max(0, (1 - s.vol) * 11) : 0;
    this.ramp(this.loudLo.gain, lk); this.ramp(this.loudHi.gain, lk * 0.5);
    this.ramp(this.bassX.gain, s.bassExt ? 6 : 0);
    const w = (s.enhancer ? 1.12 : 1) * s.width;
    this.ramp(this.midFull.gain, s.vocalCut ? 0 : 1); this.ramp(this.midLow.gain, s.vocalCut ? 1 : 0);
    this.ramp(this.sideW.gain, s.vocalCut ? Math.max(1.2, w) : w);
    if (s.field !== this.field) {
      this.field = s.field;
      const p = FIELD_P[s.field];
      if (p) { this.conv.buffer = makeIR(this.ctx, s.field); this.pre.delayTime.value = p.pre; }
      this.ramp(this.wet.gain, p ? p.wet : 0, 0.08); this.ramp(this.dry.gain, p ? 1 - p.wet * 0.35 : 1, 0.08);
    }
  }
}
