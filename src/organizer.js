// "จัดระเบียบคลังเพลง": tidy the Drive MP3 folder. Every sub-folder becomes an album named in the program's format
// ("Artist - Album" or "Album"), every song file becomes "01. Artist - Title.mp3" / "01. Title.mp3".
// Names are proposed from the folder/file names (clips cut from YouTube carry views counts, emojis, "Official MV" …),
// from the songs' own tags, or from the chapter list of the YouTube clip the folder was cut from; the user reviews them, then
// Apps Script renames the folders and files in Drive.

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{3030}\u{303D}\u{FE0F}\u{200D}♪♫♬★☆♥❤]/gu;
const JUNK = /[\[(【「『（][^\])】」』）]*(official|m\/?v|audio|lyrics?|visuali[sz]er|music\s*video|เนื้อเพลง|คอร์ด|full|hd|hq|4k|1080p?|720p?|teaser|โปรโมท|playlist|เพลย์ลิสต์|non-?stop|nonstop|ไม่มีโฆษณา|no\s*ads?|ฟังยาว|ต่อเนื่อง|remaster(ed)?)[^\])】」』）]*[\])】」』）]/gi;
const CHANNELISH = /(music|channel|official|studio|records?|flow|tv|playlist|entertainment|ent\.?|vevo|topic)\s*$/i;
const tidy = (s) => String(s || '').replace(/_/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—|:·.,]+|[\s\-–—|:·,]+$/g, '').trim();
const titleCase = (s) => (/[a-z]/.test(s) && s === s.toLowerCase() ? s.replace(/\b([a-z])/g, (m) => m.toUpperCase()) : s);
export const GENERIC = /^(track|แทร็ก|เพลงที่|song)\s*\d+$/i;

/** folder name -> {album, artist} */
export function cleanAlbum(name) {
  let s = String(name || '');
  s = s.replace(/^[\d.,]+\s*[KMBk]?\s*views?\s*[·•|,]\s*[\d.,]+\s*[KMBk]?\s*(reactions?|likes?|comments?)\s*/i, '');
  s = s.replace(/[\d.,]+\s*[KMBk]?\s*(views?|ครั้ง|วิว)\b/gi, '');
  s = s.replace(/#[^\s#]+/g, ' ').replace(JUNK, ' ');
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?|ชั่วโมง|ชม\.?|นาที|mins?|minutes?)(?=$|[\s)\]|,\-])/gi, ' ');
  s = s.replace(/\(\s*\)|\[\s*\]/g, ' ');
  let parts = s.replace(EMOJI, ' | ').split(/\s*\|\s*/).map(tidy).filter(Boolean);
  let artist = '';
  // "Rod Stewart, Bryan Adams, Bee Gees 🎵 Soft Rock Love Songs" -> artists before the emoji / bar
  if (parts.length > 1 && /[,&]/.test(parts[0]) && parts[0].split(/\s*[,&]\s*/).every((x) => x.split(/\s+/).length <= 4)) { artist = parts.shift(); }
  else if (parts.length > 1 && /^[A-Za-z0-9 .'&]+$/.test(parts[0]) && parts[0].split(/\s+/).length <= 4 && /รวม|hits?|best|greatest|collection|เพลงฮิต/i.test(parts.slice(1).join(' '))) artist = parts.shift(); // "Bodyslam 🔥 รวมเพลงฮิต"
  if (parts.length > 1 && CHANNELISH.test(parts[parts.length - 1])) parts.pop();
  let album = tidy(parts.join(' '));
  // a trailing " - Channel Name"
  const m = album.match(/^(.+?)\s+[-–—]\s+([^-–—]+)$/);
  if (m && CHANNELISH.test(m[2])) album = tidy(m[1]);
  return { album: album || tidy(name), artist: tidy(artist) };
}

/** file name (without extension) -> {track, title, artist, generic} */
export function cleanSong(base, fallbackTrack = 0, fromYoutube = false) {
  let s = String(base || ''), track = 0, m;
  JUNK.lastIndex = 0; EMOJI.lastIndex = 0;
  const yt = fromYoutube || /[\[(【][^\])】]*(official|m\/?v|lyric|audio)/i.test(s) || /[\u{1F000}-\u{1FAFF}]/u.test(s); // a YouTube clip title, not a tidy file name
  // "07 - Song", "07. Song", "07_Song", "07 Song" (zero-padded) — but not "3 Doors Down - …"
  if ((m = s.match(/^\s*(\d{1,3})\s*[-._)\]]\s*(.+)$/) || s.match(/^\s*(0\d{1,2})\s+(.+)$/)) && !/^\d+\s*(bpm|kbps)/i.test(s)) { track = +m[1]; s = m[2]; }
  s = s.replace(JUNK, ' ').replace(EMOJI, ' ').replace(/#[^\s#]+/g, ' ').replace(/\s*[|｜].*$/, '').replace(/\s+(official\s*(music\s*)?(video|audio|mv)|mv|m\/v|lyrics?\s*video)\s*$/i, '');
  s = tidy(s);
  let title = s, artist = '';
  const d = s.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (d) {
    const a = tidy(d[1]), b = tidy(d[2]);
    if (yt && /[\u0E00-\u0E7F]/.test(a)) { title = a; artist = b; } // Thai clips: "เพลง - ศิลปิน"
    else { artist = a; title = b; } // file names: "ศิลปิน - เพลง" (the program's format)
  }
  title = titleCase(tidy(title)); artist = tidy(artist);
  return { track: track || fallbackTrack, title: title || tidy(base), artist, generic: GENERIC.test(title) };
}
const SAFE = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 150);
export const folderName = (a) => SAFE(a.artist ? `${a.artist} - ${a.album}` : a.album);
export const fileName = (t, ext, width = 2) => SAFE(`${t.track ? String(t.track).padStart(width, '0') + '. ' : ''}${t.artist ? t.artist + ' - ' : ''}${t.title}`) + '.' + ext;

