// Animated stage wallpapers, drawn by code (no images to download, works offline and on the second screen).
export const WALLPAPERS = [
  { id: 'nebula', name: 'เนบิวลา' },
  { id: 'heaven', name: 'สวรรค์' },
  { id: 'float', name: 'ล่องลอย' },
  { id: 'water', name: 'สายน้ำ' },
  { id: 'space', name: 'อวกาศ' },
  { id: 'meadow', name: 'ทุ่งหญ้า' },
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
export function drawWallpaper(ctx, id, t, W, H) {
  (SCENES[id] || SCENES.nebula)(ctx, W, H, t);
}
