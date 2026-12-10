// Music library for the Hi-Fi player: reads the tags inside each song file (title, artist, album, year, genre, track, length, cover),
// keeps them on this device (IndexedDB), and keeps listening stats + favourites in sync with the Google Sheet.

/* ---------------- small IndexedDB store ---------------- */
const DB = 'karaoke-music', TAGS = 'tags', COV = 'covers';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore(TAGS); r.result.createObjectStore(COV); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbp;
}
const tx = async (st, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(st, mode); const r = fn(t.objectStore(st)); t.oncomplete = () => res(r && r.result !== undefined ? r.result : undefined); t.onerror = () => rej(t.error); }); };
async function allTags() { const d = await db(); return new Promise((res, rej) => { const out = new Map(); const c = d.transaction(TAGS).objectStore(TAGS).openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return res(out); out.set(k.key, k.value); k.continue(); }; c.onerror = () => rej(c.error); }); }

/* ---------------- text decoding ---------------- */
const dec = (enc, u8) => { try { return new TextDecoder(enc).decode(u8); } catch { return ''; } };
/** old Thai MP3s store tags as TIS-620 while claiming Latin-1 */
const latinOrThai = (u8) => (u8.some((b) => b > 0x7f) ? dec('windows-874', u8) : dec('latin1', u8));
const clean = (s) => String(s || '').replace(/\0+$/g, '').split('\0').filter(Boolean)[0]?.trim() || '';
function id3Text(u8) {
  const e = u8[0], b = u8.subarray(1);
  if (e === 1) return clean(dec('utf-16', b));
  if (e === 2) return clean(dec('utf-16be', b));
  if (e === 3) return clean(dec('utf-8', b));
  return clean(latinOrThai(b));
}
const GENRES = 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alt. Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native American,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock'.split(',');
const genreName = (g) => { g = String(g || '').trim(); const m = g.match(/^\(?(\d{1,3})\)?$/) || g.match(/^\((\d{1,3})\)/); return m ? GENRES[+m[1]] || '' : g; };

/* ---------------- MP3 length from the first frame (Xing/VBRI for VBR, bitrate for CBR) ---------------- */
const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
function mp3Length(u8, at, fileSize) {
  for (let p = at; p + 40 < u8.length && p < at + 8192; p++) {
    if (u8[p] !== 0xff || (u8[p + 1] & 0xe0) !== 0xe0) continue;
    const ver = (u8[p + 1] >> 3) & 3, layer = (u8[p + 1] >> 1) & 3, bi = u8[p + 2] >> 4, si = (u8[p + 2] >> 2) & 3, mono = (u8[p + 3] >> 6) === 3;
    if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) continue; // Layer III only
    const v1 = ver === 3, kbps = (v1 ? BR1 : BR2)[bi], sr = [44100, 48000, 32000][si] / (v1 ? 1 : ver === 2 ? 2 : 4), spf = v1 ? 1152 : 576;
    const x = p + 4 + (v1 ? (mono ? 17 : 32) : (mono ? 9 : 17)), tag = String.fromCharCode(u8[x], u8[x + 1], u8[x + 2], u8[x + 3]);
    if ((tag === 'Xing' || tag === 'Info') && u8[x + 7] & 1) { const n = (u8[x + 8] << 24) | (u8[x + 9] << 16) | (u8[x + 10] << 8) | u8[x + 11]; if (n > 0) return { dur: (n * spf) / sr, kbps: Math.round(((fileSize - p) * 8) / ((n * spf) / sr) / 1000) }; }
    if (String.fromCharCode(u8[p + 36], u8[p + 37], u8[p + 38], u8[p + 39]) === 'VBRI') { const n = (u8[p + 50] << 24) | (u8[p + 51] << 16) | (u8[p + 52] << 8) | u8[p + 53]; if (n > 0) return { dur: (n * spf) / sr, kbps: Math.round(((fileSize - p) * 8) / ((n * spf) / sr) / 1000) }; }
    return { dur: ((fileSize - p) * 8) / (kbps * 1000), kbps };
  }
  return null;
}

