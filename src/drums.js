// Electronic drum kit: every sound is synthesised live with Web Audio (no samples to download, very low latency).
// Includes Thai ฉิ่ง / ฉับ for ลูกทุ่ง / หมอลำ.
export const PADS = [
  // [id, Thai name, short label, keyboard key, colour]
  ['crash', 'แฉ', 'Crash', '1', '#f6c344'],
  ['hho', 'ไฮแฮทเปิด', 'Open HH', '2', '#45d4ff'],
  ['hhc', 'ไฮแฮทปิด', 'Hi-hat', '3', '#45d4ff'],
  ['ride', 'ไรด์', 'Ride', '4', '#f6c344'],
  ['tom1', 'ทอม 1', 'Tom 1', 'q', '#a77bff'],
  ['tom2', 'ทอม 2', 'Tom 2', 'w', '#a77bff'],
  ['floor', 'ทอมใหญ่', 'Floor', 'e', '#a77bff'],
  ['cow', 'คาวเบล', 'Cowbell', 'r', '#ff9f5a'],
  ['snare', 'สแนร์', 'Snare', 'a', '#ff5d8f'],
  ['rim', 'ริม', 'Rim', 's', '#ff5d8f'],
  ['clap', 'ปรบมือ', 'Clap', 'd', '#ff9f5a'],
  ['ching', 'ฉิ่ง', 'Ching', 'f', '#7dffb2'],
  ['kick', 'กระเดื่อง', 'Kick', 'z', '#22e3ff'],
  ['chap', 'ฉับ', 'Chap', 'x', '#7dffb2'],
];
export const KEYMAP = Object.fromEntries(PADS.map((p) => [p[3], p[0]]).concat([[' ', 'kick'], ['t', 'tom3'], ['5', 'crash2'], ['v', 'kick']]));

