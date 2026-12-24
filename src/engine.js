import { WorkletSynthesizer, Sequencer } from 'spessasynth_lib';
import { SoundTouchNode } from '@soundtouchjs/audio-worklet';

// Audio engine: two "decks" (A/B) so one song can fade into the next (medley).
// Each deck = MIDI synth+sequencer (B's synth is created on first use) + a media element with SoundTouch pitch.
// All decks -> musicGain -> 10-band EQ -> speakers + recorder.  Mic chain -> recorder (+ optional monitor).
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
const SF_COPY_MAX = 80 * 1048576; // keep a 2nd soundfont copy for deck B only up to this size

class Deck {
  constructor(engine, media, name) {
    this.e = engine; this.media = media; this.name = name;
    const ctx = engine.ctx;
    this.kind = null; this.vocalChannel = null; this.synth = null; this.seq = null;
    this.gain = ctx.createGain();
    this.gain.connect(engine.musicGain);
    this.mediaSrc = ctx.createMediaElementSource(media);
    this.st = null;
    if (engine.stReady) { try { this.st = new SoundTouchNode({ context: ctx }); } catch (e) { console.warn('soundtouch node', e); } }
    if (this.st) { this.mediaSrc.connect(this.st); this.st.connect(this.gain); } else this.mediaSrc.connect(this.gain); // no key shift for audio files
    media.preservesPitch = false;
    media.addEventListener('ended', () => { if (this.kind && this.kind !== 'midi') engine._ended(this); });
  }
  /** the synth is usable only once its sequencer exists: a song started while the soundfont is still loading
   *  (slow phones take many seconds) must wait for it instead of failing silently */
  get ready() { return !!(this.synth && this.seq); }
  ensureSynth(buf) {
    if (this.ready) return Promise.resolve();
    if (this.synthP) return this.synthP;
    if (!this.e.midiReady) return Promise.reject(new Error('เครื่องนี้เล่นเพลง MIDI ไม่ได้ (' + (this.e.midiError || 'ไม่รองรับ') + ')'));
    this.synthP = (async () => {
      const synth = new WorkletSynthesizer(this.e.ctx);
      synth.connect(this.gain);
      await synth.soundBankManager.addSoundBank(buf, 'main');
      await synth.isReady;
      const seq = new Sequencer(synth, { skipToFirstNoteOn: false });
      seq.loopCount = 0;
      seq.eventHandler.addEvent('songEnded', 'k-end-' + this.name, () => { if (this.kind === 'midi') this.e._ended(this); });
      this.synth = synth; this.seq = seq;
    })();
    this.synthP.catch(() => { }).finally(() => { this.synthP = null; });
    return this.synthP;
  }
  stop() {
    if (this.kind === 'yt' && this.yt) { try { this.yt.stopVideo(); } catch { } try { this.yt.setVolume(100); } catch { } this.e.onYtHide && this.e.onYtHide(); }
    if (this.kind === 'midi' && this.seq) { try { this.seq.pause(); } catch { } try { this.synth.stopAll(true); } catch { } }
    if (this.media.getAttribute('src')) { this.media.pause(); this.media.removeAttribute('src'); this.media.load(); }
    this.kind = null;
  }
  get time() {
    if (this.kind === 'yt') { try { return this.yt.getCurrentTime() || 0; } catch { return 0; } }
    if (this.kind === 'midi') return this.seq.currentTime; // audio clock; the app smooths it for display (the library's high-res time can run ahead and snap back on iPad)
    if (this.kind) return this.media.currentTime;
    return 0;
  }
}

export class Engine {
  constructor(mediaEl) {
    this.mediaA = mediaEl;
    this.key = 0; this.rate = 1;
    this.melodyOn = true; this.melodyVol = 0.6;
    this.mix = { mute: new Array(16).fill(false), solo: new Array(16).fill(false), gain: new Array(16).fill(1) };
    this.onEnded = () => { };
    this.micStream = null; this.recorder = null; this.gen = 0;
    this.fading = null;
  }