/**
 * Read tags from the start of a file. Returns {title, artist, albumArtist, album, year, genre, track, disc, dur, kbps, pic, picEnd, audioAt}
 * pic: 'here' (cover inside u8), 'later' (cover exists further in the file, read up to picEnd), '' (no cover).
 */
export function readTags(u8, fileSize, ext) {
  const t = { title: '', artist: '', albumArtist: '', album: '', year: '', genre: '', track: 0, disc: 0, dur: 0, kbps: 0, pic: '', picEnd: 0, audioAt: 0 };
  try {
    if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) { // ID3v2
      const ver = u8[3], flags = u8[5], size = ((u8[6] & 127) << 21) | ((u8[7] & 127) << 14) | ((u8[8] & 127) << 7) | (u8[9] & 127);
      const end = 10 + size + (flags & 0x10 ? 10 : 0); t.audioAt = end;
      let p = 10;
      if (flags & 0x40) p += ver === 4 ? ((u8[10] & 127) << 21) | ((u8[11] & 127) << 14) | ((u8[12] & 127) << 7) | (u8[13] & 127) : 4 + ((u8[10] << 24) | (u8[11] << 16) | (u8[12] << 8) | u8[13]);
      while (p + 10 < end) {
        const v2 = ver === 2, id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], v2 ? 32 : u8[p + 3]);
        if (!/^[A-Z0-9 ]{4}$/.test(id) || id === '    ') break;
        const len = v2 ? (u8[p + 3] << 16) | (u8[p + 4] << 8) | u8[p + 5] : ver === 4 ? ((u8[p + 4] & 127) << 21) | ((u8[p + 5] & 127) << 14) | ((u8[p + 6] & 127) << 7) | (u8[p + 7] & 127) : (u8[p + 4] << 24) | (u8[p + 5] << 16) | (u8[p + 6] << 8) | u8[p + 7];
        const f = p + (v2 ? 6 : 10);
        if (len <= 0) break;
        if (id === 'APIC' || id === 'PIC ') { t.pic = f + len <= u8.length ? 'here' : 'later'; t.picEnd = f + len; }
        else if (f + len <= u8.length && /^T/.test(id)) {
          const s = id3Text(u8.subarray(f, f + len));
          const k = { TIT2: 'title', 'TT2 ': 'title', TPE1: 'artist', 'TP1 ': 'artist', TPE2: 'albumArtist', 'TP2 ': 'albumArtist', TALB: 'album', 'TAL ': 'album', TYER: 'year', 'TYE ': 'year', TDRC: 'year', TDRL: 'year', TCON: 'genre', 'TCO ': 'genre', TRCK: 'track', 'TRK ': 'track', TPOS: 'disc', 'TPA ': 'disc', TLEN: 'len', 'TLE ': 'len' }[id];
          if (k === 'track' || k === 'disc') t[k] = parseInt(s, 10) || 0;
          else if (k === 'year') { if (!t.year) t.year = (s.match(/\d{4}/) || [''])[0]; }
          else if (k === 'len') { if (+s > 1000) t.dur = +s / 1000; }
          else if (k && !t[k]) t[k] = s;
        } else if (f + len > u8.length) break; // the rest of the tag was not read
        p = f + len;
      }
    } else if (u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43) { // fLaC
      let p = 4;
      while (p + 4 <= u8.length) {
        const last = u8[p] & 128, type = u8[p] & 127, len = (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3], b = p + 4;
        if (type === 0 && b + 18 <= u8.length) { const sr = (u8[b + 10] << 12) | (u8[b + 11] << 4) | (u8[b + 12] >> 4), n = (u8[b + 13] & 15) * 2 ** 32 + ((u8[b + 14] << 24) >>> 0) + (u8[b + 15] << 16) + (u8[b + 16] << 8) + u8[b + 17]; if (sr && n) { t.dur = n / sr; t.kbps = Math.round((fileSize * 8) / t.dur / 1000); } }
        if (type === 4 && b + len <= u8.length) {
          const dv = new DataView(u8.buffer, u8.byteOffset + b, len); let q = 4 + dv.getUint32(0, true); const cnt = dv.getUint32(q, true); q += 4;
          for (let i = 0; i < cnt && q + 4 <= len; i++) {
            const l = dv.getUint32(q, true); q += 4; const s = dec('utf-8', u8.subarray(b + q, b + q + l)); q += l;
            const m = s.match(/^([^=]+)=(.*)$/s); if (!m) continue; const k = m[1].toUpperCase(), v = m[2].trim();
            if (k === 'TITLE' && !t.title) t.title = v; else if (k === 'ARTIST' && !t.artist) t.artist = v; else if (k === 'ALBUMARTIST' || k === 'ALBUM ARTIST') t.albumArtist = t.albumArtist || v;
            else if (k === 'ALBUM' && !t.album) t.album = v; else if (k === 'DATE' || k === 'YEAR') t.year = t.year || (v.match(/\d{4}/) || [''])[0];
            else if (k === 'GENRE' && !t.genre) t.genre = v; else if (k === 'TRACKNUMBER') t.track = parseInt(v, 10) || 0; else if (k === 'DISCNUMBER') t.disc = parseInt(v, 10) || 0;
          }
        }
        if (type === 6) { t.pic = b + len <= u8.length ? 'here' : 'later'; t.picEnd = b + len; }
        if (last) break; p = b + len;
        if (p > u8.length) break;
      }
    } else if (String.fromCharCode(u8[4], u8[5], u8[6], u8[7]) === 'ftyp') m4aTags(u8, t);
    if ((ext === 'mp3' || !ext) && !t.dur) { const m = mp3Length(u8, t.audioAt || 0, fileSize); if (m) { t.dur = m.dur; t.kbps = m.kbps; } }
    else if (t.dur && !t.kbps) t.kbps = Math.round((fileSize * 8) / t.dur / 1000);
  } catch { /* damaged tag: keep what was read */ }
  t.genre = genreName(t.genre);
  return t;
}
/* M4A / AAC: moov → udta → meta → ilst, and mvhd for the length (only when moov sits near the start) */
function m4aTags(u8, t) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.length);
  const walk = (a, b, fn) => { let p = a; while (p + 8 <= b) { let n = dv.getUint32(p); const ty = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]); if (n === 1 || n < 8) break; if (p + n > u8.length) { fn(ty, p + 8, Math.min(b, p + n), true); break; } fn(ty, p + 8, p + n, false); p += n; } };
  walk(0, u8.length, (ty, a, b) => {
    if (ty !== 'moov') return;
    walk(a, b, (ty2, a2, b2, cut) => {
      if (ty2 === 'mvhd' && !cut) { const v = u8[a2]; const sc = v ? dv.getUint32(a2 + 20) : dv.getUint32(a2 + 12); const du = v ? dv.getUint32(a2 + 24) * 2 ** 32 + dv.getUint32(a2 + 28) : dv.getUint32(a2 + 16); if (sc) t.dur = du / sc; }
      if (ty2 !== 'udta') return;
      walk(a2, b2, (ty3, a3, b3) => {
        if (ty3 !== 'meta') return;
        walk(a3 + 4, b3, (ty4, a4, b4) => {
          if (ty4 !== 'ilst') return;
          walk(a4, b4, (k, a5, b5, cut5) => {
            if (k === 'covr') { t.pic = cut5 ? 'later' : 'here'; t.picEnd = b5; return; }
            if (cut5) return;
            walk(a5, b5, (d, a6, b6) => {
              if (d !== 'data') return;
              const body = u8.subarray(a6 + 8, b6), s = dec('utf-8', body).trim();
              if (k === '©nam') t.title = s; else if (k === '©ART') t.artist = s; else if (k === 'aART') t.albumArtist = s; else if (k === '©alb') t.album = s;
              else if (k === '©day') t.year = (s.match(/\d{4}/) || [''])[0]; else if (k === '©gen') t.genre = s; else if (k === 'gnre' && body.length >= 2) t.genre = GENRES[((body[0] << 8) | body[1]) - 1] || '';
              else if (k === 'trkn' && body.length >= 4) t.track = (body[2] << 8) | body[3]; else if (k === 'disk' && body.length >= 4) t.disc = (body[2] << 8) | body[3];
            });
          });
        });
      });
    });
  });
}
/** ID3v1 (last 128 bytes of old MP3s) */
export function readId3v1(u8) {
  if (u8.length < 128 || String.fromCharCode(u8[0], u8[1], u8[2]) !== 'TAG') return null;
  const s = (a, n) => clean(latinOrThai(u8.subarray(a, a + n)).replace(/\s+$/, ''));
  return { title: s(3, 30), artist: s(33, 30), album: s(63, 30), year: s(93, 4).replace(/\D/g, ''), genre: GENRES[u8[127]] || '', track: u8[125] === 0 && u8[126] ? u8[126] : 0 };
}

