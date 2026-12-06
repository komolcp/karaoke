import { chordName, shown, drawDiagram } from './chords.js';
import { drawWallpaper } from './wallpapers.js';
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
    this.guitar = null; // {chords, times, shift, capo, simple, names, diagrams}
    this.wallpaper = 'nebula';
  }
  setWallpaper(id) { this.wallpaper = id || 'nebula'; }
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

    this.pill = false;
    if (!song) this.drawIdle(state);
    else if (song.kind === 'midi' || (song.lyrics && song.lyrics.length)) this.drawKaraoke(time, song, state);
    else if (song.kind === 'audio') this.drawAudioCard(time, song);
    else if (song.kind === 'video' && state.showTitle !== false) this.drawNowPill(song);

    if (state.loading) this.drawCenterNote(state.loading);
    if (this.osd && now < this.osdUntil) this.drawOsd(this.osd);
    this.recOn = !!state.recording;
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
    // built-in animated wallpaper
    drawWallpaper(c, this.wallpaper, (now - this.t0) / 1000, W, H);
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

  /** small reminder of the song in the top-left corner */
  drawNowPill(song) {
    const c = this.ctx, x = 36, y = 30, h = 64, size = 34;
    const title = song.title || '', artist = song.artist || '';
    c.font = `600 ${size}px ${FONT}`;
    const fit = (t, max) => { if (c.measureText(t).width <= max) return t; while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
    const tt = fit(title, 760), tw = c.measureText(tt).width;
    c.font = `500 ${size * 0.8}px ${FONT}`;
    const at = artist ? fit(artist, 420) : '', aw = at ? c.measureText(at).width + 22 : 0;
    const w = 72 + tw + aw + 26;
    c.save();
    c.fillStyle = 'rgba(6,9,32,0.58)'; roundRect(c, x, y, w, h, h / 2); c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(139,180,255,0.35)'; roundRect(c, x, y, w, h, h / 2); c.stroke();
    const g = c.createLinearGradient(x, y, x + 56, y + h); g.addColorStop(0, '#22e3ff'); g.addColorStop(1, '#a855f7');
    c.fillStyle = g; c.beginPath(); c.arc(x + h / 2, y + h / 2, h / 2 - 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.font = `700 30px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♪', x + h / 2, y + h / 2 + 1);
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.font = `600 ${size}px ${FONT}`; c.fillStyle = '#ffffff'; c.fillText(tt, x + 70, y + h / 2 + 1);
    if (at) { c.font = `500 ${size * 0.8}px ${FONT}`; c.fillStyle = '#9fe9ff'; c.fillText(at, x + 70 + tw + 22, y + h / 2 + 2); }
    c.restore();
    this.pill = true;
  }

  drawRec(now) {
    const c = this.ctx;
    c.globalAlpha = 0.6 + 0.4 * Math.sin(now / 250);
    const y0 = this.pill ? 128 : 90;
    c.fillStyle = '#ff2e3b'; c.beginPath(); c.arc(80, y0, 22, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    this.text('REC', 120, y0 + 18, 48, { align: 'left', weight: 700, color: '#ff4d57' });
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
    const titleCard = time < Math.max(first - 0.8, 4) && song.kind === 'midi';
    if (titleCard) {
      const a = Math.min(1, Math.max(0, (Math.max(first - 0.8, 4) - time) / 0.8));
      this.ctx.globalAlpha = a;
      this.text(song.title || '', W / 2, 330, 120, { weight: 700 });
      if (song.artist) this.text(song.artist, W / 2, 440, 70, { weight: 500, color: this.theme.accent });
      const meta = [song.code && 'รหัส ' + song.code, song.key && 'คีย์ ' + song.key].filter(Boolean).join('   •   ');
      if (meta) this.text(meta, W / 2, 530, 44, { weight: 400, color: '#d7dcff' });
      this.ctx.globalAlpha = 1;
    }
    else if (state.showTitle !== false) this.drawNowPill(song);
    this.drawNextUp(time, song);
    if (!lines.length) return;

    const G = this.guitar && song.kind === 'midi' && this.guitar.chords.length ? this.guitar : null;
    if (G) this.drawChordBox(time, G);
    const slotY = G ? [H - 330, H - 110] : [H - 250, H - 90];
    for (let s = 0; s < 2; s++) {
      let li = -1;
      for (let i = s; i < lines.length; i += 2) if (lines[i].end + 0.35 > time) { li = i; break; }
      if (li < 0) continue;
      const line = lines[li];
      if (line.start - time > 9) continue;
      // previous line in other slot must not be too far behind (avoid showing a line long before)
      this.drawLyricLine(line, time, slotY[s], s === 0 ? 'left' : 'right');
      if (G) this.drawLineChords(line, slotY[s], s === 0 ? 'left' : 'right', G, time);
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
      // the sung part: drawn once into a small canvas, then copied up to the sung width
      // (clipping outlined text misbehaves on iPad Safari: the outline covered the unsung part)
      const img = this.hiImage(line, L);
      const pad = Math.round(L.size * 0.3), top = Math.round(L.size * 1.4);
      const w = Math.min(img.width, Math.ceil(hw + pad));
      if (w > 0) c.drawImage(img, 0, 0, w, img.height, L.x - pad, y - top, w, img.height);
    }
  }
  hiImage(line, L) {
    this.hiCache = this.hiCache || new Map();
    const key = line.text + '|' + L.size + '|' + this.theme.hiStroke;
    let img = this.hiCache.get(key);
    if (img) return img;
    const pad = Math.round(L.size * 0.3), top = Math.round(L.size * 1.4);
    img = document.createElement('canvas');
    img.width = Math.ceil(L.offs[L.offs.length - 1] + pad * 2); img.height = Math.ceil(L.size * 2);
    const c = img.getContext('2d'), th = this.theme;
    c.font = `600 ${L.size}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    c.lineWidth = L.size * 0.16; c.strokeStyle = th.hiStroke; c.strokeText(line.text, pad, top);
    const g = c.createLinearGradient(0, top - L.size, 0, top + L.size * 0.2);
    g.addColorStop(0, th.hi[0]); g.addColorStop(1, th.hi[1]);
    c.fillStyle = g; c.fillText(line.text, pad, top);
    if (this.hiCache.size > 8) this.hiCache.delete(this.hiCache.keys().next().value);
    this.hiCache.set(key, img);
    return img;
  }

  /* ---------------- guitar chords ---------------- */
  chordAt(G, time) { // index of the chord sounding at `time` (-1 before the first)
    const T = G.times; let lo = 0, hi = T.length - 1;
    if (!T.length || time < T[0]) return -1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= time) lo = m; else hi = m - 1; }
    return lo;
  }
  label(G, c) { return chordName(shown(c, G.shift, G.capo, G.simple), G.names); }

  drawLineChords(line, y, align, G, time) {
    const L = this.layout(line, align), c = this.ctx;
    const t = line.t; if (!t.length) return;
    const a = this.chordAt(G, line.start + 0.05);
    const marks = [];
    if (a >= 0 && G.chords[a].r >= 0) marks.push({ i: a, j: 0 });
    for (let i = Math.max(0, a + 1); i < G.times.length && G.times[i] < line.end; i++) {
      let j = 0; while (j < t.length && t[j] < G.times[i] - 0.08) j++;
      if (j >= t.length) j = t.length - 1;
      if (marks.length && marks[marks.length - 1].j === j) marks.pop();
      marks.push({ i, j });
    }
    const size = Math.round(Math.max(42, L.size * 0.56));
    c.font = `700 ${size}px "Kanit", "Tahoma", sans-serif`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const cur = this.chordAt(G, time);
    const yy = y - L.size * 1.32; // above Thai upper vowels and tone marks
    let minX = -1e9;
    for (const m of marks) {
      const txt = this.label(G, G.chords[m.i]); if (txt === '–') continue;
      const tw = c.measureText(txt).width, px = size * 0.22;
      const x = Math.max(L.x + L.offs[m.j], minX);
      const now = m.i === cur, past = m.i < cur;
      c.fillStyle = now ? 'rgba(60,45,0,.9)' : 'rgba(0,0,0,.72)';
      roundRect(c, x - px, yy - size * 0.86, tw + px * 2, size * 1.12, size * 0.25); c.fill();
      if (now) { c.lineWidth = 3; c.strokeStyle = '#ffd24a'; roundRect(c, x - px, yy - size * 0.86, tw + px * 2, size * 1.12, size * 0.25); c.stroke(); }
      c.fillStyle = now ? '#ffe45c' : past ? '#b4bbe0' : '#ffffff';
      c.fillText(txt, x, yy);
      minX = x + tw + px * 2 + size * 0.2;
    }
  }

  drawChordBox(time, G) {
    const c = this.ctx, x = 40, y = this.recOn ? 170 : 112, w = 330, h = G.diagrams ? 440 : 210;
    const i = this.chordAt(G, time);
    const curC = i >= 0 ? G.chords[i] : null;
    let ni = i + 1; while (ni < G.chords.length && G.chords[ni].r < 0) ni++;
    const nextC = G.chords[ni] || null;
    c.fillStyle = 'rgba(5,8,25,.62)'; roundRect(c, x, y, w, h, 22); c.fill();
    c.strokeStyle = 'rgba(255,210,74,.5)'; c.lineWidth = 2; roundRect(c, x, y, w, h, 22); c.stroke();
    const name = curC ? this.label(G, curC) : '–';
    this.text(name, x + w / 2, y + 112, name.length > 5 ? 84 : 104, { weight: 700, color: '#ffe45c' });
    if (G.capo) this.text('คาโป้ ' + G.capo, x + w - 18, y + 38, 28, { align: 'right', weight: 500, color: '#c9d2ff', stroke: false });
    if (G.diagrams && curC && curC.r >= 0) drawDiagram(c, shown(curC, G.shift, G.capo, G.simple), x + 75, y + 135, 180, 210, '#fff');
    // next chord + beats until the change
    const ny = y + h - 70;
    if (nextC && G.times[ni] - time < 12) {
      this.text('ถัดไป', x + 24, ny + 12, 30, { align: 'left', weight: 400, color: '#c9d2ff', stroke: false });
      this.text(this.label(G, nextC), x + 118, ny + 18, 52, { align: 'left', weight: 700, color: '#fff' });
      const left = G.beatsTo ? G.beatsTo(time, ni) : null;
      if (left != null && left <= 4) for (let k = 0; k < 4; k++) {
        c.fillStyle = k < left ? '#ffd24a' : 'rgba(255,255,255,.18)';
        c.beginPath(); c.arc(x + 40 + k * 34, ny + 46, 10, 0, Math.PI * 2); c.fill();
      }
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
