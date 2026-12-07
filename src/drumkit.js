// Drum kit drawn from above (cymbals + drums), like sitting behind a real kit. Units: a 1000 x 560 stage.
// type: cym (cymbal), hh (hi-hat), small (ฉิ่ง/ฉับ), drum, snare, kick, bell (cowbell), pad (clap)
export const KIT = [
  // back layer: cymbals
  { id: 'crash', type: 'cym', tone: 'copper', cx: 150, cy: 128, d: 290, th: 'แฉ', en: 'CRASH' },
  { id: 'crash2', type: 'cym', tone: 'gold', cx: 690, cy: 80, d: 236, th: 'แฉ 2', en: 'CRASH' },
  { id: 'ride', type: 'cym', tone: 'amber', cx: 895, cy: 150, d: 280, th: 'ไรด์', en: 'RIDE' },
  { id: 'ching', type: 'small', cx: 410, cy: 66, d: 118, th: 'ฉิ่ง', en: 'CHING' },
  { id: 'chap', type: 'small', cx: 532, cy: 58, d: 104, th: 'ฉับ', en: 'CHAP' },
  // drums
  { id: 'tom1', type: 'drum', shell: '#1f6f8b', cx: 345, cy: 232, d: 205, th: 'ทอม 1', en: 'TOM' },
  { id: 'tom2', type: 'drum', shell: '#1f6f8b', cx: 548, cy: 188, d: 205, th: 'ทอม 2', en: 'TOM' },
  { id: 'tom3', type: 'drum', shell: '#1f6f8b', cx: 752, cy: 286, d: 205, th: 'ทอม 3', en: 'TOM' },
  { id: 'floor', type: 'drum', shell: '#1f6f8b', cx: 122, cy: 418, d: 262, th: 'ทอมใหญ่', en: 'FLOOR' },
  { id: 'cow', type: 'bell', cx: 232, cy: 270, d: 84, th: 'คาวเบล', en: 'COWBELL' },
  { id: 'clap', type: 'pad', cx: 282, cy: 46, d: 78, th: 'ปรบมือ', en: 'CLAP' },
  { id: 'hhc', type: 'hh', tone: 'bronze', cx: 912, cy: 352, d: 160, th: 'ไฮแฮทปิด', en: 'CLOSED HH' },
  { id: 'hho', type: 'hh', tone: 'bronze', cx: 930, cy: 482, d: 160, th: 'ไฮแฮทเปิด', en: 'OPEN HH' },
  { id: 'kick', type: 'kick', cx: 335, cy: 560, d: 300, th: 'กระเดื่อง', en: 'KICK' },
  { id: 'kick', key: 'kick2', type: 'kick', cx: 700, cy: 560, d: 300, th: 'กระเดื่อง', en: 'KICK' },
  { id: 'snare', type: 'snare', cx: 520, cy: 398, d: 238, th: 'สแนร์', en: 'SNARE', rim: 'rim' },
];
export const W = 1000, H = 560;

/** build the kit inside `stage`; onHit(id, velocity) */
export function buildKit(stage, onHit) {
  stage.innerHTML = '';
  const els = [];
  KIT.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = `kp kp-${p.type}` + (p.tone ? ' t-' + p.tone : '');
    el.dataset.id = p.id;
    el.style.left = ((p.cx - p.d / 2) / W) * 100 + '%';
    el.style.top = ((p.cy - p.d / 2) / H) * 100 + '%';
    el.style.width = (p.d / W) * 100 + '%';
    el.style.zIndex = String(i + 1);
    if (p.shell) el.style.setProperty('--shell', p.shell);
    let inner = '<div class="kp-face"></div>';
    if (p.type === 'drum' || p.type === 'snare' || p.type === 'kick') {
      const lugs = p.type === 'kick' ? 12 : p.type === 'snare' ? 10 : 8;
      inner = '<div class="kp-lugs">' + Array.from({ length: lugs }, (_, k) => `<i style="--a:${(360 / lugs) * k}deg"></i>`).join('') + '</div><div class="kp-rim"></div><div class="kp-face"></div>';
    }
    el.innerHTML = inner + '<div class="kp-lbl"><b></b><small></small></div><div class="kp-flash"></div>';
    el.querySelector('.kp-lbl b').textContent = p.th;
    el.querySelector('.kp-lbl small').textContent = p.en;
    stage.append(el);
    els.push({ p, el });
  });
  // our own hit test: the front-most circle under the finger wins (pieces overlap like a real kit)
  const hitAt = (clientX, clientY) => {
    const r = stage.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * W, y = ((clientY - r.top) / r.height) * H;
    for (let i = els.length - 1; i >= 0; i--) {
      const { p, el } = els[i];
      const dist = Math.hypot(x - p.cx, y - p.cy) / (p.d / 2);
      if (dist <= 1) {
        let id = p.id;
        if (p.rim && dist > 0.84) id = p.rim; // edge of the snare = rim shot
        const v = p.type === 'cym' || p.type === 'hh' ? 0.75 + 0.25 * (1 - Math.abs(dist - 0.6)) : 1 - Math.min(0.5, dist * 0.5);
        return { id, v, el };
      }
    }
    return null;
  };
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const h = hitAt(e.clientX, e.clientY);
    if (!h) return;
    onHit(h.id, h.v);
    flashEl(h.el);
  });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  return { flash: (id) => { const x = els.find((o) => o.p.id === id || o.p.rim === id); if (x) flashEl(x.el); } };
}
function flashEl(el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
