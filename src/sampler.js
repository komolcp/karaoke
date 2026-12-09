// DJ sampler: party sound effects synthesised with Web Audio, plus pads with the user's own sounds (mic or file),
// and live effects on the music bus (filter sweep, echo, talk-over ducking). Works with every song type.
export const FX_PADS = [
  // [id, Thai, English, colour]
  ['horn', 'แตร', 'AIR HORN', '#ff4d6d'],
  ['siren', 'ไซเรน', 'SIREN', '#ff9f1c'],
  ['laser', 'เลเซอร์', 'LASER', '#22e3ff'],
  ['riser', 'บิลด์อัป', 'RISER', '#a855f7'],
  ['drop', 'ดรอป', 'DROP', '#7c3aed'],
  ['scratch', 'สแครช', 'SCRATCH', '#f72585'],
  ['rewind', 'กรอกลับ', 'REWIND', '#4cc9f0'],
  ['gong', 'ฆ้อง', 'GONG', '#f6c344'],
  ['whistle', 'นกหวีด', 'WHISTLE', '#7dffb2'],
  ['cheer', 'เชียร์', 'APPLAUSE', '#ffd166'],
  ['ding', 'ติ๊ง!', 'BELL', '#90e0ef'],
  ['buzz', 'ผิด!', 'BUZZER', '#ef476f'],
];
export const CUSTOM_SLOTS = 4;
export const PAD_KEYS = ['1', '2', '3', '4', 'q', 'w', 'e', 'r', 'a', 's', 'd', 'f', 'z', 'x', 'c', 'v'];

