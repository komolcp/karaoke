import { WorkletSynthesizer, Sequencer } from 'spessasynth_lib';
import { SoundTouchNode } from '@soundtouchjs/audio-worklet';

// Audio engine: MIDI (SpessaSynth) + media element (SoundTouch pitch) + mic + recorder.
export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
function makeImpulse(ctx, seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class Engine {
  constructor(mediaEl) {
    this.media = mediaEl;
    this.kind = null;          // 'midi' | 'audio' | 'video' | null
    this.key = 0; this.rate = 1;
    this.vocalChannel = null; this.melodyOn = true; this.melodyVol = 0.6;
    this.onEnded = () => { };
    this.micStream = null; this.recorder = null; this.gen = 0;
  }

  async init(soundfontBuf) {
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('./vendor/spessasynth_processor.min.js');
    await SoundTouchNode.register(ctx, './vendor/soundtouch-processor.js');
    this.musicGain = ctx.createGain();
    // 10-band music EQ: musicGain -> eq[0..9] -> eqOut -> speakers + recorder
    this.eq = EQ_FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f; b.Q.value = 1.1; b.gain.value = 0;
      return b;
    });
    this.eqOut = ctx.createGain();
    this.musicGain.connect(this.eq[0]);
    for (let i = 0; i < this.eq.length - 1; i++) this.eq[i].connect(this.eq[i + 1]);
    this.eq[this.eq.length - 1].connect(this.eqOut);
    this.eqOut.connect(ctx.destination);
    this.recordDest = ctx.createMediaStreamDestination();
    this.eqOut.connect(this.recordDest);

    // media element chain
    this.mediaSrc = ctx.createMediaElementSource(this.media);
    this.st = new SoundTouchNode({ context: ctx });
    this.mediaSrc.connect(this.st);
    this.st.connect(this.musicGain);
    this.media.preservesPitch = false;
    this.media.addEventListener('ended', () => { if (this.kind !== 'midi') this.onEnded(); });

    // mic chain
    this.micGain = ctx.createGain(); this.micGain.gain.value = 0.8;
    this.micBus = ctx.createGain();
    // mic EQ (low / mid / high) sits right after the mic input
    this.micIn = ctx.createGain();
    this.micLow = ctx.createBiquadFilter(); this.micLow.type = 'lowshelf'; this.micLow.frequency.value = 200;
    this.micMid = ctx.createBiquadFilter(); this.micMid.type = 'peaking'; this.micMid.frequency.value = 1500; this.micMid.Q.value = 0.9;
    this.micHigh = ctx.createBiquadFilter(); this.micHigh.type = 'highshelf'; this.micHigh.frequency.value = 5000;
    this.micIn.connect(this.micLow); this.micLow.connect(this.micMid); this.micMid.connect(this.micHigh); this.micHigh.connect(this.micGain);
    // room reverb
    this.reverb = ctx.createConvolver(); this.reverb.buffer = makeImpulse(ctx, 2.2, 2.8);
    this.reverbWet = ctx.createGain(); this.reverbWet.gain.value = 0;
    this.micGain.connect(this.reverb); this.reverb.connect(this.reverbWet); this.reverbWet.connect(this.micBus);
    this.echoDelay = ctx.createDelay(1.0); this.echoDelay.delayTime.value = 0.16;
    this.echoFb = ctx.createGain(); this.echoWet = ctx.createGain();
    this.micGain.connect(this.micBus);
    this.micGain.connect(this.echoDelay);
    this.echoDelay.connect(this.echoFb); this.echoFb.connect(this.echoDelay);
    this.echoDelay.connect(this.echoWet); this.echoWet.connect(this.micBus);
    this.micBus.connect(this.recordDest);
    this.monitor = ctx.createGain(); this.monitor.gain.value = 0;
    this.micBus.connect(this.monitor); this.monitor.connect(ctx.destination);
    this.setEcho(0.3);

    // synth
    this.synth = new WorkletSynthesizer(ctx);
    this.synth.connect(this.musicGain);
    await this.loadSoundfont(soundfontBuf);
    this.seq = new Sequencer(this.synth, { skipToFirstNoteOn: false });
    this.seq.loopCount = 0;
    this.seq.eventHandler.addEvent('songEnded', 'k-end', () => { if (this.kind === 'midi') this.onEnded(); });
  }

  async loadSoundfont(buf) {
    await this.synth.soundBankManager.addSoundBank(buf, 'main');
    await this.synth.isReady;
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') return this.ctx.resume(); }

  cancel() { this.gen++; this.stop(); }
  stop() {
    if (this.kind === 'midi') { try { this.seq.pause(); } catch { } this.synth.stopAll?.(true); }
    this.media.pause();
    this.media.removeAttribute('src'); this.media.load();
    this.kind = null;
  }

  async playMidi(song) {
    const gen = ++this.gen;
    this.stop();
    await this.resume();
    if (gen !== this.gen) throw new Error('superseded');
    this.kind = 'midi';
    this.vocalChannel = song.vocalChannel;
    const bin = song.midi.buffer.slice(song.midi.byteOffset, song.midi.byteOffset + song.midi.byteLength);
    const changed = new Promise((res) => this.seq.eventHandler.addEvent('songChange', 'k-load', () => res()));
    this.seq.loadNewSongList([{ binary: bin, fileName: (song.code || 'song') + '.mid' }]);
    await Promise.race([changed, new Promise((r) => setTimeout(r, 4000))]);
    if (gen !== this.gen) throw new Error('superseded');
    this.seq.currentTime = 0;
    this.seq.playbackRate = this.rate;
    this.applyKey(); this.applyMelody();
    this.seq.play();
    // channel params may get reset by MIDI reset sysex at start; reapply shortly after
    setTimeout(() => { this.applyKey(); this.applyMelody(); }, 300);
  }

  async playMedia(url, kind) {
    const gen = ++this.gen;
    this.stop();
    await this.resume();
    if (gen !== this.gen) throw new Error('superseded');
    this.kind = kind;
    this.media.src = url;
    this.media.playbackRate = this.rate;
    this.st.playbackRate.value = this.rate;
    this.st.pitchSemitones.value = this.key;
    await this.media.play();
  }

  get time() {
    if (this.kind === 'midi') return this.seq.currentHighResolutionTime ?? this.seq.currentTime;
    if (this.kind) return this.media.currentTime;
    return 0;
  }
  set time(t) {
    if (this.kind === 'midi') { this.seq.currentTime = t; setTimeout(() => { this.applyKey(); this.applyMelody(); }, 100); }
    else if (this.kind) this.media.currentTime = t;
  }
  get duration() {
    if (this.kind === 'midi') return this.seq.duration || 0;
    if (this.kind) return isFinite(this.media.duration) ? this.media.duration : 0;
    return 0;
  }
  get paused() {
    if (this.kind === 'midi') return this.seq.paused;
    if (this.kind) return this.media.paused;
    return true;
  }
  togglePause() {
    if (!this.kind) return;
    if (this.kind === 'midi') { this.seq.paused ? this.seq.play() : this.seq.pause(); }
    else { this.media.paused ? this.media.play() : this.media.pause(); }
  }

  setKey(k) { this.key = Math.max(-12, Math.min(12, k)); this.applyKey(); }
  applyKey() {
    if (this.kind === 'midi') {
      const chans = this.synth.midiChannels || [];
      for (let c = 0; c < chans.length; c++) {
        if (c % 16 === 9) continue; // drums
        try { chans[c].setSystemParameter('keyShift', this.key); } catch { }
      }
    } else if (this.st) this.st.pitchSemitones.value = this.key;
  }
  setRate(r) {
    this.rate = Math.max(0.5, Math.min(1.5, Math.round(r * 100) / 100));
    if (this.kind === 'midi') this.seq.playbackRate = this.rate;
    else if (this.kind) { this.media.playbackRate = this.rate; this.st.playbackRate.value = this.rate; }
  }
  setMelody(on, vol) {
    if (on != null) this.melodyOn = on;
    if (vol != null) this.melodyVol = vol;
    this.applyMelody();
  }
  applyMelody() {
    if (this.kind !== 'midi' || this.vocalChannel == null) return;
    const ch = this.synth.midiChannels?.[this.vocalChannel];
    if (!ch) return;
    try { ch.setSystemParameter('isMuted', !this.melodyOn); ch.setSystemParameter('gain', this.melodyVol); } catch { }
  }
  setMusicVol(v) { if (this.musicGain) this.musicGain.gain.value = v; }

  /* mic */
  async enableMic(deviceId) {
    this.disableMic();
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0 },
    });
    this.micSrc = this.ctx.createMediaStreamSource(this.micStream);
    this.micSrc.connect(this.micIn);
  }
  disableMic() {
    if (this.micSrc) { try { this.micSrc.disconnect(); } catch { } this.micSrc = null; }
    if (this.micStream) { this.micStream.getTracks().forEach((t) => t.stop()); this.micStream = null; }
  }
  setMicVol(v) { if (this.micGain) this.micGain.gain.value = v; }
  /** bands: array of 10 gains in dB (-12..12) */
  setEq(bands) {
    if (!this.eq) return;
    const t = this.ctx.currentTime;
    this.eq.forEach((b, i) => b.gain.setTargetAtTime(Math.max(-12, Math.min(12, +bands[i] || 0)), t, 0.03));
    // keep loud boosts from clipping
    const peak = Math.max(0, ...bands.map((x) => +x || 0));
    this.eqOut.gain.setTargetAtTime(Math.pow(10, -peak * 0.45 / 20), t, 0.05);
  }
  setMicEq({ low = 0, mid = 0, high = 0 } = {}) {
    if (!this.micLow) return;
    const t = this.ctx.currentTime;
    this.micLow.gain.setTargetAtTime(low, t, 0.03); this.micMid.gain.setTargetAtTime(mid, t, 0.03); this.micHigh.gain.setTargetAtTime(high, t, 0.03);
  }
  setReverb(v) { if (this.reverbWet) this.reverbWet.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.9, this.ctx.currentTime, 0.05); }
  setEcho(e) { if (!this.echoFb) return; this.echoFb.gain.value = e * 0.55; this.echoWet.gain.value = e * 0.8; }
  setMonitor(on) { if (!this.monitor) return; this.monitor.gain.value = on ? 1 : 0; }

  /* recording */
  startRecording() {
    if (this.recorder) return;
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    this.recChunks = [];
    this.recorder = new MediaRecorder(this.recordDest.stream, mime ? { mimeType: mime, audioBitsPerSecond: 192000 } : {});
    this.recorder.ondataavailable = (e) => e.data.size && this.recChunks.push(e.data);
    this.recorder.start(1000);
  }
  stopRecording() {
    const rec = this.recorder;
    if (!rec) return Promise.resolve(null);
    this.recorder = null;
    return new Promise((res) => {
      rec.onstop = () => res(new Blob(this.recChunks, { type: rec.mimeType }));
      rec.stop();
    });
  }
  get recording() { return !!this.recorder; }
}
