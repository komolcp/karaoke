// Talks to the Apps Script backend and reads song files from Google Drive (with an on-device cache).
const LS = {
  get(k, d) { try { const v = localStorage.getItem('k.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('k.' + k, JSON.stringify(v)); } catch { } },
};
export { LS };
import { emkInfoFromPrefix, emkInfoRange, emkInfoFromBlock, lyrHeader, karHeader } from './formats.js';

// the song list can be large (100k+ songs): keep it in Cache Storage, not localStorage
const LIB_KEY = 'https://karaoke.cache/__library.json'; // the main library (kept for older versions)
const libMem = new Map();
const libKeyOf = (key) => (key ? `https://karaoke.cache/__library-${key}.json` : LIB_KEY);
export async function getLibCache(key = '') {
  if (libMem.has(key)) return libMem.get(key);
  let lib = null;
  try { const c = await caches.open('karaoke-lib'); const r = await c.match(libKeyOf(key)); if (r) lib = await r.json(); } catch { }
  if (!lib && !key) { const old = LS.get('lib', null); if (old) lib = old; }
  if (lib) libMem.set(key, lib);
  return lib;
}
export async function setLibCache(lib, key = '') {
  libMem.set(key, lib);
  if (!key) try { localStorage.removeItem('k.lib'); } catch { }
  try { const c = await caches.open('karaoke-lib'); await c.put(libKeyOf(key), new Response(JSON.stringify(lib), { headers: { 'content-type': 'application/json' } })); } catch { }
}
/** short stable id of a library (from its Apps Script URL), stored with each song as `src` */
export function libKey(url) { let h = 5381; for (const ch of String(url)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'L' + h.toString(36); }

const CACHE = 'karaoke-songs-v1';
const DRIVE = () => LS.get('driveBase', 'https://www.googleapis.com/drive/v3/files');

export class Backend {
  constructor(url, pin, { name = '', extra = false } = {}) { this.url = url; this.pin = pin; this.token = null; this.tokenExp = 0; this.name = name; this.extra = extra; this.key = extra ? libKey(url) : '';
    this.driveBase = LS.get('devDriveFromUrl', false) ? new URL(url).origin + '/drive/v3/files' : null; } // test setups only

  async call(a, extra = {}) {
    const u = new URL(this.url);
    u.searchParams.set('a', a); u.searchParams.set('pin', this.pin);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    let r;
    try { r = await fetch(u, { redirect: 'follow' }); }
    catch { throw new Error('ติดต่อ Apps Script ไม่ได้ (ตรวจ URL และอินเทอร์เน็ต)'); }
    const txt = await r.text();
    let j;
    try { j = JSON.parse(txt); } catch { throw new Error('Apps Script ตอบกลับผิดรูปแบบ — ตรวจว่า Deploy แบบ "ทุกคน (Anyone)" แล้ว'); }
    if (j.error) throw new Error(j.error);
    return j;
  }

  async post(a, body = {}) {
    let r;
    // text/plain avoids a CORS preflight; Apps Script reads the raw body
    try { r = await fetch(this.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, a, pin: this.pin }) }); }
    catch { throw new Error('ติดต่อ Apps Script ไม่ได้'); }
    let j;
    try { j = JSON.parse(await r.text()); } catch { throw new Error('Apps Script ตอบกลับผิดรูปแบบ — อาจยังไม่ได้อัปเดตโค้ดเป็นเวอร์ชัน 1.1'); }
    if (j.error) throw new Error(j.error);
    return j;
  }

  async playlists() {
    try { const j = await this.call('playlists'); LS.set('playlists', j.lists); return j.lists; }
    catch (e) {
      if (/ไม่รู้จักคำสั่ง/.test(e.message)) throw new Error('ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.1 ก่อน จึงจะใช้ Playlist ได้');
      const c = LS.get('playlists', null); if (c) return c;
      throw e;
    }
  }

  async getToken(force) {
    if (!force && this.token && Date.now() < this.tokenExp) return this.token;
    const j = await this.call('token');
    this.token = j.token; this.tokenExp = Date.now() + (j.ttl || 1800) * 1000;
    return this.token;
  }

  async library() {
    const cached = await getLibCache(this.key);
    try {
      const j = await this.call('list', cached ? { since: cached.stamp } : {});
      if (j.same && cached) return cached;
      const lib = { stamp: j.stamp, soundfonts: j.soundfonts || [], songs: j.songs.map((r) => Object.fromEntries(j.cols.map((c, i) => [c, r[i]]))) };
      if (!this.extra) LS.set('sfList', lib.soundfonts);
      await setLibCache(lib, this.key);
      return lib;
    } catch (e) {
      if (cached) { cached.offline = String(e.message); return cached; }
      throw e;
    }
  }

  /** the YouTube index (clips of chosen karaoke channels), cached on this device */
  async ytIndex() {
    const key = this.key ? this.key + '-yt' : 'yt';
    const cached = await getLibCache(key);
    try {
      const j = await this.call('ytIndex', cached ? { since: cached.stamp } : {});
      if (j.same && cached) return cached;
      const idx = { stamp: j.stamp, rows: j.rows };
      await setLibCache(idx, key);
      return idx;
    } catch (e) { if (cached) return cached; throw e; }
  }

  /**
   * Update the song list: (1) Apps Script walks the folders, skipping folders whose file count + size are unchanged;
   * (2) this browser reads song details (EMK title/artist/key…) of new files with small partial downloads.
   */
  async scan(onStep, onWalked) {
    const sum = { visited: 0, skipped: 0, changed: 0 };
    let r = await this.call('scan', { restart: '1' });
    const acc = (x) => { sum.visited += x.visited || 0; sum.skipped += x.skippedFolders || 0; sum.changed += x.changedFolders || 0; };
    acc(r); onStep && onStep({ ...r, ...sum });
    let n = 0;
    while ((r.walking || r.busy) && n++ < 2000) {
      if (r.busy) await new Promise((res) => setTimeout(res, 3000));
      r = await this.call('scan');
      acc(r); onStep && onStep({ ...r, ...sum });
    }
    onWalked && (await onWalked(r));
    if (r.pending) await this.readMeta((x) => onStep && onStep({ ...x, ...sum, reading: true }));
    return { ...r, ...sum };
  }

  async readMeta(onStep) {
    let total = null, guard = 0, workers = 6;
    for (;;) {
      let j;
      try { j = await this.call('pending', { limit: 300 }); }
      catch (e) { if (/ไม่รู้จักคำสั่ง/.test(e.message)) throw new Error('ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.3 ก่อน'); throw e; }
      if (total === null) total = j.total;
      if (!j.items.length) break;
      const results = [];
      let idx = 0, fails = 0, done = 0;
      const worker = async () => {
        while (idx < j.items.length) {
          const it = j.items[idx++];
          const r = await this.metaOf(it);
          if (r) results.push(r); else fails++; // network failure: stays pending, read again later
          done++;
          if (done % 10 === 0) onStep && onStep({ pending: Math.max(0, j.total - results.length), total });
        }
      };
      await Promise.all(Array.from({ length: workers }, worker));
      const sv = results.length ? await this.post('meta', { items: results }) : { saved: 0, pending: j.total };
      onStep && onStep({ pending: sv.pending, total });
      if (fails > j.items.length / 2) { workers = Math.max(2, workers - 2); await new Promise((r) => setTimeout(r, 20000)); } // Google is throttling: slow down
      if (!sv.saved) { if (++guard > 3) throw new Error('อ่านข้อมูลเพลงไม่ได้ (Google จำกัดการเข้าถึงชั่วคราว) ลองกดอัปเดตใหม่ภายหลัง ระบบจะทำต่อจากเดิม'); }
      else guard = 0;
      if (!sv.pending) break;
    }
  }

  /** read one song's details; returns null when the download failed (so it is retried later, not saved as done) */
  async metaOf([id, ext, size, lyrId]) {
    let bytes;
    const get = async (fid, a, b) => { const r = await this.rangeRetry(fid, a, b); if (!r) throw new Error('net'); return r; };
    try {
      if (ext === 'emk') {
        bytes = await get(id, 0, Math.max(63, Math.min(size || 8192, 8192) - 1));
        let info;
        try { info = emkInfoFromPrefix(bytes); } catch { return { id, status: 'ok' }; } // not a real EMK
        if (info._tbl) {
          const [a, b] = info._tbl;
          const rg = emkInfoRange(await get(id, a, b - 1), a);
          if (!rg) return { id, status: 'ok' };
          info = emkInfoFromBlock(await get(id, rg[0], rg[1] - 1), rg[0]);
        }
        const type = (info.TYPE || 'MIDI').toUpperCase();
        return { id, code: /^[0\s.\-_]*$/.test(info.CODE || '') ? '' : info.CODE, title: /^[0\s.\-_]*$/.test(info.TITLE || '') ? '' : info.TITLE, artist: info.ARTIST || '', key: info.KEY || '', status: type === 'MIDI' ? 'ok' : 'unsupported' };
      }
      if (lyrId) return { id, ...lyrHeader(await get(lyrId, 0, 1023)), status: 'ok' };
      return { id, ...karHeader(await get(id, 0, Math.min(size || 65536, 65536) - 1)), status: 'ok' };
    } catch (e) {
      if (e && e.message === 'net') return null;
      return { id, status: 'ok' }; // file content unreadable: keep the file name as the title
    }
  }

  /** partial download with retry/backoff on throttling (429/403/5xx) */
  async rangeRetry(id, a, b) {
    for (let k = 0; k < 4; k++) {
      try { return await this.range(id, a, b); }
      catch (e) {
        const st = +String(e.message).replace(/\D/g, '') || 0;
        if (st === 404) return null;
        await new Promise((r) => setTimeout(r, 1500 * 2 ** k + Math.random() * 1000));
      }
    }
    return null;
  }

  /** read a Drive file as bytes; cached on this device by id+version.
   *  A file that is already downloading (queue preloading) is shared, not fetched twice. */
  file(id, version, onProgress) {
    const key = `https://karaoke.cache/${id}?v=${encodeURIComponent(version || '')}`;
    const fl = (this.inflight || (this.inflight = new Map()));
    let job = fl.get(key);
    if (!job) {
      job = { listeners: new Set(), got: 0, total: 0 };
      job.p = this._file(id, key, (g, t) => { job.got = g; job.total = t; for (const f of job.listeners) { try { f(g, t); } catch { } } })
        .finally(() => fl.delete(key));
      fl.set(key, job);
    }
    if (onProgress) { job.listeners.add(onProgress); if (job.got) onProgress(job.got, job.total); }
    return job.p.finally(() => onProgress && job.listeners.delete(onProgress));
  }
  /** how much of a file that is downloading right now has arrived: {got, total} or null */
  progressOf(id, version) { const j = this.inflight && this.inflight.get(`https://karaoke.cache/${id}?v=${encodeURIComponent(version || '')}`); return j ? { got: j.got, total: j.total } : null; }
  async _file(id, key, onProgress) {
    let cache = null;
    try { cache = await caches.open(CACHE); const hit = await cache.match(key); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch { }
    const get = async (force) => {
      const tok = await this.getToken(force);
      return fetch(`${this.driveBase || DRIVE()}/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok } });
    };
    let r = await get(false);
    if (r.status === 401 || r.status === 403) r = await get(true);
    if (!r.ok) throw new Error('โหลดไฟล์จาก Drive ไม่ได้ (' + r.status + ')');
    const total = +r.headers.get('content-length') || 0;
    let buf;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader(); const chunks = []; let got = 0;
      for (; ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProgress(got, total); }
      buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    } else buf = new Uint8Array(await r.arrayBuffer());
    if (cache) {
      try { await cache.put(key, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })); } catch { /* storage full */ }
    }
    return buf;
  }

  /** fetch part of a Drive file (no cache) */
  /** Drive files.list with this library's token (every page) */
  async driveList(q, fields = 'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents)') {
    const out = []; let page = '';
    do {
      const u = new URL(this.driveBase || DRIVE());
      u.searchParams.set('q', q); u.searchParams.set('fields', fields); u.searchParams.set('pageSize', '1000');
      u.searchParams.set('supportsAllDrives', 'true'); u.searchParams.set('includeItemsFromAllDrives', 'true');
      if (page) u.searchParams.set('pageToken', page);
      let r = await fetch(u, { headers: { Authorization: 'Bearer ' + (await this.getToken()) } });
      if (r.status === 401) r = await fetch(u, { headers: { Authorization: 'Bearer ' + (await this.getToken(true)) } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); out.push(...(j.files || [])); page = j.nextPageToken || '';
    } while (page);
    return out;
  }
  /**
   * Listening songs kept in the "MP3" folder of the music folder, read straight from Drive
   * (so songs dropped there show up at once, before the next full "อัปเดตรายชื่อเพลง").
   * Returns [{id, name, size, modified, folder}] or null when there is no MP3 folder.
   */
  async mp3Tree() {
    const FOLDER = 'application/vnd.google-apps.folder';
    let roots = null;
    try { roots = (await this.call('roots')).roots.map((r) => r.id); } catch { /* Apps Script before 2.5 */ }
    const cands = await this.driveList(`name = 'MP3' and mimeType = '${FOLDER}' and trashed = false`);
    let top = null;
    for (const c of cands) {
      const pid = (c.parents || [])[0]; if (!pid) continue;
      if (roots) { if (roots.includes(pid)) { top = c; break; } continue; }
      const up = await this.driveList(`name = 'Karaoke' and mimeType = '${FOLDER}' and trashed = false`, 'files(id)');
      if (up.some((x) => x.id === pid)) { top = c; break; }
    }
    if (!top) return null;
    const out = [], queue = [[top.id, 'MP3', top.name]]; let n = 0;
    out.folders = [];
    while (queue.length && n++ < 300) {
      const [fid, path, fname] = queue.shift();
      out.folders.push({ id: fid, name: fname, path });
      for (const f of await this.driveList(`'${fid}' in parents and trashed = false`)) {
        if (f.mimeType === FOLDER) { if (!/^[_.]/.test(f.name)) queue.push([f.id, path + '/' + f.name, f.name]); continue; }
        if (/\.(mp3|m4a|flac|wav|ogg|oga|opus|aac|wma)$/i.test(f.name)) out.push({ id: f.id, name: f.name, size: +f.size || 0, modified: f.modifiedTime || '', folder: path, parent: fid });
      }
    }
    return out;
  }

  async range(id, a, b) {
    const get = async (force) => fetch(`${this.driveBase || DRIVE()}/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + (await this.getToken(force)), Range: `bytes=${a}-${b}` } });
    let r = await get(false);
    if (r.status === 401 || (r.status === 403 && Date.now() - (this.lastRefresh || 0) > 60000)) { this.lastRefresh = Date.now(); r = await get(true); }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }

  async isCached(id, version) {
    try { const c = await caches.open(CACHE); return !!(await c.match(`https://karaoke.cache/${id}?v=${encodeURIComponent(version || '')}`)); } catch { return false; }
  }
}

export async function clearSongCache() { try { await caches.delete(CACHE); } catch { } }
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; }
}