  async init(soundfontBuf, opts = {}) {
    // each step is allowed to fail on its own: audio files still play without MIDI, MIDI without key shift for audio
    // 'playback' = larger audio buffers: no dropouts on slower devices (a little more delay on the live mic)
    const ctx = this.ctx = new AudioContext({ latencyHint: opts.latencyHint || 'interactive' });
    this.midiReady = false; this.stReady = false;
    try { await ctx.audioWorklet.addModule('./vendor/spessasynth_processor.min.js'); this.midiReady = true; }
    catch (e) { this.midiError = String((e && e.message) || e); console.error('midi worklet', e); }
    try { await SoundTouchNode.register(ctx, './vendor/soundtouch-processor.js'); this.stReady = true; }
    catch (e) { console.error('soundtouch', e); }
    this.musicGain = ctx.createGain();
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.6;
    this.musicGain.connect(this.analyser);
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

    // decks
    const mediaB = document.createElement('video');
    mediaB.playsInline = true; mediaB.setAttribute('playsinline', ''); mediaB.setAttribute('webkit-playsinline', ''); mediaB.hidden = true;
    document.body.append(mediaB);
    this.decks = [new Deck(this, this.mediaA, 'A'), new Deck(this, mediaB, 'B')];
    this.d = this.decks[0];

    // mic chain
    this.micGain = ctx.createGain(); this.micGain.gain.value = 0.8;
    this.micBus = ctx.createGain();
    this.micIn = ctx.createGain();
    this.micLow = ctx.createBiquadFilter(); this.micLow.type = 'lowshelf'; this.micLow.frequency.value = 200;
    this.micMid = ctx.createBiquadFilter(); this.micMid.type = 'peaking'; this.micMid.frequency.value = 1500; this.micMid.Q.value = 0.9;
    this.micHigh = ctx.createBiquadFilter(); this.micHigh.type = 'highshelf'; this.micHigh.frequency.value = 5000;
    this.micIn.connect(this.micLow); this.micLow.connect(this.micMid); this.micMid.connect(this.micHigh); this.micHigh.connect(this.micGain);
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

    if (soundfontBuf) await this.loadSoundfont(soundfontBuf);
  }
  get sfReady() { return !!(this.decks && this.decks[0].ready); }

  async loadSoundfont(buf) {
    this.sfCopy = buf.byteLength <= SF_COPY_MAX ? buf.slice(0) : null;
    const A = this.decks[0];
    if (!A.ready && A.synthP) await A.synthP.catch(() => { });
    if (!A.ready) await A.ensureSynth(buf);
    else { await A.synth.soundBankManager.addSoundBank(buf, 'main'); await A.synth.isReady; }
    const B = this.decks[1];
    if (B.synth) {
      if (this.sfCopy) { await B.synth.soundBankManager.addSoundBank(this.sfCopy.slice(0), 'main'); }
      else { B.stop(); try { B.synth.disconnect(); } catch { } B.synth = null; B.seq = null; }
    }
  }
  /** can a MIDI song overlap another MIDI song (needs a 2nd synth)? */
  get canOverlapMidi() { return !!(this.decks[1].ready || this.sfCopy); }

  resume() { if (this.ctx && this.ctx.state !== 'running') return this.ctx.resume(); }
  get media() { return this.d ? this.d.media : this.mediaA; }
  get synth() { return this.d && this.d.synth; }
  get kind() { return this.d ? this.d.kind : null; }
  set kind(k) { if (this.d) this.d.kind = k; }
  get vocalChannel() { return this.d ? this.d.vocalChannel : null; }

  _ended(deck) { if (deck === this.d) this.onEnded(); else deck.stop(); }

  cancel() { this.gen++; this.stop(); }
  stop() {
    clearTimeout(this.fadeTimer); this.fading = null;
    if (!this.decks) return;
    for (const dk of this.decks) { dk.stop(); dk.gain.gain.cancelScheduledValues(0); dk.gain.gain.value = 1; }
    this.d = this.decks[0];
  }

  /* ---------- play on a deck ---------- */
  async _midiOn(deck, song, startAt = 0) {
    if (!deck.ready && deck.synthP) await deck.synthP;
    if (!deck.ready) {
      if (!this.sfCopy) throw new Error(this.midiReady ? 'ชุดเสียง MIDI ยังโหลดไม่เสร็จ' : 'เครื่องนี้เล่นเพลง MIDI ไม่ได้ (' + (this.midiError || 'ไม่รองรับ') + ')');
      await deck.ensureSynth(this.sfCopy.slice(0));
    }
    deck.kind = 'midi';
    deck.vocalChannel = song.vocalChannel;
    const bin = song.midi.buffer.slice(song.midi.byteOffset, song.midi.byteOffset + song.midi.byteLength);
    const changed = new Promise((res) => deck.seq.eventHandler.addEvent('songChange', 'k-load-' + deck.name, () => res()));
    deck.seq.loadNewSongList([{ binary: bin, fileName: (song.code || 'song') + '.mid' }]);
    await Promise.race([changed, new Promise((r) => setTimeout(r, 4000))]);
    deck.seq.currentTime = startAt || 0;
    deck.seq.playbackRate = this.rate;
    this.applyKey(deck); this.applyChannels(deck);
    deck.seq.play();
    setTimeout(() => { this.applyKey(deck); this.applyChannels(deck); }, 300);
  }
  async _mediaOn(deck, url, kind, startAt = 0) {
    deck.kind = kind;
    deck.media.muted = false;
    deck.media.src = url;
    deck.media.playbackRate = this.rate;
    if (deck.st) { deck.st.playbackRate.value = this.rate; deck.st.pitchSemitones.value = this.key; }
    if (startAt) { try { deck.media.currentTime = startAt; } catch { } }
    await deck.media.play();
  }

