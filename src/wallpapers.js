// Animated stage wallpapers, drawn by code (no images to download, works offline and on the second screen).
import { bitmapFor } from './wpimages.js';
export const WALLPAPERS = [
  { id: 'nebula', name: 'เนบิวลา' },
  { id: 'heaven', name: 'สวรรค์' },
  { id: 'float', name: 'ล่องลอย' },
  { id: 'water', name: 'สายน้ำ' },
  { id: 'space', name: 'อวกาศ' },
  { id: 'meadow', name: 'ทุ่งหญ้า' },
  { id: 'aurora', name: 'แสงเหนือ' },
  { id: 'sunset', name: 'ทะเลยามเย็น' },
  { id: 'lantern', name: 'โคมลอย' },
  { id: 'temple', name: 'วัดยามค่ำ' },
  { id: 'sakura', name: 'ซากุระ' },
  { id: 'snow', name: 'หิมะ' },
  { id: 'rain', name: 'ฝนพรำในเมือง' },
  { id: 'fireworks', name: 'ดอกไม้ไฟ' },
  { id: 'disco', name: 'ดิสโก้' },
  { id: 'synth', name: 'ซินธ์เวฟ' },
  { id: 'ocean', name: 'ใต้ทะเล' },
  { id: 'galaxy', name: 'กาแล็กซี' },
  { id: 'tunnel', name: 'อุโมงค์แสง' },
  { id: 'hearts', name: 'หัวใจ' },
  { id: 'bubbles', name: 'ฟองสบู่' },
  { id: 'forest', name: 'ป่ายามเช้า' },
  { id: 'eq', name: 'อีควอไลเซอร์' },
  { id: 'digits', name: 'ฝนเลขไทย' },
  { id: 'lava', name: 'ลาวาแลมป์' },
  { id: 'dunes', name: 'ทะเลทรายดาวตก' },
  { id: 'concert', name: 'เวทีคอนเสิร์ต' },
  { id: 'micstage', name: 'ไมค์บนเวที' },
  { id: 'tropic', name: 'ชายหาดเขตร้อน' },
  { id: 'ricefield', name: 'ศาลาริมทุ่งนา' },
  { id: 'mistmt', name: 'ทะเลหมอก' },
  { id: 'golddesert', name: 'ทะเลทรายสีทอง' },
  { id: 'cityriver', name: 'เมืองริมน้ำยามค่ำ' },
  { id: 'bamboo', name: 'ป่าไผ่' },
  { id: 'lakecafe', name: 'คาเฟ่ริมทะเลสาบ' },
  { id: 'jazzbar', name: 'แจ๊สบาร์' },
  { id: 'boatlake', name: 'เรือริมทะเลสาบ' },
  { id: 'musicwave', name: 'เส้นแสงดนตรี' },
];