export class Sampler {
  constructor() { this.ctx = null; this.vol = 0.8; this.voices = new Map(); this.custom = []; this.music = null; }
  attach(ctx, dests) {
    if (this.ctx === ctx && this.out) return;
    this.ctx = ctx; this.voices.clear();
    this.out = ctx.createGain(); this.out.gain.value = this.vol;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -8; comp.ratio.value = 6;
    this.out.connect(comp);
    for (const d of [].concat(dests || ctx.destination)) comp.connect(d);
    const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    for (const c of this.custom) if (c && c.bytes && !c.buf) this.decode(c);
  }
  ensure() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; this.attach(new C({ latencyHint: 'interactive' })); }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { });
    return this.ctx;
  }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  isPlaying(id) { return this.voices.has(id); }

  /* ---------- helpers ---------- */
  voice(id, dur) {
    const g = this.ctx.createGain(); g.connect(this.out);
    const v = { g, nodes: [], end: this.ctx.currentTime + dur };
    this.voices.set(id, v);
    v.timer = setTimeout(() => { if (this.voices.get(id) === v) this.voices.delete(id); }, dur * 1000 + 200);
    return v;
  }
  stop(id, fade = 0.12) {
    const v = this.voices.get(id); if (!v) return false;
    const t = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0, t + fade);
    for (const n of v.nodes) try { n.stop(t + fade + 0.02); } catch { }
    clearTimeout(v.timer); this.voices.delete(id);
    return true;
  }
  src(v, node) { v.nodes.push(node); return node; }
  osc(v, type, f, t, dur) { const o = this.src(v, this.ctx.createOscillator()); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.05); return o; }
  noise(v, t, dur) { const s = this.src(v, this.ctx.createBufferSource()); s.buffer = this.noiseBuf; s.loop = true; s.start(t, Math.random()); s.stop(t + dur + 0.05); return s; }
  filt(type, f, q) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; }
  gain(val) { const g = this.ctx.createGain(); g.gain.value = val; return g; }
  chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }
  adsr(g, t, a, peak, hold, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); }
  shaper(amount) {
    const s = this.ctx.createWaveShaper(), n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; c[i] = Math.tanh(x * amount); }
    s.curve = c; return s;
  }

  /** press a pad: start it, or stop it if it is still sounding (sirens, risers, applause…) */
  press(id) {
    this.ensure();
    if (this.stop(id)) return 'stopped';
    if (id.startsWith('my')) return this.playCustom(id);
    const t = this.ctx.currentTime + 0.003;
    const fn = this['fx_' + id]; if (fn) fn.call(this, t, id);
    return 'started';
  }

  fx_siren(t, id) {
    const dur = 6, v = this.voice(id, dur);
    const o = this.osc(v, 'square', 700, t, dur), lfo = this.osc(v, 'triangle', 0.9, t, dur), depth = this.gain(330);
    lfo.connect(depth); depth.connect(o.frequency);
    const e = this.gain(0); this.adsr(e, t, 0.05, 0.22, dur - 0.4, 0.3);
    this.chain(o, this.filt('lowpass', 2600, 0.7), e, v.g);
  }
  fx_laser(t, id) {
    const v = this.voice(id, 1.0);
    for (let k = 0; k < 3; k++) {
      const s = t + k * 0.16, o = this.osc(v, 'sawtooth', 2400, s, 0.2), e = this.gain(0);
      o.frequency.exponentialRampToValueAtTime(110, s + 0.18);
      this.adsr(e, s, 0.004, 0.3, 0.06, 0.12); this.chain(o, this.filt('lowpass', 5000, 3), e, v.g);
    }
  }
  fx_riser(t, id) {
    const dur = 4.5, v = this.voice(id, dur + 0.3);
    const n = this.noise(v, t, dur), bp = this.filt('bandpass', 200, 3); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const e = this.gain(0.0001); e.gain.exponentialRampToValueAtTime(0.55, t + dur); e.gain.linearRampToValueAtTime(0, t + dur + 0.08);
    this.chain(n, bp, e, v.g);
    const o = this.osc(v, 'sawtooth', 110, t, dur); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    const e2 = this.gain(0.0001); e2.gain.exponentialRampToValueAtTime(0.12, t + dur); e2.gain.linearRampToValueAtTime(0, t + dur + 0.08);
    this.chain(o, this.filt('lowpass', 3000, 1), e2, v.g);
  }
  fx_drop(t, id) {
    const v = this.voice(id, 2.6);
    const o = this.osc(v, 'sine', 95, t, 2.4); o.frequency.exponentialRampToValueAtTime(32, t + 2.2);
    const e = this.gain(0); this.adsr(e, t, 0.01, 1, 0.3, 1.9);
    this.chain(o, this.shaper(3), e, v.g);
    const n = this.noise(v, t, 0.6), e2 = this.gain(0); this.adsr(e2, t, 0.002, 0.5, 0.02, 0.5);
    this.chain(n, this.filt('lowpass', 900, 0.7), e2, v.g);
  }
  fx_scratch(t, id) {
    const v = this.voice(id, 0.9);
    const n = this.noise(v, t, 0.8), bp = this.filt('bandpass', 1200, 2.5), e = this.gain(0);
    const pts = [[0, 600, 0.6], [0.12, 2600, 0.9], [0.22, 500, 0.3], [0.34, 2900, 0.9], [0.46, 700, 0.5], [0.6, 2200, 0.8], [0.75, 400, 0]];
    for (const [dt, f, a] of pts) { bp.frequency.linearRampToValueAtTime(f, t + dt); e.gain.linearRampToValueAtTime(a * 0.9, t + dt); }
    this.chain(n, bp, e, v.g);
    const o = this.osc(v, 'sawtooth', 220, t, 0.8), e2 = this.gain(0);
    for (const [dt, f, a] of pts) { o.frequency.linearRampToValueAtTime(f / 5, t + dt); e2.gain.linearRampToValueAtTime(a * 0.12, t + dt); }
    this.chain(o, e2, v.g);
  }
  fx_rewind(t, id) {
    const v = this.voice(id, 1.4);
    for (let k = 0; k < 14; k++) {
      const s = t + k * 0.08, f = 300 + k * 160, o = this.osc(v, 'triangle', f, s, 0.09), e = this.gain(0);
      o.frequency.linearRampToValueAtTime(f * 1.6, s + 0.07); this.adsr(e, s, 0.005, 0.22, 0.03, 0.04); this.chain(o, e, v.g);
    }
    const n = this.noise(v, t, 1.2), hp = this.filt('bandpass', 500, 1), e = this.gain(0);
    hp.frequency.exponentialRampToValueAtTime(5000, t + 1.15); this.adsr(e, t, 0.05, 0.25, 0.9, 0.2); this.chain(n, hp, e, v.g);
  }
  fx_gong(t, id) {
    const v = this.voice(id, 5);
    for (const [f, a, d] of [[98, 1, 4.5], [196.5, 0.5, 3.6], [263, 0.35, 3], [392, 0.25, 2.4], [526, 0.18, 2], [741, 0.12, 1.6]]) {
      const o = this.osc(v, 'sine', f * 1.015, t, d), e = this.gain(0);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.6);
      this.adsr(e, t, 0.01, a * 0.35, 0.05, d); this.chain(o, e, v.g);
    }
    const n = this.noise(v, t, 0.2), e = this.gain(0); this.adsr(e, t, 0.002, 0.15, 0.01, 0.15); this.chain(n, this.filt('lowpass', 1500, 0.7), e, v.g);
  }
  fx_whistle(t, id) {
    const v = this.voice(id, 1.3);
    for (const [s, d] of [[0, 0.32], [0.45, 0.7]]) {
      const o = this.osc(v, 'sine', 2900, t + s, d), lfo = this.osc(v, 'square', 28, t + s, d), dep = this.gain(160), e = this.gain(0);
      lfo.connect(dep); dep.connect(o.frequency);
      this.adsr(e, t + s, 0.01, 0.28, d - 0.06, 0.05); this.chain(o, e, v.g);
      const n = this.noise(v, t + s, d), e2 = this.gain(0); this.adsr(e2, t + s, 0.01, 0.05, d - 0.06, 0.05); this.chain(n, this.filt('bandpass', 3000, 4), e2, v.g);
    }
  }
  fx_cheer(t, id) {
    const dur = 4, v = this.voice(id, dur + 0.5);
    // a crowd: hundreds of tiny claps plus a "woo" noise bed
    const bed = this.noise(v, t, dur), e = this.gain(0); this.adsr(e, t, 0.6, 0.18, dur - 1.6, 1.0);
    this.chain(bed, this.filt('bandpass', 900, 0.5), e, v.g);
    for (let k = 0; k < 220; k++) {
      const s = t + Math.random() * dur * (0.4 + 0.6 * Math.random()), n = this.noise(v, s, 0.05), eg = this.gain(0);
      const amp = 0.15 + Math.random() * 0.25 * Math.sin(Math.PI * Math.min(1, (s - t) / dur));
      this.adsr(eg, s, 0.001, amp, 0.004, 0.03); this.chain(n, this.filt('bandpass', 900 + Math.random() * 1800, 1.5), eg, v.g);
    }
  }
  fx_ding(t, id) {
    const v = this.voice(id, 2.2);
    for (const [f, a] of [[1568, 1], [3136, 0.4], [4704, 0.2], [2093, 0.5]]) {
      const o = this.osc(v, 'sine', f, t, 2), e = this.gain(0); this.adsr(e, t, 0.002, a * 0.3, 0.02, 1.8); this.chain(o, e, v.g);
    }
  }
  fx_buzz(t, id) {
    const v = this.voice(id, 0.9);
    const o = this.osc(v, 'square', 140, t, 0.8), o2 = this.osc(v, 'sawtooth', 147, t, 0.8), e = this.gain(0);
    this.adsr(e, t, 0.01, 0.3, 0.6, 0.1);
    const lp = this.filt('lowpass', 1400, 1); o.connect(lp); o2.connect(lp); this.chain(lp, e, v.g);
  }

  /* ---------- user pads ---------- */
  async decode(c) {
    if (!this.ctx || !c.bytes) return;
    try { c.buf = await this.ctx.decodeAudioData(c.bytes.slice(0)); } catch { c.buf = null; c.err = 'เปิดไฟล์เสียงนี้ไม่ได้'; }
  }
  setCustom(i, c) { this.custom[i] = c; if (c && c.bytes && this.ctx) return this.decode(c); }
  playCustom(id) {
    const c = this.custom[+id.slice(2)];
    if (!c || !c.buf) return 'empty';
    const v = this.voice(id, c.buf.duration + 0.1);
    const s = this.src(v, this.ctx.createBufferSource()); s.buffer = c.buf; s.connect(v.g); s.start();
    return 'started';
  }
}
// air horn: three blasts of detuned saws through a horn-like band-pass
Sampler.prototype.fx_horn = function (t, id) {
  const v = this.voice(id, 1.7);
  const mix = this.gain(0.18);
  for (const f of [452, 455.5, 678, 904]) this.osc(v, 'sawtooth', f, t, 1.6).connect(mix);
  const e = this.gain(0);
  e.gain.setValueAtTime(0, t);
  for (const [s, d] of [[0, 0.18], [0.24, 0.18], [0.48, 0.95]]) { e.gain.linearRampToValueAtTime(1, t + s + 0.02); e.gain.setValueAtTime(1, t + s + d - 0.03); e.gain.linearRampToValueAtTime(0.0001, t + s + d); }
  this.chain(mix, this.filt('bandpass', 1150, 0.9), this.shaper(2.5), e, v.g);
};

