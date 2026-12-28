// Mock Google Drive API + Apps Script runtime, for testing gas/Code.gs and the web app locally.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function makeDrive(root) {
  // root = directory that contains the "Karaoke" folder (acts as My Drive)
  const byId = new Map();
  const idOf = (rel) => (rel === '' ? 'root' : crypto.createHash('sha1').update(rel).digest('base64url').slice(0, 28));
  function walk(rel) {
    const abs = path.join(root, rel);
    for (const name of fs.readdirSync(abs)) {
      const r = rel ? rel + '/' + name : name;
      const st = fs.statSync(path.join(root, r));
      const id = idOf(r);
      byId.set(id, { id, name, rel: r, parent: idOf(rel), folder: st.isDirectory(), size: st.size, modifiedTime: st.mtime.toISOString() });
      if (st.isDirectory()) walk(r);
    }
  }
  walk('');
  const mime = (f) => (f.folder ? 'application/vnd.google-apps.folder' : /\.(jpe?g)$/i.test(f.name) ? 'image/jpeg' : /\.png$/i.test(f.name) ? 'image/png' : 'application/octet-stream');
  function handle(method, url, headers) {
    const u = new URL(url, 'http://x');
    const auth = headers.Authorization || headers.authorization || '';
    if (!/^Bearer tok-/.test(auth)) return { status: 401, body: Buffer.from('{"error":"unauth"}') };
    const m = u.pathname.match(/\/drive\/v3\/files\/?([^/]*)$/);
    if (!m) return { status: 404, body: Buffer.from('nf') };
    if (!m[1]) {
      const q = u.searchParams.get('q') || '';
      let list = [...byId.values()];
      let mm;
      if ((mm = q.match(/'([^']+)' in parents/))) list = list.filter((f) => f.parent === mm[1]);
      if ((mm = q.match(/name = '([^']+)'/))) list = list.filter((f) => f.name === mm[1]);
      if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) list = list.filter((f) => f.folder);
      if (q.includes("mimeType contains 'image/'")) list = list.filter((f) => mime(f).startsWith('image/'));
      const files = list.map((f) => ({ id: f.id, name: f.name, mimeType: mime(f), size: f.folder ? undefined : String(f.size), modifiedTime: f.modifiedTime, parents: [f.parent] }));
      return { status: 200, body: Buffer.from(JSON.stringify({ files })), type: 'application/json' };
    }
    const f = byId.get(m[1]);
    if (!f) return { status: 404, body: Buffer.from('nf') };
    if (u.searchParams.get('alt') !== 'media') return { status: 200, body: Buffer.from(JSON.stringify({ id: f.id, name: f.name, size: String(f.size) })), type: 'application/json' };
    const data = fs.readFileSync(path.join(root, f.rel));
    const range = headers.Range || headers.range;
    if (range) {
      const r = range.match(/bytes=(\d+)-(\d*)/);
      const a = +r[1], b = Math.min(r[2] ? +r[2] : data.length - 1, data.length - 1);
      return { status: 206, body: data.subarray(a, b + 1), headers: { 'Content-Range': `bytes ${a}-${b}/${data.length}` } };
    }
    return { status: 200, body: data };
  }
  return { handle, byId, idOf, root };
}