const cache = new Map(); // pre-rendered layers, per scene + size
function layer(key, w, h, paint) {
  const k = key + w + 'x' + h;
  let c = cache.get(k);
  if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); cache.set(k, c); }
  return c;
}
// small deterministic random, so layers look the same every time
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function softDot(ctx, x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
function grad(ctx, w, h, stops, x1 = 0, y1 = 0, x2 = 0, y2 = h) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2); stops.forEach(([o, c]) => g.addColorStop(o, c)); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
/** darker band behind the lyrics, so white words stay readable on bright scenes */
function lyricShade(ctx, W, H, a) {
  const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
  g.addColorStop(0, 'rgba(6,8,30,0)'); g.addColorStop(1, `rgba(6,8,30,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.55, W, H * 0.45);
}

const SCENES = {
  nebula(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#060b26'], [0.55, '#141a4a'], [1, '#2a0d3d']], 0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    [[0.25, 0.3, 520, '29,75,255', 0.13], [0.75, 0.35, 600, '176,36,155', 0.11], [0.5, 0.8, 700, '10,179,201', 0.08]].forEach(([x, y, r, col, sp], i) => {
      softDot(ctx, W * (x + 0.08 * Math.sin(t * sp + i * 2)), H * (y + 0.07 * Math.cos(t * sp * 1.3 + i)), r, `rgba(${col},A)`, 0.4);
    });
    ctx.globalCompositeOperation = 'source-over';
    sparkles(ctx, W, H, t, 40, 'rgba(255,255,255,0.55)');
  },

  heaven(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#fff3d6'], [0.35, '#bcd0ff'], [0.75, '#7d86e8'], [1, '#4b4aa8']]);
    // light from above
    ctx.save(); ctx.translate(W / 2, -H * 0.15); ctx.rotate(Math.sin(t * 0.05) * 0.08);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI - Math.PI / 2 + Math.PI / 28, sp = 0.05;
      ctx.fillStyle = `rgba(255,236,190,${0.05 + 0.03 * Math.sin(t * 0.7 + i)})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a - sp) * H * 2, Math.cos(a - sp) * H * 2); ctx.lineTo(Math.sin(a + sp) * H * 2, Math.cos(a + sp) * H * 2); ctx.fill();
    }
    ctx.restore();
    softDot(ctx, W / 2, -H * 0.05, H * 0.55, 'rgba(255,248,220,A)', 0.9);
    // drifting clouds
    const cl = layer('cloud', 700, 260, (g, w, h) => { const r = rng(7); for (let i = 0; i < 60; i++) { const x = w * (0.12 + 0.76 * r()), y = h * (0.45 + 0.3 * (r() - 0.5) * (1 - Math.abs(x / w - 0.5))); softDot(g, x, y, 40 + 70 * r(), 'rgba(255,255,255,A)', 0.55); } });
    const clouds = [[0.0, 0.62, 1.3, 9], [0.35, 0.78, 1.0, 6], [0.7, 0.55, 1.6, 12], [0.15, 0.9, 0.9, 5], [0.55, 0.95, 1.2, 8]];
    clouds.forEach(([x0, y, s, sp]) => { const w = 700 * s, x = ((x0 * (W + w) + t * sp) % (W + w)) - w; ctx.globalAlpha = 0.9; ctx.drawImage(cl, x, H * y - 130 * s, w, 260 * s); });
    ctx.globalAlpha = 1;
    sparkles(ctx, W, H, t, 50, 'rgba(255,224,140,0.8)');
    lyricShade(ctx, W, H, 0.55);
  },

  float(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#140c38'], [0.5, '#4a1f7a'], [1, '#c2549e']], 0, 0, W * 0.4, H);
    ctx.globalCompositeOperation = 'lighter';
    const r = rng(3), cols = ['255,140,210', '120,220,255', '255,215,120', '190,150,255'];
    for (let i = 0; i < 46; i++) {
      const rad = 18 + 110 * r() * r(), sp = 8 + 30 * r(), ph = r() * 1000, col = cols[i % 4];
      const y = H + rad - (((ph + t * sp) % (H + rad * 2)));
      const x = W * r() + 60 * Math.sin(t * (0.2 + r() * 0.3) + ph);
      softDot(ctx, x, y, rad, `rgba(${col},A)`, 0.18 + 0.12 * Math.sin(t + ph));
    }
    ctx.globalCompositeOperation = 'source-over';
    lyricShade(ctx, W, H, 0.35);
  },

  water(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#04263b'], [0.45, '#05506a'], [1, '#0b8aa3']]);
    // light shafts from the surface
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = W * (i / 6) + 120 * Math.sin(t * 0.15 + i * 1.7);
      const g = ctx.createLinearGradient(0, 0, 0, H * 0.9); g.addColorStop(0, 'rgba(160,240,255,0.12)'); g.addColorStop(1, 'rgba(160,240,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 40, 0); ctx.lineTo(x + 40, 0); ctx.lineTo(x + 220, H * 0.9); ctx.lineTo(x - 60, H * 0.9); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // flowing waves
    const waves = [[0.42, 26, 0.0016, 0.6, 'rgba(120,230,255,0.10)'], [0.55, 34, 0.0012, -0.45, 'rgba(60,200,230,0.14)'], [0.68, 40, 0.0010, 0.35, 'rgba(10,120,160,0.30)'], [0.82, 46, 0.0008, -0.3, 'rgba(2,60,90,0.45)']];
    for (const [y0, amp, k, sp, col] of waves) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 24) ctx.lineTo(x, H * y0 + amp * Math.sin(x * k * 6 + t * sp * 2) + amp * 0.5 * Math.sin(x * k * 13 - t * sp * 3));
      ctx.lineTo(W, H); ctx.fill();
    }
    // bubbles
    const r = rng(11); ctx.strokeStyle = 'rgba(200,250,255,0.45)'; ctx.lineWidth = 2;
    for (let i = 0; i < 34; i++) {
      const rad = 3 + 9 * r(), sp = 30 + 60 * r(), ph = r() * 3000;
      const y = H - ((ph + t * sp) % (H + 40)), x = W * r() + 18 * Math.sin(t * 1.5 + ph);
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.stroke();
    }
  },

  space(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#010210'], [1, '#070b2a']]);
    const neb = layer('neb', 960, 540, (g, w, h) => { const r = rng(5); for (let i = 0; i < 70; i++) { const c = ['120,60,255', '255,60,170', '40,200,255'][i % 3]; softDot(g, w * (0.2 + 0.6 * r()), h * (0.2 + 0.6 * r()), 60 + 160 * r(), `rgba(${c},A)`, 0.08); } });
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(W / 2, H / 2); ctx.rotate(t * 0.004); ctx.drawImage(neb, -W * 0.7, -H * 0.7, W * 1.4, H * 1.4); ctx.restore();
    // three star layers moving at different speeds (depth)
    [[0.6, 4, 140], [1.2, 10, 90], [2.0, 22, 45]].forEach(([size, speed, n], li) => {
      const r = rng(20 + li);
      for (let i = 0; i < n; i++) {
        const x = ((W * r() - t * speed) % W + W) % W, y = H * r(), tw = 0.55 + 0.45 * Math.sin(t * (1 + r() * 3) + i);
        ctx.fillStyle = `rgba(255,255,255,${tw})`; ctx.fillRect(x, y, size, size);
      }
    });
    ctx.globalCompositeOperation = 'source-over';
    // planet with a ring
    const px = W * 0.83, py = H * 0.3, pr = 120;
    ctx.save(); ctx.translate(px, py); ctx.rotate(-0.35);
    ctx.strokeStyle = 'rgba(200,180,255,0.35)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.9, pr * 0.45, 0, Math.PI, Math.PI * 2); ctx.stroke();
    const pg = ctx.createRadialGradient(-pr * 0.4, -pr * 0.4, pr * 0.1, 0, 0, pr); pg.addColorStop(0, '#b9a2ff'); pg.addColorStop(0.6, '#5b3fc4'); pg.addColorStop(1, '#1a1150');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(0, 0, pr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.9, pr * 0.45, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
    // a shooting star now and then
    const k = (t % 9) / 9;
    if (k < 0.12) { const p = k / 0.12, x = W * (0.1 + 0.5 * p), y = H * (0.1 + 0.25 * p); const g = ctx.createLinearGradient(x - 220, y - 110, x, y); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${1 - p})`); ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 220, y - 110); ctx.lineTo(x, y); ctx.stroke(); }
  },

  meadow(ctx, W, H, t) {
    const hz = H * 0.62;
    grad(ctx, W, H, [[0, '#1d2f6e'], [0.35, '#6b5fb0'], [0.55, '#f08aa0'], [0.62, '#ffcf8f'], [1, '#ffcf8f']]);
    softDot(ctx, W * 0.68, hz - 40, 240, 'rgba(255,230,170,A)', 0.85);
    ctx.fillStyle = '#fff1c7'; ctx.beginPath(); ctx.arc(W * 0.68, hz - 40, 60, 0, Math.PI * 2); ctx.fill();
    const hills = layer('hills', W, H, (g, w, h) => {
      [[hz - 30, 60, '#7a4f8f', 0.0021, 1], [hz + 10, 50, '#4f3f78', 0.0032, 2], [hz + 50, 40, '#2c4a3d', 0.0045, 3]].forEach(([y0, amp, col, k, s]) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w; x += 12) g.lineTo(x, y0 + amp * Math.sin(x * k + s) + amp * 0.4 * Math.sin(x * k * 2.7 + s * 2));
        g.lineTo(w, h); g.fill();
      });
      grad(g, w, h, [[0, 'rgba(0,0,0,0)'], [0.72, 'rgba(0,0,0,0)'], [1, '#0f2a16']]);
    });
    ctx.drawImage(hills, 0, 0, W, H);
    // swaying grass in front
    const r = rng(9);
    ctx.lineCap = 'round';
    for (let i = 0; i < 280; i++) {
      const x = W * r(), hgt = 70 + 170 * r(), base = H + 10, sway = Math.sin(t * 1.4 + x * 0.004) * 26 + Math.sin(t * 2.3 + i) * 6;
      ctx.strokeStyle = i % 3 ? '#14361d' : '#1f4d27'; ctx.lineWidth = 3 + 3 * r();
      ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + sway * 0.3, base - hgt * 0.6, x + sway, base - hgt); ctx.stroke();
    }
    // fireflies
    const f = rng(13);
    for (let i = 0; i < 26; i++) {
      const x = W * f() + 40 * Math.sin(t * 0.6 + i), y = hz + (H - hz) * f() * 0.9 + 20 * Math.cos(t * 0.8 + i * 2);
      softDot(ctx, x, y, 12, 'rgba(255,240,140,A)', 0.4 + 0.4 * Math.sin(t * 3 + i));
    }
  },
};
function sparkles(ctx, W, H, t, n, col) {
  ctx.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const x = ((i * 397) % W + t * (10 + (i % 5) * 6)) % W, y = H - (((i * 211) % H + t * (18 + (i % 7) * 5)) % H);
    ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 2 + i);
    ctx.beginPath(); ctx.arc(x, y, 1 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/* ================= 20 more scenes (v3.6) ================= */
const TAU = Math.PI * 2;
function stars(key, W, H, n, maxY = 1) {
  return layer(key, W, H, (g, w, h) => { const r = rng(n * 31 + w); for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * r()})`; const s = r() < 0.92 ? 1 : 2; g.fillRect(w * r(), h * maxY * r(), s, s); } });
}
function twinkle(ctx, W, H, t, n, seed, maxY = 1, col = '255,255,255') {
  const r = rng(seed);
  for (let i = 0; i < n; i++) { const x = W * r(), y = H * maxY * r(), ph = r() * TAU; softDot(ctx, x, y, 3 + 4 * r(), `rgba(${col},A)`, 0.35 + 0.35 * Math.sin(t * (1 + r() * 2) + ph)); }
}
function heartPath(ctx, x, y, s) {
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3); ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3); ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3); ctx.fill();
}
Object.assign(SCENES, {
  aurora(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#020617'], [0.6, '#0b1f3a'], [1, '#06281f']]);
    ctx.drawImage(stars('au-st', W, H, 420, 0.7), 0, 0);
    // the glow is soft, so it is drawn at quarter size and scaled up (16x less work)
    const q = 4, lw = Math.ceil(W / q), lh = Math.ceil(H / q);
    const low = layer('au-low', lw, lh, () => { }), g2 = low.getContext('2d');
    g2.clearRect(0, 0, lw, lh); g2.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 3; b++) {
      const col = ['60,255,170', '90,170,255', '200,90,255'][b];
      const strip = layer('au-strip' + b, 4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(0.75, `rgba(${col},1)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
      for (let x = 0; x < W; x += 16) {
        const y = H * (0.22 + 0.1 * b) + 70 * Math.sin(x * 0.0022 + t * 0.35 + b * 2) + 30 * Math.sin(x * 0.006 - t * 0.6 + b);
        const hh = 180 + 110 * Math.sin(x * 0.004 + t * 0.5 + b * 1.7);
        g2.globalAlpha = Math.max(0, 0.16 + 0.12 * Math.sin(x * 0.008 + t * 1.2 + b));
        g2.drawImage(strip, x / q, (y - hh) / q, 16 / q + 0.6, (hh + 40) / q);
      }
    }
    g2.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(low, 0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer('au-mt', W, H, (g, w, h) => { const r = rng(3); g.fillStyle = '#030b12'; g.beginPath(); g.moveTo(0, h); let x = 0; while (x <= w) { g.lineTo(x, h * (0.78 + 0.12 * r())); x += 60 + 120 * r(); } g.lineTo(w, h); g.fill(); }), 0, 0);
  },
  sunset(ctx, W, H, t) {
    const hz = H * 0.58;
    grad(ctx, W, hz, [[0, '#2b1055'], [0.45, '#d4418e'], [0.85, '#ff9a5a'], [1, '#ffd089']]);
    const sy = hz - 40 + 12 * Math.sin(t * 0.1);
    softDot(ctx, W / 2, sy, 380, 'rgba(255,190,120,A)', 0.5);
    ctx.fillStyle = '#ffe2a8'; ctx.beginPath(); ctx.arc(W / 2, sy, 120, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0e1240'; ctx.fillRect(0, hz, W, H - hz);
    grad(ctx, W, H, [[0, 'rgba(0,0,0,0)'], [0.58, 'rgba(0,0,0,0)'], [0.6, 'rgba(255,120,120,.35)'], [1, 'rgba(20,10,60,.9)']]);
    for (let i = 0; i < 46; i++) { // shimmering sun path on the water
      const y = hz + 6 + i * i * 0.23, w = 60 + i * 9 + 30 * Math.sin(t * 2 + i), x = W / 2 + 25 * Math.sin(t * 1.3 + i * 0.7);
      ctx.fillStyle = `rgba(255,214,150,${0.55 - i * 0.011})`; ctx.fillRect(x - w / 2, y, w, 3 + i * 0.12);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2;
    for (let k = 0; k < 9; k++) { const y = hz + 30 + k * k * 6; ctx.beginPath(); for (let x = 0; x <= W; x += 30) ctx.lineTo(x, y + 4 * Math.sin(x * 0.01 + t * 1.5 + k)); ctx.stroke(); }
    lyricShade(ctx, W, H, 0.55);
  },
  lantern(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#0a0f2c'], [0.6, '#1d1b4b'], [1, '#2a1a3a']]);
    ctx.drawImage(stars('ln-st', W, H, 260, 0.6), 0, 0);
    softDot(ctx, W * 0.82, H * 0.16, 160, 'rgba(255,240,200,A)', 0.25); ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(W * 0.82, H * 0.16, 46, 0, TAU); ctx.fill();
    const hz = H * 0.8;
    ctx.fillStyle = '#070a1c'; ctx.fillRect(0, hz, W, H - hz);
    const r = rng(21);
    for (let i = 0; i < 38; i++) { // rising sky lanterns
      const sp = 12 + 22 * r(), x0 = W * r(), sz = 14 + 26 * r(), cyc = (H + 200) / sp;
      const life = ((t + r() * cyc) % cyc) / cyc, y = hz - life * (hz + 160), x = x0 + 40 * Math.sin(t * 0.3 + i);
      const fl = 0.75 + 0.25 * Math.sin(t * 6 + i * 3);
      softDot(ctx, x, y, sz * 3, 'rgba(255,150,60,A)', 0.25 * fl * (1 - life * 0.6));
      ctx.fillStyle = `rgba(255,${170 + 40 * fl | 0},90,${0.9 - life * 0.4})`;
      ctx.beginPath(); ctx.moveTo(x - sz * 0.5, y - sz * 0.6); ctx.lineTo(x + sz * 0.5, y - sz * 0.6); ctx.lineTo(x + sz * 0.38, y + sz * 0.6); ctx.lineTo(x - sz * 0.38, y + sz * 0.6); ctx.fill();
      if (life < 0.35) { ctx.fillStyle = `rgba(255,170,80,${0.25 * (1 - life / 0.35)})`; ctx.fillRect(x - sz * 0.4, hz + (hz - y) * 0.25, sz * 0.8, sz * 0.5); } // reflection
    }
    lyricShade(ctx, W, H, 0.4);
  },
  temple(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#0b0f33'], [0.55, '#3a2a6b'], [0.8, '#c0607a'], [1, '#f0a070']]);
    ctx.drawImage(stars('tp-st', W, H, 300, 0.55), 0, 0);
    twinkle(ctx, W, H, t, 26, 5, 0.5);
    softDot(ctx, W * 0.2, H * 0.22, 220, 'rgba(255,236,190,A)', 0.3); ctx.fillStyle = '#fff2cf'; ctx.beginPath(); ctx.arc(W * 0.2, H * 0.22, 60, 0, TAU); ctx.fill();
    ctx.drawImage(layer('tp-sil', W, H, (g, w, h) => {
      g.fillStyle = '#120a20';
      const base = h * 0.86;
      const chedi = (cx, hh, bw) => { g.beginPath(); g.moveTo(cx - bw, base); g.lineTo(cx - bw * 0.8, base - hh * 0.25); g.quadraticCurveTo(cx - bw * 0.55, base - hh * 0.45, cx - bw * 0.18, base - hh * 0.62); g.lineTo(cx, base - hh); g.lineTo(cx + bw * 0.18, base - hh * 0.62); g.quadraticCurveTo(cx + bw * 0.55, base - hh * 0.45, cx + bw * 0.8, base - hh * 0.25); g.lineTo(cx + bw, base); g.fill(); };
      chedi(w * 0.5, h * 0.55, w * 0.07); chedi(w * 0.36, h * 0.36, w * 0.045); chedi(w * 0.64, h * 0.36, w * 0.045);
      // hall roofs with curled finials
      for (const [cx, rw, rh] of [[w * 0.16, w * 0.13, h * 0.2], [w * 0.84, w * 0.13, h * 0.2]]) {
        g.beginPath(); g.moveTo(cx - rw, base - rh * 0.25); g.lineTo(cx, base - rh); g.lineTo(cx + rw, base - rh * 0.25); g.lineTo(cx + rw * 0.85, base); g.lineTo(cx - rw * 0.85, base); g.fill();
        g.beginPath(); g.arc(cx, base - rh - 10, 8, 0, TAU); g.fill();
        for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(cx + sx * rw, base - rh * 0.25); g.quadraticCurveTo(cx + sx * (rw + 26), base - rh * 0.4, cx + sx * (rw + 14), base - rh * 0.55); g.lineWidth = 6; g.strokeStyle = '#120a20'; g.stroke(); }
      }
      g.fillRect(0, base, w, h - base);
    }), 0, 0);
    for (let i = 0; i < 18; i++) { const x = W * (0.08 + i * 0.05), y = H * 0.86 - 6; softDot(ctx, x, y, 18, 'rgba(255,190,90,A)', 0.4 + 0.3 * Math.sin(t * 3 + i)); } // candle lights
    lyricShade(ctx, W, H, 0.45);
  },
  sakura(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#ffd6e7'], [0.5, '#f7a8c8'], [1, '#8e5aa8']]);
    softDot(ctx, W * 0.75, H * 0.2, 420, 'rgba(255,255,255,A)', 0.45);
    ctx.drawImage(layer('sk-br', W, H, (g, w, h) => {
      g.strokeStyle = '#4a2a3a'; g.lineCap = 'round';
      const br = (x, y, a, len, wd, d) => { if (d > 7 || len < 8) return; const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); if (d > 3) for (let k = 0; k < 4; k++) softDot(g, x2 + 20 * Math.sin(k * 7 + d), y2 + 20 * Math.cos(k * 5 + d), 26, 'rgba(255,170,200,A)', 0.55); br(x2, y2, a - 0.45, len * 0.75, wd * 0.7, d + 1); br(x2, y2, a + 0.35, len * 0.7, wd * 0.7, d + 1); };
      br(-20, h * 0.12, 0.15, 190, 22, 0);
    }), 0, 0);
    const r = rng(17);
    for (let i = 0; i < 90; i++) {
      const sp = 30 + 50 * r(), x0 = W * r() * 1.3, ph = r() * 100, y = ((t * sp + ph * 40) % (H + 80)) - 40, x = x0 - ((t * sp * 0.6 + ph * 30) % (W * 1.3)) + 40 * Math.sin(t + i);
      const rot = t * (1 + r() * 2) + i, s = 7 + 7 * r();
      ctx.save(); ctx.translate((x + W * 1.3) % (W * 1.3), y); ctx.rotate(rot); ctx.scale(1, 0.55 + 0.45 * Math.sin(t * 3 + i));
      ctx.fillStyle = i % 3 ? '#ffc3d8' : '#ff9ec0'; ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.6, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    lyricShade(ctx, W, H, 0.6);
  },
  snow(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#0b1a3a'], [0.6, '#24406e'], [1, '#6d8fc0']]);
    ctx.drawImage(layer('sn-pn', W, H, (g, w, h) => {
      const r = rng(4);
      for (let row = 0; row < 2; row++) for (let i = 0; i < 24; i++) {
        const x = w * r(), hh = h * (0.2 + 0.18 * r()) * (row ? 1.3 : 0.8), b = h * (row ? 1.02 : 0.9), bw = hh * 0.35;
        g.fillStyle = row ? '#0a1730' : '#1a2f55';
        for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, b - hh + k * hh * 0.2); g.lineTo(x - bw * (0.4 + k * 0.2), b - hh * 0.35 + k * hh * 0.12); g.lineTo(x + bw * (0.4 + k * 0.2), b - hh * 0.35 + k * hh * 0.12); g.fill(); }
      }
      grad(g, w, h, [[0, 'rgba(0,0,0,0)'], [0.85, 'rgba(0,0,0,0)'], [1, 'rgba(230,240,255,.9)']]);
    }), 0, 0);
    const r = rng(8);
    for (let i = 0; i < 170; i++) {
      const z = r(), sp = 25 + 70 * z, x0 = W * r(), y = (t * sp + r() * H) % (H + 20) - 10, x = x0 + 30 * Math.sin(t * (0.5 + z) + i);
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.6 * z})`; ctx.beginPath(); ctx.arc(x, y, 1.2 + 3.5 * z, 0, TAU); ctx.fill();
    }
  },
  rain(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#070b18'], [1, '#141a2e']]);
    const r = rng(12);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) { // blurred city lights behind the glass
      const col = ['255,170,80', '80,180,255', '255,80,140', '140,255,200'][i % 4];
      softDot(ctx, W * r(), H * (0.25 + 0.6 * r()), 40 + 90 * r(), `rgba(${col},A)`, 0.16 + 0.08 * Math.sin(t * 0.8 + i));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(180,200,255,.25)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 220; i++) { const sp = 900 + 600 * r(), x = (W * r() + t * 120) % W, y = (t * sp + r() * H) % (H + 60) - 60; ctx.moveTo(x, y); ctx.lineTo(x - 8, y + 40); }
    ctx.stroke();
    for (let i = 0; i < 40; i++) { // drops sliding on the window
      const x = W * r(), sp = 20 + 60 * r(), y = (t * sp + r() * H) % H, s = 3 + 5 * r();
      ctx.fillStyle = 'rgba(200,220,255,.35)'; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.3, 0, TAU); ctx.fill();
    }
  },
  fireworks(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#03040f'], [1, '#141033']]);
    ctx.drawImage(stars('fw-st', W, H, 160, 0.6), 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    const P = 3.2;
    for (let k = 0; k < 7; k++) { // each burst repeats on its own cycle, so no state is needed
      const cyc = P + k * 0.37, n = Math.floor((t + k * 1.1) / cyc), age = ((t + k * 1.1) % cyc) / cyc, r = rng(n * 13 + k * 101);
      const cx = W * (0.12 + 0.76 * r()), cy = H * (0.15 + 0.35 * r()), col = ['255,90,90', '255,210,80', '90,200,255', '180,110,255', '120,255,160', '255,140,220'][(n + k) % 6];
      if (age < 0.18) { const y = H - (H - cy) * (age / 0.18); softDot(ctx, cx, y, 8, `rgba(255,230,180,A)`, 0.9); continue; }
      const a = (age - 0.18) / 0.82, rad = 260 * Math.sqrt(a) * (0.7 + 0.5 * r()), fade = 1 - a;
      for (let i = 0; i < 48; i++) { const an = (i / 48) * TAU, x = cx + Math.cos(an) * rad, y = cy + Math.sin(an) * rad + a * a * 120; softDot(ctx, x, y, 7, `rgba(${col},A)`, fade * 0.9); }
      if (a < 0.2) softDot(ctx, cx, cy, 160, `rgba(${col},A)`, 0.3 * (1 - a / 0.2));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer('fw-city', W, H, (g, w, h) => { const r = rng(6); g.fillStyle = '#05060f'; let x = 0; while (x < w) { const bw = 40 + 90 * r(), bh = h * (0.08 + 0.18 * r()); g.fillRect(x, h - bh, bw, bh); g.fillStyle = 'rgba(255,220,140,.6)'; for (let wy = h - bh + 10; wy < h - 10; wy += 16) for (let wx = x + 6; wx < x + bw - 8; wx += 12) if (r() < 0.3) g.fillRect(wx, wy, 4, 6); g.fillStyle = '#05060f'; x += bw + 4; } }), 0, 0);
  },
  disco(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#0d0221'], [1, '#26084a']]);
    ctx.globalCompositeOperation = 'lighter';
    const cols = ['255,40,120', '40,200,255', '255,220,40', '120,255,80', '180,80,255'];
    for (let i = 0; i < 10; i++) {
      const ox = W * (i % 2 ? 0.15 : 0.85), a = Math.PI / 2 + Math.sin(t * (0.5 + i * 0.07) + i) * 0.9, sp = 0.06;
      ctx.fillStyle = `rgba(${cols[i % 5]},0.10)`;
      ctx.beginPath(); ctx.moveTo(ox, -10); ctx.lineTo(ox + Math.cos(a - sp) * H * 2, Math.sin(a - sp) * H * 2); ctx.lineTo(ox + Math.cos(a + sp) * H * 2, Math.sin(a + sp) * H * 2); ctx.fill();
    }
    // mirror ball
    const bx = W / 2, by = H * 0.17, br = 90;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#888'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx, by - br); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.clip();
    for (let yy = -br; yy < br; yy += 14) for (let xx = -br; xx < br; xx += 14) { const v = Math.sin(xx * 0.08 + t * 3 + yy * 0.05) * 0.5 + 0.5; ctx.fillStyle = `rgb(${120 + 135 * v | 0},${120 + 135 * v | 0},${150 + 105 * v | 0})`; ctx.fillRect(bx + xx + ((t * 30) % 14), by + yy, 12, 12); }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    const r = rng(2);
    for (let i = 0; i < 60; i++) { const a = r() * TAU + t * 0.4, d = 200 + r() * W * 0.6; softDot(ctx, bx + Math.cos(a) * d, by + Math.abs(Math.sin(a)) * d * 0.9, 9, `rgba(${cols[i % 5]},A)`, 0.6); }
    ctx.globalCompositeOperation = 'source-over';
  },
  synth(ctx, W, H, t) {
    const hz = H * 0.55;
    grad(ctx, W, hz, [[0, '#120428'], [0.7, '#3b0a5c'], [1, '#ff2a6d']]);
    // striped retro sun
    const sx = W / 2, sy = hz - 150, sr = 210;
    const g = ctx.createLinearGradient(0, sy - sr, 0, sy + sr); g.addColorStop(0, '#ffe66d'); g.addColorStop(1, '#ff2a6d');
    ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    ctx.fillStyle = '#3b0a5c'; for (let k = 0; k < 7; k++) { const y = sy + 20 + k * 28 + ((t * 20) % 28); ctx.fillRect(sx - sr, y, sr * 2, 4 + k * 1.6); }
    ctx.restore();
    ctx.fillStyle = '#0a0018'; ctx.fillRect(0, hz, W, H - hz);
    ctx.strokeStyle = 'rgba(255,42,180,.75)'; ctx.lineWidth = 2; ctx.shadowColor = '#ff2ab4'; ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = -20; i <= 20; i++) { ctx.moveTo(W / 2 + i * 40, hz); ctx.lineTo(W / 2 + i * 220, H); }
    const off = (t * 0.6) % 1;
    for (let k = 0; k < 14; k++) { const z = (k + off) / 14, y = hz + (H - hz) * z * z; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.drawImage(stars('sy-st', W, H, 140, 0.45), 0, 0);
  },
  ocean(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#0c6b9a'], [0.5, '#073b62'], [1, '#021226']]);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { // light rays from the surface
      const x = W * (i / 9) + 120 * Math.sin(t * 0.2 + i), sp = 60 + 40 * Math.sin(t * 0.5 + i * 2);
      const g = ctx.createLinearGradient(0, 0, 0, H * 0.9); g.addColorStop(0, 'rgba(160,230,255,.16)'); g.addColorStop(1, 'rgba(160,230,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - sp, 0); ctx.lineTo(x + sp, 0); ctx.lineTo(x + sp * 3 + 200, H); ctx.lineTo(x - sp + 200, H); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const r = rng(19);
    for (let i = 0; i < 12; i++) { // fish shoals
      const dir = i % 2 ? 1 : -1, sp = 30 + 50 * r(), y = H * (0.25 + 0.6 * r()), x = dir > 0 ? ((t * sp + r() * W) % (W + 200)) - 100 : W + 100 - ((t * sp + r() * W) % (W + 200)), s = 12 + 18 * r();
      ctx.fillStyle = 'rgba(10,30,50,.55)'; ctx.save(); ctx.translate(x, y + 10 * Math.sin(t * 2 + i)); ctx.scale(dir, 1);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 1.6, s * 0.6, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-s * 1.4, 0); ctx.lineTo(-s * 2.3, -s * 0.6); ctx.lineTo(-s * 2.3, s * 0.6); ctx.fill(); ctx.restore();
    }
    for (let i = 0; i < 60; i++) { const x = W * r() + 15 * Math.sin(t * 2 + i), y = H - ((t * (40 + 60 * r()) + r() * H) % (H + 20)), s = 2 + 6 * r(); ctx.strokeStyle = 'rgba(200,240,255,.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.stroke(); }
    ctx.drawImage(layer('oc-weed', W, H, (g, w, h) => { const r2 = rng(23); g.fillStyle = '#02101c'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 40) g.lineTo(x, h * (0.92 + 0.05 * r2())); g.lineTo(w, h); g.fill(); }), 0, 0);
  },
  galaxy(ctx, W, H, t) {
    ctx.fillStyle = '#02010a'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(stars('gx-bg', W, H, 300), 0, 0);
    const R = Math.max(W, H) * 0.55;
    const gal = layer('gx-arms', 1200, 1200, (g, w, h) => {
      const r = rng(77); g.translate(w / 2, h / 2); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2600; i++) {
        const arm = i % 3, d = Math.pow(r(), 0.7) * w * 0.48, a = arm * TAU / 3 + d * 0.012 + (r() - 0.5) * 0.6;
        const x = Math.cos(a) * d, y = Math.sin(a) * d, c = d < w * 0.08 ? '255,230,200' : r() < 0.5 ? '150,180,255' : '220,150,255';
        g.fillStyle = `rgba(${c},${0.25 + 0.6 * r()})`; g.fillRect(x, y, r() < 0.9 ? 1.5 : 3, r() < 0.9 ? 1.5 : 3);
      }
      const core = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.18); core.addColorStop(0, 'rgba(255,240,210,.9)'); core.addColorStop(1, 'rgba(255,200,160,0)'); g.fillStyle = core; g.beginPath(); g.arc(0, 0, w * 0.18, 0, TAU); g.fill();
    });
    ctx.save(); ctx.translate(W / 2, H * 0.45); ctx.scale(1, 0.55); ctx.rotate(t * 0.03); ctx.drawImage(gal, -R, -R, R * 2, R * 2); ctx.restore();
  },
  tunnel(ctx, W, H, t) {
    ctx.fillStyle = '#05000f'; ctx.fillRect(0, 0, W, H);
    const cx = W / 2 + 80 * Math.sin(t * 0.4), cy = H * 0.45 + 50 * Math.cos(t * 0.33);
    ctx.lineWidth = 4;
    for (let k = 0; k < 26; k++) {
      const z = (k / 26 + t * 0.25) % 1, rr = 20 + Math.pow(z, 2.2) * W * 0.9;
      const hue = (k * 14 + t * 40) % 360;
      ctx.strokeStyle = `hsla(${hue},100%,60%,${0.15 + 0.7 * z})`;
      ctx.beginPath(); for (let s = 0; s <= 8; s++) { const a = (s / 8) * TAU + t * 0.2; ctx.lineTo(cx + Math.cos(a) * rr * (W / H) * 0.6, cy + Math.sin(a) * rr * 0.6); } ctx.stroke();
    }
    softDot(ctx, cx, cy, 120, 'rgba(255,255,255,A)', 0.35);
  },
  hearts(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#3a0a2a'], [0.6, '#7a1648'], [1, '#c2305f']]);
    const r = rng(14);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 36; i++) {
      const sp = 20 + 40 * r(), s = 20 + 50 * r(), x = W * r() + 40 * Math.sin(t * 0.7 + i), y = H + 80 - ((t * sp + r() * (H + 160)) % (H + 160));
      const pulse = 1 + 0.08 * Math.sin(t * 4 + i);
      ctx.fillStyle = `rgba(255,${80 + 100 * r() | 0},${140 + 60 * r() | 0},${0.12 + 0.2 * r()})`;
      heartPath(ctx, x, y, s * pulse);
    }
    ctx.globalCompositeOperation = 'source-over';
    sparkles(ctx, W, H, t, 40, 'rgba(255,220,240,.7)');
  },
  bubbles(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#14306b'], [0.6, '#2d5fa8'], [1, '#6ab0d9']]);
    const r = rng(31);
    for (let i = 0; i < 34; i++) {
      const s = 18 + 60 * r(), sp = 25 + 40 * r(), x = W * r() + 50 * Math.sin(t * 0.6 + i), y = H + 100 - ((t * sp + r() * (H + 200)) % (H + 200));
      const hue = (i * 40 + t * 30) % 360;
      ctx.strokeStyle = `hsla(${hue},90%,75%,.55)`; ctx.lineWidth = 2;
      const g = ctx.createRadialGradient(x - s * 0.3, y - s * 0.3, s * 0.1, x, y, s); g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(0.8, `hsla(${(hue + 120) % 360},90%,70%,.08)`); g.addColorStop(1, `hsla(${hue},90%,80%,.25)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.ellipse(x - s * 0.38, y - s * 0.42, s * 0.16, s * 0.08, -0.6, 0, TAU); ctx.fill();
    }
    lyricShade(ctx, W, H, 0.5);
  },
  forest(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#cfe8c8'], [0.5, '#5f9a6a'], [1, '#14331e']]);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) { const x = W * (0.2 + i * 0.12), a = 0.06 + 0.03 * Math.sin(t * 0.4 + i); ctx.fillStyle = `rgba(255,250,200,${a})`; ctx.beginPath(); ctx.moveTo(x, -20); ctx.lineTo(x + 60, -20); ctx.lineTo(x + 360, H); ctx.lineTo(x + 180, H); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer('fo-tr', W, H, (g, w, h) => {
      const r = rng(41);
      for (let row = 0; row < 3; row++) { g.fillStyle = ['rgba(40,80,50,.55)', 'rgba(25,55,35,.8)', '#0c2014'][row]; for (let i = 0; i < 9 - row * 2; i++) { const x = w * r(), tw = 18 + row * 22 + 20 * r(); g.fillRect(x, 0, tw, h); } }
      g.fillStyle = '#0a1a10'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 30) g.lineTo(x, h * (0.88 + 0.05 * Math.sin(x * 0.01))); g.lineTo(w, h); g.fill();
    }), 0, 0);
    for (let k = 0; k < 3; k++) { const x = ((t * (15 + k * 8)) % (W + 800)) - 800; softDot(ctx, x + 400, H * (0.7 + k * 0.08), 420, 'rgba(230,245,230,A)', 0.12); } // mist
    const r = rng(43);
    for (let i = 0; i < 50; i++) softDot(ctx, W * r() + 30 * Math.sin(t * 0.5 + i), H * r() + 20 * Math.cos(t * 0.4 + i), 4, 'rgba(255,250,210,A)', 0.4 + 0.3 * Math.sin(t * 2 + i));
    lyricShade(ctx, W, H, 0.55);
  },
  eq(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#04020f'], [1, '#120a2e']]);
    const n = 48, bw = W / n, beat = Math.pow(Math.max(0, Math.sin(t * 4.2)), 6);
    for (let i = 0; i < n; i++) {
      const v = 0.15 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.1 + i * 0.35)) * (0.5 + 0.5 * Math.sin(t * 1.3 - i * 0.21)) + 0.3 * beat * Math.exp(-Math.abs(i - n * 0.25) / 8);
      const h = v * H * 0.7, hue = 280 - (i / n) * 200;
      ctx.fillStyle = `hsla(${hue},100%,58%,.8)`; ctx.fillRect(i * bw + 3, H - h - 12, bw - 6, h);
      ctx.fillStyle = `hsla(${hue},100%,82%,.95)`; ctx.fillRect(i * bw + 3, H - h - 22, bw - 6, 4);
    }
    // LED segments: one cached overlay of dark gaps
    ctx.drawImage(layer('eq-gap', W, H, (g, w, h) => { g.fillStyle = 'rgba(4,2,15,.85)'; for (let y = h - 12; y > 0; y -= 14) g.fillRect(0, y - 4, w, 4); }), 0, 0);
    ctx.globalCompositeOperation = 'lighter'; softDot(ctx, W / 2, H, W * 0.5, 'rgba(120,60,255,A)', 0.15); ctx.globalCompositeOperation = 'source-over';
  },
  digits(ctx, W, H, t) {
    ctx.fillStyle = '#010a05'; ctx.fillRect(0, 0, W, H);
    const D = '๐๑๒๓๔๕๖๗๘๙', fs = 30, cols = Math.ceil(W / fs), r = rng(55);
    ctx.font = `${fs}px "Kanit", sans-serif`; ctx.textAlign = 'center';
    for (let c = 0; c < cols; c++) {
      const sp = 3 + 6 * r(), len = 8 + (r() * 18 | 0), head = ((t * sp + r() * 60) % (H / fs + len + 10));
      for (let k = 0; k < len; k++) {
        const row = Math.floor(head) - k; if (row < 0) continue;
        const ch = D[(c * 7 + row * 3 + Math.floor(t * 2 + c)) % 10];
        ctx.fillStyle = k === 0 ? 'rgba(220,255,230,.95)' : `rgba(40,255,120,${0.75 * (1 - k / len)})`;
        ctx.fillText(ch, c * fs + fs / 2, row * fs);
      }
    }
  },
  lava(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#2a0033'], [1, '#5a0b2e']]);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const x = W * (0.12 + 0.76 * (0.5 + 0.5 * Math.sin(t * 0.13 + i * 2.1))), y = H * (0.5 + 0.45 * Math.sin(t * (0.09 + i * 0.012) + i * 1.3)), rr = 160 + 110 * Math.sin(t * 0.3 + i);
      softDot(ctx, x, y, rr, i % 2 ? 'rgba(255,90,40,A)' : 'rgba(255,40,140,A)', 0.55);
      softDot(ctx, x, y, rr * 0.45, 'rgba(255,210,120,A)', 0.35);
    }
    ctx.globalCompositeOperation = 'source-over';
    lyricShade(ctx, W, H, 0.4);
  },
  dunes(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#050818'], [0.6, '#1a1840'], [1, '#3b2a4a']]);
    ctx.drawImage(stars('du-st', W, H, 500, 0.75), 0, 0);
    twinkle(ctx, W, H, t, 30, 9, 0.6);
    for (let k = 0; k < 2; k++) { // shooting stars
      const cyc = 5 + k * 2.3, a = ((t + k * 3) % cyc) / cyc; if (a > 0.25) continue;
      const n = Math.floor((t + k * 3) / cyc), r = rng(n * 7 + k), x0 = W * (0.2 + 0.7 * r()), y0 = H * 0.1 * (1 + r()), p = a / 0.25;
      const x = x0 - p * 500, y = y0 + p * 260, g = ctx.createLinearGradient(x, y, x + 160, y - 83);
      g.addColorStop(0, `rgba(255,255,255,${1 - p})`); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 160, y - 83); ctx.stroke();
    }
    softDot(ctx, W * 0.25, H * 0.3, 200, 'rgba(255,235,200,A)', 0.2); ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.arc(W * 0.25, H * 0.3, 54, 0, TAU); ctx.fill();
    ctx.drawImage(layer('du-dn', W, H, (g, w, h) => {
      [[0.72, '#4a3558', 90, 0.0016], [0.8, '#33244a', 70, 0.0024], [0.9, '#1d1430', 50, 0.0033]].forEach(([y0, col, amp, k], i) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, h * y0 + amp * Math.sin(x * k + i * 2)); g.lineTo(w, h); g.fill();
      });
    }), 0, 0);
  },
});
/* ================= illustrated scenes, in the style of photo karaoke backgrounds (v3.8) ================= */
function mountains(g, w, h, y0, amp, col, seed, step = 40) {
  const r = rng(seed); g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
  let y = y0; for (let x = 0; x <= w + step; x += step) { y += (r() - 0.5) * amp * 0.5; y = Math.max(y0 - amp, Math.min(y0 + amp * 0.4, y)); g.lineTo(x, y); }
  g.lineTo(w, h); g.closePath(); g.fill();
}
function palm(ctx, x, y, h, lean, sway, dark) {
  // trunk
  ctx.strokeStyle = dark ? '#1b120c' : '#6b4a2c'; ctx.lineCap = 'round';
  const tx = x + lean * h, ty = y - h;
  for (let i = 0; i < 12; i++) { const a = i / 12, b = (i + 1) / 12; ctx.lineWidth = 26 - 14 * a; ctx.beginPath(); ctx.moveTo(x + lean * h * a * a, y - h * a); ctx.lineTo(x + lean * h * b * b, y - h * b); ctx.stroke(); }
  // fronds
  for (let k = 0; k < 9; k++) {
    const ang = -Math.PI + (k / 8) * Math.PI + Math.sin(sway + k) * 0.06, len = h * (0.42 + 0.1 * Math.sin(k * 3)), droop = len * 0.45;
    const ex = tx + Math.cos(ang) * len, ey = ty + Math.sin(ang) * len * 0.55 + droop;
    ctx.strokeStyle = dark ? '#0f1a0f' : (k % 2 ? '#2f6b2a' : '#3e8a35'); ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + Math.cos(ang) * len * 0.55, ty + Math.sin(ang) * len * 0.5 - droop * 0.4, ex, ey); ctx.stroke();
    ctx.lineWidth = 3; // leaflets
    for (let j = 1; j < 9; j++) { const p = j / 9, px = tx + (ex - tx) * p, py = ty + (ey - ty) * p - Math.sin(p * Math.PI) * droop * 0.35, nl = 34 * (1 - p * 0.6);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + nl * Math.cos(ang + 1.9), py + nl * Math.sin(ang + 1.9) + 12); ctx.moveTo(px, py); ctx.lineTo(px + nl * Math.cos(ang - 1.9), py + nl * Math.sin(ang - 1.9) + 12); ctx.stroke(); }
  }
}
function deck(g, w, h, y0, c1, c2) {
  // wooden deck in perspective, glossy
  const gr = g.createLinearGradient(0, y0, 0, h); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, y0, w, h - y0);
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
  for (let i = -24; i <= 24; i++) { g.beginPath(); g.moveTo(w / 2 + i * 26, y0); g.lineTo(w / 2 + i * 150, h); g.stroke(); }
  for (let k = 1; k < 9; k++) { const y = y0 + (h - y0) * Math.pow(k / 9, 1.8); g.strokeStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
}
function lantern(ctx, x, y, s, t, i) {
  const fl = 0.8 + 0.2 * Math.sin(t * 7 + i * 2.3) * Math.sin(t * 3.1 + i);
  ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - s * 2.2); ctx.lineTo(x, y - s); ctx.stroke();
  softDot(ctx, x, y, s * 4.5, 'rgba(255,170,70,A)', 0.35 * fl);
  ctx.fillStyle = `rgba(255,${190 + 30 * fl | 0},110,1)`; ctx.beginPath(); ctx.ellipse(x, y, s * 0.8, s, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a2412'; ctx.fillRect(x - s * 0.5, y - s * 1.08, s, s * 0.18); ctx.fillRect(x - s * 0.5, y + s * 0.9, s, s * 0.18);
}
function stripesReflect(ctx, src, W, H, y0, t, alpha, amp = 6, step = 4) {
  // water reflection: flip the picture above y0 and ripple it in thin strips
  const hh = H - y0, k = src.height / H;
  ctx.save(); ctx.globalAlpha = alpha;
  for (let y = 0; y < hh; y += step) {
    const off = Math.sin(y * 0.09 + t * 2.2) * amp * (0.3 + y / hh), sy = y0 - (y + step) * (y0 / hh) * 0.98;
    ctx.drawImage(src, 0, Math.max(0, sy) * k, src.width, step * (y0 / hh) * k, off, y0 + y, W, step + 0.5);
  }
  ctx.restore();
}
Object.assign(SCENES, {
  concert(ctx, W, H, t) {
    const fy = H * 0.72;
    ctx.drawImage(layer('cc-bg', W, H, (g, w, h) => {
      grad(g, w, h, [[0, '#07020f'], [0.7, '#1a0630'], [1, '#05010a']]);
      // LED wall
      for (let y = h * 0.18; y < fy - 30; y += 18) for (let x = w * 0.18; x < w * 0.82; x += 18) { g.fillStyle = 'rgba(40,60,160,.35)'; g.fillRect(x, y, 14, 14); }
      // truss
      g.strokeStyle = '#4a4f5c'; g.lineWidth = 4;
      const tr = (x1, y1, x2, y2, n) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
      for (const yy of [h * 0.06, h * 0.11]) tr(0, yy, w, yy);
      for (let x = 0; x < w; x += 40) { tr(x, h * 0.06, x + 40, h * 0.11); tr(x + 40, h * 0.06, x, h * 0.11); }
      for (const xx of [w * 0.08, w * 0.92]) { tr(xx - 20, h * 0.06, xx - 20, fy); tr(xx + 20, h * 0.06, xx + 20, fy); for (let y = h * 0.06; y < fy; y += 40) { tr(xx - 20, y, xx + 20, y + 40); tr(xx + 20, y, xx - 20, y + 40); } }
      // speaker stacks
      for (const sx of [w * 0.12, w * 0.8]) for (let k = 0; k < 3; k++) { g.fillStyle = '#0d0d12'; g.fillRect(sx, fy - 70 - k * 70, w * 0.08, 66); g.fillStyle = '#1c1c24'; g.beginPath(); g.arc(sx + w * 0.04, fy - 37 - k * 70, 22, 0, TAU); g.fill(); }
      // glossy floor
      const fl = g.createLinearGradient(0, fy, 0, h); fl.addColorStop(0, '#2a1240'); fl.addColorStop(1, '#050208'); g.fillStyle = fl; g.fillRect(0, fy, w, h - fy);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, fy, w, 3);
    }), 0, 0);
    // LED wall colour wave
    ctx.globalCompositeOperation = 'lighter';
    const wv = ctx.createLinearGradient(W * 0.18 + Math.sin(t * 0.5) * W * 0.3, 0, W * 0.82 + Math.sin(t * 0.5) * W * 0.3, 0);
    wv.addColorStop(0, 'rgba(255,40,180,.25)'); wv.addColorStop(0.5, 'rgba(40,180,255,.3)'); wv.addColorStop(1, 'rgba(140,60,255,.25)');
    ctx.fillStyle = wv; ctx.fillRect(W * 0.18, H * 0.18, W * 0.64, fy - 30 - H * 0.18);
    const cols = ['255,60,200', '60,180,255', '170,80,255', '60,255,220', '255,90,90', '90,120,255'];
    const beam = (ox, a, col, al, flip) => { const sp = 0.05, L = H * 1.3; const g = ctx.createLinearGradient(ox, H * 0.1, ox + Math.cos(a) * L, H * 0.1 + Math.sin(a) * L); g.addColorStop(0, `rgba(${col},${al})`); g.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ox, H * 0.1); ctx.lineTo(ox + Math.cos(a - sp) * L, H * 0.1 + Math.sin(a - sp) * L); ctx.lineTo(ox + Math.cos(a + sp) * L, H * 0.1 + Math.sin(a + sp) * L); ctx.fill(); };
    for (let i = 0; i < 8; i++) {
      const ox = W * (0.14 + i * 0.103), a = Math.PI / 2 + Math.sin(t * (0.55 + i * 0.05) + i * 1.7) * 0.5;
      beam(ox, a, cols[i % 6], 0.34);
      softDot(ctx, ox, H * 0.115, 26, `rgba(${cols[i % 6]},A)`, 0.9);
    }
    // the beams' glow on the glossy floor
    for (let i = 0; i < 8; i++) { const ox = W * (0.14 + i * 0.103), a = Math.PI / 2 + Math.sin(t * (0.55 + i * 0.05) + i * 1.7) * 0.5, hitx = ox + (fy - H * 0.1) / Math.tan(a); softDot(ctx, hitx, fy + 30, 120, `rgba(${cols[i % 6]},A)`, 0.25); }
    ctx.globalCompositeOperation = 'source-over';
    lyricShade(ctx, W, H, 0.45);
  },
  micstage(ctx, W, H, t) {
    ctx.drawImage(layer('ms-bg', W, H, (g, w, h) => { grad(g, w, h, [[0, '#120804'], [0.6, '#2a1206'], [1, '#080402']]); const sp = g.createRadialGradient(w * 0.7, -h * 0.1, 0, w * 0.7, h * 0.4, h); sp.addColorStop(0, 'rgba(255,190,120,.35)'); sp.addColorStop(1, 'rgba(255,150,80,0)'); g.fillStyle = sp; g.fillRect(0, 0, w, h); }), 0, 0);
    // drifting warm bokeh
    ctx.globalCompositeOperation = 'lighter'; const r = rng(61);
    for (let i = 0; i < 26; i++) { const x = W * r() + 40 * Math.sin(t * 0.15 + i), y = H * 0.55 * r() + 20 * Math.cos(t * 0.2 + i), s = 30 + 70 * r(); softDot(ctx, x, y, s, i % 4 ? 'rgba(255,170,80,A)' : 'rgba(255,220,150,A)', 0.18 + 0.12 * Math.sin(t * 0.8 + i * 2)); }
    // golden light ribbons
    for (let k = 0; k < 3; k++) { ctx.strokeStyle = `rgba(255,${190 - k * 30},${90 - k * 20},${0.5 - k * 0.12})`; ctx.lineWidth = 3 - k * 0.6; ctx.shadowColor = '#ffb050'; ctx.shadowBlur = 14; ctx.beginPath();
      for (let x = 0; x <= W; x += 16) ctx.lineTo(x, H * (0.74 + k * 0.03) + 60 * Math.sin(x * 0.0028 + t * 0.6 + k) * Math.sin(x * 0.0011 + k)); ctx.stroke(); }
    ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'source-over';
    // vintage microphone on a stand (right side)
    ctx.drawImage(layer('ms-mic', W, H, (g, w, h) => {
      const cx = w * 0.78, cy = h * 0.42, R = h * 0.17;
      g.strokeStyle = '#1a1410'; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy + R * 1.4); g.lineTo(cx, h * 0.95); g.stroke();
      g.lineWidth = 10; g.beginPath(); g.moveTo(cx - 140, h * 0.97); g.lineTo(cx + 140, h * 0.97); g.stroke();
      const body = g.createLinearGradient(cx - R, 0, cx + R, 0); body.addColorStop(0, '#5a4a3a'); body.addColorStop(0.35, '#f5e6c8'); body.addColorStop(0.55, '#c9b28a'); body.addColorStop(1, '#3a2c20');
      g.fillStyle = body; g.beginPath(); g.ellipse(cx, cy, R * 0.72, R, 0, 0, TAU); g.fill();
      g.save(); g.beginPath(); g.ellipse(cx, cy, R * 0.72, R, 0, 0, TAU); g.clip(); g.strokeStyle = 'rgba(40,30,20,.45)'; g.lineWidth = 2;
      for (let y = cy - R; y < cy + R; y += 9) { g.beginPath(); g.moveTo(cx - R, y); g.lineTo(cx + R, y); g.stroke(); }
      for (let x = cx - R; x < cx + R; x += 9) { g.beginPath(); g.moveTo(x, cy - R); g.lineTo(x, cy + R); g.stroke(); } g.restore();
      g.fillStyle = '#d8c39c'; g.fillRect(cx - R * 0.75, cy - 6, R * 1.5, 12);
      g.strokeStyle = '#8a7556'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - R * 0.9, cy + R * 0.2); g.quadraticCurveTo(cx, cy + R * 1.6, cx + R * 0.9, cy + R * 0.2); g.stroke();
      softDot(g, cx - R * 0.25, cy - R * 0.4, R * 0.5, 'rgba(255,255,240,A)', 0.4);
    }), 0, 0);
    softDot(ctx, W * 0.78 - H * 0.04, H * 0.35, 50, 'rgba(255,255,230,A)', 0.25 + 0.2 * Math.sin(t * 1.3));
    lyricShade(ctx, W, H, 0.45);
  },
  tropic(ctx, W, H, t) {
    const hz = H * 0.5, sand = H * 0.74;
    ctx.drawImage(layer('tp-bg', W, H, (g, w, h) => {
      grad(g, w, hz, [[0, '#2f7fd8'], [0.6, '#79b8f0'], [1, '#cfe8ff']]);
      const r = rng(71); for (let i = 0; i < 40; i++) { const x = w * r(), y = hz * (0.15 + 0.5 * r()); softDot(g, x, y, 40 + 60 * r(), 'rgba(255,255,255,A)', 0.5); }
      mountains(g, w, hz + 2, hz - 30, 60, '#3d7a6a', 72, 30);
      const sea = g.createLinearGradient(0, hz, 0, sand); sea.addColorStop(0, '#0f9fb8'); sea.addColorStop(0.6, '#2fd0d0'); sea.addColorStop(1, '#8ff0e0'); g.fillStyle = sea; g.fillRect(0, hz, w, sand - hz);
      const sd = g.createLinearGradient(0, sand, 0, h); sd.addColorStop(0, '#f3e1b3'); sd.addColorStop(1, '#d9b97e'); g.fillStyle = sd; g.fillRect(0, sand, w, h - sand);
    }), 0, 0);
    // sun glitter on the sea
    const r = rng(73); ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 70; i++) { const x = W * (0.3 + 0.4 * r()), y = hz + (sand - hz) * r(), a = Math.sin(t * 3 + i * 7); if (a > 0.6) ctx.fillRect(x, y, 10 + 20 * r(), 2); }
    // waves washing up the beach
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.18 + k / 3) % 1, y = sand - 10 + Math.sin(ph * Math.PI) * 70, a = Math.sin(ph * Math.PI);
      ctx.fillStyle = `rgba(255,255,255,${0.55 * a})`; ctx.beginPath(); ctx.moveTo(0, sand);
      for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y + 10 * Math.sin(x * 0.01 + k * 2 + t)); ctx.lineTo(W, sand); ctx.fill();
    }
    palm(ctx, W * 0.06, H * 1.02, H * 0.78, 0.35, t * 0.8, false);
    palm(ctx, W * 0.15, H * 1.05, H * 0.55, 0.15, t * 0.8 + 1, false);
    lyricShade(ctx, W, H, 0.55);
  },
  ricefield(ctx, W, H, t) {
    const hz = H * 0.46, dk = H * 0.78;
    ctx.drawImage(layer('rf-bg', W, H, (g, w, h) => {
      grad(g, w, hz, [[0, '#3a3f7a'], [0.45, '#e08a5a'], [1, '#ffd38a']]);
      softDot(g, w * 0.55, hz - 30, 300, 'rgba(255,220,150,A)', 0.6); g.fillStyle = '#fff0c8'; g.beginPath(); g.arc(w * 0.55, hz - 30, 70, 0, TAU); g.fill();
      mountains(g, w, hz + 4, hz - 40, 70, '#7a5a7a', 81, 50); mountains(g, w, hz + 4, hz - 10, 40, '#5a4a6a', 82, 40);
      const f = g.createLinearGradient(0, hz, 0, dk); f.addColorStop(0, '#9aa040'); f.addColorStop(1, '#4f7a22'); g.fillStyle = f; g.fillRect(0, hz, w, dk - hz);
      g.strokeStyle = 'rgba(40,60,10,.35)'; g.lineWidth = 2; for (let k = 0; k < 22; k++) { const y = hz + (dk - hz) * Math.pow(k / 22, 1.6); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      // little hut on stilts
      const hx = w * 0.3, hy = hz + 40; g.fillStyle = '#2a1a12'; g.fillRect(hx - 50, hy - 40, 100, 34); g.beginPath(); g.moveTo(hx - 75, hy - 38); g.lineTo(hx, hy - 90); g.lineTo(hx + 75, hy - 38); g.fill(); for (const px of [-40, -10, 20, 40]) g.fillRect(hx + px, hy - 6, 5, 26);
      deck(g, w, h, dk, '#8a5a34', '#3a2210');
      // sala frame: posts and roof edge
      g.fillStyle = '#2a170c'; g.fillRect(0, 0, w * 0.035, h); g.fillRect(w * 0.965, 0, w * 0.035, h);
      g.fillStyle = '#3a2210'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.07); for (let x = w; x >= 0; x -= 30) g.lineTo(x, h * 0.07 + (x / 30 % 2 ? 10 : 0)); g.fill();
    }), 0, 0);
    // wind rippling over the rice
    const wx = ((t * 120) % (W + 800)) - 400, wg = ctx.createLinearGradient(wx - 300, 0, wx + 300, 0);
    wg.addColorStop(0, 'rgba(255,240,170,0)'); wg.addColorStop(0.5, 'rgba(255,240,170,.18)'); wg.addColorStop(1, 'rgba(255,240,170,0)'); ctx.fillStyle = wg; ctx.fillRect(0, hz, W, dk - hz);
    // the sky reflected on the glossy deck
    softDot(ctx, W * 0.55, dk + 60, 260, 'rgba(255,200,120,A)', 0.25 + 0.05 * Math.sin(t));
    // birds
    ctx.strokeStyle = 'rgba(40,20,30,.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const x = ((t * 40 + i * 70) % (W + 200)) - 100, y = H * 0.18 + i * 14 + 6 * Math.sin(t * 2 + i), f = 8 * Math.sin(t * 8 + i); ctx.beginPath(); ctx.moveTo(x - 12, y - f); ctx.lineTo(x, y); ctx.lineTo(x + 12, y - f); ctx.stroke(); }
    for (let i = 0; i < 5; i++) lantern(ctx, W * (0.12 + i * 0.19), H * 0.17 + (i % 2) * 16, 16, t, i);
    lyricShade(ctx, W, H, 0.5);
  },
  mistmt(ctx, W, H, t) {
    ctx.drawImage(layer('mm-sky', W, H, (g, w, h) => {
      grad(g, w, h, [[0, '#3b5d9a'], [0.35, '#f2b98a'], [0.5, '#ffe2b0'], [1, '#2d4f74']]);
      softDot(g, w * 0.3, h * 0.42, 320, 'rgba(255,230,170,A)', 0.7); g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(w * 0.3, h * 0.42, 54, 0, TAU); g.fill();
    }), 0, 0);
    const layers = [[0.48, 50, '#7f8fb8', 91], [0.56, 60, '#5f73a3', 92], [0.64, 70, '#455b8a', 93], [0.74, 80, '#2f4570', 94], [0.86, 70, '#1b2b4c', 95]];
    const mist = layer('mm-mist', 1024, 120, (g, w, h) => { const r = rng(5); for (let i = 0; i < 40; i++) softDot(g, w * r(), h * (0.3 + 0.4 * r()), 60 + 80 * r(), 'rgba(255,255,255,A)', 0.35); });
    // all ridges in one cached picture, with soft mist baked between them
    ctx.drawImage(layer('mm-all', W, H, (g, w, h) => layers.forEach(([y, amp, col, seed], i) => {
      mountains(g, w, h, h * y, amp, col, seed, 36);
      if (i < 4) { const mg = g.createLinearGradient(0, h * y + 10, 0, h * y + 90); mg.addColorStop(0, 'rgba(235,240,255,.55)'); mg.addColorStop(1, 'rgba(235,240,255,0)'); g.fillStyle = mg; g.fillRect(0, h * y + 10, w, 80); }
    })), 0, 0);
    // drifting mist bands
    layers.slice(0, 4).forEach(([y], i) => { const off = (t * (8 + i * 6)) % 1024; for (let x = -off; x < W; x += 1024) ctx.drawImage(mist, x, H * y - 10, 1024, 120); });
    lyricShade(ctx, W, H, 0.4);
  },
  golddesert(ctx, W, H, t) {
    const hz = H * 0.55;
    grad(ctx, W, H, [[0, '#5a2a5a'], [0.28, '#e0703a'], [0.55, '#ffc070'], [1, '#8a3a18']]);
    const sy = hz - 60, wob = Math.sin(t * 3) * 2;
    softDot(ctx, W * 0.5, sy, 420, 'rgba(255,190,110,A)', 0.55);
    ctx.fillStyle = '#fff0c0'; ctx.beginPath(); ctx.ellipse(W * 0.5, sy, 95 + wob, 95 - wob, 0, 0, TAU); ctx.fill();
    ctx.drawImage(layer('gd-dn', W, H, (g, w, h) => {
      [[0.55, '#c0602e', 50, 0.0018, 1], [0.66, '#a84a22', 80, 0.0022, 2], [0.8, '#8a3a18', 90, 0.0016, 3], [0.94, '#6a2a10', 70, 0.0026, 4]].forEach(([y0, col, amp, k, s]) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * y0 + amp * Math.sin(x * k + s) + amp * 0.3 * Math.sin(x * k * 3 + s)); g.lineTo(w, h); g.fill();
        g.strokeStyle = 'rgba(255,200,140,.18)'; g.lineWidth = 2; // wind ripples
        for (let r = 1; r < 8; r++) { g.beginPath(); for (let x = 0; x <= w; x += 12) g.lineTo(x, h * y0 + amp * Math.sin(x * k + s) + r * 14 + 4 * Math.sin(x * 0.02 + r)); g.stroke(); }
      });
    }), 0, 0);
    const r = rng(101); ctx.fillStyle = 'rgba(255,220,170,.5)';
    for (let i = 0; i < 70; i++) { const x = (W * r() + t * (40 + 60 * r())) % W, y = hz + (H - hz) * r() + 10 * Math.sin(t + i); ctx.fillRect(x, y, 2, 2); }
    lyricShade(ctx, W, H, 0.45);
  },
  cityriver(ctx, W, H, t) {
    const wy = H * 0.64;
    const sky = layer('cr-sky', W, H, (g, w, h) => {
      grad(g, w, wy, [[0, '#0b0a2a'], [0.6, '#3a1a5a'], [1, '#c04a8a']]);
      const r = rng(111); let x = 0;
      while (x < w) { const bw = 40 + 80 * r(), bh = wy * (0.18 + 0.45 * r() * (1 - Math.abs(x / w - 0.6))); g.fillStyle = '#0a0a1c'; g.fillRect(x, wy - bh, bw, bh);
        for (let yy = wy - bh + 10; yy < wy - 8; yy += 14) for (let xx = x + 6; xx < x + bw - 6; xx += 10) if (r() < 0.45) { g.fillStyle = ['rgba(255,220,140,.85)', 'rgba(120,220,255,.85)', 'rgba(255,90,200,.8)'][(r() * 3) | 0]; g.fillRect(xx, yy, 4, 6); }
        x += bw + 3; }
      // cable bridge
      g.strokeStyle = 'rgba(160,120,255,.9)'; g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.05, wy - 30); g.quadraticCurveTo(w * 0.5, wy - 200, w * 0.95, wy - 30); g.stroke();
      g.strokeStyle = 'rgba(160,120,255,.4)'; g.lineWidth = 1.5; for (let k = 1; k < 30; k++) { const x2 = w * (0.05 + 0.9 * k / 30), p = k / 30, yc = (1 - p) * (1 - p) * (wy - 30) + 2 * (1 - p) * p * (wy - 200) + p * p * (wy - 30); g.beginPath(); g.moveTo(x2, yc); g.lineTo(x2, wy - 26); g.stroke(); }
      g.fillStyle = '#1a1030'; g.fillRect(0, wy - 28, w, 6);
    });
    ctx.drawImage(sky, 0, 0);
    ctx.fillStyle = '#05041a'; ctx.fillRect(0, wy, W, H - wy);
    stripesReflect(ctx, sky, W, H, wy, t, 0.55, 8, 5);
    // bridge lights chase
    for (let k = 0; k < 30; k++) { const p = k / 30, x = W * (0.05 + 0.9 * p), y = (1 - p) * (1 - p) * (wy - 30) + 2 * (1 - p) * p * (wy - 200) + p * p * (wy - 30); softDot(ctx, x, y, 10, 'rgba(220,180,255,A)', 0.4 + 0.5 * Math.max(0, Math.sin(t * 3 - k * 0.5))); }
    lyricShade(ctx, W, H, 0.35);
  },
  bamboo(ctx, W, H, t) {
    ctx.drawImage(layer('bb-bg', W, H, (g, w, h) => {
      grad(g, w, h, [[0, '#d8f0c0'], [0.4, '#7fb860'], [1, '#1f3a18']]);
      const r = rng(121);
      for (let row = 0; row < 3; row++) for (let i = 0; i < 26 - row * 6; i++) {
        const x = w * r(), bw = 10 + row * 12 + 8 * r(), shade = ['rgba(90,140,60,.55)', 'rgba(50,100,40,.8)', '#1e4a1c'][row];
        g.fillStyle = shade; g.fillRect(x, 0, bw, h);
        g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = r() * 120; y < h; y += 110 + 40 * r()) g.fillRect(x - 1, y, bw + 2, 4);
        g.fillStyle = 'rgba(255,255,220,.12)'; g.fillRect(x + bw * 0.2, 0, bw * 0.15, h);
      }
      // stone path
      g.fillStyle = '#6a6a5a'; g.beginPath(); g.moveTo(w * 0.47, h * 0.62); g.lineTo(w * 0.53, h * 0.62); g.lineTo(w * 0.72, h); g.lineTo(w * 0.28, h); g.fill();
      g.strokeStyle = 'rgba(30,30,20,.4)'; g.lineWidth = 2; for (let k = 1; k < 12; k++) { const p = Math.pow(k / 12, 1.5), y = h * 0.62 + (h * 0.38) * p, hw = w * (0.03 + 0.19 * p); g.beginPath(); g.moveTo(w / 2 - hw, y); g.lineTo(w / 2 + hw, y); g.stroke(); }
      g.fillStyle = '#2a1a0e'; g.fillRect(w * 0.16, h * 0.55, 10, h * 0.4); g.fillRect(w * 0.16 - 22, h * 0.55, 54, 46);
    }), 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { const x = W * (0.25 + i * 0.1) + 40 * Math.sin(t * 0.2 + i), a = 0.07 + 0.04 * Math.sin(t * 0.5 + i); ctx.fillStyle = `rgba(255,255,200,${a})`; ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x + 70, -10); ctx.lineTo(x + 330, H); ctx.lineTo(x + 170, H); ctx.fill(); }
    softDot(ctx, W * 0.16 + 5, H * 0.55 + 23, 60, 'rgba(255,190,90,A)', 0.5 + 0.1 * Math.sin(t * 6));
    const r = rng(123); for (let i = 0; i < 40; i++) softDot(ctx, W * r() + 30 * Math.sin(t * 0.4 + i), H * r() + 20 * Math.cos(t * 0.3 + i), 4, 'rgba(255,255,210,A)', 0.4 + 0.3 * Math.sin(t * 2 + i));
    ctx.globalCompositeOperation = 'source-over';
    lyricShade(ctx, W, H, 0.5);
  },
  lakecafe(ctx, W, H, t) {
    const hz = H * 0.52, dk = H * 0.74;
    ctx.drawImage(layer('lc-bg', W, H, (g, w, h) => {
      grad(g, w, hz, [[0, '#1c2a5a'], [0.6, '#c06a7a'], [1, '#ffb27a']]);
      mountains(g, w, hz + 2, hz - 30, 50, '#3a3a5a', 131, 40);
      const r = rng(132); for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,220,150,.8)'; g.fillRect(w * r(), hz - 6 - 14 * r(), 2, 2); }
      const lk = g.createLinearGradient(0, hz, 0, dk); lk.addColorStop(0, '#d0808a'); lk.addColorStop(1, '#2a2a4a'); g.fillStyle = lk; g.fillRect(0, hz, w, dk - hz);
      deck(g, w, h, dk, '#7a4a2a', '#2a160a');
      g.fillStyle = '#1a0f08'; g.fillRect(0, dk - 46, w, 6); for (let x = 0; x < w; x += 60) g.fillRect(x, dk - 46, 6, 46); // railing
      // tables and chairs
      for (const tx of [w * 0.22, w * 0.78]) { g.fillStyle = '#140a05'; g.fillRect(tx - 60, dk + 40, 120, 10); g.fillRect(tx - 4, dk + 50, 8, 70); for (const c of [-110, 90]) { g.fillRect(tx + c, dk + 30, 20, 90); g.fillRect(tx + c, dk + 70, 40, 8); } }
      for (const px of [w * 0.04, w * 0.96]) { g.fillStyle = '#163018'; g.beginPath(); g.arc(px, dk - 60, 90, 0, TAU); g.fill(); g.fillStyle = '#2a1a10'; g.fillRect(px - 40, dk - 10, 80, 60); }
    }), 0, 0);
    for (let i = 0; i < 40; i++) { const r = rng(140 + i); ctx.fillStyle = 'rgba(255,220,170,.5)'; if (Math.sin(t * 2 + i * 1.3) > 0.4) ctx.fillRect(W * r(), hz + (dk - hz - 50) * r(), 14 + 30 * r(), 2); }
    // string lights
    for (let s = 0; s < 2; s++) {
      const y0 = H * (0.06 + s * 0.05), sag = 70;
      ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2; ctx.beginPath();
      for (let x = 0; x <= W; x += 20) { const p = (x % (W / 3)) / (W / 3); ctx.lineTo(x, y0 + sag * 4 * p * (1 - p)); } ctx.stroke();
      for (let k = 0; k < 24; k++) { const x = (k + 0.5) * W / 24, p = (x % (W / 3)) / (W / 3), y = y0 + sag * 4 * p * (1 - p) + 8; softDot(ctx, x, y, 22, 'rgba(255,200,110,A)', 0.4 + 0.25 * Math.sin(t * 4 + k * 1.7 + s)); ctx.fillStyle = '#fff2c8'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); }
    }
    lyricShade(ctx, W, H, 0.45);
  },
  jazzbar(ctx, W, H, t) {
    ctx.drawImage(layer('jz-bg', W, H, (g, w, h) => {
      for (let x = 0; x < w; x += 60) { const f = g.createLinearGradient(x, 0, x + 60, 0); f.addColorStop(0, '#3a0610'); f.addColorStop(0.5, '#8a1424'); f.addColorStop(1, '#3a0610'); g.fillStyle = f; g.fillRect(x, 0, 60, h * 0.72); }
      const fl = g.createLinearGradient(0, h * 0.72, 0, h); fl.addColorStop(0, '#3a1e10'); fl.addColorStop(1, '#0a0503'); g.fillStyle = fl; g.fillRect(0, h * 0.72, w, h * 0.28);
      // grand piano (right)
      g.fillStyle = '#050304'; g.beginPath(); g.moveTo(w * 0.66, h * 0.62); g.lineTo(w * 0.92, h * 0.58); g.quadraticCurveTo(w * 0.97, h * 0.62, w * 0.93, h * 0.68); g.lineTo(w * 0.66, h * 0.7); g.fill();
      g.beginPath(); g.moveTo(w * 0.7, h * 0.6); g.lineTo(w * 0.88, h * 0.36); g.lineTo(w * 0.9, h * 0.38); g.lineTo(w * 0.74, h * 0.61); g.fill();
      for (const lx of [0.68, 0.78, 0.9]) g.fillRect(w * lx, h * 0.68, 10, h * 0.12);
      // double bass + mic stand (left)
      g.beginPath(); g.ellipse(w * 0.22, h * 0.66, 60, 90, -0.1, 0, TAU); g.fill(); g.beginPath(); g.ellipse(w * 0.23, h * 0.52, 44, 60, -0.1, 0, TAU); g.fill(); g.fillRect(w * 0.235, h * 0.18, 10, h * 0.32);
      g.strokeStyle = '#050304'; g.lineWidth = 6; g.beginPath(); g.moveTo(w * 0.42, h * 0.8); g.lineTo(w * 0.42, h * 0.42); g.stroke(); g.fillRect(w * 0.42 - 14, h * 0.38, 28, 40);
    }), 0, 0);
    // warm spotlight with dust
    ctx.globalCompositeOperation = 'lighter';
    const sx = W * 0.45; const sg = ctx.createLinearGradient(0, 0, 0, H * 0.8); sg.addColorStop(0, 'rgba(255,210,150,.28)'); sg.addColorStop(1, 'rgba(255,210,150,.03)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(sx - 40, 0); ctx.lineTo(sx + 40, 0); ctx.lineTo(sx + 260, H * 0.8); ctx.lineTo(sx - 260, H * 0.8); ctx.fill();
    softDot(ctx, sx, H * 0.8, 300, 'rgba(255,200,130,A)', 0.3);
    const r = rng(151); for (let i = 0; i < 50; i++) { const p = r(), y = H * 0.8 * ((p + t * 0.02 * (0.5 + r())) % 1), x = sx + (r() - 0.5) * 2 * (40 + 220 * y / (H * 0.8)); softDot(ctx, x, y, 3, 'rgba(255,240,210,A)', 0.5 * Math.abs(Math.sin(t + i))); }
    for (let i = 0; i < 6; i++) softDot(ctx, W * (0.08 + i * 0.17), H * 0.86, 40, 'rgba(255,170,90,A)', 0.25 + 0.1 * Math.sin(t * 2 + i)); // table lamps
    ctx.globalCompositeOperation = 'source-over';
    lyricShade(ctx, W, H, 0.45);
  },
  boatlake(ctx, W, H, t) {
    const hz = H * 0.5;
    const top = layer('bl-top', W, H, (g, w, h) => {
      grad(g, w, hz, [[0, '#2b2a6a'], [0.5, '#d86a5a'], [1, '#ffc27a']]);
      softDot(g, w * 0.5, hz - 20, 300, 'rgba(255,210,140,A)', 0.6); g.fillStyle = '#fff0c4'; g.beginPath(); g.arc(w * 0.5, hz - 20, 66, 0, TAU); g.fill();
      mountains(g, w, hz + 1, hz - 50, 80, '#5a3a5a', 161, 50); mountains(g, w, hz + 1, hz - 15, 40, '#3a2a48', 162, 40);
    });
    ctx.drawImage(top, 0, 0, W, hz + 1, 0, 0, W, hz + 1);
    const wg = ctx.createLinearGradient(0, hz, 0, H); wg.addColorStop(0, '#c86a5a'); wg.addColorStop(1, '#1e1a3a'); ctx.fillStyle = wg; ctx.fillRect(0, hz, W, H - hz);
    stripesReflect(ctx, top, W, H, hz, t, 0.45, 5, 6);
    for (let i = 0; i < 40; i++) { const y = hz + 8 + i * i * 0.28, w = 50 + i * 7 + 20 * Math.sin(t * 2 + i); ctx.fillStyle = `rgba(255,214,150,${0.45 - i * 0.01})`; ctx.fillRect(W / 2 - w / 2 + 15 * Math.sin(t + i), y, w, 3); }
    // long-tail boat bobbing
    const by = H * 0.8 + 6 * Math.sin(t * 1.2), bx = W * 0.32 + 30 * Math.sin(t * 0.1), tilt = 0.02 * Math.sin(t * 1.2 + 1);
    ctx.save(); ctx.translate(bx, by); ctx.rotate(tilt); ctx.fillStyle = '#150a08';
    ctx.beginPath(); ctx.moveTo(-260, -30); ctx.quadraticCurveTo(-120, 22, 160, 10); ctx.lineTo(240, -40); ctx.quadraticCurveTo(60, -4, -260, -30); ctx.fill();
    ctx.fillRect(-60, -70, 110, 40); ctx.beginPath(); ctx.moveTo(-80, -70); ctx.lineTo(70, -70); ctx.lineTo(50, -86); ctx.lineTo(-60, -86); ctx.fill(); ctx.restore();
    ctx.drawImage(layer('bl-fg', W, H, (g, w, h) => {
      const r = rng(163);
      for (const [cx, cy] of [[w * 0.03, h * 0.05], [w * 0.97, h * 0.08]]) for (let i = 0; i < 70; i++) { const x = cx + (r() - 0.5) * 360, y = cy + r() * 220; g.fillStyle = r() < 0.75 ? `rgba(${220 + 35 * r() | 0},${40 + 60 * r() | 0},${120 + 60 * r() | 0},.9)` : '#1f4a20'; g.beginPath(); g.arc(x, y, 8 + 14 * r(), 0, TAU); g.fill(); }
      g.fillStyle = '#1a0e08'; for (const px of [0.86, 0.9, 0.94]) g.fillRect(w * px, h * 0.62, 12, h * 0.4);
    }), 0, 0);
    lyricShade(ctx, W, H, 0.45);
  },
  musicwave(ctx, W, H, t) {
    grad(ctx, W, H, [[0, '#020a3a'], [0.6, '#06208a'], [1, '#021040']]);
    ctx.globalCompositeOperation = 'lighter';
    const cols = ['60,140,255', '170,80,255', '40,230,255', '255,80,200'];
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = `rgba(${cols[k]},.75)`; ctx.lineWidth = 3; ctx.shadowColor = `rgb(${cols[k]})`; ctx.shadowBlur = 18; ctx.beginPath();
      for (let x = 0; x <= W; x += 12) ctx.lineTo(x, H * 0.5 + (90 + k * 20) * Math.sin(x * (0.003 + k * 0.0006) + t * (0.7 + k * 0.2) + k) * Math.sin(x * 0.0012 + t * 0.3));
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // horizon glow + small equalizer
    softDot(ctx, W / 2, H * 0.86, W * 0.45, 'rgba(60,140,255,A)', 0.25);
    ctx.fillStyle = 'rgba(120,200,255,.9)'; ctx.fillRect(0, H * 0.86, W, 2);
    for (let i = 0; i < 32; i++) { const v = 0.3 + 0.7 * Math.abs(Math.sin(t * 3 + i * 0.6) * Math.sin(t * 1.7 + i * 0.3)); ctx.fillStyle = `rgba(${cols[i % 4]},.6)`; ctx.fillRect(W * 0.08 + i * 18, H * 0.86 - v * 90, 10, v * 90); ctx.fillRect(W * 0.92 - i * 18 - 10, H * 0.86 - v * 90, 10, v * 90); }
    // floating notes
    ctx.font = '48px serif'; const r = rng(171);
    for (let i = 0; i < 12; i++) { const x = W * r() + 30 * Math.sin(t * 0.5 + i), y = H - ((t * (20 + 20 * r()) + r() * H) % H); ctx.fillStyle = `rgba(${cols[i % 4]},${0.3 + 0.3 * Math.sin(t + i)})`; ctx.fillText(i % 2 ? '♪' : '♫', x, y); }
    ctx.globalCompositeOperation = 'source-over';
  },
});

/* ================= the user's own pictures, brought to life (v3.7) ================= */
export const IMAGE_FX = [
  ['auto', 'อัตโนมัติ (ซูมช้า + แสงลอย)'], ['zoom', 'ซูมช้าอย่างเดียว'], ['bokeh', 'แสงลอย'], ['sparkle', 'ประกายระยิบ'], ['petals', 'กลีบดอกไม้ร่วง'],
  ['fireflies', 'หิ่งห้อย'], ['rain', 'ฝนตก'], ['snow', 'หิมะตก'], ['beams', 'ไฟเวทีส่าย'], ['none', 'ภาพนิ่ง'],
];
let imageFx = 'auto';
export function setImageFx(fx) { imageFx = fx || 'auto'; }
const OVER = {
  bokeh(ctx, W, H, t) {
    ctx.globalCompositeOperation = 'lighter'; const r = rng(91);
    for (let i = 0; i < 34; i++) { const sp = 8 + 20 * r(), x = W * r() + 60 * Math.sin(t * 0.2 + i), y = H + 60 - ((t * sp + r() * (H + 120)) % (H + 120)); softDot(ctx, x, y, 14 + 40 * r(), i % 3 ? 'rgba(255,230,180,A)' : 'rgba(180,220,255,A)', 0.12 + 0.1 * Math.sin(t + i)); }
    ctx.globalCompositeOperation = 'source-over';
  },
  sparkle(ctx, W, H, t) {
    const r = rng(92); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 60; i++) { const x = W * r(), y = H * r() * 0.85, a = Math.max(0, Math.sin(t * (1.5 + r() * 2) + r() * 9)); if (a < 0.05) continue; const s = 6 + 10 * r();
      ctx.strokeStyle = `rgba(255,255,255,${a * 0.8})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - s * a, y); ctx.lineTo(x + s * a, y); ctx.moveTo(x, y - s * a); ctx.lineTo(x, y + s * a); ctx.stroke(); softDot(ctx, x, y, s * 0.8, 'rgba(255,250,220,A)', a * 0.5); }
    ctx.globalCompositeOperation = 'source-over';
  },
  petals(ctx, W, H, t) {
    const r = rng(93);
    for (let i = 0; i < 60; i++) {
      const sp = 30 + 45 * r(), ph = r() * 100, y = ((t * sp + ph * 40) % (H + 80)) - 40, x = (W * 1.3 + W * r() * 1.3 - ((t * sp * 0.5 + ph * 30) % (W * 1.3)) + 40 * Math.sin(t + i)) % (W * 1.3);
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * (1 + r() * 2) + i); ctx.scale(1, 0.5 + 0.5 * Math.sin(t * 3 + i));
      ctx.fillStyle = i % 3 ? 'rgba(255,190,210,.9)' : 'rgba(255,150,185,.9)'; const s = 6 + 7 * r(); ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.6, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
  },
  fireflies(ctx, W, H, t) {
    const r = rng(94); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 40; i++) softDot(ctx, W * r() + 50 * Math.sin(t * 0.5 + i), H * (0.35 + 0.6 * r()) + 30 * Math.cos(t * 0.7 + i * 2), 10, 'rgba(255,240,140,A)', 0.25 + 0.45 * Math.max(0, Math.sin(t * 2.5 + i * 1.7)));
    ctx.globalCompositeOperation = 'source-over';
  },
  rain(ctx, W, H, t) {
    const r = rng(95); ctx.strokeStyle = 'rgba(210,225,255,.28)'; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let i = 0; i < 260; i++) { const sp = 900 + 700 * r(), x = (W * r() + t * 100) % W, y = (t * sp + r() * H) % (H + 60) - 60; ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 36); }
    ctx.stroke(); ctx.fillStyle = 'rgba(20,25,40,.18)'; ctx.fillRect(0, 0, W, H);
  },
  snow(ctx, W, H, t) {
    const r = rng(96);
    for (let i = 0; i < 160; i++) { const z = r(), sp = 25 + 70 * z, x = W * r() + 30 * Math.sin(t * (0.5 + z) + i), y = (t * sp + r() * H) % (H + 20) - 10; ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.6 * z})`; ctx.beginPath(); ctx.arc(x, y, 1.2 + 3.5 * z, 0, TAU); ctx.fill(); }
  },
  beams(ctx, W, H, t) {
    ctx.globalCompositeOperation = 'lighter'; const cols = ['255,60,160', '60,200,255', '170,90,255', '255,200,80'];
    for (let i = 0; i < 6; i++) {
      const ox = W * (0.1 + i * 0.16), a = Math.PI / 2 + Math.sin(t * (0.45 + i * 0.06) + i * 1.3) * 0.55, sp = 0.07;
      const g = ctx.createLinearGradient(ox, 0, ox, H); g.addColorStop(0, `rgba(${cols[i % 4]},.32)`); g.addColorStop(1, `rgba(${cols[i % 4]},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, -10); ctx.lineTo(ox + Math.cos(a - sp) * H * 1.6, Math.sin(a - sp) * H * 1.6); ctx.lineTo(ox + Math.cos(a + sp) * H * 1.6, Math.sin(a + sp) * H * 1.6); ctx.fill();
      softDot(ctx, ox, 0, 50, `rgba(${cols[i % 4]},A)`, 0.6);
    }
    ctx.globalCompositeOperation = 'source-over';
  },
};
function imageScene(ctx, key, t, W, H) {
  const bm = bitmapFor(key);
  if (!bm) { grad(ctx, W, H, [[0, '#0b1030'], [1, '#1d1240']]); return; } // still loading
  const fx = imageFx, move = fx !== 'none';
  // slow film-camera move: gentle zoom in/out and pan across the picture
  const z = move ? 1.09 + 0.05 * Math.sin(t * 0.045) : 1;
  const s = Math.max(W / bm.width, H / bm.height) * z, dw = bm.width * s, dh = bm.height * s;
  const x = (W - dw) / 2 + (move ? ((dw - W) / 2) * 0.85 * Math.sin(t * 0.029) : 0), y = (H - dh) / 2 + (move ? ((dh - H) / 2) * 0.85 * Math.cos(t * 0.023) : 0);
  ctx.drawImage(bm, x, y, dw, dh);
  const ov = fx === 'auto' ? 'bokeh' : fx;
  if (OVER[ov]) OVER[ov](ctx, W, H, t);
  lyricShade(ctx, W, H, 0.62);
}
export function drawWallpaper(ctx, id, t, W, H) {
  if (id && id.startsWith('img:')) return imageScene(ctx, id.slice(4), t, W, H);
  (SCENES[id] || SCENES.nebula)(ctx, W, H, t);
}
