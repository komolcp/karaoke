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
