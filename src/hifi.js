// KOMOL Hi-Fi: a music player separate from karaoke, styled like a high-end amplifier.
// Sources: songs in the Drive library (full DSP, no ads), internet radio, YouTube (official player).
import { HiFiDSP, EQ_PRESETS, EQ_LABELS, FIELDS, DEFAULT_STATE } from './hifidsp.js';
import { loadApi } from './youtube.js';
import { RetroFace, SKINS } from './hifiretro.js';
import { MusicLib, coverFromBytes, measureLoudness, levelDb } from './musiclib.js';
import { LibView } from './hifilib.js';
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const RADIO_HOSTS = ['de1', 'fi1', 'nl1', 'at1', 'de2'];
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac' };
const fmt = (s) => { if (!isFinite(s) || s < 0) return '--:--'; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export { coverFromBytes };

export class HiFi {
  /** deps: {getCtx, getBe(song), getLibrary, getPlaylists, ytSearch(q), toast, LS, onActive(bool), beforePlay(), icon, connectOut(node)} */
  constructor(deps) {
    this.d = deps; this.LS = deps.LS;
    this.st = { ...DEFAULT_STATE, ...this.LS.get('hifiDsp', {}) };
    this.opt = { crossfade: 4, shuffle: false, repeat: 'all', theme: 'champagne', skin: 'amp', balance: 0, preamp: 0, bg: IOS, autoLevel: true, ...this.LS.get('hifiOpt', {}) };
    this.queue = this.LS.get('hifiQueue', []); this.idx = Math.min(this.LS.get('hifiIdx', 0), Math.max(0, this.queue.length - 1));
    this.favRadio = this.LS.get('hifiRadioFav', []);
    this.playing = false; this.cur = null; this.tab = 'lib'; this.urls = []; this.vu = [0, 0]; this.peak = [0, 0];
    this.built = false;
    this.ml = new MusicLib({ getLibrary: deps.getLibrary, getBe: (s) => deps.getBe(s), mainBe: () => deps.mainBe && deps.mainBe(), LS: this.LS, onChange: () => { if (this.isOpen() && this.tab === 'lib' && !this.root.querySelector('.ml-form')) this.renderList(); } });
    this.lib = new LibView(this, this.ml);
    setInterval(() => this.countTick(), 4000); // a song counts as "played" after 20 s
  }
  trackOf(it) { return it ? { key: it.src === 'yt' ? 'y:' + it.v : 'd:' + it.id, title: it.title, artist: it.artist } : null; }
  countTick() {
    if (!this.playing || !this.cur || this.counted === this.token || this.cur.src === 'radio') return;
    let t = 0;
    if (this.cur.src === 'drive' && this.active) t = this.active.a.currentTime; else if (this.cur.src === 'yt' && this.yt && this.yt.getCurrentTime) { try { t = this.yt.getCurrentTime(); } catch { } }
    if (t >= 20) { this.counted = this.token; this.ml.played(this.trackOf(this.cur)); }
  }
  /** replace the queue with a list and play it from the top (album / artist / mix) */
  playList(items) { this.queue = items; this.idx = 0; this.saveQueue(); this.playIdx(0); this.d.toast(`กำลังเล่น ${items.length} เพลง`, { ms: 1500 }); }
  /** play with the screen off: phones stop the page's sound processing when locked, so play the file directly (no DSP) */
  bgMode() { return !!this.opt.bg; }
  async setBg(on) {
    this.opt.bg = !!on; this.saveOpt(); this.renderDsp();
    if (this.cur && this.cur.src === 'drive' && this.active && this.playing) { const t = this.active.a.currentTime; await this.playIdx(this.idx); try { this.active.a.currentTime = t; } catch { } }
  }
  saveDsp() { this.LS.set('hifiDsp', this.st); }
  saveOpt() { this.LS.set('hifiOpt', this.opt); }
  saveQueue() { this.LS.set('hifiQueue', this.queue.slice(0, 500)); this.LS.set('hifiIdx', this.idx); }

  /* ---------- audio graph ---------- */
  ensureAudio() {
    const ctx = this.d.getCtx(); if (!ctx) return null;
    if (this.ctx === ctx) return ctx;
    this.ctx = ctx;
    this.dsp = this.d.getDsp ? this.d.getDsp() : new HiFiDSP(ctx);
    this.vol = ctx.createGain();
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; // balance
    if (this.pan) { this.vol.connect(this.pan); this.pan.connect(this.dsp.input); } else this.vol.connect(this.dsp.input);
    this.dsp.set(this.st); this.applyVol(); this.applyPan();
    // meters read the final sound
    this.split = ctx.createChannelSplitter(2); this.anL = ctx.createAnalyser(); this.anR = ctx.createAnalyser(); this.anS = ctx.createAnalyser();
    this.anL.fftSize = this.anR.fftSize = 1024; this.anS.fftSize = 2048; this.anS.smoothingTimeConstant = 0.75;
    this.dsp.out.connect(this.split); this.split.connect(this.anL, 0); this.split.connect(this.anR, 1); this.dsp.out.connect(this.anS);
    // two decks for crossfades + one for radio
    this.decks = [0, 1].map(() => this.makeDeck(true));
    this.plain = this.makeDeck(false); this.plain.plain = true; // one direct element: keeps playing when the screen is locked
    this.radio = this.makeDeck(true); this.radioPlain = new Audio(); this.radioPlain.preload = 'none';
    this.radioPlain.addEventListener('playing', () => this.onRadioState('play'));
    this.radioPlain.addEventListener('error', () => this.radioFail());
    return ctx;
  }
  makeDeck(route) {
    const a = new Audio(); a.preload = 'auto'; a.crossOrigin = 'anonymous';
    const g = this.ctx.createGain(); g.gain.value = 0;
    if (route) { const src = this.ctx.createMediaElementSource(a); src.connect(g); g.connect(this.vol); }
    const deck = { a, g, item: null };
    a.addEventListener('ended', () => { if (deck === this.active) this.next(true); });
    a.addEventListener('timeupdate', () => this.checkFade(deck));
    a.addEventListener('loadedmetadata', () => { const it = deck.item; if (!it || deck === this.radio || !isFinite(a.duration)) return; it.dur = a.duration; if (it.size) it.kbps = Math.round((it.size * 8) / a.duration / 1000); this.saveQueue(); this.retro && this.retro.render(); });
    a.addEventListener('error', () => { if (deck === this.radio) { if (a.getAttribute('src')) this.radioRetryPlain(); } else if (deck === this.active) { this.d.toast('เล่นไฟล์นี้ไม่ได้ ข้ามไปเพลงถัดไป', { err: true }); this.next(true); } });
    return deck;
  }
  applyVol() { if (!this.vol) return; const v = this.st.vol, pre = Math.pow(10, (this.opt.preamp || 0) / 20); this.vol.gain.setTargetAtTime(v * v * 1.25 * pre, this.ctx.currentTime, 0.03); if (this.yt) try { this.yt.setVolume(Math.round(v * 100)); } catch { } if (this.radioPlain) this.radioPlain.volume = Math.min(1, v); if (this.plain) this.plain.a.volume = Math.min(1, v); }
  applyPan() { if (this.pan) this.pan.pan.setTargetAtTime(this.opt.balance || 0, this.ctx.currentTime, 0.03); }
  setDsp(p) { Object.assign(this.st, p); if (this.dsp) this.dsp.set(this.st); this.saveDsp(); this.renderDsp(); if ('vol' in p) this.applyVol(); }

  /* ---------- queue ---------- */
  add(items, { playNow = false, next = false } = {}) {
    items = [].concat(items).filter(Boolean);
    if (!items.length) return;
    if (playNow) { this.queue.splice(this.queue.length ? this.idx + 1 : 0, 0, ...items); if (this.queue.length > items.length) this.idx++; this.saveQueue(); this.playIdx(this.idx); }
    else if (next) { this.queue.splice(this.idx + 1, 0, ...items); this.saveQueue(); }
    else { this.queue.push(...items); this.saveQueue(); }
    this.d.toast(playNow ? 'กำลังเล่น: ' + items[0].title : `เพิ่มเข้าคิวฟังเพลง ${items.length} เพลง`, { ms: 1600 });
    this.renderList(); this.renderDisplay();
  }
  nextIndex(auto) {
    if (!this.queue.length) return -1;
    if (auto && this.opt.repeat === 'one') return this.idx;
    if (this.opt.shuffle && this.queue.length > 1) { let j; do j = Math.floor(Math.random() * this.queue.length); while (j === this.idx); return j; }
    if (this.idx + 1 < this.queue.length) return this.idx + 1;
    return this.opt.repeat === 'off' && auto ? -1 : 0;
  }
  next(auto) { const j = this.nextIndex(auto); if (j < 0) { this.stop(); return; } this.playIdx(j); }
  prev() {
    if (this.cur && this.cur.src === 'drive' && this.active && this.active.a.currentTime > 4) { this.active.a.currentTime = 0; return; }
    this.playIdx(this.idx > 0 ? this.idx - 1 : this.queue.length - 1);
  }

  async urlFor(item) {
    if (item.url) return item.url;
    const be = this.d.getBe(item); const bytes = await be.file(item.id, item.modified);
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const cov = coverFromBytes(u8.subarray(0, Math.min(u8.length, 2 * 1024 * 1024)));
    item.cover = cov ? URL.createObjectURL(cov) : '';
    item.size = u8.length;
    if (this.opt.autoLevel !== false && !this.ml.levelOf(item)) this.measureSoon(item, u8);
    const url = URL.createObjectURL(new Blob([u8], { type: MIME[item.ext] || 'audio/mpeg' }));
    this.urls.push(url); if (this.urls.length > 6) URL.revokeObjectURL(this.urls.shift());
    return url;
  }
  /** gain that brings this song to the common level (1 when not measured yet or Auto Level is off) */
  lvlGain(item) { const m = this.opt.autoLevel !== false && this.ml.levelOf(item); return m ? Math.pow(10, levelDb(m) / 20) : 1; }
  measureSoon(item, u8) {
    (this.measureQ || (this.measureQ = [])).push([item, u8]);
    if (this.measuring) return; this.measuring = true;
    const run = async () => {
      const job = this.measureQ.shift(); if (!job) { this.measuring = false; return; }
      const [it, bytes] = job;
      try {
        if (!this.ml.levelOf(it)) {
          const m = await measureLoudness(this.ctx, bytes, it.ext);
          if (m) { this.ml.setLevel(it, m); this.applyLevel(); }
        }
      } catch { /* undecodable: leave the level as it is */ }
      setTimeout(run, 400);
    };
    setTimeout(run, 2500); // let the song start first
  }
  applyLevel() {
    const d = this.active; if (!d || !d.item || d.fading) return;
    if (d.plain) { d.a.volume = Math.min(1, this.st.vol * Math.min(1, this.lvlGain(d.item))); }
    else d.g.gain.setTargetAtTime(this.lvlGain(d.item), this.ctx.currentTime, 0.6);
    this.renderChips();
  }
  async playIdx(i) {
    const item = this.queue[i]; if (!item) return;
    if (!this.ensureAudio()) return;
    this.d.beforePlay && this.d.beforePlay();
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { });
    const token = (this.token = (this.token || 0) + 1);
    this.idx = i; this.saveQueue(); this.cur = item; this.loading = true; this.renderDisplay(); this.renderList();
    try {
      if (item.src === 'yt') { this.fadeAllOut(); await this.playYt(item); }
      else if (item.src === 'radio') { this.fadeAllOut(); this.stopYt(); this.playRadio(item); }
      else {
        this.stopYt(); this.stopRadio();
        const url = await this.urlFor(item);
        if (token !== this.token) return;
        if (this.bgMode()) {
          const d = this.plain; if (this.active && this.active !== d) this.fadeAllOut();
          d.item = item; d.a.src = url; d.a.volume = Math.min(1, this.st.vol * Math.min(1, this.lvlGain(item))); await d.a.play(); this.active = d;
        } else {
        const old = this.active && !this.active.plain ? this.active : null, deck = old === this.decks[0] ? this.decks[1] : this.decks[0];
        if (this.plain && this.plain.a.src) { this.plain.a.pause(); }
        deck.item = item; deck.a.src = url; deck.a.currentTime = 0; deck.fading = false;
        await deck.a.play();
        const t = this.ctx.currentTime, xf = old && old.item && this.playing && old.fading ? Math.max(0.3, this.opt.crossfade) : 0.06;
        deck.g.gain.cancelScheduledValues(t); deck.g.gain.setValueAtTime(0.0001, t); deck.g.gain.linearRampToValueAtTime(this.lvlGain(item), t + xf);
        if (old && old !== deck) { old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + xf); setTimeout(() => { if (old !== this.active) old.a.pause(); }, xf * 1000 + 100); }
        this.active = deck;
        }
      }
      this.playing = true; this.loading = false; this.d.onActive(true);
      this.media(); this.renderDisplay(); this.renderList(); this.preloadNext();
    } catch (e) {
      this.loading = false; this.renderDisplay();
      if (token === this.token) { this.d.toast('เล่นไม่ได้: ' + (e.message || e), { err: true }); }
    }
  }
  checkFade(deck) {
    // start the next song early so the two overlap (crossfade); 0 s = straight join
    if (deck !== this.active || deck.plain || deck.fading || !this.playing || this.opt.crossfade <= 0) return;
    const a = deck.a; if (!isFinite(a.duration) || a.duration < 20) return;
    if (a.duration - a.currentTime <= this.opt.crossfade) { const j = this.nextIndex(true); if (j < 0 || (this.queue[j] && this.queue[j].src !== 'drive')) return; deck.fading = true; this.playIdx(j); }
  }
  async preloadNext() {
    const j = this.nextIndex(true), it = this.queue[j];
    if (it && it.src === 'drive' && !it.url && it !== this.cur) { try { const be = this.d.getBe(it); await be.file(it.id, it.modified); } catch { } }
  }
  fadeAllOut() { if (!this.decks) return; const t = this.ctx.currentTime; for (const d of this.decks) { d.g.gain.setTargetAtTime(0, t, 0.05); setTimeout(() => d.a.pause(), 300); } if (this.plain) this.plain.a.pause(); this.active = null; }
  pause() {
    if (!this.cur) return;
    if (this.cur.src === 'yt' && this.yt) this.yt.pauseVideo();
    else if (this.cur.src === 'radio') { this.radio.a.pause(); this.radioPlain.pause(); }
    else if (this.active) this.active.a.pause();
    this.playing = false; this.d.onActive(false); this.renderDisplay(); this.media();
  }
  resume() {
    if (!this.cur) { if (this.queue.length) this.playIdx(this.idx); return; }
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => { });
    this.d.beforePlay && this.d.beforePlay();
    if (this.cur.src === 'yt' && this.yt) this.yt.playVideo();
    else if (this.cur.src === 'radio') this.playRadio(this.cur);
    else if (this.active) this.active.a.play().catch(() => { });
    else return this.playIdx(this.idx);
    this.playing = true; this.d.onActive(true); this.renderDisplay(); this.media();
  }
  toggle() { this.playing ? this.pause() : this.resume(); }
  stop() { this.fadeAllOut(); this.stopRadio(); this.stopYt(); this.playing = false; this.d.onActive(false); this.renderDisplay(); this.media(); }
  /** called when karaoke starts: fade the music player out */
  yieldToKaraoke() { if (this.playing) { this.pause(); return true; } return false; }

  /* ---------- internet radio ---------- */
  playRadio(item) {
    this.stopRadio();
    this.radioCors = true; const d = this.radio;
    d.item = item; d.a.crossOrigin = 'anonymous'; d.a.src = item.url; d.g.gain.value = 1;
    d.a.play().then(() => this.onRadioState('play')).catch(() => this.radioRetryPlain());
    this.active = null;
  }
  radioRetryPlain() {
    // the station does not allow audio processing: play it directly (no DSP), still at our volume
    if (!this.cur || this.cur.src !== 'radio' || !this.radioCors) return;
    this.radioCors = false; this.radio.a.removeAttribute('src'); this.radio.a.load();
    this.radioPlain.src = this.cur.url; this.radioPlain.volume = Math.min(1, this.st.vol);
    this.radioPlain.play().catch(() => this.radioFail());
    this.renderDisplay();
  }
  radioFail() { if (this.cur && this.cur.src === 'radio') { this.d.toast('เปิดสถานีนี้ไม่ได้ (สถานีอาจปิดหรือใช้รูปแบบที่เบราว์เซอร์ไม่รองรับ)', { err: true, ms: 5000 }); this.playing = false; this.renderDisplay(); } }
  onRadioState() { this.playing = true; this.renderDisplay(); }
  stopRadio() { if (!this.radio) return; this.radio.a.pause(); this.radio.a.removeAttribute('src'); this.radioPlain.pause(); this.radioPlain.removeAttribute('src'); }
  async searchRadio(q, country) {
    const params = new URLSearchParams({ limit: '60', hidebroken: 'true', order: 'clickcount', reverse: 'true' });
    if (q) params.set('name', q); if (country) params.set('countrycode', country);
    let lastErr;
    for (const h of RADIO_HOSTS) {
      try {
        const r = await fetch(`https://${h}.api.radio-browser.info/json/stations/search?${params}`, { headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const list = await r.json();
        const canHls = !!document.createElement('audio').canPlayType('application/vnd.apple.mpegurl');
        return list.filter((s) => /^https:/i.test(s.url_resolved || s.url) && (canHls || !s.hls))
          .map((s) => ({ src: 'radio', title: s.name.trim(), artist: [s.tags && s.tags.split(',').slice(0, 2).join(' · '), s.codec && `${s.codec} ${s.bitrate || ''}k`].filter(Boolean).join(' · '), url: s.url_resolved || s.url, cover: /^https:/.test(s.favicon || '') ? s.favicon : '', id: s.stationuuid, country: s.countrycode }));
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('ค้นสถานีไม่ได้');
  }

  /* ---------- YouTube (official player, must stay visible) ---------- */
  async playYt(item) {
    this.stopRadio();
    const YT = await loadApi();
    const box = this.root.querySelector('.hf-yt'); box.hidden = false;
    if (!this.yt) {
      await new Promise((res) => {
        const div = document.createElement('div'); box.appendChild(div);
        this.yt = new YT.Player(div, { width: '100%', height: '100%', videoId: item.v, playerVars: { playsinline: 1, autoplay: 1, rel: 0, modestbranding: 1 },
          events: { onReady: () => res(), onStateChange: (e) => { if (e.data === 0) this.next(true); if (e.data === 1) { this.playing = true; this.renderDisplay(); } if (e.data === 2) { this.playing = false; this.renderDisplay(); } }, onError: () => { this.d.toast('คลิปนี้เล่นนอก YouTube ไม่ได้ ข้ามไปเพลงถัดไป', { err: true }); this.next(true); } } });
      });
    } else this.yt.loadVideoById(item.v);
    this.applyVol(); this.yt.playVideo();
  }
  stopYt() { if (this.yt) { try { this.yt.stopVideo(); } catch { } } const b = this.root && this.root.querySelector('.hf-yt'); if (b) b.hidden = true; }

  /* ---------- lock-screen / headset controls ---------- */
  media() {
    if (!('mediaSession' in navigator)) return;
    const it = this.cur;
    try {
      navigator.mediaSession.metadata = it ? new MediaMetadata({ title: it.title || '', artist: it.artist || '', album: 'KOMOL Hi-Fi', artwork: it.cover ? [{ src: it.cover, sizes: '512x512' }] : [] }) : null;
      navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused';
      if (!this.mediaSet) {
        this.mediaSet = true;
        navigator.mediaSession.setActionHandler('play', () => this.resume());
        navigator.mediaSession.setActionHandler('pause', () => this.pause());
        navigator.mediaSession.setActionHandler('nexttrack', () => this.next(false));
        navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
        try { navigator.mediaSession.setActionHandler('seekto', (e) => { if (this.active && this.cur && this.cur.src === 'drive') this.active.a.currentTime = e.seekTime; }); } catch { }
      }
    } catch { }
  }

  /* ================= UI ================= */
  open() {
    if (!this.built) this.build();
    this.root.hidden = false; this.ensureAudio(); this.renderAll(); this.loop();
    if (!this.synced) { this.synced = true; this.ml.sync(); }
    let lastDraw = 0;
    this.ml.scan((done, todo) => {
      if (!this.isOpen() || this.tab !== 'lib') return;
      const el = this.$('.ml-scan'); if (el && done < todo) el.lastChild.textContent = ` อ่านข้อมูลเพลง ${done}/${todo}`;
      if (Date.now() - lastDraw > 6000 || done >= todo) { lastDraw = Date.now(); if (!this.root.querySelector('.ml-form')) this.renderList(); }
    });
  }
  close() { this.root.hidden = true; cancelAnimationFrame(this.raf); this.raf = 0; }
  isOpen() { return this.root && !this.root.hidden; }
  build() {
    this.built = true;
    const I = this.d.icon;
    const root = (this.root = document.createElement('div')); root.id = 'hifi'; root.className = 'hifi'; root.hidden = true;
    root.innerHTML = `
    <div class="hf-amp">
      <div class="hf-top">
        <button class="hf-power" data-a="close" title="กลับไปคาราโอเกะ">${I('power')}<small>KARAOKE</small></button>
        <div class="hf-brand"><b>KOMOL</b><span>Hi-Fi NETWORK AMPLIFIER</span></div>
        <button class="hf-bg" data-a="bg" title="ฟังตอนปิดหน้าจอ: เล่นไฟล์ตรง ไม่ผ่านชุดปรุงเสียง (มือถือ/iPad หยุดชุดปรุงเสียงเมื่อล็อกจอ)"><i class="led"></i>${I('lock')}<span>ฟังตอนปิดจอ</span></button>
        <div class="hf-inputs">${[['lib', 'DRIVE'], ['radio', 'RADIO'], ['yt', 'YOUTUBE']].map(([k, t]) => `<button data-src="${k}"><i class="led"></i>${t}</button>`).join('')}</div>
      </div>
      <div class="hf-face">
        <canvas class="hf-vu" data-ch="0" width="340" height="200"></canvas>
        <div class="hf-display">
          <div class="hf-yt" hidden></div>
          <div class="hf-now"><div class="hf-cover"></div><div class="hf-meta"><div class="hf-src"></div><div class="hf-title"></div><div class="hf-artist"></div></div><button class="hf-fav" data-a="favnow" title="เพลงโปรด">${I('heart')}</button></div>
          <canvas class="hf-spec" width="600" height="70"></canvas>
          <div class="hf-time"><span class="t0">--:--</span><div class="hf-seek"><i></i></div><span class="t1">--:--</span></div>
          <div class="hf-chips"></div>
        </div>
        <canvas class="hf-vu" data-ch="1" width="340" height="200"></canvas>
      </div>
      <div class="hf-controls">
        <div class="hf-transport">
          <button data-a="shuffle" title="สุ่ม">${I('shuffle')}</button>
          <button data-a="prev" title="ก่อนหน้า">${I('skip-back')}</button>
          <button data-a="play" class="hf-play" title="เล่น/หยุด">${I('play')}</button>
          <button data-a="next" title="ถัดไป">${I('skip-forward')}</button>
          <button data-a="repeat" title="วนซ้ำ">${I('repeat')}</button>
        </div>
        <div class="hf-knob" title="ความดัง (ลากขึ้นลง / ล้อเมาส์)"><div class="hf-kring"></div><div class="hf-kcap"><i></i></div><small>VOLUME</small><b class="hf-kval"></b></div>
      </div>
      <div class="hf-dsp">
        <div class="hf-row"><span class="hf-lab">SOUND FIELD</span><div class="hf-fields">${FIELDS.map(([k, th, en]) => `<button data-field="${k}" title="${th}"><i class="led"></i><b>${en}</b><small>${th}</small></button>`).join('')}</div></div>
        <div class="hf-row"><span class="hf-lab">SOUND</span><div class="hf-toggles">
          <button data-t="pure"><i class="led"></i><b>PURE DIRECT</b><small>เสียงตรงไม่ปรุง</small></button>
          <button data-t="enhancer"><i class="led"></i><b>ENHANCER</b><small>ฟื้นเสียง MP3</small></button>
          <button data-t="loudness"><i class="led"></i><b>LOUDNESS</b><small>เบา ๆ เบสยังครบ</small></button>
          <button data-t="bassExt"><i class="led"></i><b>BASS EXT</b><small>เบสลึก</small></button>
          <button data-t="vocalCut"><i class="led"></i><b>VOCAL CUT</b><small>ตัดเสียงร้อง</small></button>
          <button data-a="autolvl"><i class="led"></i><b>AUTO LEVEL</b><small>ทุกเพลงดังเท่ากัน</small></button>
          <button data-a="eq"><i class="led"></i><b>EQ</b><small>อีควอไลเซอร์ 10 แบนด์</small></button>
        </div></div>
        <div class="hf-eq" hidden>
          <div class="hf-presets">${Object.entries(EQ_PRESETS).map(([k, [t]]) => `<button data-preset="${k}">${t}</button>`).join('')}</div>
          <div class="hf-sliders">${EQ_LABELS.map((l, i) => `<label><b class="v"></b><input type="range" min="-12" max="12" step="0.5" data-band="${i}"><span>${l}</span></label>`).join('')}</div>
          <div class="hf-more">
            <label>ความกว้างเสียงสเตอริโอ <input type="range" min="0" max="2" step="0.05" data-x="width"> <b class="wv"></b></label>
            <label>เพลงต่อกันแบบเฟด <input type="range" min="0" max="10" step="1" data-x="crossfade"> <b class="xv"></b></label>
            <label><input type="checkbox" data-x="karaoke"> ใช้เสียงไฮไฟนี้กับคาราโอเกะด้วย</label>
            <label>สีเครื่อง <select data-x="theme"><option value="champagne">แชมเปญโกลด์</option><option value="black">ดำ</option><option value="silver">เงิน</option></select></label>
            <label>หน้ากาก <select data-x="skin">${SKINS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
          </div>
        </div>
      </div>
    </div>
    <div class="hf-panel">
      <div class="hf-tabs">
        <button data-htab="lib">${I('library')} คลังเพลง</button><button data-htab="queue">${I('list-music')} คิว <b class="qn"></b></button>
        <button data-htab="pl">${I('list-ordered')} เพลย์ลิสต์</button><button data-htab="radio">${I('radio')} วิทยุ</button><button data-htab="yt">${I('youtube')} YouTube</button>
        <span class="hf-adnote"></span>
      </div>
      <div class="hf-search"><input type="search" placeholder="ค้นหา…" spellcheck="false"><button data-a="addall" class="hf-addall">${I('list-plus')} เพิ่มทั้งหมดเข้าคิว</button></div>
      <div class="hf-list"></div>
    </div>`;
    document.body.appendChild(root);
    this.$ = (s) => root.querySelector(s);
    root.addEventListener('click', (e) => this.onClick(e));
    this.$('.hf-search input').addEventListener('input', () => { clearTimeout(this.qT); this.qT = setTimeout(() => this.renderList(), this.tab === 'radio' ? 500 : 120); });
    root.querySelectorAll('.hf-sliders input').forEach((r) => r.addEventListener('input', () => { const eq = [...this.st.eq]; eq[+r.dataset.band] = +r.value; this.setDsp({ eq, preset: '' }); }));
    this.$('[data-x="width"]').addEventListener('input', (e) => this.setDsp({ width: +e.target.value }));
    this.$('[data-x="crossfade"]').addEventListener('input', (e) => { this.opt.crossfade = +e.target.value; this.saveOpt(); this.renderDsp(); });
    this.$('[data-x="karaoke"]').addEventListener('change', (e) => { this.d.setKaraokeDsp(e.target.checked); this.renderDsp(); });
    this.$('[data-x="theme"]').addEventListener('change', (e) => { this.opt.theme = e.target.value; this.saveOpt(); this.applyTheme(); });
    this.$('.hf-seek').addEventListener('pointerdown', (e) => { if (!this.active || !this.cur || this.cur.src !== 'drive') return; const r = e.currentTarget.getBoundingClientRect(); const a = this.active.a; if (isFinite(a.duration)) a.currentTime = ((e.clientX - r.left) / r.width) * a.duration; });
    this.$('[data-x="skin"]').addEventListener('change', (e) => this.setSkin(e.target.value));
    this.knob();
    this.retro = new RetroFace(this); this.retro.build(root);
    // drop MP3 / FLAC files (or a folder's files) anywhere on the player to add them to the library
    root.addEventListener('dragover', (e) => { if ([...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); root.classList.add('drop'); } });
    root.addEventListener('dragleave', (e) => { if (e.target === root || !root.contains(e.relatedTarget)) root.classList.remove('drop'); });
    root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('drop'); const f = [...(e.dataTransfer.files || [])]; if (f.length && this.d.addMusic) this.d.addMusic(f); });
    this.applyTheme(); this.applySkin();
    document.addEventListener('keydown', (e) => {
      if (!this.isOpen() || /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); this.toggle(); } else if (e.key === 'ArrowRight') this.next(false); else if (e.key === 'ArrowLeft') this.prev();
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.setDsp({ vol: Math.min(1, this.st.vol + 0.03) }); } else if (e.key === 'ArrowDown') { e.preventDefault(); this.setDsp({ vol: Math.max(0, this.st.vol - 0.03) }); } else if (e.key === 'Escape') this.close();
    });
  }
  applyTheme() { this.root.dataset.theme = this.opt.theme; }
  /** amp faceplate or one of the retro player skins; the YouTube player must stay visible, so it moves with the faceplate */
  applySkin() {
    const sk = SKINS.some(([k]) => k === this.opt.skin) ? this.opt.skin : 'amp';
    this.root.dataset.skin = sk;
    const box = this.root.querySelector('.hf-yt'), home = sk === 'amp' ? this.root.querySelector('.hf-display') : this.root.querySelector('.rt-main .rt-body');
    if (box.parentElement !== home) {
      const wasYt = this.yt && this.cur && this.cur.src === 'yt';
      if (this.yt) { try { this.yt.destroy(); } catch { } this.yt = null; box.innerHTML = ''; }
      home.insertBefore(box, home.firstChild);
      if (wasYt) this.playIdx(this.idx);
    }
  }
  setSkin(k) { this.opt.skin = k; this.saveOpt(); this.applySkin(); this.renderAll(); }
  knob() {
    const k = this.$('.hf-knob'); let start = null;
    k.addEventListener('pointerdown', (e) => { e.preventDefault(); k.setPointerCapture(e.pointerId); start = { y: e.clientY, v: this.st.vol }; });
    k.addEventListener('pointermove', (e) => { if (!start) return; this.setDsp({ vol: Math.max(0, Math.min(1, start.v + (start.y - e.clientY) / 220)) }); });
    const end = () => (start = null); k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
    k.addEventListener('wheel', (e) => { e.preventDefault(); this.setDsp({ vol: Math.max(0, Math.min(1, this.st.vol - Math.sign(e.deltaY) * 0.03)) }); }, { passive: false });
  }
  onClick(e) {
    const b = e.target.closest('button,[data-play],[data-q]'); if (!b) return;
    if (b.dataset.ml != null) return this.lib.click(b);
    const a = b.dataset.a;
    if (a === 'favnow') { if (this.cur && this.cur.src !== 'radio') { const on = this.ml.toggleFav(this.trackOf(this.cur)); this.d.toast(on ? '♥ เก็บเป็นเพลงโปรดแล้ว' : 'เอาออกจากเพลงโปรดแล้ว', { ms: 1200 }); this.renderDisplay(); } return; }
    if (a === 'bg') return this.setBg(!this.opt.bg);
    if (a === 'autolvl') { this.opt.autoLevel = this.opt.autoLevel === false; this.saveOpt(); this.renderDsp(); this.applyLevel(); if (this.opt.autoLevel && this.cur && this.cur.src === 'drive' && !this.ml.levelOf(this.cur) && this.cur.url == null) this.d.toast('จะวัดระดับเสียงแต่ละเพลงตอนเล่น แล้วปรับให้ดังเท่ากัน', { ms: 2200 }); return; }
    if (a === 'close') return this.close();
    if (a === 'play') return this.toggle();
    if (a === 'next') return this.next(false);
    if (a === 'prev') return this.prev();
    if (a === 'shuffle') { this.opt.shuffle = !this.opt.shuffle; this.saveOpt(); return this.renderDsp(); }
    if (a === 'repeat') { this.opt.repeat = { off: 'all', all: 'one', one: 'off' }[this.opt.repeat]; this.saveOpt(); return this.renderDsp(); }
    if (a === 'eq') { const p = this.$('.hf-eq'); p.hidden = !p.hidden; return this.renderDsp(); }
    if (a === 'addall') { const items = (this.lastItems || []).filter((x) => x.src !== 'radio'); if (items.length) this.add(items.slice(0, 300)); return; }
    if (b.dataset.src) { this.tab = b.dataset.src; return this.renderAll(); }
    if (b.dataset.htab) { this.tab = b.dataset.htab; this.$('.hf-search input').value = ''; return this.renderAll(); }
    if (b.dataset.field) return this.setDsp({ field: b.dataset.field, pure: false });
    if (b.dataset.t) { const k = b.dataset.t; return this.setDsp({ [k]: !this.st[k] }); }
    if (b.dataset.preset) return this.setDsp({ preset: b.dataset.preset, eq: [...EQ_PRESETS[b.dataset.preset][1]], pure: false });
    const row = e.target.closest('.hf-item'); if (!row) return;
    const it = this.rowItems[+row.dataset.i]; if (!it) return;
    if (b.dataset.act === 'add') return this.add(it);
    if (b.dataset.act === 'next') return this.add(it, { next: true });
    if (b.dataset.act === 'fav' && it.src !== 'radio') { const on = this.ml.toggleFav(this.trackOf(it)); b.classList.toggle('on', on); this.d.toast(on ? '♥ เก็บเป็นเพลงโปรดแล้ว' : 'เอาออกจากเพลงโปรดแล้ว', { ms: 1200 }); return; }
    if (b.dataset.act === 'fav') { this.toggleFav(it); return this.renderList(); }
    if (b.dataset.act === 'save') { b.disabled = true; this.ml.addYt(['https://youtu.be/' + it.v]).then((r) => this.d.toast(r.added ? 'บันทึกเข้าคลังเพลงแล้ว' : 'มีในคลังเพลงแล้ว', { ms: 1500 })).catch((e) => this.d.toast(e.message, { err: true })).finally(() => (b.disabled = false)); return; }
    if (b.dataset.act === 'unsave') { this.ml.removeYt([it.v]).then(() => this.renderList()).catch((e) => this.d.toast(e.message, { err: true })); return; }
    if (b.dataset.act === 'del') { const i = +row.dataset.qi; this.queue.splice(i, 1); if (i < this.idx) this.idx--; this.saveQueue(); return this.renderList(); }
    if (this.tab === 'queue') return this.playIdx(+row.dataset.qi);
    if (this.tab === 'pl' && it.pl) { this.add(it.items, { playNow: true }); return; }
    this.add(it, { playNow: true });
  }
  toggleFav(it) {
    const i = this.favRadio.findIndex((x) => x.url === it.url);
    if (i >= 0) this.favRadio.splice(i, 1); else this.favRadio.unshift({ ...it });
    this.LS.set('hifiRadioFav', this.favRadio.slice(0, 60));
  }
  renderAll() { this.renderDsp(); this.renderDisplay(); this.renderList(); }
  renderDsp() {
    if (!this.built) return;
    const s = this.st;
    this.root.querySelectorAll('[data-field]').forEach((b) => b.classList.toggle('on', !s.pure && b.dataset.field === s.field));
    this.root.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', !!s[b.dataset.t]));
    this.$('[data-a="eq"]').classList.toggle('on', !this.$('.hf-eq').hidden || s.eq.some((g) => g));
    this.root.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('on', b.dataset.preset === s.preset));
    this.root.querySelectorAll('.hf-sliders input').forEach((r) => { const g = s.eq[+r.dataset.band]; r.value = g; r.parentElement.querySelector('.v').textContent = (g > 0 ? '+' : '') + g; });
    this.$('[data-x="width"]').value = s.width; this.$('.wv').textContent = Math.round(s.width * 100) + '%';
    this.$('[data-x="crossfade"]').value = this.opt.crossfade; this.$('.xv').textContent = this.opt.crossfade ? this.opt.crossfade + ' วิ' : 'ต่อกันทันที';
    this.$('[data-x="karaoke"]').checked = !!this.d.getKaraokeDsp(); this.$('[data-x="theme"]').value = this.opt.theme; this.$('[data-x="skin"]').value = this.opt.skin;
    this.$('[data-a="shuffle"]').classList.toggle('on', this.opt.shuffle);
    const rp = this.$('[data-a="repeat"]'); rp.classList.toggle('on', this.opt.repeat !== 'off'); rp.innerHTML = this.d.icon(this.opt.repeat === 'one' ? 'repeat-1' : 'repeat');
    this.root.querySelectorAll('.hf-inputs button').forEach((b) => b.classList.toggle('on', this.cur ? (this.cur.src === 'drive' ? 'lib' : this.cur.src) === b.dataset.src : false));
    this.root.querySelectorAll('[data-a="bg"]').forEach((b) => b.classList.toggle('on', this.bgMode()));
    this.root.querySelectorAll('[data-a="autolvl"]').forEach((b) => b.classList.toggle('on', this.opt.autoLevel !== false));
    this.root.querySelectorAll('.hf-tabs [data-htab]').forEach((b) => b.classList.toggle('on', b.dataset.htab === this.tab));
    // knob
    const n = s.vol; this.$('.hf-kcap').style.transform = `rotate(${-135 + 270 * n}deg)`; this.$('.hf-kval').textContent = Math.round(n * 100);
    this.$('.hf-kring').style.setProperty('--p', n);
    this.renderChips();
    if (this.retro) this.retro.render();
  }
  renderChips() {
    const s = this.st, c = [];
    if (s.pure) c.push('PURE DIRECT'); else {
      const f = FIELDS.find((x) => x[0] === s.field); if (f && s.field !== 'off') c.push(f[2]);
      if (s.preset && s.preset !== 'flat') c.push('EQ ' + EQ_PRESETS[s.preset][0]); else if (!s.preset && s.eq.some((g) => g)) c.push('EQ ปรับเอง');
      const lv = this.opt.autoLevel !== false && this.cur && this.cur.src === 'drive' && this.ml.levelOf(this.cur);
      if (lv) { const db = levelDb(lv); c.push(`AUTO LEVEL ${db >= 0 ? '+' : '−'}${Math.abs(db).toFixed(1)} dB`); }
      if (s.enhancer) c.push('ENHANCER'); if (s.loudness) c.push('LOUDNESS'); if (s.bassExt) c.push('BASS EXT'); if (s.vocalCut) c.push('VOCAL CUT');
    }
    const noDsp = this.cur && (this.cur.src === 'yt' || (this.cur.src === 'radio' && !this.radioCors)), bgOn = this.cur && this.cur.src === 'drive' && this.bgMode();
    this.$('.hf-chips').innerHTML = (bgOn ? '<i class="warn">โหมดฟังตอนปิดจอ · ไม่ใช้ DSP</i>' : noDsp ? '<i class="warn">DSP ใช้กับแหล่งนี้ไม่ได้</i>' : '') + c.map((t) => `<i>${esc(t)}</i>`).join('');
  }
  renderDisplay() {
    if (!this.built) return;
    const it = this.cur;
    this.$('.hf-title').textContent = it ? it.title : 'ยังไม่ได้เลือกเพลง';
    this.$('.hf-artist').textContent = it ? (it.artist || '') : 'เลือกจากคลังเพลง วิทยุ หรือ YouTube ด้านล่าง';
    this.$('.hf-src').textContent = this.loading ? 'LOADING…' : it ? ({ drive: (it.ext || 'audio').toUpperCase() + ' · DRIVE', radio: 'RADIO · LIVE', yt: 'YOUTUBE' }[it.src] || '') + (this.playing ? '  ▶' : '  ❚❚') : 'STANDBY';
    const cv = this.$('.hf-cover'); cv.style.backgroundImage = it && it.cover ? `url("${it.cover}")` : ''; cv.classList.toggle('none', !(it && it.cover));
    this.$('.hf-play').innerHTML = this.d.icon(this.playing ? 'pause' : 'play');
    const fv = this.$('.hf-fav'); fv.hidden = !it || it.src === 'radio'; fv.classList.toggle('on', !!it && this.ml.isFav(this.trackOf(it)));
    this.$('.qn').textContent = this.queue.length || '';
    const note = this.tab === 'yt' ? 'YouTube อาจมีโฆษณา และใส่ DSP ไม่ได้' : this.tab === 'radio' ? 'วิทยุมีโฆษณาของสถานี · บางสถานีใส่ DSP ได้' : 'ไม่มีโฆษณา · ใช้ DSP ได้เต็มที่';
    this.$('.hf-adnote').textContent = note;
    this.renderDsp();
  }
  async renderList() {
    if (!this.built) return;
    const q = this.$('.hf-search input').value.trim().toLowerCase(), box = this.$('.hf-list');
    this.$('.hf-search input').placeholder = { lib: 'ค้นหาเพลง ศิลปิน อัลบั้ม…', queue: 'ค้นหาในคิว…', pl: 'ค้นหาเพลย์ลิสต์…', radio: 'ค้นชื่อสถานี (เว้นว่าง = สถานีไทยยอดนิยม)…', yt: 'ค้นจากสารบัญ YouTube หรือวางลิงก์…' }[this.tab];
    this.$('.hf-addall').hidden = !(this.tab === 'lib' || this.tab === 'yt');
    let items = [];
    if (this.tab === 'lib') return this.lib.render(box, q);
    if (this.tab === 'queue') {
      items = this.queue.map((x, i) => ({ ...x, qi: i })).filter((x) => !q || (x.title + ' ' + x.artist).toLowerCase().includes(q));
      if (!this.queue.length) { box.innerHTML = '<p class="hf-empty">คิวว่าง · แตะเพลงจากคลัง วิทยุ หรือ YouTube เพื่อเล่น</p>'; this.rowItems = []; return; }
    } else if (this.tab === 'pl') {
      items = this.d.getPlaylists().map((p) => ({ pl: true, title: p.name, artist: '', items: p.songs.filter((s) => s.kind === 'audio' || s.kind === 'yt').map((s) => (s.kind === 'yt' ? { src: 'yt', v: s.ytId, title: s.title, artist: s.artist, cover: s.thumb } : this.fromSong(s))) }))
        .filter((p) => p.items.length && (!q || p.title.toLowerCase().includes(q))).map((p) => ({ ...p, artist: p.items.length + ' เพลง' }));
      if (!items.length) { box.innerHTML = '<p class="hf-empty">ยังไม่มีเพลย์ลิสต์ที่มีเพลง MP3 / FLAC หรือคลิป YouTube</p>'; this.rowItems = []; return; }
    } else if (this.tab === 'radio') {
      box.innerHTML = '<p class="hf-empty">กำลังค้นสถานี…</p>';
      const fav = this.favRadio;
      try { items = await this.searchRadio(q, q ? '' : 'TH'); } catch (e) { items = []; box.innerHTML = `<p class="hf-empty">ค้นสถานีไม่ได้ (${esc(e.message)}) · ตรวจอินเทอร์เน็ต</p>`; }
      if (!q && fav.length) items = fav.map((f) => ({ ...f, fav: true })).concat(items.filter((x) => !fav.some((f) => f.url === x.url)));
      else items.forEach((x) => (x.fav = fav.some((f) => f.url === x.url)));
      if (!items.length) { if (!box.querySelector('.hf-empty')) box.innerHTML = '<p class="hf-empty">ไม่พบสถานี</p>'; this.rowItems = []; return; }
    } else if (this.tab === 'yt') {
      const m = q.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/);
      items = m ? [{ src: 'yt', v: m[1], title: 'YouTube ' + m[1], artist: 'ลิงก์ที่วาง', cover: `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg` }] : (q ? this.d.ytSearch(q) : []).slice(0, 200);
      if (!items.length) { box.innerHTML = `<p class="hf-empty">${q ? 'ไม่พบในสารบัญ YouTube' : 'พิมพ์ชื่อเพลงเพื่อค้นจากสารบัญ YouTube หรือวางลิงก์คลิป'} · คลิป YouTube จะเล่นในจอเล็กบนหน้าปัด (ตามเงื่อนไขของ YouTube)</p>`; this.rowItems = []; return; }
    }
    this.rowItems = items; this.lastItems = items;
    const curKey = this.cur ? this.key(this.cur) : '';
    box.innerHTML = items.map((it, i) => `<div class="hf-item${this.key(it) === curKey && (this.tab !== 'queue' || it.qi === this.idx) ? ' cur' : ''}" data-i="${i}"${it.qi != null ? ` data-qi="${it.qi}"` : ''} data-play>
      <div class="hf-ic"${it.cover ? ` style="background-image:url('${esc(it.cover)}')"` : ''}>${it.cover ? '' : this.d.icon(it.pl ? 'list-music' : it.src === 'radio' ? 'radio' : it.src === 'yt' ? 'youtube' : 'music')}</div>
      <div class="hf-it"><b>${esc(it.title)}</b><small>${esc(it.artist || '')}${it.ext ? ' · ' + esc(it.ext.toUpperCase()) : ''}</small></div>
      <div class="hf-acts">${this.tab === 'queue' ? `<button data-act="del" title="เอาออกจากคิว">${this.d.icon('x')}</button>` : it.pl ? '' : `${it.src === 'radio' ? `<button data-act="fav" class="${it.fav ? 'on' : ''}" title="สถานีโปรด">${this.d.icon('heart')}</button>` : `${it.src === 'yt' && this.tab === 'yt' ? `<button data-act="save" title="บันทึกเข้าคลังเพลง">${this.d.icon('library')}</button>` : ''}<button data-act="next" title="เล่นต่อจากเพลงนี้">${this.d.icon('list-ordered')}</button>`}<button data-act="add" title="เพิ่มเข้าคิว">${this.d.icon('list-plus')}</button>`}</div>
    </div>`).join('');
  }
  key(it) { return it.src + ':' + (it.id || it.v || it.url); }
  fromSong(s) { return { src: 'drive', id: s.id, title: s.title, artist: s.artist, ext: s.ext, modified: s.modified, lib: s.srcName || '' }; }

  /* ---------- meters ---------- */
  loop() {
    if (this.raf) return;
    const vuL = this.root.querySelector('.hf-vu[data-ch="0"]'), vuR = this.root.querySelector('.hf-vu[data-ch="1"]'), spec = this.$('.hf-spec');
    const buf = new Float32Array(1024), fbuf = new Uint8Array(1024), tbuf = new Float32Array(2048);
    let last = performance.now();
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const fake = this.cur && this.playing && (this.cur.src === 'yt' || (this.cur.src === 'radio' && !this.radioCors) || (this.active && this.active.plain && this.cur.src === 'drive'));
      for (const [ch, an] of [[0, this.anL], [1, this.anR]]) {
        let db = -40;
        if (an && !fake) { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; db = 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-6) + 18; }
        else if (fake) db = -8 + 5 * Math.sin(now / 180 + ch) * Math.sin(now / 470 + ch * 2); // the source cannot be measured: gentle motion only
        const target = Math.max(-25, Math.min(4, db)), k = target > this.vu[ch] ? 1 - Math.exp(-dt / 0.06) : 1 - Math.exp(-dt / 0.32); // VU ballistics
        this.vu[ch] += (target - this.vu[ch]) * k;
        this.peak[ch] = target >= 0 ? 1 : Math.max(0, this.peak[ch] - dt * 1.5);
      }
      drawVU(vuL, this.vu[0], 'L', this.peak[0], this.opt.theme); drawVU(vuR, this.vu[1], 'R', this.peak[1], this.opt.theme);
      // spectrum
      const g = spec.getContext('2d'), W = spec.width, H = spec.height; g.clearRect(0, 0, W, H);
      const n = 40, bw = W / n;
      if (this.anS && !fake) this.anS.getByteFrequencyData(fbuf);
      for (let i = 0; i < n; i++) {
        let v;
        if (fake) v = 0.3 + 0.3 * Math.abs(Math.sin(now / 300 + i * 0.5));
        else { const lo = Math.floor(Math.pow(i / n, 2.2) * 700) + 1, hi = Math.floor(Math.pow((i + 1) / n, 2.2) * 700) + 2; let m = 0; for (let k = lo; k < hi; k++) m = Math.max(m, fbuf[k]); v = m / 255; }
        const h = Math.max(2, v * H);
        for (let y = H - 3; y > H - h; y -= 5) { g.fillStyle = y < H * 0.25 ? '#ff6a3a' : '#3fe0ff'; g.fillRect(i * bw + 1, y, bw - 2, 3); }
      }
      // time
      let t0 = 0, t1 = NaN;
      if (this.cur && this.cur.src === 'drive' && this.active) { t0 = this.active.a.currentTime; t1 = this.active.a.duration; }
      else if (this.cur && this.cur.src === 'yt' && this.yt && this.yt.getCurrentTime) { try { t0 = this.yt.getCurrentTime(); t1 = this.yt.getDuration(); } catch { } }
      else if (this.cur && this.cur.src === 'radio') { t0 = (this.radioCors ? this.radio.a : this.radioPlain).currentTime; }
      this.$('.t0').textContent = this.cur ? fmt(t0) : '--:--'; this.$('.t1').textContent = this.cur && this.cur.src === 'radio' ? 'LIVE' : fmt(t1);
      if (this.opt.skin !== 'amp') { if (this.anS && !fake) this.anS.getFloatTimeDomainData(tbuf); this.retro.frame(now, t0, t1, fbuf, tbuf, fake, dt); }
      this.$('.hf-seek i').style.width = isFinite(t1) && t1 > 0 ? (t0 / t1) * 100 + '%' : this.cur && this.cur.src === 'radio' ? '100%' : '0';
    };
    this.raf = requestAnimationFrame(tick);
  }
}

