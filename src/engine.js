import { WorkletSynthesizer, Sequencer } from 'spessasynth_lib';
import { SoundTouchNode } from '@soundtouchjs/audio-worklet';

// Audio engine: MIDI (SpessaSynth) + media element (SoundTouch pitch) + mic + recorder.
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
    this.musicGain.connect(ctx.destination);
    this.recordDest = ctx.createMediaStreamDestination();
    this.musicGain.connect(this.recordDest);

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
    this.micSrc.connect(this.micGain);
  }
  disableMic() {
    if (this.micSrc) { try { this.micSrc.disconnect(); } catch { } this.micSrc = null; }
    if (this.micStream) { this.micStream.getTracks().forEach((t) => t.stop()); this.micStream = null; }
  }
  setMicVol(v) { if (this.micGain) this.micGain.gain.value = v; }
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