export class Organizer {
  /** deps: {be(), icon, toast, ml, library(), refresh: async () => void} */
  constructor(d) { this.d = d; this.el = null; this.albums = []; }
  async open() {
    const I = this.d.icon;
    if (!this.el) {
      const el = (this.el = document.createElement('div')); el.className = 'org'; el.hidden = true;
      el.innerHTML = `<div class="org-box"><div class="org-head"><h2>${I('wand-sparkles')} จัดระเบียบคลังเพลง (โฟลเดอร์ MP3)</h2><button class="org-x" data-o="close" title="ปิด">${I('x')}</button></div>
        <p class="org-hint">ระบบเสนอชื่ออัลบั้ม (ชื่อโฟลเดอร์) และชื่อเพลง (ชื่อไฟล์) ให้อยู่ในรูปแบบของโปรแกรม: โฟลเดอร์ <b>ศิลปิน - อัลบั้ม</b> · ไฟล์ <b>01. ศิลปิน - ชื่อเพลง.mp3</b> · แก้ไขในช่องได้ก่อนกดบันทึก · ช่องสีเหลือง = ยังไม่รู้ชื่อเพลงจริง ลองกด “หาชื่อเพลงจาก YouTube”</p>
        <div class="org-list"></div>
        <div class="org-foot"><span class="org-sum"></span><button data-o="apply" class="primary">${I('check')} เปลี่ยนชื่อใน Drive</button></div></div>`;
      document.body.appendChild(el);
      el.addEventListener('click', (e) => this.click(e));
      el.addEventListener('input', (e) => this.edit(e));
      el.addEventListener('change', (e) => this.edit(e));
    }
    this.el.hidden = false; this.confirming = false;
    const list = this.el.querySelector('.org-list');
    list.innerHTML = `<p class="org-wait">${I('loader')} กำลังอ่านโฟลเดอร์ MP3 ใน Google Drive…</p>`;
    try { await this.load(); } catch (e) { list.innerHTML = `<p class="org-wait">อ่านโฟลเดอร์ไม่ได้: ${esc(e.message)}</p>`; return; }
    this.render();
  }
  close() { if (this.el) this.el.hidden = true; }