/** live effects on the music (between the EQ and the speakers): filter knob, echo, talk-over */
export class DjBus {
  constructor(engine) {
    const ctx = engine.ctx; this.ctx = ctx;
    this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 10; this.hp.Q.value = 0.9;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000; this.lp.Q.value = 0.9;
    this.duck = ctx.createGain();
    this.send = ctx.createGain(); this.send.gain.value = 0;
    this.delay = ctx.createDelay(2); this.delay.delayTime.value = 0.375;
    this.fb = ctx.createGain(); this.fb.gain.value = 0.45;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.8;
    const src = engine.eqOut;
    src.disconnect();
    src.connect(this.hp); this.hp.connect(this.lp); this.lp.connect(this.duck);
    this.lp.connect(this.send); this.send.connect(this.delay); this.delay.connect(this.fb); this.fb.connect(this.delay); this.delay.connect(this.wet); this.wet.connect(this.duck);
    if (engine.kOut) this.duck.connect(engine.kOut); // the app's output chain (Hi-Fi DSP for karaoke)
    else { this.duck.connect(ctx.destination); if (engine.recordDest) this.duck.connect(engine.recordDest); }
    this.filterV = 0; this.echoOn = false; this.talkOn = false;
  }
  /** v: -1 (muffled, low-pass) … 0 (off) … +1 (thin, high-pass) */
  setFilter(v) {
    this.filterV = v; const t = this.ctx.currentTime;
    const lpF = v < 0 ? 22000 * Math.pow(250 / 22000, -v) : 22000, hpF = v > 0 ? 10 * Math.pow(6000 / 10, v) : 10;
    this.lp.frequency.setTargetAtTime(lpF, t, 0.03); this.hp.frequency.setTargetAtTime(hpF, t, 0.03);
    const q = Math.abs(v) > 0.05 ? 4 : 0.9; this.lp.Q.setTargetAtTime(q, t, 0.05); this.hp.Q.setTargetAtTime(q, t, 0.05);
  }
  setEcho(on, beat) {
    this.echoOn = on; const t = this.ctx.currentTime;
    if (beat) this.delay.delayTime.setTargetAtTime(beat, t, 0.01);
    this.send.gain.setTargetAtTime(on ? 0.7 : 0, t, on ? 0.01 : 0.05); // the echo tail keeps ringing after release
  }
  setTalk(on) { this.talkOn = on; this.duck.gain.setTargetAtTime(on ? 0.25 : 1, this.ctx.currentTime, on ? 0.06 : 0.25); }
}