/* analog VU meter: warm backlit dial, -20…+3 VU, red zone, needle */
function drawVU(c, db, label, peak, theme) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  const bg = g.createLinearGradient(0, 0, 0, H);
  if (theme === 'black') { bg.addColorStop(0, '#1d2a3a'); bg.addColorStop(1, '#0c141e'); } else { bg.addColorStop(0, '#fff3cf'); bg.addColorStop(1, '#f0c977'); }
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const ink = theme === 'black' ? '#9fe8ff' : '#2a1a08';
  const cx = W / 2, cy = H * 1.05, R = H * 0.86, a0 = -0.82, a1 = 0.82;
  const ang = (d) => a0 + ((Math.max(-20, Math.min(3, d)) + 20) / 23) * (a1 - a0);
  g.lineWidth = 2; g.strokeStyle = ink; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2 + a0, -Math.PI / 2 + ang(0)); g.stroke();
  g.strokeStyle = '#d42020'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2 + ang(0), -Math.PI / 2 + a1); g.stroke();
  g.font = `600 ${Math.round(H * 0.075)}px system-ui`; g.textAlign = 'center';
  for (const d of [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]) {
    const lab = [-20, -10, -7, -5, -3, 0, 3].includes(d);
    const a = -Math.PI / 2 + ang(d), x1 = cx + Math.cos(a) * R, y1 = cy + Math.sin(a) * R, x2 = cx + Math.cos(a) * (R - 12), y2 = cy + Math.sin(a) * (R - 12);
    g.strokeStyle = d > 0 ? '#d42020' : ink; g.lineWidth = 2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    if (lab) { g.fillStyle = d > 0 ? '#d42020' : ink; g.fillText(d > 0 ? '+' + d : String(Math.abs(d)), cx + Math.cos(a) * (R - 30), cy + Math.sin(a) * (R - 30) + 4); }
  }
  g.font = `700 ${Math.round(H * 0.12)}px system-ui`; g.fillStyle = ink; g.fillText('VU', cx, H * 0.62);
  g.font = `700 ${Math.round(H * 0.08)}px system-ui`; g.fillText(label, W * 0.1, H * 0.9);
  // peak lamp
  g.fillStyle = peak > 0.05 ? `rgba(255,40,40,${0.4 + 0.6 * peak})` : 'rgba(120,40,40,.35)'; g.beginPath(); g.arc(W * 0.9, H * 0.86, H * 0.035, 0, Math.PI * 2); g.fill();
  // needle
  const a = -Math.PI / 2 + ang(db);
  g.strokeStyle = theme === 'black' ? '#ff9a3a' : '#111'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R + 6), cy + Math.sin(a) * (R + 6)); g.stroke();
  g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy - 2, H * 0.12, 0, Math.PI * 2); g.fill();
  // glass shine
  const gl = g.createLinearGradient(0, 0, 0, H * 0.5); gl.addColorStop(0, 'rgba(255,255,255,.28)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H * 0.5);
}
