// Add new songs: open .rar / .zip / files / a folder in the browser, read each song's details,
// compare with the songs already in the library (duplicates), then upload the chosen ones to Drive and add them to the sheet.
import { unzipSync } from 'fflate';
import { emkInfoFromPrefix, emkInfoRange, emkInfoFromBlock, lyrHeader, karHeader } from './formats.js';

export const MIDI_EXT = ['emk', 'kar', 'mid', 'midi'];
export const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'wma'];
export const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'avi', 'mpg', 'mpeg', 'dat', 'vob', 'wmv', 'flv', 'ts', '3gp'];
const AUX = ['lyr', 'cur', 'lrc'];
const kindOf = (e) => (MIDI_EXT.includes(e) ? 'midi' : AUDIO_EXT.includes(e) ? 'audio' : VIDEO_EXT.includes(e) ? 'video' : AUX.includes(e) ? 'aux' : '');
const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };
const baseOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(0, i) : n; };
const nameOf = (p) => p.slice(p.lastIndexOf('/') + 1);
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/* ---------- 1) read the chosen files into [{rel, bytes}] ---------- */
let unrarMod = null;
async function unrar(buf) {
  if (!unrarMod) unrarMod = import('node-unrar-js');
  const { createExtractorFromData } = await unrarMod;
  const wasmBinary = await (await fetch('vendor/unrar.wasm')).arrayBuffer();
  const ex = await createExtractorFromData({ wasmBinary, data: buf });
  const out = [];
  for (const f of ex.extract().files) {
    if (f.fileHeader.flags.directory || !f.extraction) continue;
    out.push({ rel: f.fileHeader.name.replace(/\\/g, '/'), bytes: f.extraction });
  }
  return out;
}
const WANT = (n) => kindOf(extOf(n)) !== '';
/** files: FileList / File[]; returns {entries, packName} */
export async function readPicked(files, onStep) {
  const entries = []; let packName = '';
  for (const f of files) {
    const e = extOf(f.name), rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
    if (e === 'rar' || e === 'zip') {
      onStep && onStep({ phase: 'open', name: f.name, size: f.size });
      await tick();
      const buf = await f.arrayBuffer();
      packName = packName || baseOf(f.name);
      let list;
      try {
        list = e === 'rar' ? await unrar(buf) : Object.entries(unzipSync(new Uint8Array(buf))).map(([rel, bytes]) => ({ rel, bytes }));
      } catch (err) { throw new Error(`แตกไฟล์ ${f.name} ไม่ได้ (${/password|encrypted/i.test(err.message) ? 'มีรหัสผ่าน' : err.message})`); }
      for (const x of list) if (WANT(x.rel) && x.bytes.length) entries.push(x);
    } else if (WANT(f.name)) {
      if (!packName && f.webkitRelativePath) packName = f.webkitRelativePath.split('/')[0];
      entries.push({ rel, file: f, size: f.size });
    }
  }
  // one folder around everything (e.g. "2026-01/…"): use it as the pack name, keep what is inside
  const tops = new Set(entries.map((x) => (x.rel.includes('/') ? x.rel.split('/')[0] : '')));
  if (entries.length && tops.size === 1 && !tops.has('')) {
    const top = [...tops][0];
    for (const x of entries) x.rel = x.rel.slice(top.length + 1);
    packName = top;
  }
  return { entries, packName };
}
const bytesOf = async (x) => x.bytes || (x.bytes = new Uint8Array(await x.file.arrayBuffer()));
const sizeOf = (x) => (x.bytes ? x.bytes.length : x.size);

