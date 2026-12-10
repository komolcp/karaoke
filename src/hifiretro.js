// Retro desktop-player faceplate for KOMOL Hi-Fi (in the spirit of classic 2000s MP3 players):
// main window with a 7-segment clock, scrolling title, visualizer; an equalizer window; a playlist window. Many skins.
import { EQ_PRESETS, EQ_LABELS, FIELDS } from './hifidsp.js';

export const SKINS = [
  ['amp', 'แอมป์ไฮไฟ (แบบเดิม)'],
  ['classic', 'คลาสสิก 2000'],
  ['steel', 'สตีลบลู'],
  ['gold', 'โกลด์อิดิชัน'],
  ['neon', 'นีออนไนต์'],
  ['matrix', 'เมทริกซ์'],
  ['wood', 'ไม้วินเทจ'],
  ['ice', 'ไอซ์ไวท์'],
  ['candy', 'แคนดี้ป๊อป'],
  ['carbon', 'คาร์บอนเรด'],
];
const fmt = (s) => { if (!isFinite(s) || s < 0) return '--:--'; s = Math.floor(s); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* 7-segment digits */
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
function seg7(g, str, x, y, w, h, on, off) {
  const t = Math.max(2, w * 0.18);
  const segs = { a: [t / 2, 0, w - t, t], d: [t / 2, h - t, w - t, t], g: [t / 2, h / 2 - t / 2, w - t, t], f: [0, t / 2, t, h / 2 - t], b: [w - t, t / 2, t, h / 2 - t], e: [0, h / 2 + t / 2, t, h / 2 - t], c: [w - t, h / 2 + t / 2, t, h / 2 - t] };
  for (const ch of str) {
    if (ch === ':') { g.fillStyle = on; g.fillRect(x + w * 0.15, y + h * 0.28, t, t); g.fillRect(x + w * 0.15, y + h * 0.66, t, t); x += w * 0.5; continue; }
    const lit = SEG[ch] || '';
    for (const [k, r] of Object.entries(segs)) { g.fillStyle = lit.includes(k) ? on : off; g.fillRect(x + r[0], y + r[1], r[2], r[3]); }
    x += w + t * 1.6;
  }
}

export class RetroFace {
  constructor(hf) { this.hf = hf; this.peaks = new Float32Array(32); this.scope = false; this.remain = false; this.mq = 0; this.sel = -1; }
  build(root) {
    const I = this.hf.d.icon;
    const el = (this.el = document.createElement('div')); el.className = 'rt';
    const bar = (t, extra = '') => `<div class="rt-bar"><i class="rt-grip"></i><b>${t}</b><i class="rt-grip"></i>${extra}</div>`;
    el.innerHTML = `
    <div class="rt-win rt-main">
      ${bar('KOMOL PLAYER', '<span class="rt-bbtn"><button data-r="skin" title="เปลี่ยนหน้ากาก">SKIN ▾</button><button data-a="close" title="กลับไปคาราโอเกะ">✕</button></span>')}
      <div class="rt-skins" hidden></div>
      <div class="rt-body">
        <div class="rt-lcd">
          <div class="rt-left">
            <div class="rt-clock"><i class="rt-state"></i><canvas class="rt-time" width="170" height="52" title="แตะเพื่อสลับเวลาที่เล่น / เวลาที่เหลือ"></canvas></div>
            <canvas class="rt-vis" width="180" height="46" title="แตะเพื่อสลับแท่งความถี่ / เส้นคลื่น"></canvas>
          </div>
          <div class="rt-right">
            <div class="rt-mq"><span></span></div>
            <div class="rt-info"><b class="kbps">---</b><small>kbps</small><b class="khz">--</b><small>kHz</small><i class="rt-ch m">mono</i><i class="rt-ch s">stereo</i></div>
            <div class="rt-sl">
              <label title="ความดัง"><input type="range" class="rt-vol" min="0" max="1" step="0.01"></label>
              <label title="ซ้าย / ขวา"><input type="range" class="rt-bal" min="-1" max="1" step="0.05"></label>
              <button data-r="eq" class="rt-tog">EQ</button><button data-r="pl" class="rt-tog">PL</button>
            </div>
          </div>
        </div>
        <input type="range" class="rt-pos" min="0" max="1000" value="0">
        <div class="rt-ctrl">
          <button data-a="prev" title="ก่อนหน้า">${I('skip-back')}</button><button data-r="play" title="เล่น">${I('play')}</button><button data-r="pause" title="พัก">${I('pause')}</button><button data-r="stop" title="หยุด">${I('square')}</button><button data-a="next" title="ถัดไป">${I('skip-forward')}</button><button data-r="eject" title="เพิ่มเพลง">${I('upload')}</button>
          <span class="rt-sp"></span><button data-a="favnow" class="rt-tog rt-fav" title="เพลงโปรด">♥</button><button data-a="bg" class="rt-tog" title="ฟังตอนปิดหน้าจอ (ไม่ใช้ DSP)">LOCK</button><button data-a="shuffle" class="rt-tog">SHUFFLE</button><button data-a="repeat" class="rt-tog rt-rep">REPEAT</button>
        </div>
      </div>
    </div>
    <div class="rt-win rt-eqw">
      ${bar('KOMOL EQUALIZER')}
      <div class="rt-body">
        <div class="rt-eqtop"><button data-r="eqon" class="rt-tog">ON</button>
          <select class="rt-preset">${Object.entries(EQ_PRESETS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}<option value="">ปรับเอง</option></select>
          <canvas class="rt-curve" width="220" height="34"></canvas></div>
        <div class="rt-eqs"><label class="pre"><input type="range" min="-12" max="12" step="0.5" data-pre><span>PREAMP</span></label><i class="rt-div"></i>
          ${EQ_LABELS.map((l, i) => `<label><input type="range" min="-12" max="12" step="0.5" data-rb="${i}"><span>${l}</span></label>`).join('')}</div>
        <div class="rt-dsp"><select class="rt-field">${FIELDS.map(([k, th, en]) => `<option value="${k}">${en} · ${th}</option>`).join('')}</select>
          <button data-t="enhancer" class="rt-tog">ENHANCE</button><button data-t="loudness" class="rt-tog">LOUD</button><button data-t="bassExt" class="rt-tog">BASS</button><button data-t="vocalCut" class="rt-tog">V.CUT</button><button data-t="pure" class="rt-tog">PURE</button><button data-a="autolvl" class="rt-tog" title="ทุกเพลงดังเท่ากัน">AUTO LVL</button></div>
      </div>
    </div>
    <div class="rt-win rt-plw">
      ${bar('KOMOL PLAYLIST')}
      <div class="rt-body"><div class="rt-pl"></div>
        <div class="rt-plf"><button data-r="add">+ ADD</button><button data-r="rem">− REM</button><button data-r="clr">CLR</button><span class="rt-tot"></span></div></div>
    </div>`;
    root.insertBefore(el, root.querySelector('.hf-panel'));
    const $ = (s) => el.querySelector(s); this.$ = $;
    el.addEventListener('click', (e) => this.click(e));
    $('.rt-time').addEventListener('click', () => { this.remain = !this.remain; });
    $('.rt-vis').addEventListener('click', () => { this.scope = !this.scope; });
    $('.rt-vol').addEventListener('input', (e) => this.hf.setDsp({ vol: +e.target.value }));
    $('.rt-bal').addEventListener('input', (e) => { this.hf.opt.balance = +e.target.value; this.hf.saveOpt(); this.hf.applyPan(); });
    $('.rt-bal').addEventListener('dblclick', (e) => { e.target.value = 0; this.hf.opt.balance = 0; this.hf.saveOpt(); this.hf.applyPan(); });
    const pos = $('.rt-pos');
    pos.addEventListener('pointerdown', () => (this.dragging = true)); pos.addEventListener('pointerup', () => (this.dragging = false));
    pos.addEventListener('change', (e) => { this.dragging = false; const h = this.hf; if (h.cur && h.cur.src === 'drive' && h.active && isFinite(h.active.a.duration)) h.active.a.currentTime = (e.target.value / 1000) * h.active.a.duration; });
    el.querySelectorAll('[data-rb]').forEach((r) => r.addEventListener('input', () => { const eq = [...this.hf.st.eq]; eq[+r.dataset.rb] = +r.value; this.hf.setDsp({ eq, preset: '' }); }));
    $('[data-pre]').addEventListener('input', (e) => { this.hf.opt.preamp = +e.target.value; this.hf.saveOpt(); this.hf.applyVol(); this.render(); });
    $('.rt-preset').addEventListener('change', (e) => { const k = e.target.value; if (k) this.hf.setDsp({ preset: k, eq: [...EQ_PRESETS[k][1]], pure: false }); });
    $('.rt-field').addEventListener('change', (e) => this.hf.setDsp({ field: e.target.value, pure: false }));
    // the skin menu
    $('.rt-skins').innerHTML = SKINS.map(([k, t]) => `<button data-skin="${k}"><i class="sw sw-${k}"></i>${t}</button>`).join('');
    // playlist: double-click / double-tap to play, click to select
    $('.rt-pl').addEventListener('click', (e) => { const r = e.target.closest('[data-qi]'); if (!r) return; this.sel = +r.dataset.qi; this.$('.rt-pl').querySelectorAll('[data-qi]').forEach((x) => x.classList.toggle('sel', x === r)); });
    $('.rt-pl').addEventListener('dblclick', (e) => { const r = e.target.closest('[data-qi]'); if (r) this.hf.playIdx(+r.dataset.qi); });
  }
  click(e) {
    const b = e.target.closest('button'); if (!b) return;
    const h = this.hf, r = b.dataset.r;
    if (b.dataset.skin) { h.setSkin(b.dataset.skin); this.$('.rt-skins').hidden = true; return; }
    if (b.dataset.a || b.dataset.t) return; // handled by the main player (prev / next / shuffle / repeat / close)
    if (r === 'skin') { const m = this.$('.rt-skins'); m.hidden = !m.hidden; return; }
    if (r === 'play') { if (h.playing && h.cur && h.cur.src === 'drive' && h.active) h.active.a.currentTime = 0; else h.resume(); return; }
    if (r === 'pause') return h.playing ? h.pause() : h.resume();
    if (r === 'stop') { h.stop(); if (h.active) h.active.a.currentTime = 0; return; }
    if (r === 'eject' || r === 'add') { h.tab = 'lib'; h.renderAll(); const p = h.root.querySelector('.hf-panel'); p.scrollIntoView({ behavior: 'smooth', block: 'start' }); p.querySelector('input').focus(); return; }
    if (r === 'eq' || r === 'pl') { const k = r === 'eq' ? 'showEq' : 'showPl'; h.opt[k] = h.opt[k] === false; h.saveOpt(); this.render(); return; }
    if (r === 'eqon') { h.setDsp({ eqOn: h.st.eqOn === false }); return; }
    if (r === 'rem') { if (this.sel >= 0 && this.sel < h.queue.length) { h.queue.splice(this.sel, 1); if (this.sel < h.idx) h.idx--; h.saveQueue(); this.sel = Math.min(this.sel, h.queue.length - 1); h.renderAll(); } return; }
    if (r === 'clr') { h.queue = h.queue.filter((x) => x === h.cur); h.idx = 0; h.saveQueue(); h.renderAll(); return; }
  }
  render() {
    if (!this.el) return;
    const h = this.hf, s = h.st, $ = this.$;
    $('.rt-vol').value = s.vol; $('.rt-bal').value = h.opt.balance || 0;
    $('[data-r="eq"]').classList.toggle('on', h.opt.showEq !== false); $('[data-r="pl"]').classList.toggle('on', h.opt.showPl !== false);
    this.el.querySelector('.rt-eqw').hidden = h.opt.showEq === false; this.el.querySelector('.rt-plw').hidden = h.opt.showPl === false;
    $('[data-a="shuffle"]').classList.toggle('on', h.opt.shuffle);
    $('.rt-fav').classList.toggle('on', !!h.cur && h.cur.src !== 'radio' && h.ml.isFav(h.trackOf(h.cur)));
    const rp = $('.rt-rep'); rp.classList.toggle('on', h.opt.repeat !== 'off'); rp.textContent = h.opt.repeat === 'one' ? 'REPEAT 1' : 'REPEAT';
    $('[data-r="eqon"]').classList.toggle('on', s.eqOn !== false);
    $('.rt-preset').value = s.preset || '';
    this.el.querySelectorAll('[data-rb]').forEach((r) => (r.value = s.eq[+r.dataset.rb]));
    $('[data-pre]').value = h.opt.preamp || 0;
    $('.rt-field').value = s.field;
    this.el.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', !!s[b.dataset.t]));
    this.el.querySelectorAll('[data-skin]').forEach((b) => b.classList.toggle('on', b.dataset.skin === h.opt.skin));
    // info
    const it = h.cur;
    const kb = it ? (it.src === 'radio' ? it.bitrate : it.kbps) : 0;
    $('.kbps').textContent = kb ? String(kb).padStart(3, ' ') : '---'; $('.khz').textContent = it ? (it.src === 'yt' ? '--' : '44') : '--';
    const stereo = it && it.src !== 'radio';
    $('.rt-ch.s').classList.toggle('on', !!it && stereo); $('.rt-ch.m').classList.toggle('on', !!it && !stereo);
    $('.rt-state').className = 'rt-state ' + (h.playing ? 'play' : it ? 'pause' : 'stop');
    const title = it ? `${h.idx + 1}. ${it.artist ? it.artist + ' - ' : ''}${it.title}${it.dur ? ' (' + fmt(it.dur).replace(/^0/, '') + ')' : ''}` : 'KOMOL PLAYER  ·  เลือกเพลงจากคลังเพลง วิทยุ หรือ YouTube';
    if (title !== this.mqText) { this.mqText = title; $('.rt-mq span').textContent = title + '   ***   '; this.mq = 0; }
    this.drawCurve();
    this.renderPl();
  }
  renderPl() {
    const h = this.hf, box = this.$('.rt-pl');
    if (!h.queue.length) { box.innerHTML = '<p class="rt-plempty">คิวว่าง · กด + ADD เพื่อเลือกเพลง</p>'; this.$('.rt-tot').textContent = '0 เพลง'; return; }
    let tot = 0;
    box.innerHTML = h.queue.map((x, i) => { tot += x.dur || 0; return `<div data-qi="${i}" class="${i === h.idx ? 'cur' : ''}${i === this.sel ? ' sel' : ''}"><span>${i + 1}. ${esc(x.artist ? x.artist + ' - ' : '')}${esc(x.title)}</span><b>${x.src === 'radio' ? 'LIVE' : x.dur ? fmt(x.dur) : ''}</b></div>`; }).join('');
    this.$('.rt-tot').textContent = `${h.queue.length} เพลง · ${fmt(tot)}`;
    const cur = box.querySelector('.cur'); if (cur && !this.plScrolled) { cur.scrollIntoView({ block: 'nearest' }); }
  }
  drawCurve() {
    const c = this.$('.rt-curve'), g = c.getContext('2d'), W = c.width, H = c.height, s = this.hf.st;
    const css = getComputedStyle(this.el);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = css.getPropertyValue('--rt-dim').trim() || '#333'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    const on = s.eqOn !== false, pts = s.eq.map((v, i) => [6 + (i * (W - 12)) / 9, H / 2 - (on ? v : 0) * (H / 2 - 3) / 12]);
    g.strokeStyle = css.getPropertyValue('--rt-lcd').trim() || '#0f0'; g.lineWidth = 2; g.beginPath();
    pts.forEach(([x, y], i) => { if (!i) g.moveTo(x, y); else { const [px, py] = pts[i - 1], mx = (px + x) / 2; g.bezierCurveTo(mx, py, mx, y, x, y); } });
    g.stroke();
  }
  /** called every frame by the player's meter loop */
  frame(now, t0, t1, fbuf, tbuf, fake, dt) {
    if (!this.el || this.el.offsetParent === null) return;
    const css = getComputedStyle(this.el), lcd = css.getPropertyValue('--rt-lcd').trim(), dim = css.getPropertyValue('--rt-dim').trim();
    // clock
    const tc = this.$('.rt-time'), g = tc.getContext('2d'); g.clearRect(0, 0, tc.width, tc.height);
    const h = this.hf, live = h.cur && h.cur.src === 'radio';
    let txt = '  :  ';
    if (h.cur) { const v = this.remain && isFinite(t1) && !live ? Math.max(0, t1 - t0) : t0; txt = (this.remain && !live ? '-' : ' ') + fmt(v); }
    seg7(g, txt.length > 6 ? txt.slice(-6) : txt.padStart(6, ' '), 4, 6, 20, 40, lcd, dim);
    // visualizer
    const vc = this.$('.rt-vis'), v = vc.getContext('2d'), W = vc.width, H = vc.height; v.clearRect(0, 0, W, H);
    if (this.scope) {
      v.strokeStyle = lcd; v.lineWidth = 1.5; v.beginPath();
      for (let x = 0; x < W; x++) { const s = fake ? Math.sin(now / 90 + x / 6) * 0.3 * Math.sin(now / 400) : tbuf[Math.floor((x / W) * tbuf.length)] || 0; const y = H / 2 - s * H * 0.9; x ? v.lineTo(x, y) : v.moveTo(x, y); }
      v.stroke(); return;
    }
    const n = 20, bw = W / n, c1 = css.getPropertyValue('--v1').trim(), c2 = css.getPropertyValue('--v2').trim(), c3 = css.getPropertyValue('--v3').trim(), pk = css.getPropertyValue('--rt-peak').trim();
    const grd = v.createLinearGradient(0, H, 0, 0); grd.addColorStop(0, c1); grd.addColorStop(0.6, c2); grd.addColorStop(1, c3);
    for (let i = 0; i < n; i++) {
      let val;
      if (fake) val = h.playing ? 0.3 + 0.35 * Math.abs(Math.sin(now / 260 + i * 0.6)) : 0;
      else { const lo = Math.floor(Math.pow(i / n, 2) * 600) + 1, hi = Math.floor(Math.pow((i + 1) / n, 2) * 600) + 2; let m = 0; for (let k = lo; k < hi; k++) m = Math.max(m, fbuf[k]); val = m / 255; }
      const bh = Math.round(val * H);
      v.fillStyle = grd; v.fillRect(i * bw + 1, H - bh, bw - 2, bh);
      this.peaks[i] = Math.max(bh, this.peaks[i] - dt * 30);
      v.fillStyle = pk; v.fillRect(i * bw + 1, H - Math.round(this.peaks[i]) - 2, bw - 2, 2);
    }
    // marquee + position
    const mq = this.$('.rt-mq span'); if (mq.scrollWidth > mq.parentElement.clientWidth) { this.mq = (this.mq + dt * 38) % (mq.scrollWidth / 2 + 1); mq.style.transform = `translateX(${-this.mq}px)`; } else mq.style.transform = '';
    if (!this.dragging) this.$('.rt-pos').value = isFinite(t1) && t1 > 0 ? Math.round((t0 / t1) * 1000) : 0;
  }
}