  async playMidi(song) {
    const gen = ++this.gen;
    this.stop();
    await this.resume();
    if (gen !== this.gen) throw new Error('superseded');
    await this._midiOn(this.d, song, 0);
    if (gen !== this.gen) { this.d.stop(); throw new Error('superseded'); }
  }
  async playMedia(url, kind) {
    const gen = ++this.gen;
    this.stop();
    await this.resume();
    if (gen !== this.gen) throw new Error('superseded');
    await this._mediaOn(this.d, url, kind, 0);
  }

  /** play a YouTube clip in the official player (its sound does not pass through Web Audio: no key, EQ or mixer) */
  async playYouTube(player, videoId, startAt = 0) {
    const gen = ++this.gen;
    this.stop();
    if (gen !== this.gen) throw new Error('superseded');
    const dk = this.d;
    dk.kind = 'yt'; dk.yt = player;
    this.onYtShow && this.onYtShow();
    player.setVolume(100); try { player.unMute(); } catch { }
    player.loadVideoById({ videoId, startSeconds: startAt || 0 });
    this.setRate(this.rate);
  }
  /** the YouTube player reported that the clip finished */
  ytEnded() { const dk = this.d; if (dk && dk.kind === 'yt') this._ended(dk); }

  /**
   * Fade from the current song into a new one on the other deck.
   * next = {kind:'midi', song} | {kind:'audio'|'video', url}. Returns false if not possible (caller plays normally).
   */
  async crossfade(next, fadeSec, startAt = 0) {
    const old = this.d;
    if (!old || !old.kind || old.kind === 'yt' || next.kind === 'yt') return false; // a YouTube clip cannot overlap
    if (next.kind === 'midi' && !this.canOverlapMidi) return false;
    const gen = ++this.gen;
    const nd = this.decks[old === this.decks[0] ? 1 : 0];
    nd.stop();
    nd.gain.gain.cancelScheduledValues(0); nd.gain.gain.value = 0.0001;
    if (next.kind === 'midi') await this._midiOn(nd, next.song, startAt);
    else await this._mediaOn(nd, next.url, next.kind, startAt);
    if (gen !== this.gen) { nd.stop(); throw new Error('superseded'); }
    this.d = nd;
    const t = this.ctx.currentTime;
    nd.gain.gain.setValueAtTime(0.0001, t); nd.gain.gain.linearRampToValueAtTime(1, t + fadeSec);
    old.gain.gain.cancelScheduledValues(t); old.gain.gain.setValueAtTime(old.gain.gain.value || 1, t); old.gain.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
    this.fading = { until: performance.now() + fadeSec * 1000 };
    clearTimeout(this.fadeTimer);
    this.fadeTimer = setTimeout(() => { old.stop(); old.gain.gain.cancelScheduledValues(0); old.gain.gain.value = 1; this.fading = null; }, fadeSec * 1000 + 150);
    return true;
  }
  /** fade the current song out (used when an overlap isn't possible) */
  fadeOut(sec) {
    if (!this.d || !this.d.kind) return Promise.resolve();
    if (this.d.kind === 'yt') { // step the player's own volume down
      const p = this.d.yt, steps = Math.max(1, Math.round(sec * 10));
      return new Promise((r) => { let k = 0; const iv = setInterval(() => { k++; try { p.setVolume(Math.max(0, 100 - (100 * k) / steps)); } catch { } if (k >= steps) { clearInterval(iv); r(); } }, 100); });
    }
    const g = this.d.gain.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value || 1, t); g.linearRampToValueAtTime(0.0001, t + sec);
    return new Promise((r) => setTimeout(r, sec * 1000));
  }

  get time() { return this.d ? this.d.time : 0; }
  set time(t) {
    const dk = this.d; if (!dk || !dk.kind) return;
    if (dk.kind === 'yt') { try { dk.yt.seekTo(t, true); } catch { } return; }
    if (dk.kind === 'midi') { dk.seq.currentTime = t; setTimeout(() => { this.applyKey(dk); this.applyChannels(dk); }, 100); }
    else dk.media.currentTime = t;
  }
  get duration() {
    const dk = this.d; if (!dk || !dk.kind) return 0;
    if (dk.kind === 'midi') return dk.seq.duration || 0;
    if (dk.kind === 'yt') { try { return dk.yt.getDuration() || 0; } catch { return 0; } }
    return isFinite(dk.media.duration) ? dk.media.duration : 0;
  }
  get paused() {
    const dk = this.d; if (!dk || !dk.kind) return true;
    if (dk.kind === 'yt') { try { const st = dk.yt.getPlayerState(); return st === 2 || st === 0 || st === 5; } catch { return true; } }
    return dk.kind === 'midi' ? dk.seq.paused : dk.media.paused;
  }
  togglePause() {
    const dk = this.d; if (!dk || !dk.kind) return;
    if (dk.kind === 'midi') { dk.seq.paused ? dk.seq.play() : dk.seq.pause(); }
    else if (dk.kind === 'yt') { this.paused ? dk.yt.playVideo() : dk.yt.pauseVideo(); }
    else { dk.media.paused ? dk.media.play() : dk.media.pause(); }
  }

  setKey(k) { this.key = Math.max(-12, Math.min(12, k)); this.applyKey(); }
  applyKey(dk = this.d) {
    if (!dk) return;
    if (dk.kind === 'yt') return; // YouTube: key cannot change
    if (dk.kind === 'midi') {
      const chans = dk.synth.midiChannels || [];
      for (let c = 0; c < chans.length; c++) {
        if (c % 16 === 9) continue; // drums
        try { chans[c].setSystemParameter('keyShift', this.key); } catch { }
      }
    } else if (dk.st) dk.st.pitchSemitones.value = this.key;
  }
  setRate(r) {
    this.rate = Math.max(0.5, Math.min(1.5, Math.round(r * 100) / 100));
    const dk = this.d; if (!dk || !dk.kind) return;
    if (dk.kind === 'midi') dk.seq.playbackRate = this.rate;
    else if (dk.kind === 'yt') { try { const ok = dk.yt.getAvailablePlaybackRates() || [1]; const r = ok.reduce((a, b) => (Math.abs(b - this.rate) < Math.abs(a - this.rate) ? b : a), 1); dk.yt.setPlaybackRate(r); } catch { } }
    else { dk.media.playbackRate = this.rate; if (dk.st) dk.st.playbackRate.value = this.rate; }
  }
  setMelody(on, vol) {
    if (on != null) this.melodyOn = on;
    if (vol != null) this.melodyVol = vol;
    this.applyChannels();
  }
  applyMelody() { this.applyChannels(); }
  /** mixer: per-channel mute / solo / volume, plus the vocal-guide channel */
  setMix(mix) { this.mix = mix; this.applyChannels(); }
  resetMix() { this.mix = { mute: new Array(16).fill(false), solo: new Array(16).fill(false), gain: new Array(16).fill(1) }; this.applyChannels(); }
  applyChannels(dk = this.d) {
    if (!dk || dk.kind !== 'midi' || !dk.synth) return;
    const chans = dk.synth.midiChannels || [];
    const anySolo = this.mix.solo.some(Boolean);
    for (let c = 0; c < chans.length; c++) {
      const i = c % 16;
      const vocal = dk.vocalChannel != null && i === dk.vocalChannel % 16;
      const muted = this.mix.mute[i] || (anySolo && !this.mix.solo[i]) || (vocal && !this.melodyOn);
      const gain = (vocal ? this.melodyVol : 1) * (this.mix.gain[i] ?? 1);
      try { chans[c].setSystemParameter('isMuted', !!muted); chans[c].setSystemParameter('gain', gain); } catch { }
    }
  }
  setMusicVol(v) { if (this.musicGain) this.musicGain.gain.value = v; }

  /** 16 frequency bands 0..1 from the music bus (meters for MP3/video) */
  bands16() {
    if (!this.analyser) return null;
    const n = this.analyser.frequencyBinCount;
    const a = this.bandBuf || (this.bandBuf = new Uint8Array(n));
    this.analyser.getByteFrequencyData(a);
    const out = new Array(16);
    const sr = this.ctx.sampleRate;
    for (let b = 0; b < 16; b++) {
      const f0 = 40 * Math.pow(16000 / 40, b / 16), f1 = 40 * Math.pow(16000 / 40, (b + 1) / 16);
      const i0 = Math.max(1, Math.floor((f0 / sr) * 2 * n)), i1 = Math.max(i0 + 1, Math.floor((f1 / sr) * 2 * n));
      let m = 0; for (let i = i0; i < i1 && i < n; i++) m = Math.max(m, a[i]);
      out[b] = m / 255;
    }
    return out;
  }

  unlockMedia(src) {
    if (!this.decks) return;
    for (const dk of this.decks) if (!dk.kind && !dk.media.getAttribute('src')) {
      dk.media.src = src;
      dk.media.play().then(() => { if (!dk.kind) { dk.media.pause(); dk.media.removeAttribute('src'); dk.media.load(); } }).catch(() => { });
    }
  }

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
