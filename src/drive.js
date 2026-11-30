// Talks to the Apps Script backend and reads song files from Google Drive (with an on-device cache).
const LS = {
  get(k, d) { try { const v = localStorage.getItem('k.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('k.' + k, JSON.stringify(v)); } catch { } },
};
export { LS };

const CACHE = 'karaoke-songs-v1';
const DRIVE = () => LS.get('driveBase', 'https://www.googleapis.com/drive/v3/files');

export class Backend {
  constructor(url, pin) { this.url = url; this.pin = pin; this.token = null; this.tokenExp = 0; }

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

  async library(onProgress) {
    const cached = LS.get('lib', null);
    try {
      const j = await this.call('list', cached ? { since: cached.stamp } : {});
      if (j.same && cached) return cached;
      const lib = { stamp: j.stamp, soundfonts: j.soundfonts || [], songs: j.songs.map((r) => Object.fromEntries(j.cols.map((c, i) => [c, r[i]]))) };
      LS.set('lib', lib);
      return lib;
    } catch (e) {
      if (cached) { cached.offline = String(e.message); return cached; }
      throw e;
    }
  }

  async scan(onStep) {
    let r = await this.call('scan', { restart: '1' });
    onStep && onStep(r);
    let n = 0;
    while (!r.done && n++ < 500) {
      r = await this.call('scan');
      if (r.busy) await new Promise((res) => setTimeout(res, 3000));
      onStep && onStep(r);
    }
    return r;
  }

  /** read a Drive file as bytes; cached on this device by id+version */
  async file(id, version, onProgress) {
    const key = `https://karaoke.cache/${id}?v=${encodeURIComponent(version || '')}`;
    let cache = null;
    try { cache = await caches.open(CACHE); const hit = await cache.match(key); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch { }
    const get = async (force) => {
      const tok = await this.getToken(force);
      return fetch(`${DRIVE()}/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + tok } });
    };
    let r = await get(false);
    if (r.status === 401 || r.status === 403) r = await get(true);
    if (!r.ok) throw new Error('โหลดไฟล์จาก Drive ไม่ได้ (' + r.status + ')');
    const total = +r.headers.get('content-length') || 0;
    let buf;
    if (onProgress && r.body && r.body.getReader) {
      const rd = r.body.getReader(); const chunks = []; let got = 0;
      for (; ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProgress(got, total); }
      buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    } else buf = new Uint8Array(await r.arrayBuffer());
    if (cache) {
      try { await cache.put(key, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })); } catch { /* storage full */ }
    }
    return buf;
  }

  async isCached(id, version) {
    try { const c = await caches.open(CACHE); return !!(await c.match(`https://karaoke.cache/${id}?v=${encodeURIComponent(version || '')}`)); } catch { return false; }
  }
}

export async function clearSongCache() { try { await caches.delete(CACHE); } catch { } }
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; }
}
