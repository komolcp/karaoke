/**
 * คาราโอเกะ – ส่วนหลังบ้านบน Google (Apps Script ผูกกับชีต "Karaoke Songs")
 * หน้าที่: สแกนโฟลเดอร์เพลงใน Google Drive → เขียนรายชื่อเพลงลงชีต → ส่งรายชื่อและสิทธิ์อ่านไฟล์ให้เว็บแอป
 *
 * ตั้งค่า 2 บรรทัดนี้ก่อนใช้งาน
 */
const PIN = '1234';            // รหัสผ่านที่ต้องใส่ในเว็บแอป (เปลี่ยนเป็นของคุณเอง)
const MUSIC_FOLDER = 'Karaoke'; // ชื่อโฟลเดอร์เพลงใน My Drive หรือ ID ของโฟลเดอร์ · หลายโฟลเดอร์คั่นด้วยจุลภาค เช่น 'Karaoke, เพลงที่แชร์มา' (ใช้โฟลเดอร์ที่คนอื่นแชร์ให้ได้)

/* ============================================================ */
const VERSION = '2.8';
const SHEET_NAME = 'Songs';
const HEAD = ['id', 'file', 'folder', 'ext', 'kind', 'size', 'modified', 'code', 'title', 'artist', 'key', 'lyrId', 'curId', 'lrcId', 'status', 'parentId'];
const FOLDER_SHEET = '_Folders';
const F_HEAD = ['id', 'parent', 'path', 'files', 'bytes', 'seen', 'todo'];
const C = {}; HEAD.forEach((h, i) => (C[h] = i));
const MIDI_EXT = ['emk', 'kar', 'mid', 'midi'];
const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'wma'];
const VIDEO_EXT = ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'avi', 'mpg', 'mpeg', 'dat', 'vob', 'wmv', 'flv', 'ts', '3gp'];
var EMK_FULL_MAX = 700000;
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SF_EXT = ['sf2', 'sf3', 'dls'];
const PL_SHEET = 'Playlists';
const PL_HEAD = ['playlist', 'order', 'id', 'title', 'artist', 'code', 'by', 'updated'];

/* ---------------- web endpoints ---------------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  let out;
  try {
    if (String(p.pin || '') !== String(PIN)) throw new Error('รหัสผ่านไม่ถูกต้อง');
    const a = p.a || 'ping';
    if (a === 'ping') out = { ok: true, version: VERSION, name: SpreadsheetApp.getActiveSpreadsheet().getName(), stamp: getStamp_() };
    else if (a === 'token') out = { token: ScriptApp.getOAuthToken(), ttl: 3000 };
    else if (a === 'roots') out = { roots: musicFolders_().map(function (r) { return { id: r.id, name: r.name }; }) };
    else if (a === 'list') out = listSongs_(p.since);
    else if (a === 'scan') out = scanStep_(20 * 1000, p.restart === '1', false);
    else if (a === 'pending') out = pendingMeta_(Number(p.limit) || 300, Number(p.offset) || 0);
    else if (a === 'requeue') out = requeue_();
    else if (a === 'chords') out = getChords_(String(p.id || ''));
    else if (a === 'favs') out = getFavs_();
    else if (a === 'ytSearch') out = ytSearch_(String(p.q || ''));
    else if (a === 'ytInfo') out = ytInfo_(String(p.v || ''));
    else if (a === 'ytChannels') out = ytChannels_();
    else if (a === 'wpList') out = wpList_();
    else if (a === 'ytIndex') out = ytIndexList_(p.since);
    else if (a === 'ytIndexStep') out = ytIndexStep_(22 * 1000);
    else if (a === 'playlists') out = getPlaylists_();
    else throw new Error('ไม่รู้จักคำสั่ง ' + a);
  } catch (err) {
    out = { error: String(err && err.message || err) };
    try { if (typeof __DEBUG !== 'undefined') out.stack = String(err.stack); } catch (e) { }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** playlist edits (POST, body = JSON text) */
function doPost(e) {
  let out;
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (String(b.pin || '') !== String(PIN)) throw new Error('รหัสผ่านไม่ถูกต้อง');
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) throw new Error('ระบบไม่ว่าง ลองใหม่อีกครั้ง');
    try {
      if (b.a === 'plSet') out = setPlaylist_(String(b.name || '').trim(), b.items || [], String(b.by || ''));
      else if (b.a === 'plDelete') out = deletePlaylist_(String(b.name || ''));
      else if (b.a === 'plRename') out = renamePlaylist_(String(b.from || ''), String(b.to || '').trim());
      else if (b.a === 'meta') out = saveMeta_(b.items || []);
      else if (b.a === 'ytChannelAdd') out = ytChannelAdd_(String(b.url || ''));
      else if (b.a === 'ytChannelRemove') out = ytChannelRemove_(String(b.id || ''));
      else if (b.a === 'favSet') out = setFavs_(b.items || [], String(b.by || ''));
      else if (b.a === 'importSheet') out = importSheet_(String(b.src || ''));
      else if (b.a === 'upload') out = uploadFiles_(String(b.dest || ''), b.files || []);
      else if (b.a === 'canWrite') out = canWrite_();
      else if (b.a === 'addSongs') out = addSongs_(b.songs || []);
      else if (b.a === 'wpDelete') out = wpDelete_(String(b.id || ''));
      else if (b.a === 'musicAdd') out = musicAdd_(b.urls || [], String(b.album || ''));
      else if (b.a === 'musicSync') out = musicSync_(b.items || []);
      else if (b.a === 'musicRemove') out = musicRemove_(b.vs || []);
      else if (b.a === 'musicRename') out = musicRename_(b.items || []);
      else if (b.a === 'musicChapters') out = musicChapters_(String(b.q || ''));
      else if (b.a === 'chordSet') out = setChords_(String(b.id || ''), String(b.chords || ''), String(b.title || ''), String(b.by || ''));
      else throw new Error('ไม่รู้จักคำสั่ง ' + b.a);
    } finally { lock.releaseLock(); }
  } catch (err) {
    out = { error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- playlists (sheet "Playlists": one row per song) ---------------- */
function plSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(PL_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PL_SHEET);
    sh.getRange(1, 1, 1, PL_HEAD.length).setValues([PL_HEAD]).setFontWeight('bold').setBackground('#1f2a48').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('C:C').setNumberFormat('@'); sh.getRange('F:F').setNumberFormat('@');
  }
  return sh;
}
function plRows_() {
  const sh = plSheet_();
  const n = sh.getLastRow() - 1;
  return { sh, rows: n > 0 ? sh.getRange(2, 1, n, PL_HEAD.length).getValues() : [] };
}
function plWrite_(sh, rows, oldCount) {
  if (rows.length) sh.getRange(2, 1, rows.length, PL_HEAD.length).setValues(rows);
  if (oldCount > rows.length) sh.getRange(2 + rows.length, 1, oldCount - rows.length, PL_HEAD.length).clearContent();
  PropertiesService.getScriptProperties().setProperty('plStamp', String(Date.now()));
}
function getPlaylists_() {
  const { rows } = plRows_();
  const map = {}, order = [];
  for (const r of rows) {
    const name = String(r[0] || '').trim();
    if (!name) continue;
    if (!map[name]) { map[name] = { name, items: [], by: '', updated: '' }; order.push(name); }
    const pl = map[name];
    if (r[2]) pl.items.push({ id: String(r[2]), title: String(r[3]), artist: String(r[4]), code: String(r[5]), o: Number(r[1]) || 0 });
    if (String(r[7]) > pl.updated) { pl.updated = String(r[7]); pl.by = String(r[6]); }
  }
  const lists = order.map((n) => { const pl = map[n]; pl.items.sort((a, b) => a.o - b.o); pl.items.forEach((x) => delete x.o); return pl; });
  return { lists, stamp: PropertiesService.getScriptProperties().getProperty('plStamp') || '0' };
}
function setPlaylist_(name, items, by) {
  if (!name) throw new Error('กรุณาตั้งชื่อ Playlist');
  if (name.length > 60) throw new Error('ชื่อ Playlist ยาวเกินไป');
  const { sh, rows } = plRows_();
  const keep = rows.filter((r) => String(r[0]).trim() !== name && String(r[0]).trim());
  const now = new Date().toISOString();
  const add = items.length ? items.slice(0, 1000).map((x, i) => [name, i + 1, String(x.id || ''), String(x.title || ''), String(x.artist || ''), String(x.code || ''), by, now])
    : [[name, 0, '', '', '', '', by, now]]; // empty playlist keeps one header row
  plWrite_(sh, keep.concat(add), rows.length);
  return { ok: true, name, count: items.length };
}
function deletePlaylist_(name) {
  const { sh, rows } = plRows_();
  plWrite_(sh, rows.filter((r) => String(r[0]).trim() !== name && String(r[0]).trim()), rows.length);
  return { ok: true };
}
function renamePlaylist_(from, to) {
  if (!to) throw new Error('กรุณาตั้งชื่อใหม่');
  const { sh, rows } = plRows_();
  if (rows.some((r) => String(r[0]).trim() === to)) throw new Error('มี Playlist ชื่อนี้แล้ว');
  rows.forEach((r) => { if (String(r[0]).trim() === from) r[0] = to; });
  plWrite_(sh, rows.filter((r) => String(r[0]).trim()), rows.length);
  return { ok: true };
}

/* ---------------- import song details from an older "Karaoke Songs" sheet ----------------
 * src = link / ID of the old spreadsheet, or '' to use a tab named "นำเข้า" copied into this spreadsheet.
 * Rows are matched by Drive file id, then by folder + file name (old sheet from another account).
 * Old rows not yet in this sheet are added (same account), so the next update does not need to read them again. */