function makeGas(codePath, driveIn, statePath) {
  let drive = driveIn;
  let state = { sheets: {}, props: {} };
  if (statePath && fs.existsSync(statePath)) state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const save = () => statePath && fs.writeFileSync(statePath, JSON.stringify(state));
  const chain = new Proxy({}, { get: () => () => chain });
  function sheetObj(name) {
    const data = state.sheets[name];
    const sh = {
      getLastRow: () => data.length,
      getRange(r, c, nr, nc) {
        if (typeof r === 'string') return chain;
        nr = nr || 1; nc = nc || 1;
        return {
          getValues: () => { const o = []; for (let i = 0; i < nr; i++) { const row = data[r - 1 + i] || []; const x = []; for (let j = 0; j < nc; j++) x.push(row[c - 1 + j] ?? ''); o.push(x); } return o; },
          setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return chain; },
          clearContent() { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ''; while (data.length && data[data.length - 1].every((x) => x === '')) data.pop(); return chain; },
          setFontWeight: () => chain, setNumberFormat: () => chain,
          getValue: () => ((data[r - 1] || [])[c - 1] ?? ''),
        };
      },
      setFrozenRows() { }, setColumnWidth() { }, hideColumns() { }, hideSheet() { },
      getDataRange() { return { getValues: () => data.map((r) => r.slice()) }; },
      deleteRow(r) { data.splice(r - 1, 1); },
    };
    return sh;
  }
  const others = {}; // other spreadsheets for openById: id -> {sheets}
  const ss = {
    getName: () => 'Karaoke Songs',
    getSheets: () => Object.keys(state.sheets).map(sheetObj),
    getSheetByName: (n) => (state.sheets[n] ? sheetObj(n) : null),
    insertSheet: (n) => { state.sheets[n] = []; return sheetObj(n); },
    toast() { },
  };
  const stats = { listCalls: 0, fetches: 0 };
  const resp = (r) => ({
    getResponseCode: () => r.status,
    getContentText: () => r.body.toString('utf8'),
    getContent: () => Array.from(new Int8Array(r.body.buffer, r.body.byteOffset, r.body.length)),
  });
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => { throw new Error('no ui'); },
      openById: (id) => { const o = others[id]; if (!o) throw new Error('not found'); return { getSheetByName: (n) => (o[n] ? { getDataRange: () => ({ getValues: () => o[n].map((r) => r.slice()) }) } : null), getSheets: () => Object.values(o).map((d) => ({ getDataRange: () => ({ getValues: () => d.map((r) => r.slice()) }) })) }; } },
    UrlFetchApp: {
      fetch: (url, o = {}) => {
        if (/youtube\.com\/oembed/.test(url)) { const v = decodeURIComponent(url).match(/v=([\w-]{11})/)[1]; return v.startsWith('BAD') ? resp({ status: 404, body: Buffer.from('Not Found') }) : resp({ status: 200, body: Buffer.from(JSON.stringify({ title: 'คลิปลิงก์ ' + v, author_name: 'ช่องลิงก์', thumbnail_url: '' })) }); }
        stats.fetches++; return resp(drive.handle('GET', url, o.headers || {}));
      },
      fetchAll: (reqs) => reqs.map((q) => { stats.fetches++; return resp(drive.handle('GET', q.url, q.headers || {})); }),
    },
    Drive: { Files: { remove: (id) => { const f = drive.byId.get(id); if (f) { try { fs.unlinkSync(path.join(drive.root, f.rel)); } catch { } drive.byId.delete(id); } stats.removes = (stats.removes || 0) + 1; }, get: (id) => { const f = drive.byId.get(id); if (!f) throw new Error('nf'); return { id: f.id, name: f.name, parents: [f.parent] }; }, update: (res, id) => { const f = drive.byId.get(id); if (f && res.name) { f.name = res.name; stats.renames = (stats.renames || 0) + 1; } if (f && res.trashed) { try { fs.unlinkSync(path.join(drive.root, f.rel)); } catch { } drive.byId.delete(id); } return { id }; }, list: (o) => {
      const u = new URL('http://x/drive/v3/files');
      u.searchParams.set('q', o.q);
      const r = drive.handle('GET', u.pathname + u.search, { Authorization: 'Bearer tok-1' });
      stats.listCalls++;
      return JSON.parse(r.body.toString());
    }, create: (res, blob, opts) => {
      const par = drive.byId.get(res.parents[0]); const prel = par ? par.rel : '';
      const rel = prel ? prel + '/' + res.name : res.name; const abs = path.join(drive.root, rel);
      if (res.mimeType === 'application/vnd.google-apps.folder') fs.mkdirSync(abs, { recursive: true });
      else fs.writeFileSync(abs, Buffer.from(blob.bytes));
      const st = fs.statSync(abs); const id = drive.idOf(rel);
      const f = { id, name: res.name, rel, parent: res.parents[0], folder: st.isDirectory(), size: st.size, modifiedTime: st.mtime.toISOString() };
      drive.byId.set(id, f); stats.creates = (stats.creates || 0) + 1;
      return { id, name: f.name, size: String(f.size), modifiedTime: f.modifiedTime };
    } } },
    Utilities: { base64Decode: (s) => Array.from(Buffer.from(s, 'base64')), newBlob: (bytes, type, name) => ({ bytes, type, name }) },
    YouTube: (() => {
      // fake channels: gmm (120 clips, #5 cannot be embedded), art (10), rs (3)
      const CH = { gmmkaraoke: ['UCgmm0000000000000000000', 'GMM Karaoke', 120], artfloor101: ['UCart0000000000000000000', 'Art Floor', 10], rskaraoke8145: ['UCrs00000000000000000000', 'RS Karaoke', 3] };
      const vid = (key, i) => (key.slice(0, 3) + String(i).padStart(8, '0')).slice(0, 11);
      const clip = {};
      for (const [key, [cid, name, n]] of Object.entries(CH)) for (let i = 0; i < n; i++) {
        const v = vid(key, i);
        const title = key === 'gmmkaraoke' && i === 0 ? 'ใจสั่งมาว่าฮักเจ้า - เบียร์ พร้อมพงษ์ [Karaoke]' : key === 'rskaraoke8145' && i === 1 ? 'คาราโอเกะ | ใจสั่งมาว่าฮักเจ้า : เบียร์ พร้อมพงษ์ (คีย์ผู้หญิง)' : `เพลงทดสอบ ${key} ${i} - ศิลปิน ${i} คาราโอเกะ`;
        clip[v] = { id: v, snippet: { title, channelTitle: name, channelId: cid, publishedAt: '2022-05-0' + ((i % 9) + 1) + 'T00:00:00Z', description: 'd' }, contentDetails: { duration: 'PT3M' + (i % 60) + 'S' }, statistics: { viewCount: String(1000 * (i + 1)) }, status: { embeddable: !(key === 'gmmkaraoke' && i === 5), privacyStatus: 'public' } };
      }
      const order = { PLmusictest: ['mus00000001', 'mus00000002', 'mus00000003'] }; for (const [key, [cid, , n]] of Object.entries(CH)) order['UU' + cid.slice(2)] = Array.from({ length: n }, (_, i) => vid(key, n - 1 - i)); // newest first
      return {
        Playlists: { list: (part, o) => { stats.ytUnits = (stats.ytUnits || 0) + 1; return { items: o.id === 'PLmusictest' ? [{ snippet: { title: 'เพลย์ลิสต์ทดสอบ' } }] : [] }; } },
        Channels: { list: (part, o) => { const k = String(o.forHandle || '').replace('@', ''); const e = CH[k] || Object.values(CH).find((x) => x[0] === o.id); stats.ytUnits = (stats.ytUnits || 0) + 1; return { items: e ? [{ id: e[0], snippet: { title: e[1] }, contentDetails: { relatedPlaylists: { uploads: 'UU' + e[0].slice(2) } }, statistics: { videoCount: String(e[2]) } }] : [] }; } },
        PlaylistItems: { list: (part, o) => { const all = order[o.playlistId] || []; const start = +(o.pageToken || 0); const page = all.slice(start, start + (o.maxResults || 50)); stats.ytUnits = (stats.ytUnits || 0) + 1; return { items: page.map((v) => ({ contentDetails: { videoId: v } })), nextPageToken: start + page.length < all.length ? String(start + page.length) : undefined }; } },
        Videos: { list: (part, o) => { stats.ytUnits = (stats.ytUnits || 0) + 1; return { items: o.id.split(',').map((v, i) => clip[v] || (stats.ytGone && stats.ytGone.includes(v) ? null : { id: v, contentDetails: { duration: 'PT4M' + (10 + i) + 'S' }, statistics: { viewCount: String(123456 * (i + 1)) }, snippet: { title: (v.startsWith('mus') ? 'เพลงลิสต์ ' + v.slice(-1) + ' - นักร้องยูทูบ (Official MV)' : 'คลิปทดสอบ ' + v), publishedAt: '2024-03-01T00:00:00Z', description: v === 'chapvideo01' ? 'Beautiful songs\n00:00 Fading Love - Kenny G\n03:12 Hold On Tight - Sofia\n06:40 Forever in Love - Kenny G\n10:05 Everlasting Love - Sofia\n13:30 Ocean Eyes' : 'คำอธิบายคลิป ' + v, channelTitle: 'ช่อง', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/' + v + '/mqdefault.jpg' } } } })).filter(Boolean) }; } },
        Search: { list: (part, o) => { stats.ytSearch = (stats.ytSearch || 0) + 1; stats.ytUnits = (stats.ytUnits || 0) + 100; return { items: (/Beautiful Songs/.test(o.q) ? ['chapvideo01', 'bbbbbbbbbb2'] : ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'cccccccccc3']).map((v, i) => ({ id: { videoId: v }, snippet: { title: `${o.q} คาราโอเกะ &amp; ${i + 1}`, channelTitle: 'ช่อง' + (i + 1), publishedAt: '2023-0' + (i + 1) + '-15T00:00:00Z', description: 'คำอธิบาย ' + (i + 1), thumbnails: { medium: { url: '' } } } })) }; } },
      };
    })(),
    ScriptApp: { getOAuthToken: () => 'tok-123', newTrigger: (fn) => { stats.triggers = (stats.triggers || []).concat(fn); return chain; }, getProjectTriggers: () => [], deleteTrigger() { } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => state.props[k] ?? null, setProperty: (k, v) => { state.props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() { } }) },
    ContentService: { createTextOutput: (s) => ({ setMimeType() { return this; }, getContent: () => s }), MimeType: { JSON: 'json' } },
    Logger: { log: (...a) => console.log('[gas]', ...a) },
    console,
    __DEBUG: true,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(codePath, 'utf8') + '\n;this.__doGet = doGet; this.__doPost = doPost; this.__scanAll = scanAll; this.__setup = setup; this.__set = (k,v)=>{ eval(k + "=" + JSON.stringify(v)); };', ctx);
  return {
    doGet(params) { const out = ctx.__doGet({ parameter: params }).getContent(); save(); return out; },
    doPost(body) { const out = ctx.__doPost({ postData: { contents: body } }).getContent(); save(); return out; },
    scanAll() { ctx.__scanAll(); save(); },
    set: (k, v) => ctx.__set(k, v),
    state: () => state,
    stats, others,
    setDrive: (d) => { drive = d; },
  };
}

module.exports = { makeDrive, makeGas };