  async load() {
    const be = this.d.be(); const tree = await be.mp3Tree();
    if (!tree) throw new Error('ไม่พบโฟลเดอร์ MP3 ในโฟลเดอร์เพลง');
    const byFolder = new Map();
    for (const f of tree) { if (!byFolder.has(f.parent)) byFolder.set(f.parent, []); byFolder.get(f.parent).push(f); }
    const ml = this.d.ml, lib = new Map(this.d.library().map((s) => [s.id, s]));
    this.albums = [];
    for (const fo of tree.folders) {
      const files = byFolder.get(fo.id); if (!files || !files.length) continue;
      const top = fo.path === 'MP3';
      const tagOf = (f) => { const s = lib.get(f.id); return (s && ml.tags.get(ml.tagKey(s))) || null; };
      const tags = files.map(tagOf);
      const tagAlbum = tags.every((g) => g && g.album) && new Set(tags.map((g) => g.album)).size === 1 ? tags[0].album : '';
      const tagAA = tags.every((g) => g && (g.albumArtist || g.artist)) && new Set(tags.map((g) => g.albumArtist || g.artist)).size === 1 ? tags[0].albumArtist || tags[0].artist : '';
      const ca = cleanAlbum(fo.name);
      const prop = top ? { album: fo.name, artist: '' } : { album: tagAlbum || ca.album, artist: tagAA || ca.artist };
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true }));
      const songs = sorted.map((f, i) => {
        const base = f.name.replace(/\.[^.]+$/, ''), ext = (f.name.split('.').pop() || 'mp3').toLowerCase(), g = tagOf(f);
        const c = cleanSong(base, top ? 0 : i + 1); // loose files in MP3 itself keep no track number
        if (g && g.title && !GENERIC.test(g.title)) { c.title = g.title; c.generic = false; if (g.artist) c.artist = g.artist; if (g.track) c.track = g.track; }
        if (c.artist && prop.artist && c.artist === prop.artist) c.artist = ''; // the album artist is in the folder name already
        return { id: f.id, name: f.name, ext, base, prop: c, lrcId: (lib.get(f.id) || {}).lrcId || '' };
      });
      this.albums.push({ id: fo.id, name: fo.name, path: fo.path, top, on: true, open: songs.some((s) => s.prop.generic) ? false : songs.length <= 12, prop, songs });
    }
  }
  render() {
    const I = this.d.icon, list = this.el.querySelector('.org-list');
    if (!this.albums.length) { list.innerHTML = '<p class="org-wait">ไม่พบไฟล์เพลงในโฟลเดอร์ MP3</p>'; this.sum(); return; }
    list.innerHTML = this.albums.map((A, ai) => {
      const width = String(A.songs.length).length > 2 ? 3 : 2;
      const gen = A.songs.filter((s) => s.prop.generic).length;
      return `<section class="org-al${A.on ? '' : ' off'}" data-ai="${ai}">
        <div class="org-ah"><label class="org-chk"><input type="checkbox" data-f="on" ${A.on ? 'checked' : ''}></label>
          <div class="org-names"><small class="org-old" title="ชื่อเดิม">${I('folder')} ${esc(A.name)}</small>
          ${A.top ? '<small class="org-note">ไฟล์ที่อยู่ในโฟลเดอร์ MP3 ชั้นบนสุด (ไม่เปลี่ยนชื่อโฟลเดอร์)</small>' : `<div class="org-row"><label>อัลบั้ม<input data-f="album" value="${esc(A.prop.album)}"></label><label>ศิลปิน<input data-f="artist" value="${esc(A.prop.artist)}" placeholder="(รวมศิลปิน / ไม่ระบุ)"></label></div>
          <small class="org-new">→ ${I('folder')} ${esc(folderName(A.prop))}</small>`}</div>
          <div class="org-aact"><span>${A.songs.length} เพลง${gen ? ` · <b class="warn">ไม่มีชื่อ ${gen}</b>` : ''}</span>
          ${A.top ? '' : `<button data-o="yt" title="ค้นคลิปต้นฉบับใน YouTube แล้วอ่านรายชื่อเพลง (chapters) ในคำอธิบายคลิป">${I('youtube')} หาชื่อเพลงจาก YouTube</button>`}
          <button data-o="toggle">${I(A.open ? 'chevron-up' : 'chevron-down')} ${A.open ? 'ซ่อน' : 'ดู'}รายชื่อเพลง</button></div></div>
        ${A.open ? `<div class="org-songs">${A.songs.map((s, si) => `<div class="org-s${s.prop.generic ? ' gen' : ''}${fileName(s.prop, s.ext, width) === s.name ? ' same' : ''}" data-si="${si}">
          <input class="no" data-f="track" type="number" min="0" max="999" value="${s.prop.track}">
          <input class="ti" data-f="title" value="${esc(s.prop.title)}" placeholder="ชื่อเพลง">
          <input class="ar" data-f="sartist" value="${esc(s.prop.artist)}" placeholder="ศิลปิน (ถ้าต่างจากอัลบั้ม)">
          <small class="org-old">${esc(s.name)}</small><small class="org-new">→ ${esc(fileName(s.prop, s.ext, width))}</small></div>`).join('')}</div>` : ''}
      </section>`;
    }).join('');
    this.sum();
  }
  changes() {
    const folders = [], files = [];
    for (const A of this.albums) {
      if (!A.on) continue;
      const width = String(A.songs.length).length > 2 ? 3 : 2;
      if (!A.top) { const n = folderName(A.prop); if (n && n !== A.name) folders.push({ id: A.id, name: n, folder: true }); }
      for (const s of A.songs) {
        const n = fileName(s.prop, s.ext, width); if (!s.prop.title || n === s.name) continue;
        files.push({ id: s.id, name: n });
        if (s.lrcId) files.push({ id: s.lrcId, name: n.replace(/\.[^.]+$/, '.lrc'), lrc: true }); // the lyrics file keeps its pair
      }
    }
    return { folders, files };
  }
  sum() {
    const { folders, files } = this.changes();
    const songsN = files.filter((f) => !f.lrc).length;
    this.el.querySelector('.org-sum').textContent = folders.length + files.length ? `จะเปลี่ยนชื่อ ${folders.length} โฟลเดอร์ · ${songsN} เพลง` : 'ชื่อทั้งหมดอยู่ในรูปแบบแล้ว';
    const b = this.el.querySelector('[data-o="apply"]'); b.disabled = !(folders.length + files.length);
    b.lastChild.textContent = this.confirming ? ` ยืนยัน: เปลี่ยนชื่อ ${folders.length + files.length} รายการ` : ' เปลี่ยนชื่อใน Drive';
    b.classList.toggle('danger', !!this.confirming);
  }
  edit(e) {
    const f = e.target.dataset.f; if (!f) return;
    const sec = e.target.closest('[data-ai]'), A = this.albums[+sec.dataset.ai];
    if (f === 'on') { A.on = e.target.checked; sec.classList.toggle('off', !A.on); }
    else if (f === 'album' || f === 'artist') { A.prop[f] = e.target.value.trim(); sec.querySelector('.org-ah .org-new').innerHTML = `→ ${this.d.icon('folder')} ${esc(folderName(A.prop))}`; }
    else {
      const row = e.target.closest('[data-si]'), s = A.songs[+row.dataset.si];
      if (f === 'track') s.prop.track = Math.max(0, parseInt(e.target.value, 10) || 0); else if (f === 'title') s.prop.title = e.target.value.trim(); else s.prop.artist = e.target.value.trim();
      s.prop.generic = /^(track|แทร็ก|เพลงที่|song)\s*\d+$/i.test(s.prop.title); row.classList.toggle('gen', s.prop.generic);
      const nn = fileName(s.prop, s.ext, String(A.songs.length).length > 2 ? 3 : 2);
      row.querySelector('.org-new').textContent = '→ ' + nn; row.classList.toggle('same', nn === s.name);
    }
    this.confirming = false; this.sum();
  }
  async click(e) {
    const b = e.target.closest('button'); if (!b) return;
    const o = b.dataset.o;
    if (o === 'close') return this.close();
    const sec = b.closest('[data-ai]'), A = sec ? this.albums[+sec.dataset.ai] : null;
    if (o === 'toggle') { A.open = !A.open; return this.render(); }
    if (o === 'yt') return this.fromYoutube(A, b);
    if (o === 'apply') {
      if (!this.confirming) { this.confirming = true; return this.sum(); }
      return this.apply(b);
    }
  }
  /** read the chapter list ("00:00 Song - Artist") of the clip the folder was cut from */
  async fromYoutube(A, b) {
    b.disabled = true; const old = b.innerHTML; b.innerHTML = `${this.d.icon('loader')} กำลังค้น…`;
    try {
      const r = await this.d.be().post('musicChapters', { q: A.name.replace(/^[\d.,]+\s*[KMk]?\s*views?\s*·\s*[\d.,]+\s*[KMk]?\s*reactions?\s*/i, '') });
      if (!r.chapters || !r.chapters.length) { this.d.toast('ไม่พบรายชื่อเพลงในคำอธิบายคลิปที่ค้นเจอ', { ms: 3500 }); return; }
      const order = [...A.songs].sort((x, y) => x.prop.track - y.prop.track);
      const n = Math.min(order.length, r.chapters.length);
      const parsed = r.chapters.map((c) => cleanSong(c, 0, true));
      // "Song - Artist" or "Artist - Song"? artist names repeat across a compilation, and may be listed in the folder name
      const known = new Set(String(A.prop.artist || '').split(/\s*[,&]\s*/).map((x) => x.toLowerCase()).filter(Boolean));
      const reps = (k) => { const m = new Map(); parsed.forEach((c) => c[k] && m.set(c[k].toLowerCase(), (m.get(c[k].toLowerCase()) || 0) + 1)); return [...m.values()].filter((v) => v > 1).length + [...m.keys()].filter((x) => known.has(x)).length * 2; };
      if (reps('title') > reps('artist')) parsed.forEach((c) => { if (c.artist) [c.title, c.artist] = [c.artist, c.title]; });
      for (let i = 0; i < n; i++) { const c = parsed[i], s = order[i]; s.prop.title = c.title; s.prop.artist = c.artist && c.artist !== A.prop.artist ? c.artist : ''; s.prop.generic = c.generic; }
      A.open = true; this.render();
      this.d.toast(`ได้ชื่อเพลง ${n} เพลงจากคลิป “${r.title}”${r.chapters.length !== order.length ? ` (คลิปมี ${r.chapters.length} เพลง ในโฟลเดอร์มี ${order.length} ไฟล์ ตรวจดูก่อนบันทึก)` : ''}`, { ms: 6000 });
    } catch (e) { this.d.toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 2.6 ก่อน' : 'ค้นไม่ได้: ' + e.message, { err: true, ms: 5000 }); }
    finally { b.disabled = false; if (b.isConnected) b.innerHTML = old; }
  }
  async apply(b) {
    const { folders, files } = this.changes(), all = [...files, ...folders]; // files first: a folder rename must not move them
    b.disabled = true; let done = 0, skipped = 0;
    const bar = document.createElement('div'); bar.className = 'org-prog'; bar.innerHTML = '<i></i><span></span>'; this.el.querySelector('.org-foot').prepend(bar);
    try {
      for (let i = 0; i < all.length; i += 40) {
        bar.querySelector('span').textContent = `กำลังเปลี่ยนชื่อ ${Math.min(all.length, i + 40)}/${all.length}…`;
        const r = await this.d.be().post('musicRename', { items: all.slice(i, i + 40) });
        done += r.renamed || 0; skipped += r.skipped || 0;
        bar.querySelector('i').style.width = Math.round((Math.min(all.length, i + 40) / all.length) * 100) + '%';
      }
      this.d.toast(`เปลี่ยนชื่อแล้ว ${done} รายการ${skipped ? ` · ข้าม ${skipped}` : ''}`, { ms: 4000 });
      await this.d.refresh();
      this.close();
    } catch (e) { this.d.toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 2.6 ก่อน' : 'เปลี่ยนชื่อไม่สำเร็จ: ' + e.message, { err: true, ms: 6000 }); }
    finally { bar.remove(); b.disabled = false; this.confirming = false; this.sum(); }
  }
}
