/**
 * คาราโอเกะ – ส่วนหลังบ้านบน Google (Apps Script ผูกกับชีต "Karaoke Songs")
 * หน้าที่: สแกนโฟลเดอร์เพลงใน Google Drive → เขียนรายชื่อเพลงลงชีต → ส่งรายชื่อและสิทธิ์อ่านไฟล์ให้เว็บแอป
 *
 * ตั้งค่า 2 บรรทัดนี้ก่อนใช้งาน
 */
const PIN = '1234';            // รหัสผ่านที่ต้องใส่ในเว็บแอป (เปลี่ยนเป็นของคุณเอง)
const MUSIC_FOLDER = 'Karaoke'; // ชื่อโฟลเดอร์เพลงใน My Drive หรือวาง ID ของโฟลเดอร์

/* ============================================================ */
const VERSION = '1.1';
const SHEET_NAME = 'Songs';
const HEAD = ['id', 'file', 'folder', 'ext', 'kind', 'size', 'modified', 'code', 'title', 'artist', 'key', 'lyrId', 'curId', 'lrcId', 'status'];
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
    else if (a === 'list') out = listSongs_(p.since);
    else if (a === 'scan') out = scanStep_(20 * 1000, p.restart === '1');
    else if (a === 'playlists') out = getPlaylists_();
    else throw new Error('ไม่รู้จักคำสั่ง ' + a);
  } catch (err) {
    out = { error: String(err && err.message || err) };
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
    if (!lock.tryLock(15000)) throw new Error('ระบบไม่ว่าง ลองใหม่อีกครั้ง');
    try {
      if (b.a === 'plSet') out = setPlaylist_(String(b.name || '').trim(), b.items || [], String(b.by || ''));
      else if (b.a === 'plDelete') out = deletePlaylist_(String(b.name || ''));
      else if (b.a === 'plRename') out = renamePlaylist_(String(b.from || ''), String(b.to || '').trim());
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
    if (!r[C.id] || st === 'unsupported' || st === 'aux') continue;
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
  const id = musicFolderId_();
  const msg = 'พบโฟลเดอร์เพลงแล้ว (ID ' + id + ')\nขั้นต่อไป: Deploy เป็น Web app แล้วนำ URL ไปใส่ในเว็บแอป';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { }
}

/** สแกนจนจบ (ถ้าใช้เวลานานจะตั้งเวลาให้ทำต่อเองทุก 1 นาที) */
function scanAll() {
  clearContinue_();
  let r = scanStep_(4.5 * 60 * 1000, true);
  if (!r.done) {
    ScriptApp.newTrigger('scanContinue').timeBased().after(60 * 1000).create();
  }
  Logger.log(JSON.stringify(r));
  try { SpreadsheetApp.getActiveSpreadsheet().toast(r.done ? 'สแกนเสร็จ: ' + r.total + ' ไฟล์' : 'กำลังสแกนต่อเบื้องหลัง… เหลือ ' + r.pending, 'คาราโอเกะ', 8); } catch (e) { }
}
function scanContinue() {
  clearContinue_();
  const r = scanStep_(4.5 * 60 * 1000, false);
  if (!r.done) ScriptApp.newTrigger('scanContinue').timeBased().after(60 * 1000).create();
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
  }
  return sh;
}

/* ---------------- Drive helpers (Drive API via UrlFetch, read-only) ---------------- */
function auth_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }

function musicFolderId_() {
  const props = PropertiesService.getScriptProperties();
  const cached = props.getProperty('folderId:' + MUSIC_FOLDER);
  if (cached) return cached;
  let id = null;
  if (/^[\w-]{25,}$/.test(MUSIC_FOLDER)) id = MUSIC_FOLDER;
  else {
    const q = "name = '" + MUSIC_FOLDER.replace(/'/g, "\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
    const res = driveJson_(DRIVE + '?q=' + encodeURIComponent(q) + '&fields=files(id,name,parents)&pageSize=20');
    const files = res.files || [];
    if (!files.length) throw new Error('ไม่พบโฟลเดอร์ "' + MUSIC_FOLDER + '" ใน Google Drive');
    id = files[0].id;
  }
  props.setProperty('folderId:' + MUSIC_FOLDER, id);
  return id;
}

function driveJson_(url) {
  const r = UrlFetchApp.fetch(url, { headers: auth_(), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('Drive ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

/** list every file under the music folder (follows folder shortcuts) */
function listTree_(rootId) {
  const folders = { [rootId]: { name: '', parent: null, path: '' } };
  const files = [];
  const queue = [rootId];
  const seen = {};
  while (queue.length) {
    const fid = queue.shift();
    if (seen[fid]) continue; seen[fid] = true;
    let token = '';
    do {
      const q = "'" + fid + "' in parents and trashed = false";
      const url = DRIVE + '?q=' + encodeURIComponent(q) + '&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true' +
        '&fields=' + encodeURIComponent('nextPageToken,files(id,name,mimeType,size,modifiedTime,shortcutDetails)') + (token ? '&pageToken=' + token : '');
      const res = driveJson_(url);
      for (const f of res.files || []) {
        let id = f.id, mime = f.mimeType;
        if (mime === 'application/vnd.google-apps.shortcut' && f.shortcutDetails) { id = f.shortcutDetails.targetId; mime = f.shortcutDetails.targetMimeType; }
        if (mime === 'application/vnd.google-apps.folder') {
          folders[id] = { name: f.name, parent: fid, path: (folders[fid].path ? folders[fid].path + '/' : '') + f.name };
          queue.push(id);
        } else if (mime.indexOf('application/vnd.google-apps') !== 0) {
          files.push({ id, name: f.name, parent: fid, size: Number(f.size || 0), modified: f.modifiedTime || '' });
        }
      }
      token = res.nextPageToken || '';
    } while (token);
  }
  return { folders, files };
}

/* ---------------- scanning ---------------- */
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

/**
 * One scan step. Phase 1 (restart or first run): list Drive tree and reconcile with the sheet.
 * Phase 2: read metadata of pending files (EMK info, NCN .lyr header, KAR @T) until time runs out.
 */
function scanStep_(budgetMs, restart) {
  const t0 = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { busy: true, done: false };
  try {
    const props = PropertiesService.getScriptProperties();
    const sh = sheet_();
    const n = sh.getLastRow() - 1;
    let rows = n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
    let listed = false;
    if (restart || props.getProperty('scanPhase') !== 'meta') {
      rows = reconcile_(rows);
      props.setProperty('scanPhase', 'meta');
      listed = true;
    }
    // phase 2
    const pend = [];
    rows.forEach((r, i) => { if (r[C.status] === 'pending') pend.push(i); });
    let done = 0;
    const BATCH = 25;
    for (let k = 0; k < pend.length && Date.now() - t0 < budgetMs; k += BATCH) {
      const idx = pend.slice(k, k + BATCH);
      readMetaBatch_(idx.map((i) => rows[i]));
      done += idx.length;
    }
    writeRows_(sh, rows);
    const left = pend.length - done;
    if (left === 0) props.setProperty('scanPhase', 'done');
    if (listed || done) bumpStamp_();
    const songs = rows.filter((r) => r[C.status] !== 'aux' && r[C.status] !== 'unsupported' && r[C.kind] !== 'sf').length;
    return { done: left === 0, pending: left, processed: done, total: songs, listed };
  } finally {
    lock.releaseLock();
  }
}

function writeRows_(sh, rows) {
  const old = sh.getLastRow() - 1;
  if (rows.length) sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
  if (old > rows.length) sh.getRange(2 + rows.length, 1, old - rows.length, HEAD.length).clearContent();
}

function reconcile_(rows) {
  const tree = listTree_(musicFolderId_());
  const byId = {};
  rows.forEach((r) => { if (r[C.id]) byId[r[C.id]] = r; });
  // index aux files (.lyr .cur .lrc) by folder|basename and folder children by name
  const aux = {}, childByName = {};
  for (const fid in tree.folders) {
    const f = tree.folders[fid];
    if (f.parent) childByName[f.parent + '|' + f.name.toLowerCase()] = fid;
  }
  for (const f of tree.files) {
    const [base, ext] = splitName_(f.name);
    if (ext === 'lyr' || ext === 'cur' || ext === 'lrc') aux[f.parent + '|' + base.toLowerCase() + '.' + ext] = f.id;
  }
  const findAux = (parent, base, ext, sub) => {
    const b = base.toLowerCase() + '.' + ext;
    if (aux[parent + '|' + b]) return aux[parent + '|' + b];
    const gp = tree.folders[parent] && tree.folders[parent].parent;
    if (gp && sub) {
      const sf = childByName[gp + '|' + sub];
      if (sf && aux[sf + '|' + b]) return aux[sf + '|' + b];
    }
    return '';
  };
  const out = [];
  for (const f of tree.files) {
    const [base, ext] = splitName_(f.name);
    const kind = kindOf_(ext);
    if (!kind || kind === 'aux') continue;
    const folderPath = tree.folders[f.parent] ? tree.folders[f.parent].path : '';
    let lyr = '', cur = '', lrc = '';
    if (kind === 'midi' && ext !== 'emk') { lyr = findAux(f.parent, base, 'lyr', 'lyrics'); cur = findAux(f.parent, base, 'cur', 'cursor'); }
    if (kind !== 'midi') lrc = findAux(f.parent, base, 'lrc', '');
    const prev = byId[f.id];
    if (prev && String(prev[C.modified]) === f.modified && prev[C.status] !== 'pending') {
      prev[C.file] = f.name; prev[C.folder] = folderPath; prev[C.size] = f.size;
      prev[C.lyrId] = lyr; prev[C.curId] = cur; prev[C.lrcId] = lrc;
      out.push(prev);
      continue;
    }
    const r = new Array(HEAD.length).fill('');
    r[C.id] = f.id; r[C.file] = f.name; r[C.folder] = folderPath; r[C.ext] = ext; r[C.kind] = kind;
    r[C.size] = f.size; r[C.modified] = f.modified; r[C.lyrId] = lyr; r[C.curId] = cur; r[C.lrcId] = lrc;
    r[C.code] = kind === 'midi' ? base : '';
    r[C.title] = base;
    if (kind === 'sf') {
      r[C.title] = base; r[C.status] = 'ok';
    } else if (kind !== 'midi') {
      const m = base.match(/^(.*?)\s+-\s+(.*)$/);
      if (m) { r[C.artist] = m[1].trim(); r[C.title] = m[2].trim(); }
      r[C.status] = 'ok';
    } else {
      r[C.status] = 'pending';
    }
    out.push(r);
  }
  // sort: code then title
  out.sort((a, b) => String(a[C.kind]).localeCompare(String(b[C.kind])) || String(a[C.code]).localeCompare(String(b[C.code])) || String(a[C.title]).localeCompare(String(b[C.title]), 'th'));
  return out;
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