function importSheet_(src) {
  let sh;
  if (src) {
    const m = src.match(/[-\w]{25,}/);
    let ss;
    try { ss = SpreadsheetApp.openById(m ? m[0] : src); }
    catch (e) { throw new Error('เปิดชีตเดิมไม่ได้: ' + e.message + ' — ถ้าเป็นเรื่องสิทธิ์ ให้อัปเดต appsscript.json แล้วกด Run setup อีกครั้ง หรือคัดลอกแท็บของชีตเดิมมาไว้ในชีตนี้ แล้วตั้งชื่อแท็บว่า นำเข้า'); }
    sh = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
  } else {
    sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('นำเข้า');
    if (!sh) throw new Error('ไม่พบแท็บชื่อ "นำเข้า" ในชีตนี้ (หรือวางลิงก์ชีตเดิม)');
  }
  const all = sh.getDataRange().getValues();
  if (all.length < 2) return { ok: true, matched: 0, added: 0, total: 0 };
  const head = all[0].map((h) => String(h).trim().toLowerCase());
  const col = (names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const O = { id: col(['id']), file: col(['file', 'ไฟล์', 'ชื่อไฟล์']), folder: col(['folder', 'โฟลเดอร์']), code: col(['code', 'รหัส']), title: col(['title', 'ชื่อเพลง']),
    artist: col(['artist', 'ศิลปิน']), key: col(['key', 'คีย์']), status: col(['status']), ext: col(['ext']), kind: col(['kind']), size: col(['size']), modified: col(['modified']),
    lyrId: col(['lyrid']), curId: col(['curid']), lrcId: col(['lrcid']), parentId: col(['parentid']) };
  if (O.title < 0 || (O.id < 0 && O.file < 0)) throw new Error('ชีตเดิมไม่มีคอลัมน์ title / id หรือ file');
  const g = (r, k) => (O[k] >= 0 ? r[O[k]] : '');
  const cur = sheet_();
  const n = cur.getLastRow() - 1;
  const rows = n > 0 ? cur.getRange(2, 1, n, HEAD.length).getValues() : [];
  const byId = {}, byPath = {};
  rows.forEach((r, i) => { byId[r[C.id]] = i; byPath[(String(r[C.folder]) + '/' + String(r[C.file])).toLowerCase()] = i; });
  let matched = 0, added = 0;
  const dirty = {};
  for (let k = 1; k < all.length; k++) {
    const o = all[k];
    const id = String(g(o, 'id') || ''), file = String(g(o, 'file') || ''), title = String(g(o, 'title') || '');
    if (!title) continue;
    let i = id && byId[id] !== undefined ? byId[id] : undefined;
    if (i === undefined && file) i = byPath[(String(g(o, 'folder') || '') + '/' + file).toLowerCase()];
    const base = file ? splitName_(file)[0] : '';
    const real = !junk_(title) && title !== base; // the old row has real details, not just the file name
    if (i !== undefined) {
      const r = rows[i];
      if (!real && r[C.status] !== 'pending') continue;
      if (real) {
        r[C.title] = title.slice(0, 200);
        if (!junk_(g(o, 'code'))) r[C.code] = String(g(o, 'code')).slice(0, 40);
        r[C.artist] = String(g(o, 'artist') || '').slice(0, 200);
        r[C.key] = String(g(o, 'key') || '').slice(0, 20);
        if (r[C.status] === 'pending') r[C.status] = 'ok';
        dirty[i] = 1; matched++;
      }
    } else if (id && file && g(o, 'kind') && String(g(o, 'status')) !== 'deleted') {
      // not in this sheet yet (same account): add it so the next update keeps it without reading the file
      const r = new Array(HEAD.length).fill('');
      for (const h of HEAD) if (O[h] !== undefined && O[h] >= 0) r[C[h]] = o[O[h]];
      if (!r[C.status] || !real) r[C.status] = real ? 'ok' : (String(r[C.kind]) === 'midi' ? 'pending' : 'ok');
      r[C.modified] = String(r[C.modified] instanceof Date ? r[C.modified].toISOString() : r[C.modified]);
      byId[id] = rows.length; dirty[rows.length] = 1; rows.push(r); added++;
    }
  }
  if (added) { cur.getRange(2, 1, rows.length, HEAD.length).setValues(rows); }
  else if (matched) writeDirty_(cur, rows, dirty, HEAD.length, n);
  if (added || matched) bumpStamp_();
  let left = 0; for (const r of rows) if (r[C.status] === 'pending') left++;
  return { ok: true, matched, added, total: all.length - 1, pending: left };
}

/* ---------------- favourites (stars), shared by every device: sheet "Favorites" ---------------- */
const FAV_SHEET = 'Favorites', FAV_HEAD = ['id', 'title', 'artist', 'kind', 'extra', 'by', 'added'];
function favSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(FAV_SHEET);
  if (!sh) { sh = ss.insertSheet(FAV_SHEET); sh.getRange(1, 1, 1, FAV_HEAD.length).setValues([FAV_HEAD]).setFontWeight('bold'); sh.getRange('A:A').setNumberFormat('@'); }
  return sh;
}
function getFavs_() {
  const rows = readAll_(favSheet_(), FAV_HEAD.length);
  return { items: rows.filter((r) => r[0]).map((r) => ({ id: String(r[0]), title: String(r[1]), artist: String(r[2]), kind: String(r[3]), extra: String(r[4] || '') })) };
}
/** items = [{id, on, title, artist, kind, extra}] */
function setFavs_(items, by) {
  const sh = favSheet_();
  const rows = readAll_(sh, FAV_HEAD.length);
  const at = {}; rows.forEach((r, i) => (at[String(r[0])] = i));
  const now = new Date().toISOString();
  let keep = rows;
  const drop = {};
  for (const it of items) {
    const id = String(it.id || ''); if (!id) continue;
    if (it.on === false) { drop[id] = 1; continue; }
    delete drop[id];
    const row = [id, String(it.title || '').slice(0, 200), String(it.artist || '').slice(0, 200), String(it.kind || ''), String(it.extra || '').slice(0, 500), by.slice(0, 60), now];
    if (at[id] !== undefined) keep[at[id]] = row; else { at[id] = keep.length; keep.push(row); }
  }
  keep = keep.filter((r) => r[0] && !drop[String(r[0])]);
  if (keep.length) sh.getRange(2, 1, keep.length, FAV_HEAD.length).setValues(keep);
  if (rows.length > keep.length) sh.getRange(2 + keep.length, 1, rows.length - keep.length, FAV_HEAD.length).clearContent();
  return { ok: true, count: keep.length };
}

/* ---------------- YouTube: search (YouTube Data API advanced service) and clip info ---------------- */
function unesc_(t) { return String(t || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'); }
function ytSearch_(q) {
  q = q.trim(); if (!q) return { items: [] };
  if (typeof YouTube === 'undefined') throw new Error('ยังไม่ได้เปิดบริการ YouTube ใน Apps Script: ที่เมนูซ้าย Services (บริการ) กด + แล้วเลือก YouTube Data API v3 → Add จากนั้น Deploy เวอร์ชันใหม่');
  const props = PropertiesService.getScriptProperties();
  const day = new Date().toISOString().slice(0, 10), key = 'yt:' + day;
  const used = Number(props.getProperty(key) || 0);
  if (used >= 95) throw new Error('ค้นหา YouTube ครบโควตาวันนี้แล้ว (ประมาณ 100 ครั้งต่อวัน) – วางลิงก์คลิปแทนได้');
  let res;
  try { res = YouTube.Search.list('snippet', { q: q, type: 'video', maxResults: 25, videoEmbeddable: 'true', regionCode: 'TH', relevanceLanguage: 'th', safeSearch: 'moderate' }); }
  catch (e) {
    const m = String(e && e.message || e);
    if (/permission|youtube\.readonly|insufficient/i.test(m)) throw new Error('Apps Script ยังไม่ได้รับสิทธิ์อ่าน YouTube: เปิดโปรเจกต์ Apps Script → ตรวจว่า appsscript.json เป็นไฟล์ใหม่ (มี youtube.readonly) → เลือกฟังก์ชัน testYouTube แล้วกด Run → กดอนุญาตสิทธิ์ → Deploy เวอร์ชันใหม่');
    if (/has not been used|disabled|accessNotConfigured/i.test(m)) throw new Error('ยังไม่ได้เปิด YouTube Data API v3: ที่เมนูซ้าย Services (บริการ) กด + เลือก YouTube Data API v3 → Add แล้วกด Run testYouTube 1 ครั้ง');
    throw e;
  }
  props.setProperty(key, String(used + 1));
  const items = (res.items || []).filter((x) => x.id && x.id.videoId).map((x) => ({
    v: x.id.videoId, title: unesc_(x.snippet.title), channel: unesc_(x.snippet.channelTitle),
    thumb: (x.snippet.thumbnails && (x.snippet.thumbnails.medium || x.snippet.thumbnails.default) || {}).url || '',
    published: x.snippet.publishedAt || '', desc: unesc_(x.snippet.description || '').slice(0, 300),
  }));
  addVideoDetails_(items);
  try { ytIndexAddSearch_(items); } catch (e) { } // next time the same song is found in the index, free
  return { items: items, left: Math.max(0, 95 - used - 1) };
}
/* ---------------- YouTube index: every clip of chosen karaoke channels, matched to MIDI songs ----------------
 * Listing a channel's uploads costs 1 quota unit per 50 clips (a search costs 100), so whole channels fit in a day.
 * Stored details are refreshed within 30 days (YouTube API policy); removed / no-longer-embeddable clips are dropped. */
const DEFAULT_YT_CHANNELS = ['@gmmkaraoke', '@artfloor101', '@rskaraoke8145'];
const YTI_SHEET = 'YouTubeIndex', YTI_HEAD = ['v', 'title', 'channel', 'channelId', 'dur', 'views', 'published', 'songId', 'match', 'updated', 'src'];
const YTC_SHEET = 'YouTubeChannels', YTC_HEAD = ['handle', 'channelId', 'title', 'uploads', 'count', 'synced', 'pageToken', 'newestV', 'status'];
const YI = {}; YTI_HEAD.forEach((h, i) => (YI[h] = i));
const YC = {}; YTC_HEAD.forEach((h, i) => (YC[h] = i));
function ytSheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.getRange('A:A').setNumberFormat('@'); sh.getRange('F:J').setNumberFormat('@'); } // ids and dates stay text
  return sh;
}
function ytQuota_(units) {
  const props = PropertiesService.getScriptProperties(), key = 'ytq:' + new Date().toISOString().slice(0, 10);
  const used = Number(props.getProperty(key) || 0) + units; props.setProperty(key, String(used)); return used;
}
function ytNeedService_() { if (typeof YouTube === 'undefined') throw new Error('ยังไม่ได้เปิดบริการ YouTube ใน Apps Script (Services → + → YouTube Data API v3)'); }
function ytResolveChannel_(url) {
  ytNeedService_();
  const s = String(url).trim();
  const id = (s.match(/(UC[\w-]{22})/) || [])[1];
  const handle = id ? '' : ((s.match(/@([\w.\-]+)/) || [])[1] || (/^[\w.\-]+$/.test(s) ? s : ''));
  if (!id && !handle) throw new Error('ลิงก์ช่องไม่ถูกต้อง (ตัวอย่าง https://www.youtube.com/@gmmkaraoke)');
  const r = YouTube.Channels.list('snippet,contentDetails,statistics', id ? { id: id } : { forHandle: '@' + handle });
  ytQuota_(1);
  const c = (r.items || [])[0];
  if (!c) throw new Error('ไม่พบช่อง ' + s);
  return { handle: handle ? '@' + handle : id, channelId: c.id, title: c.snippet.title, uploads: c.contentDetails.relatedPlaylists.uploads, total: Number(c.statistics && c.statistics.videoCount || 0) };
}
function ytChannelRows_() {
  const sh = ytSheet_(YTC_SHEET, YTC_HEAD);
  let rows = readAll_(sh, YTC_HEAD.length).filter((r) => r[0]);
  if (!rows.length && !PropertiesService.getScriptProperties().getProperty('ytcSeeded')) {
    PropertiesService.getScriptProperties().setProperty('ytcSeeded', '1');
    for (const h of DEFAULT_YT_CHANNELS) { try { const c = ytResolveChannel_(h); rows.push([c.handle, c.channelId, c.title, c.uploads, 0, '', '', '', 'new']); } catch (e) { } }
    if (rows.length) sh.getRange(2, 1, rows.length, YTC_HEAD.length).setValues(rows);
    ytEnsureTrigger_();
  }
  return { sh, rows };
}
function ytChannels_() {
  const { rows } = ytChannelRows_();
  const idx = readAll_(ytSheet_(YTI_SHEET, YTI_HEAD), YTI_HEAD.length);
  const per = {}; let matched = 0;
  for (const r of idx) { per[r[YI.channelId]] = (per[r[YI.channelId]] || 0) + 1; if (r[YI.songId]) matched++; }
  return { channels: rows.map((r) => ({ handle: r[YC.handle], id: r[YC.channelId], title: r[YC.title], count: per[r[YC.channelId]] || 0, synced: String(r[YC.synced] || ''), status: r[YC.status] })),
    total: idx.length, matched, quota: Number(PropertiesService.getScriptProperties().getProperty('ytq:' + new Date().toISOString().slice(0, 10)) || 0) };
}
function ytChannelAdd_(url) {
  const c = ytResolveChannel_(url);
  const { sh, rows } = ytChannelRows_();
  if (rows.some((r) => r[YC.channelId] === c.channelId)) return { ok: true, title: c.title, exists: true };
  sh.getRange(rows.length + 2, 1, 1, YTC_HEAD.length).setValues([[c.handle, c.channelId, c.title, c.uploads, 0, '', '', '', 'new']]);
  ytEnsureTrigger_();
  return { ok: true, title: c.title, videos: c.total };
}
function ytChannelRemove_(id) {
  const { sh, rows } = ytChannelRows_();
  const keep = rows.filter((r) => r[YC.channelId] !== id);
  if (keep.length) sh.getRange(2, 1, keep.length, YTC_HEAD.length).setValues(keep);
  if (rows.length > keep.length) sh.getRange(2 + keep.length, 1, rows.length - keep.length, YTC_HEAD.length).clearContent();
  const ish = ytSheet_(YTI_SHEET, YTI_HEAD), idx = readAll_(ish, YTI_HEAD.length);
  const k2 = idx.filter((r) => r[YI.channelId] !== id || r[YI.src] === 'search');
  if (k2.length) ish.getRange(2, 1, k2.length, YTI_HEAD.length).setValues(k2);
  if (idx.length > k2.length) ish.getRange(2 + k2.length, 1, idx.length - k2.length, YTI_HEAD.length).clearContent();
  ytBump_();
  return { ok: true };
}
function ytEnsureTrigger_() {
  try {
    if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'ytIndexNightly')) ScriptApp.newTrigger('ytIndexNightly').timeBased().everyDays(1).atHour(3).create();
  } catch (e) { }
}
function ytBump_() { PropertiesService.getScriptProperties().setProperty('ytiStamp', String(Date.now())); }
/** every night: new clips of each channel + refresh old details (runs by itself) */
function ytIndexNightly() { try { musicRefresh_(); } catch (e) { Logger.log('music refresh: ' + e); } let r; for (let k = 0; k < 12; k++) { r = ytIndexStep_(25 * 1000, true); if (r.done) break; } Logger.log(JSON.stringify(r)); }
/** กด Run เพื่อสร้าง/อัปเดตสารบัญ YouTube ทันที (ทำซ้ำได้ ทำต่อจากเดิม) */
function buildYouTubeIndex() { ytIndexNightly(); }