/* ---------- 2) group into songs and read their details ---------- */
function emkInfo(b) {
  let info = emkInfoFromPrefix(b.subarray(0, 8192));
  if (info._tbl) { const [a, c] = info._tbl; const rg = emkInfoRange(b.subarray(a, c), a); info = rg ? emkInfoFromBlock(b.subarray(rg[0], rg[1]), rg[0]) : {}; }
  return info;
}
const junk = (s) => /^[0\s.\-_]*$/.test(String(s || ''));
/** NCN: Song/1/x.mid -> Lyrics/1/x.lyr (or same folder, or any x.lyr in the pack) */
function findAux(byName, rel, ext, sub) {
  const want = (baseOf(nameOf(rel)) + '.' + ext).toLowerCase();
  const c = byName.get(want) || [];
  if (!c.length) return null;
  const d = dirOf(rel).toLowerCase();
  const mirror = d.replace(/(^|\/)songs?(\/|$)/, `$1${sub}$2`);
  return c.find((x) => dirOf(x.rel).toLowerCase() === d) || c.find((x) => dirOf(x.rel).toLowerCase() === mirror) || (c.length === 1 ? c[0] : null);
}
export async function buildSongs(entries, onStep) {
  const byName = new Map();
  for (const x of entries) { const k = nameOf(x.rel).toLowerCase(); let a = byName.get(k); if (!a) byName.set(k, (a = [])); a.push(x); }
  const mains = entries.filter((x) => { const k = kindOf(extOf(x.rel)); return k && k !== 'aux'; });
  const songs = [];
  for (let i = 0; i < mains.length; i++) {
    const m = mains[i], ext = extOf(m.rel), kind = kindOf(ext), base = baseOf(nameOf(m.rel));
    const s = { rel: m.rel, main: m, ext, kind, size: sizeOf(m), code: '', title: base, artist: '', key: '', lyr: null, cur: null, lrc: null, note: '' };
    try {
      if (ext === 'emk') {
        const info = emkInfo(await bytesOf(m));
        s.code = junk(info.CODE) ? '' : info.CODE || ''; s.title = junk(info.TITLE) ? base : info.TITLE || base; s.artist = info.ARTIST || ''; s.key = info.KEY || '';
        if ((info.TYPE || 'MIDI').toUpperCase() !== 'MIDI') s.bad = 'EMK ชนิดนี้เล่นไม่ได้';
      } else if (kind === 'midi') {
        s.code = base;
        s.lyr = findAux(byName, m.rel, 'lyr', 'lyrics'); s.cur = findAux(byName, m.rel, 'cur', 'cursor');
        if (s.lyr) Object.assign(s, pick(lyrHeader((await bytesOf(s.lyr)).subarray(0, 1024))));
        else if (ext === 'kar' || ext === 'mid' || ext === 'midi') Object.assign(s, pick(karHeader((await bytesOf(m)).subarray(0, 65536))));
        if (ext !== 'kar' && !s.lyr) s.note = 'ไม่มีไฟล์เนื้อร้อง (.lyr)';
      } else {
        const mm = base.match(/^(.*?)\s+-\s+(.*)$/); if (mm) { s.artist = mm[1].trim(); s.title = mm[2].trim(); }
        if (kind === 'audio') { // the song's own tags (ID3 / FLAC / M4A) beat the file name
          const head = m.bytes ? m.bytes.subarray(0, 65536) : m.file ? new Uint8Array(await m.file.slice(0, 65536).arrayBuffer()) : null;
          if (head) { const t = readTags(head, sizeOf(m), ext); if (t.title) s.title = t.title; if (t.artist) s.artist = t.artist; }
        }
        s.lrc = findAux(byName, m.rel, 'lrc', '');
      }
    } catch { /* unreadable: keep the file name */ }
    if (!s.title) s.title = base;
    songs.push(s);
    if (i % 5 === 0 || i === mains.length - 1) { onStep && onStep({ phase: 'read', i: i + 1, n: mains.length, title: s.title }); await tick(); }
  }
  return songs;
}
import { readTags } from './musiclib.js';
export const WRITE_STEPS = "วิธีแก้ (ทำครั้งเดียว):\n① เปิดโปรเจกต์ Apps Script → ⚙ การตั้งค่าโปรเจกต์ → ติ๊ก “แสดงไฟล์ Manifest appsscript.json”\n② เปิด appsscript.json แล้ววางทับด้วยไฟล์ใหม่\n③ วาง Code.gs เวอร์ชัน 2.7 → เลือกฟังก์ชัน testWrite → กด Run → กดอนุญาตสิทธิ์ (ถ้าขึ้นคำเตือน กด ขั้นสูง → ไปที่โปรเจกต์)\n④ Deploy → จัดการการทำให้ใช้งานได้ → ✏ แก้ไข → เวอร์ชัน: เวอร์ชันใหม่ → Deploy";
const tick = () => new Promise((r) => setTimeout(r, 0)); // let the screen repaint the progress
const pick = (h) => { const o = {}; for (const k of ['title', 'artist', 'key', 'code']) if (h && h[k]) o[k] = String(h[k]).trim(); return o; };

