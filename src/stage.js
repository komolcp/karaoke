// Renders the karaoke stage (background, video, title card, 2-line lyrics with sweep highlight) to a 1920x1080 canvas.
export const W = 1920, H = 1080;

export const THEMES = {
  blue: { hi: ['#7ef0ff', '#1f8bff'], hiStroke: '#02163d', base: '#ffffff', baseStroke: '#000000', accent: '#38d1ff' },
  pink: { hi: ['#ffb3e6', '#ff2d8a'], hiStroke: '#3d0222', base: '#ffffff', baseStroke: '#000000', accent: '#ff5fb0' },
  gold: { hi: ['#fff3a6', '#ffae00'], hiStroke: '#3a2100', base: '#ffffff', baseStroke: '#000000', accent: '#ffc13a' },
  green: { hi: ['#c8ffb0', '#19c95a'], hiStroke: '#002a10', base: '#ffffff', baseStroke: '#000000', accent: '#3be27a' },
};
const FONT = '"Kanit", "Tahoma", sans-serif';

export class Stage {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.song = null; this.media = null; this.theme = THEMES.blue;
    this.bg = null; // {type, el}
    this.osd = null; this.osdUntil = 0;
    this.next = null; this.banner = null;
    this.layoutCache = new WeakMap();
    this.t0 = performance.now();
  }
  setTheme(name) { this.theme = THEMES[name] || THEMES.blue; this.layoutCache = new WeakMap(); }
  setSong(song, mediaEl) { this.song = song; this.media = mediaEl; this.layoutCache = new WeakMap(); }
  showOsd(text, ms = 1800) { this.osd = text; this.osdUntil = performance.now() + ms; }

  draw(time, state = {}) {
    const c = this.ctx; const now = performance.now();
    c.save();
    c.clearRect(0, 0, W, H);
    const song = this.song;
    const isVideo = song && song.kind === 'video' && this.media && this.media.readyState >= 2 && this.media.videoWidth;
    if (isVideo) this.drawCover(this.media, this.media.videoWidth, this.media.videoHeight, '#000');
    else this.drawBackground(now);

    if (!song) this.drawIdle(state);
    else if (song.kind === 'midi' || (song.lyrics && song.lyrics.length)) this.drawKaraoke(time, song, state);
    else if (song.kind === 'audio') this.drawAudioCard(time, song);

    if (state.loading) this.drawCenterNote(state.loading);
    if (this.osd && now < this.osdUntil) this.drawOsd(this.osd);
    if (state.recording) this.drawRec(now);
    c.restore();
  }

  drawCover(el, w, h, fill) {
    const c = this.ctx;
    c.fillStyle = fill; c.fillRect(0, 0, W, H);
    const s = Math.max(W / w, H / h);
    const dw = w * s, dh = h * s;
    // videos: contain instead of cover to avoid cutting burned-in lyrics
    if (el.tagName === 'VIDEO' && el === this.media) {
      const s2 = Math.min(W / w, H / h);
      c.drawImage(el, (W - w * s2) / 2, (H - h * s2) / 2, w * s2, h * s2);
    } else c.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  drawBackground(now) {
    const c = this.ctx;
    const bg = this.bg;
    if (bg && bg.el) {
      const el = bg.el;
      const w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight;
      if (w && h) { this.drawCover(el, w, h, '#000'); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 0, W, H); return; }
    }
    // built-in animated background
    const t = (now - this.t0) / 1000;
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#060b26'); g.addColorStop(0.55, '#141a4a'); g.addColorStop(1, '#2a0d3d');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const blobs = [
      [0.25, 0.3, 520, '#1d4bff', 0.13], [0.75, 0.35, 600, '#b0249b', 0.11], [0.5, 0.8, 700, '#0ab3c9', 0.08],
    ];
    blobs.forEach(([x, y, r, col, sp], i) => {
      const cx = W * (x + 0.08 * Math.sin(t * sp + i * 2)), cy = H * (y + 0.07 * Math.cos(t * sp * 1.3 + i));
      const rg = c.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, col + '66'); rg.addColorStop(1, col + '00');
      c.fillStyle = rg; c.fillRect(0, 0, W, H);
    });
    c.globalCompositeOperation = 'source-over';
    // floating sparkles
    c.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 40; i++) {
      const x = ((i * 397) % W + t * (10 + (i % 5) * 6)) % W;
      const y = H - (((i * 211) % H + t * (18 + (i % 7) * 5)) % H);
      const r = 1 + (i % 3);
      c.globalAlpha = 0.25 + 0.25 * Math.sin(t * 2 + i);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
  }

  text(str, x, y, size, opts = {}) {
    const c = this.ctx;
    c.font = `${opts.weight || 600} ${size}px ${FONT}`;
    c.textAlign = opts.align || 'center'; c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    if (opts.stroke !== false) { c.lineWidth = opts.lw || size * 0.12; c.strokeStyle = opts.strokeColor || 'rgba(0,0,0,0.85)'; c.strokeText(str, x, y); }
    c.fillStyle = opts.color || '#fff'; c.fillText(str, x, y);
  }

  drawIdle(state) {
    this.text('คาราโอเกะ', W / 2, H / 2 - 40, 150, { weight: 700, color: this.theme.accent });
    this.text(state.idleHint || 'เลือกเพลงแล้วกด Enter เพื่อเข้าคิว', W / 2, H / 2 + 70, 52, { weight: 500 });
  }

  drawCenterNote(msg) {
    const c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, H / 2 - 90, W, 180);
    this.text(msg, W / 2, H / 2 + 22, 64, { weight: 500 });
  }

  drawOsd(msg) {
    const c = this.ctx;
    c.font = `600 56px ${FONT}`;
    const w = c.measureText(msg).width + 80;
    c.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(c, W - w - 50, 50, w, 100, 24); c.fill();
    this.text(msg, W - w / 2 - 50, 122, 56, { stroke: false, color: this.theme.accent });
  }

  drawRec(now) {
    const c = this.ctx;
    c.globalAlpha = 0.6 + 0.4 * Math.sin(now / 250);
    c.fillStyle = '#ff2e3b'; c.beginPath(); c.arc(80, 90, 22, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    this.text('REC', 120, 108, 48, { align: 'left', weight: 700, color: '#ff4d57' });
  }

  drawAudioCard(time, song) {
    this.text(song.title || '', W / 2, H / 2 - 30, 110, { weight: 700 });
    if (song.artist) this.text(song.artist, W / 2, H / 2 + 70, 60, { weight: 500, color: this.theme.accent });
    this.drawNextUp(time, song);
  }

  drawNextUp(time, song) {
    const dur = song.duration || 0;
    if (!this.next || !dur || dur - time > 20) return;
    this.text('เพลงถัดไป: ' + this.next, W / 2, 110, 46, { weight: 500, color: '#ffe27a' });
  }

  drawKaraoke(time, song, state) {
    const lines = song.lyrics || [];
    const first = lines.length ? lines[0].start : 0;
    // title card
    if (time < Math.max(first - 0.8, 4) && song.kind === 'midi') {
      const a = Math.min(1, Math.max(0, (Math.max(first - 0.8, 4) - time) / 0.8));
      this.ctx.globalAlpha = a;
      this.text(song.title || '', W / 2, 330, 120, { weight: 700 });
      if (song.artist) this.text(song.artist, W / 2, 440, 70, { weight: 500, color: this.theme.accent });
      const meta = [song.code && 'รหัส ' + song.code, song.key && 'คีย์ ' + song.key].filter(Boolean).join('   •   ');
      if (meta) this.text(meta, W / 2, 530, 44, { weight: 400, color: '#d7dcff' });
      this.ctx.globalAlpha = 1;
    }
    this.drawNextUp(time, song);
    if (!lines.length) return;

    const slotY = [H - 250, H - 90];
    for (let s = 0; s < 2; s++) {
      let li = -1;
      for (let i = s; i < lines.length; i += 2) if (lines[i].end + 0.35 > time) { li = i; break; }
      if (li < 0) continue;
      const line = lines[li];
      if (line.start - time > 9) continue;
      // previous line in other slot must not be too far behind (avoid showing a line long before)
      this.drawLyricLine(line, time, slotY[s], s === 0 ? 'left' : 'right');
      // countdown for lines after a long gap
      const prev = lines[li - 1];
      const gapStart = prev ? prev.end : 0;
      if (line.start - gapStart > 4 && time > line.start - 3.2 && time < line.start) {
        this.drawCountdown(line.start - time, slotY[s], line, s === 0 ? 'left' : 'right');
      }
    }
  }

  layout(line, align) {
    let L = this.layoutCache.get(line);
    if (L) return L;
    const c = this.ctx;
    let size = 92;
    c.font = `600 ${size}px ${FONT}`;
    let w = c.measureText(line.text).width;
    const maxW = W - 220;
    if (w > maxW) { size = Math.floor(size * maxW / w); c.font = `600 ${size}px ${FONT}`; w = c.measureText(line.text).width; }
    const offs = [];
    for (let j = 0; j <= line.text.length; j++) offs.push(c.measureText(line.text.slice(0, j)).width);
    const x = align === 'left' ? 110 : W - 110 - w;
    L = { size, w, offs, x };
    this.layoutCache.set(line, L);
    return L;
  }

  hiWidth(line, L, time) {
    const t = line.t;
    if (!t.length || time < t[0]) return 0;
    if (time >= line.end) return L.w;
    let j = 0;
    while (j + 1 < t.length && t[j + 1] <= time) j++;
    const s = t[j], e = j + 1 < t.length ? t[j + 1] : line.end;
    // advance to end of grapheme cluster (combining marks share x)
    const f = e > s ? Math.min(1, (time - s) / (e - s)) : 1;
    return L.offs[j] + f * (L.offs[j + 1] - L.offs[j]);
  }

  drawLyricLine(line, time, y, align) {
    const c = this.ctx;
    const L = this.layout(line, align);
    const th = this.theme;
    c.font = `600 ${L.size}px ${FONT}`;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    // base
    c.lineWidth = L.size * 0.16; c.strokeStyle = th.baseStroke; c.strokeText(line.text, L.x, y);
    c.fillStyle = th.base; c.fillText(line.text, L.x, y);
    const hw = this.hiWidth(line, L, time);
    if (hw > 0) {
      c.save();
      c.beginPath(); c.rect(L.x - 20, y - L.size * 1.4, hw + 20, L.size * 2); c.clip();
      c.lineWidth = L.size * 0.16; c.strokeStyle = th.hiStroke; c.strokeText(line.text, L.x, y);
      const g = c.createLinearGradient(0, y - L.size, 0, y + L.size * 0.2);
      g.addColorStop(0, th.hi[0]); g.addColorStop(1, th.hi[1]);
      c.fillStyle = g; c.fillText(line.text, L.x, y);
      c.restore();
    }
  }

  drawCountdown(remain, y, line, align) {
    const L = this.layout(line, align);
    const c = this.ctx;
    const n = Math.ceil(remain);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i < n ? this.theme.accent : 'rgba(255,255,255,0.2)';
      c.beginPath(); c.arc(L.x + 18 + i * 44, y - L.size - 30, 13, 0, Math.PI * 2); c.fill();
    }
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