/* matching a clip title to a MIDI song: split the title into parts, look each part up among song titles, prefer the same artist */
const YT_NOISE = /คาราโอเกะ|karaoke|official|music\s*video|\bmv\b|lyrics?|lyric\s*video|เนื้อเพลง|คอร์ด|cover|version|\bver\b|\bhd\b|\b4k\b|\bmidi\b|instrumental|backing\s*track|minus\s*one|ไม่มีเสียงร้อง|มีเสียงร้อง|ซาวด์ดนตรี|ดนตรี|\bkey\b|คีย์[a-g#b]*|เสียงผู้(?:ชาย|หญิง)|ชาย|หญิง/gi;
function ytNorm_(t) { return String(t || '').toLowerCase().replace(YT_NOISE, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ''); }
function ytSongMaps_() {
  const rows = readAll_(sheet_(), HEAD.length);
  const byTitle = {};
  for (const r of rows) {
    if (r[C.kind] !== 'midi' || !r[C.id] || r[C.status] === 'deleted' || r[C.status] === 'aux') continue;
    const n = ytNorm_(r[C.title]); if (n.length < 2) continue;
    (byTitle[n] = byTitle[n] || []).push({ id: String(r[C.id]), a: ytNorm_(r[C.artist]), emk: r[C.ext] === 'emk' });
  }
  return byTitle;
}
function ytMatch_(title, channel, maps) {
  const full = ytNorm_(title + ' ' + channel);
  const parts = String(title).split(/[\-–—|:/｜「」『』"“”‘’()\[\]【】]+|\s+feat\.?\s+|\s+ft\.?\s+|\s+x\s+/i).map(ytNorm_).filter((x) => x.length >= 2);
  parts.push(ytNorm_(title));
  let best = null;
  for (const p of parts) {
    const c = maps[p]; if (!c) continue;
    for (const s of c) {
      const score = (s.a && s.a.length >= 2 && full.includes(s.a) ? 2 : 1) + (s.emk ? 0.1 : 0) + p.length / 1000;
      if (!best || score > best.score) best = { id: s.id, score };
    }
  }
  return best && best.score >= 1 ? best : null;
}
function ytRowFromVideo_(x, src, maps) {
  const m = String(x.contentDetails && x.contentDetails.duration || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  const dur = m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
  const title = unesc_(x.snippet.title), ch = unesc_(x.snippet.channelTitle);
  const hit = maps ? ytMatch_(title, ch, maps) : null;
  return [x.id, title, ch, x.snippet.channelId || '', dur, Number(x.statistics && x.statistics.viewCount || 0), x.snippet.publishedAt || '', hit ? hit.id : '', hit ? Math.round(hit.score) : 0, new Date().toISOString(), src];
}
function ytVideos_(ids) {
  const r = YouTube.Videos.list('contentDetails,statistics,status,snippet', { id: ids.join(','), maxResults: 50 });
  ytQuota_(1);
  return (r.items || []).filter((x) => !x.status || (x.status.embeddable !== false && x.status.privacyStatus !== 'private'));
}
function ytIndexStep_(budgetMs, refreshToo) {
  ytNeedService_();
  const t0 = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { busy: true, done: false };
  try {
    const { sh: csh, rows: chans } = ytChannelRows_();
    const ish = ytSheet_(YTI_SHEET, YTI_HEAD);
    let idx = readAll_(ish, YTI_HEAD.length);
    const have = {}; idx.forEach((r, i) => (have[r[YI.v]] = i));
    let maps = null; const getMaps = () => maps || (maps = ytSongMaps_());
    const added = [];
    let busyLeft = false;
    for (const c of chans) {
      if (Date.now() - t0 > budgetMs) { busyLeft = true; break; }
      const fresh = c[YC.status] === 'done' && c[YC.synced] && Date.now() - Date.parse(c[YC.synced]) < 20 * 3600 * 1000;
      if (fresh) continue;
      const initial = c[YC.status] !== 'done';
      let token = initial ? String(c[YC.pageToken] || '') : '';
      let stop = false;
      while (!stop && Date.now() - t0 < budgetMs) {
        const pl = YouTube.PlaylistItems.list('contentDetails', { playlistId: c[YC.uploads], maxResults: 50, pageToken: token || undefined });
        ytQuota_(1);
        const ids = (pl.items || []).map((x) => x.contentDetails.videoId).filter(Boolean);
        const newIds = ids.filter((v) => have[v] === undefined);
        if (!initial && newIds.length < ids.length) stop = true; // reached clips we already have
        if (newIds.length) for (const x of ytVideos_(newIds)) { const row = ytRowFromVideo_(x, 'ch', getMaps()); have[row[0]] = idx.length + added.length; added.push(row); }
        token = pl.nextPageToken || '';
        if (!token) { stop = true; c[YC.status] = 'done'; c[YC.synced] = new Date().toISOString(); c[YC.pageToken] = ''; }
        else if (initial) c[YC.pageToken] = token;
        if (stop && !initial) c[YC.synced] = new Date().toISOString();
      }
      if (!stop) busyLeft = true;
    }
    if (added.length) { ish.getRange(idx.length + 2, 1, added.length, YTI_HEAD.length).setValues(added); idx = idx.concat(added); }
    // refresh details older than 25 days; drop clips that were removed or can no longer be embedded
    let refreshed = 0, dropped = 0;
    if (refreshToo || !busyLeft) {
      const old = []; idx.forEach((r, i) => { if (!r[YI.updated] || Date.now() - Date.parse(r[YI.updated]) > 25 * 86400000) old.push(i); });
      const gone = {};
      for (let k = 0; k < old.length && Date.now() - t0 < budgetMs; k += 50) {
        const part = old.slice(k, k + 50), vids = ytVideos_(part.map((i) => idx[i][YI.v]));
        const by = {}; vids.forEach((x) => (by[x.id] = x));
        for (const i of part) { const x = by[idx[i][YI.v]]; if (!x) { gone[i] = 1; dropped++; continue; } const nr = ytRowFromVideo_(x, idx[i][YI.src], getMaps()); if (idx[i][YI.songId] && !nr[YI.songId]) { nr[YI.songId] = idx[i][YI.songId]; nr[YI.match] = idx[i][YI.match]; } idx[i] = nr; refreshed++; }
      }
      if (refreshed || dropped) {
        const n0 = idx.length; idx = idx.filter((r, i) => !gone[i]);
        ish.getRange(2, 1, idx.length, YTI_HEAD.length).setValues(idx);
        if (n0 > idx.length) ish.getRange(2 + idx.length, 1, n0 - idx.length, YTI_HEAD.length).clearContent();
      }
    }
    csh.getRange(2, 1, chans.length, YTC_HEAD.length).setValues(chans);
    if (added.length || refreshed || dropped) ytBump_();
    const matched = idx.filter((r) => r[YI.songId]).length;
    return { done: !busyLeft, added: added.length, refreshed, dropped, total: idx.length, matched, channels: chans.map((c) => ({ title: c[YC.title], status: c[YC.status] })) };
  } finally { lock.releaseLock(); }
}
function ytIndexAddSearch_(items) {
  if (!items.length) return;
  const ish = ytSheet_(YTI_SHEET, YTI_HEAD), idx = readAll_(ish, YTI_HEAD.length);
  const have = {}; idx.forEach((r) => (have[r[YI.v]] = 1));
  const maps = ytSongMaps_(), rows = [];
  for (const it of items) {
    if (have[it.v]) continue;
    const hit = ytMatch_(it.title, it.channel, maps);
    rows.push([it.v, it.title, it.channel, '', it.dur || 0, it.views || 0, it.published || '', hit ? hit.id : '', hit ? Math.round(hit.score) : 0, new Date().toISOString(), 'search']);
  }
  if (rows.length) { ish.getRange(idx.length + 2, 1, rows.length, YTI_HEAD.length).setValues(rows); ytBump_(); }
}
function ytIndexList_(since) {
  const stamp = PropertiesService.getScriptProperties().getProperty('ytiStamp') || '0';
  if (since && since === stamp) return { same: true, stamp };
  const idx = readAll_(ytSheet_(YTI_SHEET, YTI_HEAD), YTI_HEAD.length);
  return { stamp, cols: ['v', 'title', 'channel', 'dur', 'views', 'published', 'songId'], rows: idx.filter((r) => r[0]).map((r) => [String(r[YI.v]), String(r[YI.title]), String(r[YI.channel]), Number(r[YI.dur]) || 0, Number(r[YI.views]) || 0, String(r[YI.published] instanceof Date ? r[YI.published].toISOString() : r[YI.published]), String(r[YI.songId] || '')]) };
}

/** กด Run ฟังก์ชันนี้ใน Apps Script 1 ครั้ง เพื่อให้สิทธิ์อ่าน YouTube และทดสอบการค้นหา */
function testYouTube() {
  const r = YouTube.Search.list('snippet', { q: 'คาราโอเกะ', type: 'video', maxResults: 3, videoEmbeddable: 'true' });
  const msg = 'ค้นหา YouTube ได้แล้ว: ' + (r.items || []).map((x) => unesc_(x.snippet.title)).join(' | ') + '\nขั้นต่อไป: Deploy → จัดการการทำให้ใช้งานได้ → ✎ → เวอร์ชันใหม่';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { }
}
/** length + views for up to 50 clips (1 quota unit, vs 100 for a search) */
function addVideoDetails_(items) {
  if (!items.length || typeof YouTube === 'undefined') return;
  try {
    const r = YouTube.Videos.list('contentDetails,statistics,snippet', { id: items.map((x) => x.v).join(','), maxResults: 50 });
    const by = {}; (r.items || []).forEach((x) => (by[x.id] = x));
    for (const it of items) {
      const x = by[it.v]; if (!x) continue;
      const m = String(x.contentDetails && x.contentDetails.duration || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
      if (m) it.dur = (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
      it.views = Number(x.statistics && x.statistics.viewCount || 0);
      if (!it.published && x.snippet) it.published = x.snippet.publishedAt || '';
      if (!it.desc && x.snippet) it.desc = unesc_(x.snippet.description || '').slice(0, 300);
      if (x.snippet && x.snippet.channelTitle && !it.channel) it.channel = x.snippet.channelTitle;
    }
  } catch (e) { /* details are optional */ }
}
function ytInfo_(v) {
  if (!/^[\w-]{11}$/.test(v)) throw new Error('ลิงก์ YouTube ไม่ถูกต้อง');
  const r = UrlFetchApp.fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('เปิดคลิปนี้ไม่ได้ (คลิปส่วนตัว ถูกลบ หรือเจ้าของปิดการฝัง)');
  const j = JSON.parse(r.getContentText());
  const item = { v: v, title: String(j.title || v), channel: String(j.author_name || ''), thumb: String(j.thumbnail_url || '') };
  addVideoDetails_([item]);
  return { item: item };
}

/* ---------------- guitar chords edited by users (sheet "Chords": one row per song) ---------------- */
const CH_SHEET = 'Chords';
function chSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CH_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CH_SHEET);
    sh.getRange(1, 1, 1, 5).setValues([['id', 'title', 'chords', 'by', 'updated']]).setFontWeight('bold');
    sh.getRange('A:A').setNumberFormat('@'); sh.getRange('C:C').setNumberFormat('@');
  }
  return sh;
}
function getChords_(id) {
  const rows = readAll_(chSheet_(), 5);
  const r = rows.find((x) => String(x[0]) === id);
  return { id, chords: r ? String(r[2]) : '', by: r ? String(r[3]) : '', updated: r ? String(r[4]) : '' };
}
function setChords_(id, chords, title, by) {
  if (!id) throw new Error('ไม่มีรหัสเพลง');
  if (chords.length > 45000) throw new Error('คอร์ดยาวเกินไป');
  const sh = chSheet_();
  const rows = readAll_(sh, 5);
  const i = rows.findIndex((x) => String(x[0]) === id);
  const row = [id, title.slice(0, 200), chords, by.slice(0, 60), new Date().toISOString()];
  if (!chords) { if (i >= 0) sh.deleteRow(i + 2); return { ok: true, removed: true }; }
  sh.getRange(i >= 0 ? i + 2 : rows.length + 2, 1, 1, 5).setValues([row]);
  return { ok: true };
}

function getStamp_() { return PropertiesService.getScriptProperties().getProperty('stamp') || '0'; }
function bumpStamp_() { PropertiesService.getScriptProperties().setProperty('stamp', String(Date.now())); }

function listSongs_(since) {
  const stamp = getStamp_();
  if (since && since === stamp) return { same: true, stamp };
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
  const songs = [], soundfonts = [];
  for (const r of rows) {
    const st = r[C.status];
    if (r[C.kind] === 'sf') { soundfonts.push({ id: r[C.id], name: String(r[C.file]), size: Number(r[C.size]) || 0, modified: String(r[C.modified]) }); continue; }
    if (!r[C.id] || st === 'unsupported' || st === 'aux' || st === 'deleted') continue;
    songs.push([r[C.id], r[C.ext], r[C.kind], String(r[C.code]), String(r[C.title]), String(r[C.artist]), String(r[C.key]),
      Number(r[C.size]) || 0, String(r[C.modified]), r[C.lyrId] || '', r[C.curId] || '', r[C.lrcId] || '', String(r[C.folder])]);
  }
  return { stamp, soundfonts, cols: ['id', 'ext', 'kind', 'code', 'title', 'artist', 'key', 'size', 'modified', 'lyrId', 'curId', 'lrcId', 'folder'], songs };
}

/* ---------------- menu / editor helpers ---------------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('คาราโอเกะ')
    .addItem('ค้นหาเพลงใหม่ทั้งหมด', 'scanAll')
    .addItem('ทดสอบการตั้งค่า', 'setup')
    .addToUi();
}

/** กด Run ฟังก์ชันนี้ครั้งแรก เพื่อให้สิทธิ์และตรวจว่าเจอโฟลเดอร์เพลง */
function setup() {
  sheet_();
  const roots = musicFolders_();
  const msg = 'พบโฟลเดอร์เพลงแล้ว ' + roots.length + ' โฟลเดอร์: ' + roots.map((r) => r.name).join(', ') + '\nขั้นต่อไป: Deploy เป็น Web app แล้วนำ URL ไปใส่ในเว็บแอป';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { }
}

/** สแกนจนจบ (ถ้าใช้เวลานานจะตั้งเวลาให้ทำต่อเองทุก 1 นาที) */
function scanAll() {
  clearContinue_();
  let r = scanStep_(4.5 * 60 * 1000, true, true);
  if (!r.done) {
    ScriptApp.newTrigger('scanContinue').timeBased().after(60 * 1000).create();
  }
  Logger.log(JSON.stringify(r));
  try { SpreadsheetApp.getActiveSpreadsheet().toast(r.done ? 'สแกนเสร็จ: ' + r.total + ' ไฟล์' : 'กำลังสแกนต่อเบื้องหลัง… เหลือ ' + r.pending, 'คาราโอเกะ', 8); } catch (e) { }
}
function scanContinue() {
  clearContinue_();
  const r = scanStep_(4.5 * 60 * 1000, false, true);
  if (!r.done && !r.quota) ScriptApp.newTrigger('scanContinue').timeBased().after(60 * 1000).create();
}
function clearContinue_() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'scanContinue') ScriptApp.deleteTrigger(t); });
}

