// Guitar chords: detect chords from MIDI notes, name/transpose them, and give guitar fingerings.
// A chord list is [{b: beatIndex, r: root 0-11, q: quality}] (r = -1 means "no chord").

export const QUAL = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], dim: [0, 3, 6],
};
const QW = { '': 0.06, m: 0.06, 7: -0.02, m7: -0.04, maj7: -0.07, sus4: -0.11, dim: -0.12 }; // prior: plain chords preferred
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MIX = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** spelling for a key: 'Eb', 'Bbm', 'F#'… */
export function namesFor(keyName) {
  const m = String(keyName || '').match(/^([A-G])([#b]?)(m?)/);
  if (!m) return MIX;
  if (m[2] === 'b' || ['F', 'Dm', 'Gm', 'Cm', 'Fm'].includes(m[1] + m[3])) return FLAT;
  if (m[2] === '#' || ['D', 'A', 'E', 'B', 'Bm', 'Em', 'F#m', 'C#m'].includes(m[1] + m[2] + m[3])) return SHARP;
  return MIX;
}
export const chordName = (c, names = MIX) => (c && c.r >= 0 ? names[((c.r % 12) + 12) % 12] + c.q : '–');
export function parseChord(s) {
  s = String(s || '').trim();
  if (!s || s === '-' || s === '–' || /^n(\.?c\.?)?$/i.test(s)) return { r: -1, q: '' };
  const m = s.match(/^([A-Ga-g])([#b♯♭]?)(.*)$/);
  if (!m) return null;
  let r = PC[m[1].toUpperCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0);
  let q = m[3].replace(/^min|^-/, 'm').replace(/^M7|^Maj7|^ma7|^Δ/, 'maj7').replace(/^sus$/, 'sus4').replace(/^o$|^°/, 'dim');
  if (q === 'mi') q = 'm';
  if (!(q in QUAL)) return null;
  return { r: (r + 12) % 12, q };
}
export const simplify = (q) => (q === '7' || q === 'maj7' || q === 'sus4' ? '' : q === 'm7' || q === 'dim' ? 'm' : q);

/* ---------------- detection ---------------- */
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db || 1);
}
export function estimateKey(chroma) {
  let best = { r: 0, minor: false, s: -9 };
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const prof = (minor ? KS_MIN : KS_MAJ).map((_, i) => (minor ? KS_MIN : KS_MAJ)[(i - r + 12) % 12]);
    const s = corr(chroma, prof);
    if (s > best.s) best = { r, minor, s };
  }
  return best;
}

/**
 * song: {pitched, beats, vocalChannel, programs}. Returns {chords, key}.
 * Per beat: chroma of harmony notes (drums + vocal melody excluded) and the lowest (bass) notes;
 * each beat scored against chord templates; a Viterbi pass keeps chords from flickering (changes are cheapest on beat 1).
 */
export function detectChords(song) {
  const P = song.pitched, B = song.beats;
  if (!P || !B || !B.length || !P.on.length) return { chords: [], key: null };
  const nb = B.length;
  const ex = new Set([9]); if (song.vocalChannel != null) ex.add(song.vocalChannel);
  const isBassCh = (ch) => { const pg = song.programs ? song.programs[ch] : undefined; return pg >= 32 && pg <= 39; };
  const chroma = Array.from({ length: nb }, () => new Float64Array(12));
  const bass = Array.from({ length: nb }, () => new Float64Array(12));
  const low = new Float64Array(nb).fill(200), lowPc = new Int8Array(nb).fill(-1);
  const total = new Float64Array(12);
  const bt = (i) => (i < nb ? B[i].t : B[nb - 1].t + (B[nb - 1].t - (B[nb - 2] ? B[nb - 2].t : B[nb - 1].t - 0.5)));
  // beat index search
  const idxOf = (t) => { let lo = 0, hi = nb - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m].t <= t) lo = m; else hi = m - 1; } return lo; };
  for (let n = 0; n < P.on.length; n++) {
    const ch = P.ch[n]; if (ex.has(ch)) continue;
    const a = P.on[n], z = Math.max(P.off[n], a + 0.05), pc = P.pitch[n] % 12, v = P.vel[n] / 127;
    const bassy = isBassCh(ch) || P.pitch[n] < 48;
    for (let i = idxOf(a); i < nb && bt(i) < z; i++) {
      const ov = Math.min(z, bt(i + 1)) - Math.max(a, bt(i));
      if (ov <= 0) continue;
      const w = ov * v;
      chroma[i][pc] += w; total[pc] += w;
      if (bassy) bass[i][pc] += w;
      if (P.pitch[n] < low[i]) { low[i] = P.pitch[n]; lowPc[i] = pc; }
    }
  }
  const key = estimateKey(Array.from(total));
  const scale = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const inKey = (pc) => scale.includes((pc - key.r + 12) % 12);
  const states = [];
  for (let r = 0; r < 12; r++) for (const q of Object.keys(QUAL)) states.push({ r, q, iv: QUAL[q], dia: QUAL[q].every((x) => inKey(r + x)) });
  const S = states.length;
  const score = new Float64Array(nb * S);
  const silent = new Uint8Array(nb);
  for (let i = 0; i < nb; i++) {
    const c = chroma[i]; let sum = 0; for (let k = 0; k < 12; k++) sum += c[k];
    if (sum < 1e-3) { silent[i] = 1; continue; }
    const bsum = bass[i].reduce((x, y) => x + y, 0);
    const bpc = bsum > 0 ? bass[i].indexOf(Math.max(...bass[i])) : lowPc[i];
    for (let s = 0; s < S; s++) {
      const st = states[s]; let in_ = 0, out = 0;
      const mask = new Array(12).fill(0);
      st.iv.forEach((x, j) => (mask[(st.r + x) % 12] = j === 0 ? 1 : j === 1 ? 1 : j === 2 ? 0.8 : 0.75));
      for (let k = 0; k < 12; k++) { const v = c[k] / sum; if (mask[k]) in_ += v * mask[k]; else out += v; }
      // a missing chord tone costs (stops 7ths from being picked without the 7th)
      let miss = 0; st.iv.forEach((x) => { if (c[(st.r + x) % 12] / sum < 0.03) miss += 0.12; });
      let sc = in_ - 0.75 * out - miss + QW[st.q] + (st.dia ? 0.1 : 0);
      if (bpc === st.r) sc += 0.18; else if (bpc >= 0 && st.iv.includes((bpc - st.r + 12) % 12)) sc += 0.04; else if (bpc >= 0) sc -= 0.05;
      score[i * S + s] = sc;
    }
  }
  // Viterbi
  const prev = new Float64Array(S), cur = new Float64Array(S), back = new Int16Array(nb * S);
  for (let i = 0; i < nb; i++) {
    const pen = B[i].beat === 1 ? 0.12 : B[i].beat % 2 === 1 ? 0.22 : 0.4;
    let bestPrev = 0; for (let s = 1; s < S; s++) if (prev[s] > prev[bestPrev]) bestPrev = s;
    for (let s = 0; s < S; s++) {
      const stay = prev[s], jump = prev[bestPrev] - pen;
      if (i === 0 || stay >= jump) { cur[s] = stay; back[i * S + s] = s; } else { cur[s] = jump; back[i * S + s] = bestPrev; }
      if (!silent[i]) cur[s] += score[i * S + s];
    }
    prev.set(cur);
  }
  let s = 0; for (let k = 1; k < S; k++) if (prev[k] > prev[s]) s = k;
  const path = new Int16Array(nb);
  for (let i = nb - 1; i >= 0; i--) { path[i] = s; s = back[i * S + s]; }
  // first sounding beat; merge runs
  let first = 0; while (first < nb && silent[first]) first++;
  const chords = [];
  for (let i = first; i < nb; i++) {
    const st = states[path[i]];
    const last = chords[chords.length - 1];
    if (!last || last.r !== st.r || last.q !== st.q) chords.push({ b: i, r: st.r, q: st.q });
  }
  // trailing silence: no chord
  let lastSound = nb - 1; while (lastSound > 0 && silent[lastSound]) lastSound--;
  if (lastSound < nb - 2) chords.push({ b: lastSound + 1, r: -1, q: '' });
  return { chords, key: { r: key.r, minor: key.minor, name: FLAT[key.r] + (key.minor ? 'm' : '') } };
}