/* ---------- 3) duplicates ---------- */
// loose keys: "บวชพระทำไม.." = "บวชพระทำไม", "พ่อฅนดี(ไอ้คนดี)" = "พ่อฅนดี", spaces/case ignored
export const tKey = (t) => String(t || '').normalize('NFC').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/\b(v\.?|ver\.?|version|cover)\b/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const aKey = (a) => String(a || '').normalize('NFC').toLowerCase().replace(/\b(feat\.?|ft\.?)\b.*$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
const sameArtist = (a, b) => !a || !b || a === b || a.includes(b) || b.includes(a);
const fmt = (s) => (s.ext === 'emk' ? 'EMK' : s.kind === 'midi' ? (s.ext === 'kar' ? 'KAR' : 'NCN/MIDI') : s.ext.toUpperCase());
const group = (s) => (s.ext === 'emk' ? 'emk' : s.kind === 'midi' ? 'mid' : s.kind);
const rank = (s) => (s.ext === 'emk' ? 0 : s.kind === 'midi' ? (s.lyr || s.ext === 'kar' ? 1 : 5) : s.kind === 'audio' ? 2 : 3);

/**
 * status of each new song:
 *  file  = this exact file is already in the library (same type, code and size)
 *  have  = this song (title + artist) is already there in the same type
 *  other = the song is there, but in another type (e.g. you have NCN, this is EMK)
 *  pack  = the same song appears again inside this pack (the better version is kept)
 *  new   = not in the library
 */
export function checkDuplicates(songs, library) {
  const idx = new Map(), codes = new Map();
  for (const x of library) {
    if (x.kind === 'yt') continue;
    if (x.code) { const c = String(x.code); let b = codes.get(c); if (!b) codes.set(c, (b = [])); b.push(x); }
    const k = tKey(x.title); if (!k) continue;
    let a = idx.get(k); if (!a) idx.set(k, (a = [])); a.push(x);
  }
  for (const s of songs) {
    s.tk = tKey(s.title); s.ak = aKey(s.artist); s.fmt = fmt(s); s.match = null;
    const cands = (idx.get(s.tk) || []).filter((x) => sameArtist(aKey(x.artist), s.ak));
    const exact = (idx.get(s.tk) || []).concat(s.code ? codes.get(s.code) || [] : []).find((x) => x.ext === s.ext && Number(x.size) === s.size && (!s.code || String(x.code) === s.code));
    const same = cands.find((x) => group(x) === group(s));
    if (exact) { s.status = 'file'; s.match = exact; }
    else if (same) { s.status = 'have'; s.match = same; }
    else if (cands.length) { s.status = 'other'; s.match = cands[0]; }
    else s.status = 'new';
  }
  // inside the pack: keep the best version of each song (EMK > NCN with lyrics > audio > video)
  const best = new Map();
  for (const s of songs) {
    if (s.status !== 'new' || !s.tk) continue;
    const k = s.tk + '|' + s.ak, b = best.get(k);
    if (!b || rank(s) < rank(b)) best.set(k, s);
  }
  for (const s of songs) if (s.status === 'new' && s.tk && best.get(s.tk + '|' + s.ak) !== s) { s.status = 'pack'; s.match = best.get(s.tk + '|' + s.ak); }
  for (const s of songs) s.on = s.status === 'new' && !s.bad;
  return songs;
}
export const STATUS = {
  new: ['ใหม่', 'ยังไม่มีในคลัง'],
  pack: ['ซ้ำในชุดนี้', 'เพลงเดียวกันอีกชนิดไฟล์ในชุดที่เลือก (เพิ่มแบบที่ดีกว่าแล้ว)'],
  other: ['มีแล้ว (คนละชนิด)', 'มีเพลงนี้แล้วแต่เป็นไฟล์ชนิดอื่น'],
  have: ['มีแล้ว', 'มีเพลงนี้แล้ว ชนิดไฟล์เดียวกัน'],
  file: ['ไฟล์ซ้ำ', 'ไฟล์นี้มีอยู่ในคลังแล้ว'],
};

/* ---------- 4) upload + add to the sheet ---------- */
async function b64(bytes) {
  // FileReader is fast and safe for big files
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(new Blob([bytes])); });
}
/** songs to add -> Drive (under the first music folder / dest, keeping the pack's folders) -> sheet rows */
const songBytes = (s) => [s.main, s.lyr, s.cur, s.lrc].reduce((a, x) => a + (x ? sizeOf(x) : 0), 0);
/** onStep({phase: 'upload'|'saved', done, total, added, bytesDone, bytesTotal, current: [titles], saved: [songs]}); stop() -> true cancels between batches */
export async function uploadSongs(be, songs, dest, onStep, stop) {
  const st = { done: 0, total: songs.length, added: 0, bytesDone: 0, bytesTotal: songs.reduce((a, s) => a + songBytes(s), 0), cancelled: false };
  const LIMIT = 2.5 * 1024 * 1024; // raw bytes per request: small enough for the bar to move smoothly
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    if (stop && stop()) { st.cancelled = true; batch = []; return; }
    onStep && onStep({ ...st, phase: 'upload', current: batch.map((s) => s.title), sending: batch });
    const files = [];
    for (const s of batch) for (const x of [s.main, s.lyr, s.cur, s.lrc]) if (x && !files.some((f) => f.rel === x.rel)) files.push({ rel: x.rel, b64: await b64(await bytesOf(x)) });
    let up;
    for (let t = 0; ; t++) {
      try { up = await be.post('upload', { dest, files }); break; }
      catch (e) {
        if (/ไม่รู้จักคำสั่ง/.test(e.message)) throw new Error('ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 2.1 ก่อน');
        if (/insufficient|permission|scope|สิทธิ์/i.test(e.message)) throw new Error('Apps Script ยังไม่มีสิทธิ์เขียนไฟล์ลง Drive\n' + WRITE_STEPS + '\nข้อความจาก Google: ' + e.message);
        if (t >= 2) throw e; await new Promise((r) => setTimeout(r, 4000));
      }
    }
    const rows = batch.map((s) => {
      const m = up.files[s.main.rel], id = (x) => (x && up.files[x.rel] ? up.files[x.rel].id : '');
      return { id: m.id, file: m.name, folder: m.folder, ext: s.ext, kind: s.kind, size: m.size || s.size, modified: m.modified, code: s.code, title: s.title, artist: s.artist, key: s.key, lyrId: id(s.lyr), curId: id(s.cur), lrcId: id(s.lrc), parentId: m.parentId };
    });
    const r = await be.post('addSongs', { songs: rows });
    st.added += r.added || 0; st.done += batch.length; st.bytesDone += batch.reduce((a, s) => a + songBytes(s), 0);
    const saved = batch; batch = [];
    onStep && onStep({ ...st, phase: 'saved', saved });
  };
  let size = 0;
  for (const s of songs) {
    const sz = songBytes(s);
    if (batch.length && (size + sz > LIMIT || batch.length >= 8)) { await flush(); size = 0; if (st.cancelled) break; }
    batch.push(s); size += sz;
  }
  await flush();
  return st;
}