/* ---------------- sheet ---------------- */
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#1f2a48').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('H:H').setNumberFormat('@');
    sh.setColumnWidth(C.title + 1, 260); sh.setColumnWidth(C.artist + 1, 180); sh.setColumnWidth(C.file + 1, 220);
    sh.hideColumns(C.lyrId + 1, 3);
  } else if (sh.getRange(1, HEAD.length).getValue() !== HEAD[HEAD.length - 1]) {
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#1f2a48').setFontColor('#ffffff');
  }
  return sh;
}

/* ---------------- Drive helpers (Drive API via UrlFetch, read-only) ---------------- */
function auth_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }

/** every song folder in MUSIC_FOLDER: [{id, name, path}] — the first keeps path '' (as before), the others are named by their folder */
function musicFolders_() {
  const props = PropertiesService.getScriptProperties();
  const parts = String(MUSIC_FOLDER).split(',').map((x) => x.trim()).filter(Boolean);
  return parts.map((part, i) => {
    const key = 'folder2:' + part;
    const cached = props.getProperty(key);
    let f = cached ? JSON.parse(cached) : null;
    if (!f) {
      if (/^[\w-]{25,}$/.test(part)) {
        const res = Drive.Files.get(part, { fields: 'id,name', supportsAllDrives: true });
        f = { id: res.id, name: res.name };
      } else {
        const q = "name = '" + part.replace(/'/g, "\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
        const res = Drive.Files.list({ q: q, fields: 'files(id,name)', pageSize: 20, supportsAllDrives: true, includeItemsFromAllDrives: true });
        const files = res.files || [];
        if (!files.length) throw new Error('ไม่พบโฟลเดอร์ "' + part + '" ใน Google Drive');
        f = { id: files[0].id, name: files[0].name };
      }
      props.setProperty(key, JSON.stringify(f));
    }
    return { id: f.id, name: f.name, path: i === 0 ? '' : f.name };
  });
}
function musicFolderId_() { return musicFolders_()[0].id; }

function driveJson_(url) {
  const r = UrlFetchApp.fetch(url, { headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Drive ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

/** list the direct children of one folder (Drive advanced service: no UrlFetch quota used) */
function listChildren_(folderId) {
  const out = [];
  let token = null;
  do {
    const res = Drive.Files.list({
      q: "'" + folderId + "' in parents and trashed = false", pageSize: 1000, pageToken: token || undefined,
      fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,shortcutDetails)', supportsAllDrives: true, includeItemsFromAllDrives: true,
    });
    for (const f of res.files || []) {
      let id = f.id, mime = f.mimeType;
      if (mime === 'application/vnd.google-apps.shortcut' && f.shortcutDetails) { id = f.shortcutDetails.targetId; mime = f.shortcutDetails.targetMimeType; }
      out.push({ id, name: f.name, folder: mime === 'application/vnd.google-apps.folder', google: String(mime).indexOf('application/vnd.google-apps') === 0, size: Number(f.size || 0), modified: f.modifiedTime || '' });
    }
    token = res.nextPageToken;
  } while (token);
  return out;
}

function kindOf_(ext) {
  if (MIDI_EXT.indexOf(ext) >= 0) return 'midi';
  if (AUDIO_EXT.indexOf(ext) >= 0) return 'audio';
  if (VIDEO_EXT.indexOf(ext) >= 0) return 'video';
  if (ext === 'lyr' || ext === 'cur' || ext === 'lrc') return 'aux';
  if (SF_EXT.indexOf(ext) >= 0) return 'sf';
  return null;
}
function splitName_(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? [name.slice(0, i), name.slice(i + 1).toLowerCase()] : [name, ''];
}

/* ---------------- incremental scan ----------------
 * Every folder's signature (number of files + total bytes of its own files) is kept in the hidden sheet "_Folders".
 * A folder whose signature is unchanged is skipped (its song rows are left alone); only changed folders are re-read.
 * Sub-folders are always visited (cheap metadata listing), so changes deep in the tree are still found.
 * Song metadata (EMK title/artist/key, NCN .lyr header) is read by the web app in the browser and saved via doPost 'meta'.
 */
function folderSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(FOLDER_SHEET);
  if (!sh) {
    sh = ss.insertSheet(FOLDER_SHEET);
    sh.getRange(1, 1, 1, F_HEAD.length).setValues([F_HEAD]).setFontWeight('bold');
    sh.getRange('A:B').setNumberFormat('@');
    try { sh.hideSheet(); } catch (e) { }
  }
  return sh;
}
function readAll_(sh, width) {
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, width).getValues() : [];
}
/** write only the rows that changed (grouped into contiguous runs); fall back to one full write if too scattered */
function writeDirty_(sh, rows, dirty, width, oldCount) {
  const idx = Object.keys(dirty).filter((k) => k !== 'all').map(Number).filter((i) => i < rows.length).sort((a, b) => a - b);
  if (dirty.all || rows.length < oldCount) { // compacted / shrunk: full rewrite
    if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows);
    if (oldCount > rows.length) sh.getRange(2 + rows.length, 1, oldCount - rows.length, width).clearContent();
    return;
  }
  const runs = [];
  for (const i of idx) { const r = runs[runs.length - 1]; if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); }
  if (runs.length > 150) { sh.getRange(2, 1, rows.length, width).setValues(rows); return; }
  for (const [a, b] of runs) sh.getRange(2 + a, 1, b - a + 1, width).setValues(rows.slice(a, b + 1));
}