export class DrumKit {
  constructor() { this.ctx = null; this.out = null; this.vol = 0.9; this.openHat = null; }
  /** play into an existing AudioContext (the karaoke engine: speakers + recorder) or a private one */
  attach(ctx, dest) {
    if (this.ctx === ctx && this.out) return;
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = this.vol;
    // gentle bus compression keeps loud hits from clipping
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.12;
    this.out.connect(comp);
    for (const d of [].concat(dest || ctx.destination)) comp.connect(d);
    const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
  }
  ensure() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; this.attach(new C({ latencyHint: 'interactive' })); }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { });
    return this.ctx;
  }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }

  /* building blocks */
  env(t, peak, attack, decay, node) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    if (node) node.connect(g);
    return g;
  }
  noise(t, dur) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(t, Math.random()); s.stop(t + dur + 0.05); return s; }
  osc(type, f, t, dur) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.05); return o; }
  filt(type, f, q, node) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; if (node) node.connect(b); return b; }
  to(node) { node.connect(this.out); return node; }
  tone(f0, f1, t, v, decay, type = 'sine') {
    const o = this.osc(type, f0, t, decay + 0.1); o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.6);
    this.to(this.env(t, v, 0.002, decay, o));
  }
  metal(freqs, t, v, decay, hp) {
    // 808-style metallic: square waves at odd ratios through a high-pass
    const mix = this.ctx.createGain(); mix.gain.value = 1 / freqs.length;
    for (const f of freqs) this.osc('square', f, t, decay + 0.1).connect(mix);
    const h = this.filt('highpass', hp, 0.7, this.filt('bandpass', hp * 1.4, 0.6, mix));
    return this.to(this.env(t, v, 0.001, decay, h));
  }

  /** play one pad; vel 0..1 */
  hit(id, vel = 1) {
    this.ensure();
    const t = this.ctx.currentTime + 0.002, v = Math.max(0.15, Math.min(1, vel));
    switch (id) {
      case 'kick': {
        this.tone(160, 42, t, v * 1.25, 0.42);
        this.to(this.env(t, v * 0.35, 0.001, 0.02, this.filt('highpass', 2500, 0, this.noise(t, 0.03))));
        break;
      }
      case 'snare': {
        this.tone(240, 170, t, v * 0.55, 0.11, 'triangle');
        this.to(this.env(t, v * 0.8, 0.001, 0.2, this.filt('highpass', 1400, 0.5, this.filt('bandpass', 4200, 0.4, this.noise(t, 0.25)))));
        break;
      }
      case 'rim': {
        this.tone(1750, 1500, t, v * 0.5, 0.035, 'triangle');
        this.to(this.env(t, v * 0.35, 0.001, 0.03, this.filt('bandpass', 3000, 2, this.noise(t, 0.05))));
        break;
      }
      case 'clap': {
        const bp = this.filt('bandpass', 1150, 1.2, this.noise(t, 0.35));
        const g = this.ctx.createGain(); bp.connect(g); this.to(g);
        g.gain.setValueAtTime(0.0001, t);
        for (const [dt, a] of [[0, 0.9], [0.011, 0.8], [0.023, 0.85]]) { g.gain.setValueAtTime(a * v, t + dt); g.gain.exponentialRampToValueAtTime(0.05 * v, t + dt + 0.009); }
        g.gain.setValueAtTime(0.7 * v, t + 0.034); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        break;
      }
      case 'hhc': case 'hho': {
        if (this.openHat) { try { this.openHat.gain.cancelScheduledValues(t); this.openHat.gain.setTargetAtTime(0.0001, t, 0.01); } catch { } this.openHat = null; } // choke
        const d = id === 'hhc' ? 0.05 : 0.45;
        const g = this.metal([205.3, 304.4, 369.6, 522.7, 540, 800], t, v * 0.55, d, 7000);
        this.to(this.env(t, v * 0.25, 0.001, d, this.filt('highpass', 8000, 0.5, this.noise(t, d + 0.1))));
        if (id === 'hho') this.openHat = g;
        break;
      }
      case 'crash': {
        this.metal([205.3, 304.4, 369.6, 522.7, 540, 800], t, v * 0.5, 1.7, 4000);
        this.to(this.env(t, v * 0.55, 0.002, 1.5, this.filt('highpass', 4500, 0.4, this.noise(t, 1.7))));
        break;
      }
      case 'crash2': {
        this.metal([243, 337, 411, 587, 611, 901], t, v * 0.5, 1.3, 5200);
        this.to(this.env(t, v * 0.5, 0.002, 1.1, this.filt('highpass', 6000, 0.4, this.noise(t, 1.3))));
        break;
      }
      case 'ride': {
        this.metal([317, 465, 528, 742, 893, 1167], t, v * 0.45, 1.0, 5500);
        const o = this.osc('sine', 3150, t, 1.1); this.to(this.env(t, v * 0.12, 0.001, 0.9, o));
        break;
      }
      case 'tom1': this.tone(240, 165, t, v * 0.9, 0.32); this.to(this.env(t, v * 0.12, 0.001, 0.05, this.filt('lowpass', 3000, 0, this.noise(t, 0.08)))); break;
      case 'tom2': this.tone(175, 120, t, v * 0.95, 0.38); this.to(this.env(t, v * 0.12, 0.001, 0.05, this.filt('lowpass', 2500, 0, this.noise(t, 0.08)))); break;
      case 'tom3': this.tone(142, 98, t, v * 0.97, 0.45); this.to(this.env(t, v * 0.12, 0.001, 0.05, this.filt('lowpass', 2200, 0, this.noise(t, 0.08)))); break;
      case 'floor': this.tone(118, 78, t, v, 0.55); this.to(this.env(t, v * 0.12, 0.001, 0.06, this.filt('lowpass', 2000, 0, this.noise(t, 0.08)))); break;
      case 'cow': {
        const mix = this.ctx.createGain(); mix.gain.value = 0.5;
        this.osc('square', 562, t, 0.4).connect(mix); this.osc('square', 845, t, 0.4).connect(mix);
        this.to(this.env(t, v * 0.5, 0.001, 0.3, this.filt('bandpass', 800, 1.5, mix)));
        break;
      }
      case 'ching': case 'chap': {
        // small Thai cymbals: bright bell partials; ฉับ = pressed together (short)
        const d = id === 'ching' ? 1.4 : 0.07;
        for (const [f, a] of [[2380, 1], [3610, 0.6], [5210, 0.45], [6890, 0.25]]) this.to(this.env(t, v * 0.22 * a, 0.001, d * (1 - (f - 2380) / 12000), this.osc('sine', f * (1 + (Math.random() - 0.5) * 0.004), t, d + 0.1)));
        this.to(this.env(t, v * (id === 'chap' ? 0.4 : 0.2), 0.001, id === 'chap' ? 0.05 : 0.03, this.filt('highpass', 5000, 0.5, this.noise(t, 0.08))));
        break;
      }
      default: break;
    }
  }
}