/* ---------- voice effects on the singing mic (like a live sound card) ---------- */
import { SoundTouchNode } from '@soundtouchjs/audio-worklet';
export const VOICE_FX = [
  // [id, Thai, English]
  ['robot', 'หุ่นยนต์', 'ELECTRO'],
  ['giant', 'เสียงยักษ์', 'PITCH ▼'],
  ['kid', 'เสียงเด็ก', 'PITCH ▲'],
  ['wave', 'เสียงสั่น', 'SHOCK-WAVE'],
  ['mc', 'พิธีกร', 'MC'],
  ['duck', 'ลดเพลงพูด', 'TALK-OVER'],
];
export class VoiceFx {
  /** sits between the mic input and the mic EQ: micIn -> [effect] -> EQ -> volume -> echo/reverb */
  constructor(engine) {
    const ctx = engine.ctx; this.ctx = ctx; this.engine = engine;
    this.in = ctx.createGain(); this.out = ctx.createGain();
    engine.micIn.disconnect(); engine.micIn.connect(this.in); this.out.connect(engine.micLow);
    this.in.connect(this.out);
    this.mode = ''; this.nodes = [];
  }
  clear() {
    for (const n of this.nodes) { try { n.disconnect(); } catch { } try { n.stop && n.stop(); } catch { } }
    this.nodes = [];
    try { this.in.disconnect(); } catch { }
  }
  n(node) { this.nodes.push(node); return node; }
  set(mode) {
    const ctx = this.ctx;
    this.clear(); this.mode = mode || '';
    const dry = () => this.in.connect(this.out);
    if (!mode || mode === 'duck') { // talk-over keeps the voice natural, a little firmer
      if (mode === 'duck') { const c = this.n(ctx.createDynamicsCompressor()); c.threshold.value = -26; c.ratio.value = 3; this.in.connect(c); c.connect(this.out); }
      else dry();
      return true;
    }
    if (mode === 'robot') {
      const rm = this.n(ctx.createGain()); rm.gain.value = 0;
      const osc = this.n(ctx.createOscillator()); osc.frequency.value = 52; osc.start(); osc.connect(rm.gain);
      const d = this.n(ctx.createDelay(0.05)); d.delayTime.value = 0.011; const fb = this.n(ctx.createGain()); fb.gain.value = 0.55;
      const mix = this.n(ctx.createGain()); mix.gain.value = 1.6;
      this.in.connect(rm); rm.connect(d); d.connect(fb); fb.connect(d); rm.connect(mix); d.connect(mix); mix.connect(this.out);
      return true;
    }
    if (mode === 'giant' || mode === 'kid') {
      if (!this.engine.stReady) { dry(); return false; }
      const st = this.n(new SoundTouchNode({ context: ctx })); st.pitchSemitones.value = mode === 'giant' ? -6 : 7; st.playbackRate.value = 1;
      const tone = this.n(ctx.createBiquadFilter()); tone.type = mode === 'giant' ? 'lowshelf' : 'highshelf'; tone.frequency.value = mode === 'giant' ? 250 : 3500; tone.gain.value = 4;
      this.in.connect(st); st.connect(tone); tone.connect(this.out);
      return true;
    }
    if (mode === 'wave') {
      // deep tremolo + vibrato: the voice shakes like a shock wave
      const trem = this.n(ctx.createGain()); trem.gain.value = 0.55;
      const lfo = this.n(ctx.createOscillator()); lfo.frequency.value = 7.5; lfo.start();
      const dep = this.n(ctx.createGain()); dep.gain.value = 0.45; lfo.connect(dep); dep.connect(trem.gain);
      const d = this.n(ctx.createDelay(0.05)); d.delayTime.value = 0.008;
      const vdep = this.n(ctx.createGain()); vdep.gain.value = 0.004; lfo.connect(vdep); vdep.connect(d.delayTime);
      this.in.connect(d); d.connect(trem); trem.connect(this.out);
      return true;
    }
    if (mode === 'mc') {
      // radio-presenter voice: tight compression, chest + presence boost
      const hp = this.n(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = 90;
      const lo = this.n(ctx.createBiquadFilter()); lo.type = 'lowshelf'; lo.frequency.value = 160; lo.gain.value = 4;
      const pr = this.n(ctx.createBiquadFilter()); pr.type = 'peaking'; pr.frequency.value = 3200; pr.Q.value = 1; pr.gain.value = 5;
      const c = this.n(ctx.createDynamicsCompressor()); c.threshold.value = -30; c.ratio.value = 6; c.attack.value = 0.003; c.release.value = 0.15;
      const mk = this.n(ctx.createGain()); mk.gain.value = 1.5;
      this.in.connect(hp); hp.connect(lo); lo.connect(pr); pr.connect(c); c.connect(mk); mk.connect(this.out);
      return true;
    }
    dry(); return false;
  }
}