function scanStep_(budgetMs, restart, serverMeta) {
  const t0 = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { busy: true, done: false };
  try {
    const props = PropertiesService.getScriptProperties();
    let gen = Number(props.getProperty('scanGen') || 0);
    let phase = props.getProperty('scanPhase') || '';
    const sh = sheet_(), fsh = folderSheet_();
    const oldCount = Math.max(0, sh.getLastRow() - 1), oldF = Math.max(0, fsh.getLastRow() - 1);
    let rows = oldCount ? sh.getRange(2, 1, oldCount, HEAD.length).getValues() : [];
    let folders = readAll_(fsh, F_HEAD.length);
    const roots = musicFolders_();
    if (restart || (phase !== 'walk' && phase !== 'meta')) {
      gen++; props.setProperty('scanGen', String(gen)); phase = 'walk'; props.setProperty('scanPhase', phase);
      for (const rt of roots) {
        let f = folders.find((x) => x[0] === rt.id);
        if (!f) { f = [rt.id, '', rt.path, -1, -1, 0, gen]; folders.push(f); }
        f[1] = ''; if (f[2] !== rt.path) { f[2] = rt.path; f[3] = -1; } f[6] = gen; // path changed -> re-read its files
      }
    }
    const dirty = {};
    let changedFolders = 0, skippedFolders = 0, visited = 0;
    if (props.getProperty('pairFix') !== '1') {
      const noLyr = {}; rows.forEach((r) => { if (r[C.kind] === 'midi' && r[C.ext] !== 'emk' && !r[C.lyrId]) noLyr[r[C.parentId]] = 1; });
      folders.forEach((f) => { if (noLyr[f[0]] && /(^|\/)songs?\/[^/]+/i.test(String(f[2]))) f[3] = -1; });
      props.setProperty('pairFix', '1');
    }
    if (restart) requeueRows_(rows, dirty);
    if (phase === 'walk') {
      const byId = {}, byParent = {};
      rows.forEach((r, i) => { if (r[C.id]) { byId[r[C.id]] = i; (byParent[r[C.parentId]] = byParent[r[C.parentId]] || []).push(i); } });
      const fIdx = {}; folders.forEach((f, i) => (fIdx[f[0]] = i));
      const auxCache = {};
      const auxList = (fid) => auxCache[fid] || (auxCache[fid] = listChildren_(fid));
      let walkDone = false;
      while (Date.now() - t0 < budgetMs) {
        const fi = folders.findIndex((f) => Number(f[6]) === gen && Number(f[5]) !== gen);
        if (fi < 0) { walkDone = true; break; }
        const F = folders[fi];
        const kids = listChildren_(F[0]);
        auxCache[F[0]] = kids;
        visited++;
        // sub-folders: always queue them
        for (const k of kids) if (k.folder && !/^[_.]/.test(k.name)) { // "_กำลังดาวน์โหลด", ".tmp" … are not scanned
          const path = (F[2] ? F[2] + '/' : '') + k.name;
          if (fIdx[k.id] === undefined) { fIdx[k.id] = folders.length; folders.push([k.id, F[0], path, -1, -1, 0, gen]); }
          else { const g = folders[fIdx[k.id]]; g[1] = F[0]; g[2] = path; g[6] = gen; }
        }
        const files = kids.filter((k) => !k.folder && !k.google);
        const cnt = files.length, bytes = files.reduce((a, k) => a + k.size, 0);
        if (Number(F[3]) === cnt && Number(F[4]) === bytes) { skippedFolders++; F[5] = gen; continue; }
        changedFolders++;
        // re-read this folder's files
        const sibling = (name) => { const gp = F[1]; if (!gp) return null; const g = auxList(gp).find((x) => x.folder && x.name.toLowerCase() === name); return g ? g.id : null; };
        // eXtreme layout may nest numbered folders: NCN/Song/1/x.mid -> NCN/Lyrics/1/x.lyr
        const mirror = (sub) => {
          const segs = String(F[2] || '').split('/');
          for (let up = 1; up <= 3 && up < segs.length; up++) {
            if (!/^songs?$/i.test(segs[segs.length - 1 - up])) continue;
            let anc = F; for (let k = 0; k < up && anc; k++) anc = folders[fIdx[anc[1]]];
            if (!anc || !anc[1]) return null;
            let cur = auxList(anc[1]).find((x) => x.folder && x.name.toLowerCase() === sub);
            for (let k = segs.length - up; cur && k < segs.length; k++) { const nm = segs[k].toLowerCase(); cur = auxList(cur.id).find((x) => x.folder && x.name.toLowerCase() === nm); }
            return cur ? cur.id : null;
          }
          return null;
        };
        const findAux = (base, ext, sub) => {
          const want = (base + '.' + ext).toLowerCase();
          const here = files.find((x) => x.name.toLowerCase() === want); if (here) return here.id;
          if (!sub) return '';
          for (const sf of [sibling(sub), mirror(sub)]) {
            if (!sf) continue;
            const hit = auxList(sf).find((x) => !x.folder && x.name.toLowerCase() === want);
            if (hit) return hit.id;
          }
          return '';
        };
        const keep = {};
        for (const f of files) {
          const [base, ext] = splitName_(f.name);
          const kind = kindOf_(ext);
          if (!kind || kind === 'aux') continue;
          keep[f.id] = true;
          let lyr = '', cur = '', lrc = '';
          if (kind === 'midi' && ext !== 'emk') { lyr = findAux(base, 'lyr', 'lyrics'); cur = findAux(base, 'cur', 'cursor'); }
          if (kind === 'audio' || kind === 'video') lrc = findAux(base, 'lrc', '');
          const i = byId[f.id];
          if (i !== undefined && String(rows[i][C.modified]) === f.modified && rows[i][C.status] !== 'deleted') {
            const r = rows[i];
            if (r[C.file] !== f.name || r[C.folder] !== F[2] || r[C.parentId] !== F[0] || r[C.lyrId] !== lyr || r[C.curId] !== cur || r[C.lrcId] !== lrc || Number(r[C.size]) !== f.size) {
              r[C.file] = f.name; r[C.folder] = F[2]; r[C.parentId] = F[0]; r[C.size] = f.size; r[C.lyrId] = lyr; r[C.curId] = cur; r[C.lrcId] = lrc;
              if (kind === 'midi' && ext !== 'emk' && lyr && r[C.status] === 'ok' && r[C.title] === base) r[C.status] = 'pending';
              dirty[i] = 1;
            }
            continue;
          }
          const r = i !== undefined ? rows[i] : new Array(HEAD.length).fill('');
          r.length = HEAD.length;
          for (let j = 0; j < HEAD.length; j++) if (r[j] === undefined) r[j] = '';
          r[C.id] = f.id; r[C.file] = f.name; r[C.folder] = F[2]; r[C.ext] = ext; r[C.kind] = kind;
          r[C.size] = f.size; r[C.modified] = f.modified; r[C.lyrId] = lyr; r[C.curId] = cur; r[C.lrcId] = lrc; r[C.parentId] = F[0];
          r[C.code] = kind === 'midi' ? base : ''; r[C.title] = base; r[C.artist] = ''; r[C.key] = '';
          if (kind === 'sf') r[C.status] = 'ok';
          else if (kind !== 'midi') {
            const m = base.match(/^(.*?)\s+-\s+(.*)$/); // "07 - Song" gives artist "07": the web app reads that as the track number
            if (m) { r[C.artist] = m[1].trim(); r[C.title] = m[2].trim(); }
            r[C.status] = 'ok';
          } else r[C.status] = 'pending';
          if (i === undefined) { byId[f.id] = rows.length; dirty[rows.length] = 1; rows.push(r); }
          else dirty[i] = 1;
        }
        // files that left this folder
        for (const i of byParent[F[0]] || []) if (!keep[rows[i][C.id]] && rows[i][C.parentId] === F[0] && rows[i][C.status] !== 'deleted') { rows[i][C.status] = 'deleted'; dirty[i] = 1; }
        F[3] = cnt; F[4] = bytes; F[5] = gen;
      }
      if (walkDone) {
        // folders not reached this round were removed: drop them and their songs, then compact
        const live = {}; folders.forEach((f) => { if (Number(f[5]) === gen) live[f[0]] = true; });
        folders = folders.filter((f) => live[f[0]]);
        const before = rows.length;
        rows = rows.filter((r) => r[C.id] && r[C.status] !== 'deleted' && (live[r[C.parentId]] || !r[C.parentId]));
        // rows without parentId (from older versions) that weren't seen in any folder are gone too
        rows = rows.filter((r) => r[C.parentId]);
        if (rows.length !== before) dirty.all = 1;
        phase = 'meta'; props.setProperty('scanPhase', phase);
      }
    }
    // write folders (small) and changed song rows
    if (folders.length) fsh.getRange(2, 1, folders.length, F_HEAD.length).setValues(folders);
    if (oldF > folders.length) fsh.getRange(2 + folders.length, 1, oldF - folders.length, F_HEAD.length).clearContent();
    let processed = 0, quota = false;
    if (phase === 'meta' && serverMeta) {
      // editor / background run: read metadata on the server (UrlFetch has a daily quota, so cap it)
      const day = new Date().toISOString().slice(0, 10);
      let used = Number(props.getProperty('fetch:' + day) || 0);
      const pend = []; rows.forEach((r, i) => { if (r[C.status] === 'pending') pend.push(i); });
      for (let k = 0; k < pend.length && Date.now() - t0 < budgetMs; k += 25) {
        if (used > 15000) { quota = true; break; }
        const idx = pend.slice(k, k + 25);
        readMetaBatch_(idx.map((i) => rows[i]));
        idx.forEach((i) => (dirty[i] = 1));
        processed += idx.length; used += idx.length;
      }
      props.setProperty('fetch:' + day, String(used));
    }
    writeDirty_(sh, rows, dirty, HEAD.length, oldCount);
    let pending = 0, songs = 0;
    for (const r of rows) { if (r[C.status] === 'pending') pending++; if (r[C.status] !== 'aux' && r[C.status] !== 'unsupported' && r[C.status] !== 'deleted' && r[C.kind] !== 'sf') songs++; }
    if (phase === 'meta' && pending === 0) { phase = 'done'; props.setProperty('scanPhase', 'done'); }
    if (Object.keys(dirty).length || processed) bumpStamp_();
    return { done: phase === 'done' || (phase === 'meta' && !serverMeta), walking: phase === 'walk', pending, processed, total: songs, folders: folders.length, visited, changedFolders, skippedFolders, quota };
  } finally {
    lock.releaseLock();
  }
}

function junk_(v) { return /^[0\s.\-_]*$/.test(String(v)); }
/** songs saved earlier with only the file name (their read failed): mark them to be read again.
 *  Also repairs songs whose code/title came out as "0" / "000" from the file: use the file name instead. */
function requeueRows_(rows, dirty) {
  let n = 0;
  rows.forEach((r, i) => {
    if (r[C.kind] === 'midi' && r[C.file] && (junk_(r[C.code]) || junk_(r[C.title]))) {
      const base = splitName_(String(r[C.file]))[0];
      if (junk_(r[C.code])) r[C.code] = base;
      if (junk_(r[C.title])) r[C.title] = base;
      dirty[i] = 1;
    }
    if (r[C.kind] !== 'midi' || r[C.status] !== 'ok' || String(r[C.artist])) return;
    if (r[C.ext] !== 'emk' && !r[C.lyrId]) return;
    const base = splitName_(String(r[C.file]))[0];
    if (String(r[C.title]) === base) { r[C.status] = 'pending'; dirty[i] = 1; n++; }
  });
  return n;
}
function requeue_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('ระบบไม่ว่าง ลองใหม่อีกครั้ง');
  try {
    const sh = sheet_();
    const rows = readAll_(sh, HEAD.length);
    const dirty = {};
    const n = requeueRows_(rows, dirty);
    if (Object.keys(dirty).length) { writeDirty_(sh, rows, dirty, HEAD.length, rows.length); bumpStamp_(); }
    return { requeued: n };
  } finally { lock.releaseLock(); }
}