/** chords <-> compact text for the sheet: "12:Am 16:F 20:G7" (beat index:name, original key) */
export const chordsToText = (ch) => ch.map((c) => c.b + ':' + (c.r < 0 ? '-' : MIX[c.r] + c.q)).join(' ');
export function chordsFromText(txt) {
  const out = [];
  for (const part of String(txt || '').trim().split(/\s+/)) {
    const m = part.match(/^(\d+):(.+)$/); if (!m) continue;
    const c = parseChord(m[2]); if (c) out.push({ b: +m[1], ...c });
  }
  return out.sort((a, b) => a.b - b.b);
}

/* ---------------- display helpers ---------------- */
/** chord as the guitarist should finger it: transposed by key shift, minus capo, optionally simplified */
export function shown(c, shift, capo, simple) {
  if (!c || c.r < 0) return { r: -1, q: '' };
  return { r: (((c.r + shift - capo) % 12) + 12) % 12, q: simple ? simplify(c.q) : c.q };
}

/* ---------------- fingerings (strings low E -> high E; -1 = muted) ---------------- */
const OPEN = {
  'C': [-1, 3, 2, 0, 1, 0], 'C7': [-1, 3, 2, 3, 1, 0], 'Cmaj7': [-1, 3, 2, 0, 0, 0],
  'D': [-1, -1, 0, 2, 3, 2], 'Dm': [-1, -1, 0, 2, 3, 1], 'D7': [-1, -1, 0, 2, 1, 2], 'Dm7': [-1, -1, 0, 2, 1, 1], 'Dmaj7': [-1, -1, 0, 2, 2, 2], 'Dsus4': [-1, -1, 0, 2, 3, 3],
  'G': [3, 2, 0, 0, 0, 3], 'G7': [3, 2, 0, 0, 0, 1], 'Gmaj7': [3, 2, 0, 0, 0, 2],
  'B7': [-1, 2, 1, 2, 0, 2], 'Fmaj7': [-1, -1, 3, 2, 1, 0], 'Cadd9': [-1, 3, 2, 0, 3, 0],
};
const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -1, 1, 1, 0, -1], sus4: [0, 2, 2, 2, 0, 0], dim: [0, 1, 2, 0, -1, -1] };
const A_SHAPE = { '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], 7: [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0], sus4: [-1, 0, 2, 2, 3, 0], dim: [-1, 0, 1, 2, 1, -1] };
/** {frets:[6], barre: fret|0} */
export function fingering(c) {
  if (!c || c.r < 0) return null;
  const nm = SHARP[c.r] + c.q, nm2 = FLAT[c.r] + c.q;
  if (OPEN[nm] || OPEN[nm2]) return { frets: OPEN[nm] || OPEN[nm2], barre: 0 };
  const fe = (c.r - 4 + 12) % 12, fa = (c.r - 9 + 12) % 12;
  const use = (f, shape) => ({ frets: shape[c.q].map((x) => (x < 0 ? -1 : x + f)), barre: f });
  if (fe === 0) return use(0, E_SHAPE);
  if (fa === 0) return use(0, A_SHAPE);
  return fa < fe ? use(fa, A_SHAPE) : use(fe, E_SHAPE);
}
export const isBarre = (c) => { const f = fingering(c); return !!(f && f.barre); };

/** best capo (0-7) for a song: fewest barre chords to play */
export function bestCapo(chords, shift) {
  let best = 0, bestN = 1e9;
  for (let capo = 0; capo <= 7; capo++) {
    let n = 0, all = 0; for (const c of chords) if (c.r >= 0) { all++; if (isBarre(shown(c, shift, capo, false))) n++; }
    n = (n / (all || 1)) * 10 + capo * 0.45; // share of barre chords, plus a cost for a high capo
    if (n < bestN) { bestN = n; best = capo; }
  }
  return best;
}

/** draw a chord diagram on a 2D canvas context */
export function drawDiagram(ctx, c, x, y, w, h, col = '#fff') {
  const f = fingering(c);
  if (!f) return;
  const fretted = f.frets.filter((v) => v > 0);
  const min = fretted.length ? Math.min(...fretted) : 1, max = fretted.length ? Math.max(...fretted) : 1;
  const base = max <= 4 ? 1 : min;
  const rows = 4, gx = w / 5, gy = (h - 24) / rows, top = y + 24;
  ctx.save();
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(2, w / 70);
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x + i * gx, top); ctx.lineTo(x + i * gx, top + rows * gy); ctx.stroke(); }
  for (let j = 0; j <= rows; j++) { ctx.lineWidth = j === 0 && base === 1 ? Math.max(5, w / 25) : Math.max(2, w / 70); ctx.beginPath(); ctx.moveTo(x, top + j * gy); ctx.lineTo(x + 5 * gx, top + j * gy); ctx.stroke(); }
  if (base > 1) { ctx.font = `600 ${Math.round(gy * 0.6)}px sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(base + 'fr', x - 8, top + gy / 2); }
  const r = Math.min(gx, gy) * 0.32;
  if (f.barre && f.barre >= base) {
    const row = f.barre - base;
    const strings = f.frets.map((v, i) => (v === f.barre ? i : -1)).filter((i) => i >= 0);
    if (strings.length >= 2) { const a = Math.min(...strings), b = Math.max(...strings); ctx.lineWidth = r * 1.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + a * gx, top + (row + 0.5) * gy); ctx.lineTo(x + b * gx, top + (row + 0.5) * gy); ctx.stroke(); }
  }
  ctx.lineWidth = Math.max(2, w / 70);
  f.frets.forEach((v, i) => {
    const sx = x + i * gx;
    if (v < 0) { const s = r * 0.8, cy = y + 10; ctx.beginPath(); ctx.moveTo(sx - s, cy - s); ctx.lineTo(sx + s, cy + s); ctx.moveTo(sx + s, cy - s); ctx.lineTo(sx - s, cy + s); ctx.stroke(); }
    else if (v === 0) { ctx.beginPath(); ctx.arc(sx, y + 10, r * 0.75, 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(sx, top + (v - base + 0.5) * gy, r, 0, Math.PI * 2); ctx.fill(); }
  });
  ctx.restore();
}