/* ---------------- cover picture ---------------- */
export function coverFromBytes(u8) {
  try {
    if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) { // ID3v2
      const ver = u8[3], size = ((u8[6] & 127) << 21) | ((u8[7] & 127) << 14) | ((u8[8] & 127) << 7) | (u8[9] & 127);
      let p = 10; const end = Math.min(u8.length, 10 + size);
      while (p + 10 < end) {
        const id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], ver === 2 ? 32 : u8[p + 3]);
        let len, hdr;
        if (ver === 2) { len = (u8[p + 3] << 16) | (u8[p + 4] << 8) | u8[p + 5]; hdr = 6; }
        else { len = ver === 4 ? ((u8[p + 4] & 127) << 21) | ((u8[p + 5] & 127) << 14) | ((u8[p + 6] & 127) << 7) | (u8[p + 7] & 127) : (u8[p + 4] << 24) | (u8[p + 5] << 16) | (u8[p + 6] << 8) | u8[p + 7]; hdr = 10; }
        if (!len || /^\0/.test(id)) break;
        const f = p + hdr;
        if (id === 'APIC' || id === 'PIC ') {
          let q = f + 1, mime = 'image/jpeg';
          if (id === 'APIC') { let m = ''; while (u8[q] && q < f + len) m += String.fromCharCode(u8[q++]); q++; if (m) mime = m.includes('/') ? m : 'image/' + m.toLowerCase(); }
          else { mime = /png/i.test(String.fromCharCode(u8[q], u8[q + 1], u8[q + 2])) ? 'image/png' : 'image/jpeg'; q += 3; }
          q++; // picture type
          const enc = u8[f];
          if (enc === 1 || enc === 2) { while (q + 1 < f + len && !(u8[q] === 0 && u8[q + 1] === 0)) q += 2; q += 2; } else { while (q < f + len && u8[q]) q++; q++; }
          return new Blob([u8.subarray(q, f + len)], { type: mime });
        }
        p = f + len;
      }
    }
    if (u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43) { // fLaC
      let p = 4;
      while (p + 4 < u8.length) {
        const last = u8[p] & 128, type = u8[p] & 127, len = (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3], b = p + 4;
        if (type === 6) {
          const dv = new DataView(u8.buffer, u8.byteOffset + b, len); let q = 4;
          const ml = dv.getUint32(q); q += 4; const mime = new TextDecoder().decode(u8.subarray(b + q, b + q + ml)); q += ml;
          const dl = dv.getUint32(q); q += 4 + dl + 16; const pl = dv.getUint32(q); q += 4;
          return new Blob([u8.subarray(b + q, b + q + pl)], { type: mime || 'image/jpeg' });
        }
        if (last) break; p = b + len;
      }
    }
    if (String.fromCharCode(u8[4], u8[5], u8[6], u8[7]) === 'ftyp') { // covr → data
      const i = indexOfStr(u8, 'covr'); if (i > 0) { const j = indexOfStr(u8, 'data', i); if (j > 0) { const n = new DataView(u8.buffer, u8.byteOffset + j - 4, 4).getUint32(0); const body = u8.subarray(j + 12, j - 4 + n); return new Blob([body], { type: body[0] === 0x89 ? 'image/png' : 'image/jpeg' }); } }
    }
  } catch { /* no picture */ }
  return null;
}
function indexOfStr(u8, s, from = 0) { const c = [...s].map((x) => x.charCodeAt(0)); outer: for (let i = from; i < u8.length - 4; i++) { for (let k = 0; k < 4; k++) if (u8[i + k] !== c[k]) continue outer; return i; } return -1; }
async function thumb(blob, px = 300) {
  const bm = await createImageBitmap(blob);
  const s = Math.min(1, px / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * s)), h = Math.max(1, Math.round(bm.height * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(bm, 0, 0, w, h); bm.close && bm.close();
  return c.toDataURL('image/jpeg', 0.82);
}

/* ---------------- YouTube titles: "Artist - Song (Official MV)" ---------------- */
const YT_JUNK = /[\[(【「『（][^\])】」』）]*(official|mv|m\/v|audio|lyric|visuali[sz]er|music\s*video|เนื้อเพลง|คอร์ด|ฟังเพลง|full|hd|4k|live|เวอร์ชัน|version|teaser|โปรโมท)[^\])】」』）]*[\])】」』）]/gi;
export function splitYtTitle(title, channel) {
  let s = String(title || '').replace(YT_JUNK, ' ').replace(/\s*[|｜].*$/, '').replace(/\s+(official\s*(music\s*)?(video|audio|mv)|mv|m\/v|lyrics?\s*video)\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
  const ch = String(channel || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*(official|vevo|channel)\s*$/i, '').trim();
  const m = s.match(/^(.+?)\s+[-–—]\s+(.+)$/) || s.match(/^(.+?)\s*[-–—:]\s*(.+)$/);
  if (m) {
    const a = m[1].replace(/^["“'‘]|["”'’]$/g, '').trim(), b = m[2].replace(/^["“'‘]|["”'’]$/g, '').trim();
    const n = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), cn = n(ch), isCh = (x) => { const k = n(x); return !!(cn && k && (cn.includes(k) || k.includes(cn))); };
    if (isCh(b) && !isCh(a)) return { artist: b, title: a };
    if (isCh(a)) return { artist: a, title: b };
    if (/[\u0E00-\u0E7F]/.test(a)) return { artist: b, title: a }; // Thai clips are usually "song - artist"
    return { artist: a, title: b };
  }
  return { artist: ch, title: s.replace(/^["“]|["”]$/g, '') || title };
}

/* ---------------- the library ---------------- */
export class MusicLib {
  /** deps: {getLibrary, getBe(song), mainBe(), LS, onChange()} */
  constructor(d) {
    this.d = d; this.tags = new Map(); this.ready = this.load(); this.scanning = false; this.done = 0; this.todo = 0;
    this.stats = d.LS.get('hifiStats', {}); // key -> {t, a, p (synced plays), dp (new plays), l (last played ms), f (fav), fu (fav changed ms)}
    this.yt = d.LS.get('hifiYtLib', []); // [{v, title, artist, album, channel, dur, thumb, added}]
    this.covers = new Map();
    this.levels = d.LS.get('hifiLevels', {}); // song id|size -> {lufs, peak}
  }
  levelKey(it) { return it.id + '|' + (it.size || ''); }
  levelOf(it) { return it && it.src === 'drive' ? this.levels[this.levelKey(it)] || null : null; }
  setLevel(it, m) { this.levels[this.levelKey(it)] = m; this.d.LS.set('hifiLevels', this.levels); }
  async load() { try { this.tags = await allTags(); } catch { this.tags = new Map(); } }
  tagKey(s) { return s.id + '|' + (s.modified || '') + '|' + (s.size || 0); }

  /** every track the library shows: Drive audio files (with their tags) + saved YouTube clips */
  tracks() {
    const out = [];
    for (const s of this.d.getLibrary()) {
      if (s.kind !== 'audio') continue;
      const g = this.tags.get(this.tagKey(s)) || {};
      let folder = String(s.folder || '').split('/').filter(Boolean).pop() || '';
      if (/^(mp3|flac|wav|m4a|aac|ogg|audio|music|musics|songs?|karaoke|video|new folder.*|เพลง|เพลงฟัง|เพลงใหม่|ไฟล์เพลง|ทั่วไป|อื่น ?ๆ)$/i.test(folder)) folder = ''; // a plain storage folder is not an album
      folder = folder.replace(/^[\d.,]+\s*[KMk]?\s*views\s*·\s*[\d.,]+\s*[KMk]?\s*reactions\s*/i, '').replace(/\s*[-–|]\s*(let the music flow|official.*)$/i, '').trim();
      let folderArtist = ''; { const fm = folder.match(/^(.+?)\s+-\s+(.+)$/); if (fm) { folderArtist = fm[1].trim(); folder = fm[2].trim(); } } // "Artist - Album"
      const numArtist = /^\d{1,3}$/.test(String(s.artist || '').trim());
      out.push({ src: 'drive', id: s.id, ext: s.ext, modified: s.modified, size: s.size, lib: s.srcName || '', key: 'd:' + s.id,
        title: g.title || s.title, artist: g.artist || (numArtist ? '' : s.artist) || g.albumArtist || '', albumArtist: g.albumArtist || folderArtist || (!g.artist && folder ? 'รวมเพลง' : ''), album: g.album || folder, year: g.year || '', genre: g.genre || '',
        track: g.track || (numArtist ? +s.artist : s.track || 0), disc: g.disc || 0, dur: g.dur || 0, kbps: g.kbps || 0, pic: g.pic || '', tagged: !!g.scanned, added: Date.parse(s.modified) || 0 });
    }
    for (const y of this.yt) out.push({ src: 'yt', v: y.v, key: 'y:' + y.v, title: y.title, artist: y.artist || y.channel || '', album: y.album || 'YouTube', year: (y.published || '').slice(0, 4), genre: y.genre || '', dur: y.dur || 0, cover: y.thumb || `https://i.ytimg.com/vi/${y.v}/mqdefault.jpg`, added: Date.parse(y.added) || 0, track: y.pos || 0 });
    return out;
  }

  /* ----- reading tags in the background ----- */
  async scan(onStep) {
    await this.ready;
    if (this.scanning) return; this.scanning = true;
    try {
      const songs = this.d.getLibrary().filter((s) => s.kind === 'audio' && !this.tags.has(this.tagKey(s)));
      this.todo = songs.length; this.done = 0; if (!songs.length) return;
      let i = 0, last = 0;
      const worker = async () => {
        while (i < songs.length && this.scanning) {
          const s = songs[i++];
          let g = { scanned: 1 };
          try { g = { ...(await this.readSong(s)), scanned: 1 }; } catch { g.failed = 1; }
          this.tags.set(this.tagKey(s), g);
          try { await tx(TAGS, 'readwrite', (st) => st.put(g, this.tagKey(s))); } catch { }
          this.done++;
          if (Date.now() - last > 1200 || this.done === this.todo) { last = Date.now(); onStep && onStep(this.done, this.todo); }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } finally { this.scanning = false; onStep && onStep(this.done, this.todo); }
  }
  stop() { this.scanning = false; }
  async bytes(s, a, b) {
    const be = this.d.getBe(s);
    if (be.range) { const u = await be.range(s.id, a, b); return u.length > b - a + 1 ? u.subarray(0, b - a + 1) : u; }
    const all = new Uint8Array(await be.file(s.id, s.modified)); return all.subarray(a, b + 1);
  }
  async readSong(s) {
    const size = s.size || 0;
    let u8 = await this.bytes(s, 0, Math.min(size ? size - 1 : 65535, 65535));
    let t = readTags(u8, size || u8.length, s.ext);
    // a big ID3 tag (large cover) can push the first audio frame out of reach: read a little more there for the length
    if (s.ext === 'mp3' && !t.dur && t.audioAt > u8.length && t.audioAt < size) { const more = await this.bytes(s, t.audioAt, Math.min(size - 1, t.audioAt + 8191)); const r = mp3Length(more, 0, size - t.audioAt); if (r) { t.dur = r.dur; t.kbps = r.kbps; } }
    if (s.ext === 'mp3' && !t.title && size > 128) { try { const v1 = readId3v1(await this.bytes(s, size - 128, size - 1)); if (v1) for (const k of Object.keys(v1)) if (!t[k] && v1[k]) t[k] = v1[k]; } catch { } }
    if (t.pic === 'here') { try { const c = coverFromBytes(u8); if (c) await this.saveCover('d:' + s.id, await thumb(c)); else t.pic = ''; } catch { t.pic = ''; } }
    delete t.audioAt;
    return t;
  }

  /* ----- covers: kept small (300 px JPEG) on this device ----- */
  async saveCover(key, url) { this.covers.set(key, url); try { await tx(COV, 'readwrite', (st) => st.put(url, key)); } catch { } }
  async cover(tr) {
    if (tr.cover) return tr.cover;
    if (this.covers.has(tr.key)) return this.covers.get(tr.key);
    let url = '';
    try { url = (await tx(COV, 'readonly', (st) => st.get(tr.key))) || ''; } catch { }
    if (!url && tr.pic === 'later' && tr.src === 'drive') {
      const g = this.tags.get(this.tagKey(tr)) || {};
      const s = this.d.getLibrary().find((x) => x.id === tr.id);
      if (s && g.picEnd && g.picEnd < 4 * 1024 * 1024) { try { const c = coverFromBytes(await this.bytes(s, 0, g.picEnd + 16)); if (c) { url = await thumb(c); await this.saveCover(tr.key, url); } } catch { } }
    }
    if (url || tr.tagged || tr.src !== 'drive') this.covers.set(tr.key, url); // not read yet: try again after the scan
    return url;
  }

  /* ----- listening stats + favourites ----- */
  st(tr) { return this.stats[tr.key] || null; }
  isFav(tr) { const s = this.stats[tr.key]; return !!(s && s.f); }
  touch(tr) { const s = this.stats[tr.key] || (this.stats[tr.key] = { t: tr.title, a: tr.artist, p: 0, dp: 0, l: 0, f: 0, fu: 0 }); s.t = tr.title; s.a = tr.artist; return s; }
  played(tr) { const s = this.touch(tr); s.dp = (s.dp || 0) + 1; s.l = Date.now(); this.saveStats(); }
  toggleFav(tr) { const s = this.touch(tr); s.f = s.f ? 0 : 1; s.fu = Date.now(); this.saveStats(); return !!s.f; }
  plays(tr) { const s = this.stats[tr.key]; return s ? (s.p || 0) + (s.dp || 0) : 0; }
  saveStats() { this.d.LS.set('hifiStats', this.stats); this.dirty = true; clearTimeout(this.syncT); this.syncT = setTimeout(() => this.sync(), 15000); }
  /** pull the saved YouTube clips + stats from the Sheet, push this device's new plays / favourite changes */
  async sync() {
    const be = this.d.mainBe(); if (!be || !be.post) return false;
    try {
      const items = Object.entries(this.stats).filter(([, s]) => s.dp || s.fu > (s.fs || 0)).map(([k, s]) => ({ k, t: s.t, a: s.a, dp: s.dp || 0, l: s.l || 0, f: s.f ? 1 : 0, fu: s.fu || 0 }));
      const r = await be.post('musicSync', { items });
      if (r && r.stats) {
        const seen = new Set();
        for (const [k, t, a, p, l, f, fu] of r.stats) { seen.add(k); const s = this.stats[k] || (this.stats[k] = {}); Object.assign(s, { t, a, p: +p || 0, dp: 0, l: Math.max(+l || 0, s.l || 0), f: +f ? 1 : 0, fu: +fu || 0, fs: +fu || 0 }); }
        for (const it of items) if (this.stats[it.k] && !seen.has(it.k)) this.stats[it.k].dp = 0;
        this.d.LS.set('hifiStats', this.stats);
      }
      if (r && r.yt) { this.yt = r.yt.map(([v, title, artist, album, channel, dur, thumb, added, pos, published]) => ({ v, title, artist, album, channel, dur: +dur || 0, thumb, added, pos: +pos || 0, published })); this.d.LS.set('hifiYtLib', this.yt); }
      this.dirty = false; this.d.onChange && this.d.onChange();
      return true;
    } catch (e) { this.syncErr = e.message; return false; }
  }
  async addYt(urls, album) {
    const be = this.d.mainBe(); if (!be || !be.post) throw new Error('ยังไม่ได้เชื่อมต่อ Google Sheet');
    let r;
    try { r = await be.post('musicAdd', { urls, album: album || '' }); if (r.error) throw new Error(r.error); }
    catch (e) { throw new Error(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 2.3 ก่อน (วางโค้ด Code.gs ใหม่ แล้ว Deploy เวอร์ชันใหม่)' : e.message); }
    await this.sync();
    return r;
  }
  async removeYt(vs) { const be = this.d.mainBe(); const r = await be.post('musicRemove', { vs }); if (r.error) throw new Error(r.error); this.yt = this.yt.filter((y) => !vs.includes(y.v)); this.d.LS.set('hifiYtLib', this.yt); return r; }
}

/* ---------------- loudness (simplified EBU R128 / BS.1770: K-weighting, 400 ms blocks, absolute + relative gate) ----------------
 * Songs cut from different YouTube clips come at very different levels; measuring each once lets the player even them out.
 * MP3s are measured from three slices (MP3 frames decode on their own), other formats in full when small enough. */
export const LEVEL_TARGET = -14; // LUFS, the level streaming services play at
export async function measureLoudness(ctx, u8, ext) {
  const parts = [];
  const dec = (bytes) => new Promise((res, rej) => { const b = bytes.slice().buffer; const p = ctx.decodeAudioData(b, res, rej); if (p && p.then) p.then(res, rej); });
  if (ext === 'mp3' && u8.length > 2.5e6) {
    const n = 640 * 1024;
    for (const f of [0.18, 0.48, 0.78]) { const a = Math.floor(u8.length * f); try { parts.push(await dec(u8.subarray(a, Math.min(u8.length, a + n)))); } catch { } }
  }
  if (!parts.length) { if (u8.length > 40e6) return null; parts.push(await dec(u8)); }
  let blocks = [], peak = 0;
  for (const buf of parts) {
    const sr = buf.sampleRate, oc = new OfflineAudioContext(buf.numberOfChannels, buf.length, sr);
    const src = oc.createBufferSource(); src.buffer = buf;
    const sh = oc.createBiquadFilter(); sh.type = 'highshelf'; sh.frequency.value = 1681; sh.gain.value = 4;
    const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.5;
    src.connect(sh); sh.connect(hp); hp.connect(oc.destination); src.start();
    const k = await oc.startRendering();
    const step = Math.round(sr * 0.1), win = step * 4, chs = [];
    for (let c = 0; c < Math.min(2, k.numberOfChannels); c++) chs.push(k.getChannelData(c));
    for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 7) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }
    const sq = chs.map((d) => { const s = new Float64Array(d.length + 1); for (let i = 0; i < d.length; i++) s[i + 1] = s[i] + d[i] * d[i]; return s; });
    for (let a = 0; a + win <= k.length; a += step) { let z = 0; for (const s of sq) z += (s[a + win] - s[a]) / win; blocks.push(z); }
  }
  const L = (z) => -0.691 + 10 * Math.log10(z);
  blocks = blocks.filter((z) => z > 0 && L(z) > -70);
  if (!blocks.length) return null;
  const rel = L(blocks.reduce((s, z) => s + z, 0) / blocks.length) - 10;
  const g = blocks.filter((z) => L(z) > rel);
  return { lufs: +L(g.reduce((s, z) => s + z, 0) / g.length).toFixed(1), peak: +peak.toFixed(3) };
}
/** dB to apply so the song plays at the target level; boosts stay small enough not to slam the limiter */
export function levelDb(m) {
  if (!m) return 0;
  let db = LEVEL_TARGET - m.lufs;
  if (db > 0 && m.peak > 0) db = Math.min(db, 20 * Math.log10(1.2 / m.peak) + 3);
  return Math.max(-12, Math.min(8, db));
}