/** pending songs whose metadata the web app should read: [id, ext, size, lyrId, file, folder] */
function pendingMeta_(limit, offset) {
  const sh = sheet_();
  const rows = readAll_(sh, HEAD.length);
  const items = [];
  let total = 0;
  limit = Math.min(limit, 25000);
  for (const r of rows) {
    if (r[C.status] !== 'pending') continue;
    if (total >= offset && items.length < limit) items.push([r[C.id], r[C.ext], Number(r[C.size]) || 0, r[C.lyrId] || '', r[C.file], String(r[C.folder])]);
    total++;
  }
  return { items, total };
}
/** save metadata read by the web app: items = [{id, code, title, artist, key, status}] */
function saveMeta_(items) {
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  if (n <= 0 || !items.length) return { ok: true, saved: 0 };
  const rows = sh.getRange(2, 1, n, HEAD.length).getValues();
  const at = {}; rows.forEach((r, i) => (at[r[C.id]] = i));
  const dirty = {};
  let saved = 0;
  for (const it of items) {
    const i = at[it.id]; if (i === undefined) continue;
    const r = rows[i];
    if (r[C.status] !== 'pending') continue;
    if (it.code && !junk_(it.code)) r[C.code] = String(it.code).slice(0, 40); // some EMK files carry CODE=0 / 000: keep the file name
    if (it.title && !junk_(it.title)) r[C.title] = String(it.title).slice(0, 200);
    r[C.artist] = String(it.artist || '').slice(0, 200);
    r[C.key] = String(it.key || '').slice(0, 20);
    r[C.status] = it.status === 'unsupported' ? 'unsupported' : 'ok';
    dirty[i] = 1; saved++;
  }
  const idx = Object.keys(dirty).map(Number).sort((a, b) => a - b);
  let runs = 0; for (let k = 0; k < idx.length; k++) if (k === 0 || idx[k] !== idx[k - 1] + 1) runs++;
  if (runs > 150) {
    // big batch (e.g. from the PC import): write just the changed columns, top to bottom
    sh.getRange(2, C.code + 1, n, 4).setValues(rows.map((r) => [r[C.code], r[C.title], r[C.artist], r[C.key]]));
    sh.getRange(2, C.status + 1, n, 1).setValues(rows.map((r) => [r[C.status]]));
  } else writeDirty_(sh, rows, dirty, HEAD.length, n);
  if (saved) bumpStamp_();
  let left = 0; for (const r of rows) if (r[C.status] === 'pending') left++;
  if (!left) PropertiesService.getScriptProperties().setProperty('scanPhase', 'done');
  return { ok: true, saved, pending: left };
}

function readMetaBatch_(rows) {
  const reqs = [], plan = [];
  for (const r of rows) {
    const ext = r[C.ext];
    if (ext === 'emk') {
      const size = Number(r[C.size]) || 0;
      const range = size > 0 && size <= EMK_FULL_MAX ? null : 'bytes=0-65535';
      plan.push({ r, type: 'emk', partial: !!range });
      reqs.push(req_(r[C.id], range));
    } else if (r[C.lyrId]) {
      plan.push({ r, type: 'lyr' });
      reqs.push(req_(r[C.lyrId], 'bytes=0-1023'));
    } else {
      plan.push({ r, type: 'kar' });
      reqs.push(req_(r[C.id], 'bytes=0-65535'));
    }
  }
  const res = UrlFetchApp.fetchAll(reqs);
  res.forEach((resp, i) => {
    const { r, type, partial } = plan[i];
    try {
      if (resp.getResponseCode() >= 300) throw new Error('HTTP ' + resp.getResponseCode());
      const bytes = u8_(resp.getContent());
      if (type === 'emk') applyEmk_(r, bytes, partial);
      else if (type === 'lyr') {
        const lines = tis620_(bytes).split(/\r?\n/);
        if (lines[0] && lines[0].trim()) r[C.title] = lines[0].trim();
        r[C.artist] = (lines[1] || '').trim(); r[C.key] = (lines[2] || '').trim();
        r[C.status] = 'ok';
      } else {
        const s = tis620_(bytes);
        const m = s.match(/@T([^\x00-\x1f@]{1,80})/g);
        if (m && m[0]) r[C.title] = m[0].slice(2).trim() || r[C.title];
        if (m && m[1]) r[C.artist] = m[1].slice(2).trim();
        r[C.status] = 'ok';
      }
    } catch (err) {
      r[C.status] = 'ok'; // keep it playable with filename info
    }
  });
}
function req_(id, range) {
  const h = auth_();
  if (range) h.Range = range;
  return { url: DRIVE + '/' + id + '?alt=media&supportsAllDrives=true', headers: h, muteHttpExceptions: true };
}
function u8_(javaBytes) { const out = new Uint8Array(javaBytes.length); for (let i = 0; i < javaBytes.length; i++) out[i] = javaBytes[i] & 255; return out; }

/* ---------------- EMK metadata ---------------- */
const EMK_KEY = [0xAF, 0xF2, 0x4C, 0x9C, 0xE9, 0xEA, 0x99, 0x43];
function emkDec_(bytes, offset) {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ EMK_KEY[(i + offset) & 7];
  return out;
}
function u64_(b, p) { let v = 0; for (let i = 7; i >= 0; i--) v = v * 256 + b[p + i]; return v; }

function emkTable_(dec, tblStart, base) {
  // dec contains bytes from absolute offset `base`; table entries give absolute offsets
  const parts = {};
  let p = tblStart - base;
  const end = dec.length;
  const str = (a, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dec[a + i]); return s; };
  const val = () => {
    const t = dec[p++];
    if (t === 2) return dec[p++];
    if (t === 3) { const v = dec[p] | (dec[p + 1] << 8); p += 2; return v; }
    if (t === 4) { const v = (dec[p] | (dec[p + 1] << 8) | (dec[p + 2] << 16)) + dec[p + 3] * 16777216; p += 4; return v; }
    if (t === 6) { const n = dec[p++]; const s = str(p, n); p += n; return s; }
    throw new Error('bad type ' + t);
  };
  while (p < end - 4) {
    if (str(p, 4) !== 'SFDS') { p++; continue; }
    p += 4;
    const tag = val();
    const vals = [];
    for (let i = 0; i < 6; i++) vals.push(val());
    p += 16; val(); val();
    parts[tag] = { start: vals[2], end: vals[3] };
  }
  return parts;
}

function applyEmk_(r, bytes, partial) {
  let dec = emkDec_(bytes, 0);
  if (String.fromCharCode.apply(null, Array.prototype.slice.call(dec, 0, 5)) !== '.SFDS') throw new Error('not emk');
  const tblStart = u64_(dec, 0x22), tblEnd = u64_(dec, 0x2a);
  let tableBytes, base;
  if (!partial || tblEnd <= dec.length) { tableBytes = dec; base = 0; }
  else {
    const t = u8_(fetchRange_(r[C.id], tblStart, tblEnd - 1));
    tableBytes = emkDec_(t, tblStart); base = tblStart;
  }
  const parts = emkTable_(tableBytes, tblStart, base);
  const info = parts.SONG_INFO;
  if (!info) throw new Error('no info');
  let raw;
  if (info.end <= dec.length) raw = dec.slice(info.start, info.end);
  else raw = emkDec_(u8_(fetchRange_(r[C.id], info.start, info.end - 1)), info.start);
  const txt = tis620_(inflateZlib_(raw));
  const kv = {};
  txt.split(/\r?\n/).forEach((l) => { const i = l.indexOf('='); if (i > 0) kv[l.slice(0, i).trim().toUpperCase()] = l.slice(i + 1).trim(); });
  if (kv.CODE) r[C.code] = kv.CODE;
  if (kv.TITLE) r[C.title] = kv.TITLE;
  r[C.artist] = kv.ARTIST || '';
  r[C.key] = kv.KEY || '';
  const type = (kv.TYPE || 'MIDI').toUpperCase();
  r[C.status] = type === 'MIDI' ? 'ok' : 'unsupported';
}
function fetchRange_(id, a, b) {
  const h = auth_(); h.Range = 'bytes=' + a + '-' + b;
  const resp = UrlFetchApp.fetch(DRIVE + '/' + id + '?alt=media&supportsAllDrives=true', { headers: h, muteHttpExceptions: true });
  if (resp.getResponseCode() >= 300) throw new Error('HTTP ' + resp.getResponseCode());
  return resp.getContent();
}

/* ---------------- TIS-620 decode ---------------- */
function tis620_(b) {
  let s = '';
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    s += c < 0x80 ? String.fromCharCode(c) : (c >= 0xA1 && c <= 0xFB ? String.fromCharCode(c + 0x0D60) : '');
  }
  return s;
}

/* ---------------- tiny inflate (zlib) ---------------- */
function inflateZlib_(src) { return inflateRaw_(src.subarray ? src.subarray(2) : src.slice(2)); }
function inflateRaw_(source) {
  const T = () => ({ table: new Uint16Array(16), trans: new Uint16Array(288) });
  const lbits = new Uint8Array(30), lbase = new Uint16Array(30), dbits = new Uint8Array(30), dbase = new Uint16Array(30);
  const bb = (bits, base, delta, first) => {
    for (let i = 0; i < delta; i++) bits[i] = 0;
    for (let i = 0; i < 30 - delta; i++) bits[i + delta] = (i / delta) | 0;
    for (let s = first, i = 0; i < 30; i++) { base[i] = s; s += 1 << bits[i]; }
  };
  bb(lbits, lbase, 4, 3); bb(dbits, dbase, 2, 1); lbits[28] = 0; lbase[28] = 258;
  const slt = T(), sdt = T();
  for (let i = 0; i < 7; i++) slt.table[i] = 0;
  slt.table[7] = 24; slt.table[8] = 152; slt.table[9] = 112;
  for (let i = 0; i < 24; i++) slt.trans[i] = 256 + i;
  for (let i = 0; i < 144; i++) slt.trans[24 + i] = i;
  for (let i = 0; i < 8; i++) slt.trans[24 + 144 + i] = 280 + i;
  for (let i = 0; i < 112; i++) slt.trans[24 + 144 + 8 + i] = 144 + i;
  for (let i = 0; i < 5; i++) sdt.table[i] = 0;
  sdt.table[5] = 32; for (let i = 0; i < 32; i++) sdt.trans[i] = i;
  const clcidx = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  const offs = new Uint16Array(16);
  const build = (t, lengths, off, num) => {
    for (let i = 0; i < 16; i++) t.table[i] = 0;
    for (let i = 0; i < num; i++) t.table[lengths[off + i]]++;
    t.table[0] = 0;
    for (let s = 0, i = 0; i < 16; i++) { offs[i] = s; s += t.table[i]; }
    for (let i = 0; i < num; i++) if (lengths[off + i]) t.trans[offs[lengths[off + i]]++] = i;
  };
  const d = { src: source, si: 0, tag: 0, bc: 0, out: [] };
  const getbit = () => { if (!d.bc--) { d.tag = d.src[d.si++] | 0; d.bc = 7; } const b = d.tag & 1; d.tag >>>= 1; return b; };
  const fill = () => { while (d.bc < 24) { d.tag |= (d.src[d.si++] | 0) << d.bc; d.bc += 8; } };
  const bits = (num, base) => { if (!num) return base; fill(); const v = d.tag & (0xffff >>> (16 - num)); d.tag >>>= num; d.bc -= num; return v + base; };
  const sym = (t) => {
    fill();
    let sum = 0, cur = 0, len = 0, tag = d.tag;
    do { cur = 2 * cur + (tag & 1); tag >>>= 1; ++len; sum += t.table[len]; cur -= t.table[len]; } while (cur >= 0);
    d.tag = tag; d.bc -= len;
    return t.trans[sum + cur];
  };
  const block = (lt, dt) => {
    for (; ;) {
      let s = sym(lt);
      if (s === 256) return;
      if (s < 256) d.out.push(s);
      else {
        s -= 257;
        const length = bits(lbits[s], lbase[s]);
        const ds = sym(dt);
        const o = d.out.length - bits(dbits[ds], dbase[ds]);
        for (let i = o; i < o + length; i++) d.out.push(d.out[i]);
      }
    }
  };
  const lengths = new Uint8Array(288 + 32);
  const dyn = (lt, dt) => {
    const hlit = bits(5, 257), hdist = bits(5, 1), hclen = bits(4, 4);
    for (let i = 0; i < 19; i++) lengths[i] = 0;
    for (let i = 0; i < hclen; i++) lengths[clcidx[i]] = bits(3, 0);
    const ct = T(); build(ct, lengths, 0, 19);
    for (let num = 0; num < hlit + hdist;) {
      const s = sym(ct);
      if (s === 16) { const prev = lengths[num - 1]; for (let l = bits(2, 3); l; l--) lengths[num++] = prev; }
      else if (s === 17) { for (let l = bits(3, 3); l; l--) lengths[num++] = 0; }
      else if (s === 18) { for (let l = bits(7, 11); l; l--) lengths[num++] = 0; }
      else lengths[num++] = s;
    }
    build(lt, lengths, 0, hlit); build(dt, lengths, hlit, hdist);
  };
  let bfinal;
  do {
    bfinal = getbit();
    const type = bits(2, 0);
    if (type === 0) {
      while (d.bc > 8) { d.si--; d.bc -= 8; }
      const len = d.src[d.si] | (d.src[d.si + 1] << 8);
      d.si += 4;
      for (let i = 0; i < len; i++) d.out.push(d.src[d.si++]);
      d.bc = 0; d.tag = 0;
    } else if (type === 1) block(slt, sdt);
    else if (type === 2) { const lt = T(), dt = T(); dyn(lt, dt); block(lt, dt); }
    else throw new Error('bad block');
  } while (!bfinal);
  return d.out;
}


/* ===== add new songs from the app (v2.1) — needs the Drive (write) permission ===== */
const FOLDER_MIME = 'application/vnd.google-apps.folder';
function childFolder_(parentId, name) {
  const q = "'" + parentId + "' in parents and name = '" + name.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "' and mimeType = '" + FOLDER_MIME + "' and trashed = false";
  const res = Drive.Files.list({ q: q, fields: 'files(id,name)', pageSize: 5, supportsAllDrives: true, includeItemsFromAllDrives: true });
  if (res.files && res.files.length) return res.files[0].id;
  return Drive.Files.create({ name: name, mimeType: FOLDER_MIME, parents: [parentId] }, null, { supportsAllDrives: true, fields: 'id' }).id;
}
/** files: [{rel: 'EMK/1/x.emk', b64}] under <first music folder>/<dest>; returns rel -> {id, parentId, folder, name, size, modified} */
function uploadFiles_(dest, files) {
  const root = musicFolders_()[0];
  const cache = {}; cache[''] = root.id;
  const folderOf = (relDir) => {
    if (cache[relDir] !== undefined) return cache[relDir];
    const i = relDir.lastIndexOf('/');
    const parent = folderOf(i < 0 ? '' : relDir.slice(0, i));
    return (cache[relDir] = childFolder_(parent, i < 0 ? relDir : relDir.slice(i + 1)));
  };
  const out = {};
  for (const f of files) {
    const full = [dest, f.rel].filter(Boolean).join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
    const j = full.lastIndexOf('/');
    const dir = j < 0 ? '' : full.slice(0, j), name = full.slice(j + 1);
    const pid = folderOf(dir);
    // already uploaded (retry): reuse it
    const q = "'" + pid + "' in parents and name = '" + name.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "' and trashed = false";
    const ex = (Drive.Files.list({ q: q, fields: 'files(id,name,size,modifiedTime)', pageSize: 5, supportsAllDrives: true, includeItemsFromAllDrives: true }).files || [])[0];
    let r = ex;
    if (!r) {
      const blob = Utilities.newBlob(Utilities.base64Decode(f.b64), 'application/octet-stream', name);
      r = Drive.Files.create({ name: name, parents: [pid] }, blob, { supportsAllDrives: true, fields: 'id,name,size,modifiedTime' });
    }
    out[f.rel] = { id: r.id, parentId: pid, folder: [root.path, dir].filter(Boolean).join('/'), name: name, size: Number(r.size || 0), modified: r.modifiedTime || '', existed: !!ex };
  }
  return { files: out };
}
/** append song rows (details already read in the browser) */
function addSongs_(songs) {
  const sh = sheet_();
  const n = Math.max(0, sh.getLastRow() - 1);
  const ids = {}; if (n) sh.getRange(2, 1, n, 1).getValues().forEach((r) => (ids[r[0]] = 1));
  const add = [];
  for (const o of songs) {
    if (!o.id || ids[o.id]) continue;
    ids[o.id] = 1;
    const r = new Array(HEAD.length).fill('');
    for (const h of HEAD) if (o[h] !== undefined && o[h] !== null) r[C[h]] = o[h];
    r[C.status] = 'ok';
    add.push(r);
  }
  if (add.length) { sh.getRange(n + 2, 1, add.length, HEAD.length).setValues(add); bumpStamp_(); }
  return { added: add.length, skipped: songs.length - add.length };
}


/* ===== wallpaper pictures shared by every device: <first music folder>/Wallpapers (v2.2) ===== */
function wpList_() {
  const root = musicFolders_()[0];
  const q = "'" + root.id + "' in parents and name = 'Wallpapers' and mimeType = '" + FOLDER_MIME + "' and trashed = false";
  const f = (Drive.Files.list({ q: q, fields: 'files(id)', pageSize: 2, supportsAllDrives: true, includeItemsFromAllDrives: true }).files || [])[0];
  if (!f) return { items: [] };
  const items = []; let token = null;
  do {
    const res = Drive.Files.list({ q: "'" + f.id + "' in parents and trashed = false and mimeType contains 'image/'", fields: 'nextPageToken, files(id,name,size,modifiedTime)', pageSize: 1000, pageToken: token, supportsAllDrives: true, includeItemsFromAllDrives: true });
    (res.files || []).forEach((x) => items.push({ id: x.id, name: x.name, size: Number(x.size || 0), modified: x.modifiedTime }));
    token = res.nextPageToken;
  } while (token);
  return { items: items };
}
function wpDelete_(id) {
  if (!id) throw new Error('ไม่มีรหัสไฟล์');
  const meta = Drive.Files.get(id, { fields: 'parents', supportsAllDrives: true });
  const parent = meta.parents && meta.parents[0] ? Drive.Files.get(meta.parents[0], { fields: 'name', supportsAllDrives: true }) : null;
  if (!parent || parent.name !== 'Wallpapers') throw new Error('ลบได้เฉพาะรูปในโฟลเดอร์ Wallpapers');
  Drive.Files.update({ trashed: true }, id, null, { supportsAllDrives: true });
  return { ok: true };
}


/* ---------------- music library (Hi-Fi player): YouTube clips saved by link + listening stats / favourites ----------------
 * Only titles and links are kept (nothing is downloaded); details are refreshed within 30 days (YouTube API policy). */
const MY_SHEET = 'MusicYouTube', MY_HEAD = ['v', 'title', 'artist', 'album', 'channel', 'dur', 'thumb', 'added', 'pos', 'published', 'updated'];
const MS_SHEET = 'MusicStats', MS_HEAD = ['key', 'title', 'artist', 'plays', 'last', 'fav', 'favAt'];
function musicSheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.getRange('A:A').setNumberFormat('@'); sh.setFrozenRows(1); }
  return sh;
}
const YT_JUNK_ = /[\[(【「『（][^\])】」』）]*(official|mv|m\/v|audio|lyric|visuali[sz]er|music\s*video|เนื้อเพลง|คอร์ด|ฟังเพลง|full|hd|4k|live|เวอร์ชัน|version|teaser|โปรโมท)[^\])】」』）]*[\])】」』）]/gi;
function musicSplit_(title, channel) {
  let s = String(title || '').replace(YT_JUNK_, ' ').replace(/\s*[|｜].*$/, '').replace(/\s+(official\s*(music\s*)?(video|audio|mv)|mv|m\/v|lyrics?\s*video)\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
  const ch = String(channel || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*(official|vevo|channel)\s*$/i, '').trim();
  const m = s.match(/^(.+?)\s+[-–—]\s+(.+)$/) || s.match(/^(.+?)\s*[-–—:]\s*(.+)$/);
  if (m) {
    const a = m[1].replace(/^["“'‘]|["”'’]$/g, '').trim(), b = m[2].replace(/^["“'‘]|["”'’]$/g, '').trim();
    const n = function (x) { return String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }, cn = n(ch);
    const isCh = function (x) { const k = n(x); return !!(cn && k && (cn.indexOf(k) >= 0 || k.indexOf(cn) >= 0)); };
    if (isCh(b) && !isCh(a)) return { artist: b, title: a };
    if (isCh(a)) return { artist: a, title: b };
    if (/[\u0E00-\u0E7F]/.test(a)) return { artist: b, title: a }; // Thai clips are usually "song - artist"
    return { artist: a, title: b };
  }
  return { artist: ch, title: s || String(title || '') };
}
function musicParse_(u) {
  u = String(u || '').trim();
  const list = (u.match(/[?&]list=([\w-]+)/) || [])[1];
  const v = (u.match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1] || (/^[\w-]{11}$/.test(u) ? u : '');
  return { v: v, list: list && !/^RD|^UL|^LL$|^WL$/.test(list) ? list : '' };
}
function musicAdd_(urls, album) {
  const sh = musicSheet_(MY_SHEET, MY_HEAD), rows = readAll_(sh, MY_HEAD.length).filter(function (r) { return r[0]; });
  const have = {}; rows.forEach(function (r) { have[r[0]] = 1; });
  const want = []; let dup = 0, skipped = 0; const albums = {}, pos = {};
  const hasApi = typeof YouTube !== 'undefined';
  for (const u of [].concat(urls).slice(0, 50)) {
    const p = musicParse_(u);
    if (p.list) {
      if (!hasApi) throw new Error('การเพิ่มทั้งเพลย์ลิสต์ต้องเปิดบริการ YouTube Data API v3 ใน Apps Script (Services → + → YouTube Data API v3) แล้ว Deploy เวอร์ชันใหม่');
      let name = album;
      if (!name) { try { const pl = YouTube.Playlists.list('snippet', { id: p.list }); ytQuota_(1); name = pl.items && pl.items[0] ? unesc_(pl.items[0].snippet.title) : ''; } catch (e) { } }
      let token = '', n = 0;
      do {
        const r = YouTube.PlaylistItems.list('contentDetails', { playlistId: p.list, maxResults: 50, pageToken: token || undefined }); ytQuota_(1);
        (r.items || []).forEach(function (x) { const v = x.contentDetails && x.contentDetails.videoId; if (!v) return; n++; if (have[v]) { dup++; return; } if (want.indexOf(v) < 0) { want.push(v); albums[v] = name || 'YouTube'; pos[v] = n; } });
        token = r.nextPageToken || '';
      } while (token && n < 500);
    } else if (p.v) { if (have[p.v]) dup++; else if (want.indexOf(p.v) < 0) { want.push(p.v); albums[p.v] = album || ''; } }
    else skipped++;
  }
  const add = [], now = new Date().toISOString();
  if (hasApi) {
    for (let k = 0; k < want.length; k += 50) {
      const vids = ytVideos_(want.slice(k, k + 50)); const got = {};
      vids.forEach(function (x) {
        got[x.id] = 1;
        const m = String(x.contentDetails && x.contentDetails.duration || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
        const dur = m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
        const t = unesc_(x.snippet.title), ch = unesc_(x.snippet.channelTitle), sp = musicSplit_(t, ch);
        const th = x.snippet.thumbnails || {}; const thumb = (th.medium || th.high || th.default || {}).url || '';
        add.push([x.id, sp.title, sp.artist, albums[x.id] || 'YouTube', ch, dur, thumb, now, pos[x.id] || 0, x.snippet.publishedAt || '', now]);
      });
      skipped += want.slice(k, k + 50).filter(function (v) { return !got[v]; }).length;
    }
  } else {
    for (const v of want) {
      try { const it = ytInfo_(v).item, sp = musicSplit_(it.title, it.channel); add.push([v, sp.title, sp.artist, albums[v] || 'YouTube', it.channel, it.dur || 0, it.thumb, now, 0, it.published || '', now]); }
      catch (e) { skipped++; }
    }
  }
  if (add.length) sh.getRange(rows.length + 2, 1, add.length, MY_HEAD.length).setValues(add);
  return { ok: true, added: add.length, dup: dup, skipped: skipped };
}
function musicRemove_(vs) {
  const sh = musicSheet_(MY_SHEET, MY_HEAD), rows = readAll_(sh, MY_HEAD.length).filter(function (r) { return r[0]; });
  const keep = rows.filter(function (r) { return vs.indexOf(String(r[0])) < 0; });
  if (keep.length) sh.getRange(2, 1, keep.length, MY_HEAD.length).setValues(keep);
  if (rows.length > keep.length) sh.getRange(2 + keep.length, 1, rows.length - keep.length, MY_HEAD.length).clearContent();
  return { ok: true, removed: rows.length - keep.length };
}
/** merge this device's new plays and favourite changes, return everything */
function musicSync_(items) {
  const sh = musicSheet_(MS_SHEET, MS_HEAD), rows = readAll_(sh, MS_HEAD.length).filter(function (r) { return r[0]; });
  const at = {}; rows.forEach(function (r, i) { at[r[0]] = i; });
  let changed = false;
  for (const it of [].concat(items).slice(0, 2000)) {
    const k = String(it.k || ''); if (!/^[dy]:/.test(k)) continue;
    let i = at[k];
    if (i === undefined) { i = rows.length; at[k] = i; rows.push([k, '', '', 0, 0, 0, 0]); }
    const r = rows[i];
    r[1] = String(it.t || r[1] || '').slice(0, 200); r[2] = String(it.a || r[2] || '').slice(0, 200);
    r[3] = (Number(r[3]) || 0) + Math.max(0, Math.min(1000, Number(it.dp) || 0));
    r[4] = Math.max(Number(r[4]) || 0, Number(it.l) || 0);
    if ((Number(it.fu) || 0) > (Number(r[6]) || 0)) { r[5] = it.f ? 1 : 0; r[6] = Number(it.fu); }
    changed = true;
  }
  if (changed && rows.length) sh.getRange(2, 1, rows.length, MS_HEAD.length).setValues(rows);
  const yt = readAll_(musicSheet_(MY_SHEET, MY_HEAD), MY_HEAD.length).filter(function (r) { return r[0]; })
    .map(function (r) { return [String(r[0]), String(r[1]), String(r[2]), String(r[3]), String(r[4]), Number(r[5]) || 0, String(r[6]), r[7] instanceof Date ? r[7].toISOString() : String(r[7]), Number(r[8]) || 0, r[9] instanceof Date ? r[9].toISOString() : String(r[9])]; });
  return { stats: rows.map(function (r) { return [String(r[0]), String(r[1]), String(r[2]), Number(r[3]) || 0, Number(r[4]) || 0, Number(r[5]) || 0, Number(r[6]) || 0]; }), yt: yt };
}
/** nightly: refresh saved clips older than 25 days, drop ones that were removed or can no longer be embedded */
function musicRefresh_() {
  if (typeof YouTube === 'undefined') return;
  const sh = musicSheet_(MY_SHEET, MY_HEAD); let rows = readAll_(sh, MY_HEAD.length).filter(function (r) { return r[0]; });
  const old = []; rows.forEach(function (r, i) { if (!r[10] || Date.now() - Date.parse(r[10]) > 25 * 86400000) old.push(i); });
  if (!old.length) return;
  const gone = {}; const now = new Date().toISOString();
  for (let k = 0; k < old.length; k += 50) {
    const part = old.slice(k, k + 50), by = {};
    ytVideos_(part.map(function (i) { return rows[i][0]; })).forEach(function (x) { by[x.id] = x; });
    part.forEach(function (i) { const x = by[rows[i][0]]; if (!x) { gone[i] = 1; return; } const th = x.snippet.thumbnails || {}; rows[i][4] = unesc_(x.snippet.channelTitle); rows[i][6] = (th.medium || th.high || th.default || {}).url || rows[i][6]; rows[i][10] = now; });
  }
  const n0 = rows.length; rows = rows.filter(function (r, i) { return !gone[i]; });
  if (rows.length) sh.getRange(2, 1, rows.length, MY_HEAD.length).setValues(rows);
  if (n0 > rows.length) sh.getRange(2 + rows.length, 1, n0 - rows.length, MY_HEAD.length).clearContent();
}


/* ---------------- tidy the MP3 folder: rename album folders and song files (proposed and reviewed in the web app) ---------------- */
function musicRename_(items) {
  const roots = musicFolders_().map(function (r) { return r.id; }), inside = {};
  roots.forEach(function (r) { inside[r] = true; });
  /** only folders/files inside the music folder may be renamed */
  const isInside = function (id) {
    let cur = id; const chain = [];
    for (let i = 0; i < 10; i++) {
      const p = ((Drive.Files.get(cur, { fields: 'parents', supportsAllDrives: true }).parents) || [])[0];
      if (!p) return false;
      if (inside[p] === true) { chain.forEach(function (c) { inside[c] = true; }); return true; }
      if (inside[p] === false) return false;
      chain.push(p); cur = p;
    }
    return false;
  };
  const clean = function (n) { return String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 200); };
  const done = [];
  let skipped = 0;
  for (const it of [].concat(items).slice(0, 60)) {
    const name = clean(it.name), id = String(it.id || '');
    if (!name || !id || !isInside(id)) { skipped++; continue; }
    try { Drive.Files.update({ name: name }, id, null, { supportsAllDrives: true }); done.push({ id: id, name: name, folder: !!it.folder }); }
    catch (e) { skipped++; }
  }
  // keep the song list in step (a rename does not change a folder's file count / size, so the next scan skips it)
  if (done.length) {
    const sh = sheet_(), fsh = folderSheet_();
    const n = Math.max(0, sh.getLastRow() - 1), rows = n ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
    const folders = readAll_(fsh, F_HEAD.length);
    let rowsChanged = false, foldersChanged = false;
    for (const d of done) {
      if (d.folder) {
        const f = folders.find(function (x) { return x[0] === d.id; }); if (!f) continue;
        const oldPath = String(f[2]), newPath = oldPath.replace(/[^/]*$/, d.name);
        folders.forEach(function (x) { const p = String(x[2]); if (p === oldPath || p.indexOf(oldPath + '/') === 0) { x[2] = newPath + p.slice(oldPath.length); foldersChanged = true; } });
        rows.forEach(function (r) { const p = String(r[C.folder]); if (p === oldPath || p.indexOf(oldPath + '/') === 0) { r[C.folder] = newPath + p.slice(oldPath.length); rowsChanged = true; } });
      } else {
        const r = rows.find(function (x) { return x[C.id] === d.id; }); if (!r) continue;
        const parts = splitName_(d.name), m = parts[0].match(/^(.*?)\s+-\s+(.*)$/);
        r[C.file] = d.name; r[C.artist] = m ? m[1].trim() : ''; r[C.title] = m ? m[2].trim() : parts[0];
        rowsChanged = true;
      }
    }
    if (rowsChanged && rows.length) sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
    if (foldersChanged && folders.length) fsh.getRange(2, 1, folders.length, F_HEAD.length).setValues(folders);
    if (rowsChanged) bumpStamp_();
  }
  return { ok: true, renamed: done.length, skipped: skipped };
}
/** find the YouTube clip a folder was cut from and read its chapter list ("00:00 Song - Artist") */
function musicChapters_(q) {
  if (typeof YouTube === 'undefined') throw new Error('ต้องเปิดบริการ YouTube Data API v3 ใน Apps Script ก่อน');
  q = String(q || '').trim().slice(0, 150); if (!q) return { chapters: [] };
  const s = YouTube.Search.list('snippet', { q: q, type: 'video', maxResults: 3 }); ytQuota_(100);
  const ids = (s.items || []).map(function (x) { return x.id && x.id.videoId; }).filter(String);
  if (!ids.length) return { chapters: [] };
  const vids = YouTube.Videos.list('snippet', { id: ids.join(',') }); ytQuota_(1);
  for (const v of vids.items || []) {
    const ch = musicParseChapters_(v.snippet.description || '');
    if (ch.length >= 3) return { v: v.id, title: unesc_(v.snippet.title), chapters: ch };
  }
  return { chapters: [] };
}
function musicParseChapters_(desc) {
  const out = [];
  String(desc).split(/\r?\n/).forEach(function (line) {
    const l = line.trim();
    let m = l.match(/^(?:\d{1,3}[.)]\s*)?[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?\s*[-–—:|.)]?\s*(.+)$/);
    if (!m) { m = l.match(/^(?:\d{1,3}[.)]\s*)?(.+?)\s*[-–—|]?\s*[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?$/); if (m) m = [m[0], m[2], m[1]]; }
    if (m && m[2] && !/^(intro|outro)$/i.test(m[2].trim())) out.push(m[2].replace(/^[\s\-–—|:.]+/, '').trim());
  });
  return out;
}


/* ---------------- can this script write into the music folder? (checked before adding new songs) ---------------- */
function canWrite_() {
  const root = musicFolders_()[0];
  try {
    const f = Drive.Files.create({ name: '_ทดสอบสิทธิ์เขียน.txt', parents: [root.id] }, Utilities.newBlob('ok', 'text/plain', 'x.txt'), { supportsAllDrives: true, fields: 'id' });
    try { Drive.Files.remove(f.id, { supportsAllDrives: true }); } catch (e) { try { Drive.Files.update({ trashed: true }, f.id, null, { supportsAllDrives: true }); } catch (e2) { } }
    return { ok: true, folder: root.name };
  } catch (e) { return { ok: false, folder: root.name, error: String(e && e.message || e) }; }
}
/** เลือกฟังก์ชันนี้แล้วกด Run 1 ครั้ง: Google จะขอสิทธิ์เขียนไฟล์ใน Drive (กดอนุญาต) แล้วทดสอบเขียนไฟล์ในโฟลเดอร์เพลง */
function testWrite() {
  // Google's consent screen lets each permission be unticked: ask again for the Drive one if it was left out
  if (typeof ScriptApp.requireScopes === 'function') ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, ['https://www.googleapis.com/auth/drive']);
  const r = canWrite_();
  Logger.log(r.ok ? 'เขียนไฟล์ในโฟลเดอร์ "' + r.folder + '" ได้แล้ว ✔ ต่อไป: Deploy → Manage deployments → แก้ไข → New version → Deploy' : 'ยังเขียนไม่ได้: ' + r.error + ' — เปิด https://myaccount.google.com/connections → เลือกโปรเจกต์นี้ → ลบการเชื่อมต่อ แล้วกด Run testWrite ใหม่ และติ๊ก "เลือกทั้งหมด" ในหน้าขอสิทธิ์');
  return r;
}
