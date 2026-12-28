import { DrumKit, PADS, KEYMAP } from './drums.js';
import { buildKit } from './drumkit.js';
import { HiFi } from './hifi.js';
import { Organizer } from './organizer.js';
import { HiFiDSP } from './hifidsp.js';
import { Sampler, DjBus, VoiceFx, VOICE_FX, FX_PADS, CUSTOM_SLOTS } from './sampler.js';
const kit = new DrumKit();
let hifi = null, hifiDsp = null, hifiActive = false;
let wpSyncing = false, wpSyncAt = 0;
let myImgs = [];
const thumbUrls = new Map();
const sampler = new Sampler();
let djBus = null;
import { readPicked, buildSongs, checkDuplicates, uploadSongs, WRITE_STEPS, STATUS } from './addsongs.js';
import { pickAndIndex, importFromPc } from './localimport.js';
import { detectChords, chordName, namesFor, parseChord, chordsToText, chordsFromText, bestCapo, shown } from './chords.js';
import { hydrateIcons, icon } from './icons.js';
import { WALLPAPERS, drawWallpaper, IMAGE_FX, setImageFx } from './wallpapers.js';
import { listImages, addImage, removeImage, resizeToJpeg, niceName, setDriveId } from './wpimages.js';
import { getPlayer, parseYouTube, isYouTubeLink, ytSong, ytThumb, fmtViews, fmtAgo, fmtDur, YT_ERRORS } from './youtube.js';
import { TUNINGS, detectPitch, nearestString, noteName, midiToHz, hzToMidi } from './tuner.js';
import { Engine, EQ_FREQS } from './engine.js';
import { Stage, W, H } from './stage.js';
import { Backend, LS, clearSongCache, storageInfo, getLibCache, setLibCache, libKey } from './drive.js';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { loadMidiSong, parseLrc } from './formats.js';
import { Room } from './room.js';

const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbw-jtYLPiLm7IkV1sxe_-nnYck-DBZ9Omb_pKQP_WibhWhbNMopftfRVl2RfHB6J8l59Q/exec';

const APP_VERSION = '4.4.1';
const $ = (id) => document.getElementById(id);
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtMB = (b) => (b / 1048576).toFixed(b > 1e8 ? 0 : 1) + ' MB';
const KIND_LABEL = { midi: 'MIDI', audio: 'MP3', video: 'วิดีโอ', yt: 'YouTube' };
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime' };
const WEB_UNPLAYABLE = ['avi', 'mpg', 'mpeg', 'dat', 'vob', 'wmv', 'flv', 'wma', '3gp', 'ts'];
const coarse = matchMedia('(pointer: coarse)').matches;
/** smooth mode (โหมดลื่น): bigger audio buffers and fewer screen frames so playback never stutters; on by default on phones/tablets */
const smoothPref = (() => { try { return JSON.parse(localStorage.getItem('k.smooth')) || 'auto'; } catch { return 'auto'; } })();
const smoothOn = smoothPref === 'on' || (smoothPref === 'auto' && coarse);

const settings = {
  theme: LS.get('theme', 'blue'), autoNext: LS.get('autoNext', true), melodyOn: LS.get('melodyOn', true), melodyVol: 0.6,
  musicVol: LS.get('musicVol', 0.85), micVol: LS.get('micVol', 0.8), echo: LS.get('echo', 0.3), monitorMic: LS.get('monitorMic', false),
  micDevice: LS.get('micDevice', ''),
  guitarOn: LS.get('guitarOn', false), guitarCapo: LS.get('guitarCapo', 'auto'), guitarSimple: LS.get('guitarSimple', false), guitarDiagram: LS.get('guitarDiagram', true),
  tuning: LS.get('tuning', 'std'), a4: LS.get('a4', 440), drumVol: LS.get('drumVol', 0.9), hifiKaraoke: LS.get('hifiKaraoke', false), djVol: LS.get('djVol', 0.8), djToMaster: LS.get('djToMaster', false), djLatch: LS.get('djLatch', false), drumView: LS.get('drumView', 'kit'), drumToMaster: LS.get('drumToMaster', false), groupDup: LS.get('groupDup', true), preload: LS.get('preload', true), ytInAll: LS.get('ytInAll', true), wallpaper: LS.get('wallpaper', 'nebula'), wpShuffle: LS.get('wpShuffle', false), wpPool: LS.get('wpPool', 'all'), imgFx: LS.get('imgFx', 'auto'), wpDrive: LS.get('wpDrive', true), showTitle: LS.get('showTitle', true),
};
const save = (k, v) => { settings[k] = v; LS.set(k, v); };

let be = null, engine, stage;
let library = [], view = [], filter = 'all', sel = 0;
let queue = LS.get('queue', []), qSel = -1, current = null, loadingMsg = null, tv = null;
let favs = new Set(LS.get('favorites', [])), history = LS.get('history', []);
let engineReadyResolve; const engineReady = new Promise((r) => (engineReadyResolve = r));
let ROW = 40;

function toast(msg, opts = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (opts.err ? ' err' : '');
  el.textContent = msg;
  if (opts.action) { const a = document.createElement('a'); a.textContent = opts.action[0]; a.onclick = opts.action[1]; el.append(a); }
  $('toasts').append(el);
  setTimeout(() => el.remove(), opts.ms || 3500);
}

/* ---------------- connection ---------------- */
function showConnect(err) {
  $('cUrl').value = LS.get('url', '') || DEFAULT_URL; $('cPin').value = LS.get('pin', '');
  $('cErr').textContent = err || '';
  $('connect').hidden = false;
}
async function connect(url, pin) {
  const b = new Backend(url, pin);
  const ping = await b.call('ping');
  LS.set('url', url); LS.set('pin', pin);
  be = b;
  $('connInfo').textContent = `เชื่อมต่อกับ "${ping.name}" แล้ว`;
  return ping;
}
/* ---------------- several libraries (Google accounts) ---------------- */
let extraLibs = LS.get('libs', []), extraBe = [], libFilter = LS.get('libFilter', 'all');
function buildExtraBe() { extraBe = extraLibs.filter((l) => l.on !== false).map((l) => new Backend(l.url, l.pin, { name: l.name, extra: true })); }
buildExtraBe();
function beOf(s) {
  if (!s || !s.src) { if (!be) throw new Error('ยังไม่ได้เชื่อมต่อคลังเพลง'); return be; }
  const b = extraBe.find((x) => x.key === s.src);
  if (!b) throw new Error(`เครื่องนี้ยังไม่ได้เพิ่มคลังเพลง "${s.srcName || s.src}" (เพิ่มได้ที่ ⚙ ตั้งค่า → คลังเพลงเพิ่มเติม)`);
  return b;
}
const allBe = () => (be ? [be] : []).concat(extraBe);
function renderLibSel() {
  const sel = $('libSel');
  if (!extraBe.length) { sel.hidden = true; if (libFilter !== 'all') { libFilter = 'all'; } return; }
  sel.hidden = false;
  sel.innerHTML = '<option value="all">ทุกคลัง</option><option value="">คลังหลัก</option>' + extraBe.map((b) => `<option value="${b.key}">${esc(b.name)}</option>`).join('');
  if (![...sel.options].some((o) => o.value === libFilter)) libFilter = 'all';
  sel.value = libFilter;
}
function renderLibs() {
  const box = $('libList'); box.innerHTML = '';
  extraLibs.forEach((l, i) => {
    const row = document.createElement('div'); row.className = 'lib-row';
    const n = library.filter((s) => s.src === libKey(l.url)).length;
    row.innerHTML = `<label><input type="checkbox" ${l.on !== false ? 'checked' : ''}> <b></b></label><small></small><button class="danger" title="ลบคลังนี้ออกจากเครื่องนี้">ลบ</button>`;
    row.querySelector('b').textContent = l.name; row.querySelector('small').textContent = l.on !== false ? `${n.toLocaleString()} เพลง` : 'ปิดอยู่';
    row.querySelector('input').onchange = (e) => { l.on = e.target.checked; saveLibs(); };
    row.querySelector('button').onclick = async () => { if (await ask('ลบคลังเพลง?', `ลบ "${l.name}" ออกจากเครื่องนี้ (ไฟล์ใน Drive ไม่ถูกลบ)`, { ok: 'ลบ', danger: true })) { extraLibs.splice(i, 1); saveLibs(); } };
    box.append(row);
  });
  if (!extraLibs.length) box.innerHTML = '<p class="hint">ยังไม่มี – ใช้เมื่อมีเพลงอยู่ในบัญชี Google อื่น (ติดตั้งชีต + Apps Script ในบัญชีนั้น 1 ชุด)</p>';
}
function saveLibs() { LS.set('libs', extraLibs); buildExtraBe(); renderLibs(); loadLibrary(true).then(renderLibs); }
async function addLib() {
  const name = $('libName').value.trim(), url = $('libUrl').value.trim(), pin = $('libPin').value.trim();
  if (!name || !url || !pin) { toast('กรอกชื่อ URL และ PIN ให้ครบ', { err: true }); return; }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/.test(url) && !LS.get('devAllowAnyUrl', false)) { toast('URL ต้องเป็นของ Apps Script (ลงท้ายด้วย /exec)', { err: true }); return; }
  if ((LS.get('url', '') || DEFAULT_URL) === url || extraLibs.some((l) => l.url === url)) { toast('มีคลังนี้อยู่แล้ว', { err: true }); return; }
  const btn = $('libAdd'); btn.disabled = true;
  try {
    const ping = await new Backend(url, pin).call('ping');
    extraLibs.push({ name, url, pin, on: true }); $('libName').value = $('libUrl').value = $('libPin').value = '';
    toast(`เพิ่มคลัง "${name}" แล้ว (ชีต ${ping.name})`); saveLibs();
  } catch (e) { toast('เชื่อมต่อคลังนี้ไม่ได้: ' + e.message, { err: true, ms: 7000 }); }
  finally { btn.disabled = false; }
}
async function renderYtChannels() {
  if (!be) return;
  let j;
  try { j = await be.call('ytChannels'); }
  catch (e) { $('ytIdxInfo').textContent = /ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 2.0' : e.message; return; }
  $('ytIdxInfo').textContent = `สารบัญมี ${j.total.toLocaleString()} คลิป · จับคู่กับเพลง MIDI แล้ว ${j.matched.toLocaleString()} คลิป · ใช้โควตาวันนี้ ${j.quota} หน่วย (ค้นหา 1 ครั้ง = 100)`;
  const box = $('ytChList'); box.innerHTML = '';
  for (const c of j.channels) {
    const row = document.createElement('div'); row.className = 'lib-row';
    row.innerHTML = '<label><b></b></label><small></small><button class="danger">ลบ</button>';
    row.querySelector('b').textContent = c.title + ' (' + c.handle + ')';
    row.querySelector('small').textContent = `${c.count.toLocaleString()} คลิป` + (c.status !== 'done' ? ' · กำลังดึง…' : '');
    row.querySelector('button').onclick = async () => { if (await ask('ลบช่องนี้ออกจากสารบัญ?', c.title, { ok: 'ลบ', danger: true })) { await be.post('ytChannelRemove', { id: c.id }); renderYtChannels(); loadYtIndex(true); } };
    box.append(row);
  }
}
async function ytIndexRun() {
  const btn = $('ytIdxRun'); btn.disabled = true;
  try {
    for (let k = 0; k < 60; k++) {
      const r = await be.call('ytIndexStep');
      $('ytIdxInfo').textContent = `กำลังอัปเดตสารบัญ… ${r.total != null ? r.total.toLocaleString() + ' คลิป · จับคู่ ' + r.matched.toLocaleString() : ''}`;
      if (r.done) break;
      if (r.busy) await new Promise((res) => setTimeout(res, 3000));
    }
    await loadYtIndex(true); renderYtChannels(); toast('อัปเดตสารบัญ YouTube แล้ว');
  } catch (e) { toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 2.0' : 'อัปเดตสารบัญไม่สำเร็จ: ' + e.message, { err: true, ms: 9000 }); }
  finally { btn.disabled = false; }
}
async function importOldSheet() {
  const src = await ask('นำเข้าจากชีตเดิม', 'วางลิงก์ชีต Karaoke Songs เดิม (หรือเว้นว่าง ถ้าคัดลอกแท็บของชีตเดิมมาไว้ในชีตปัจจุบัน แล้วตั้งชื่อแท็บว่า "นำเข้า") ระบบจะดึงชื่อเพลง ศิลปิน คีย์ ที่เคยอ่านไว้มาใส่ ไม่ต้องอ่านไฟล์ใหม่', { input: '', ok: 'นำเข้า' });
  if (src === null || src === false || src === undefined) return;
  $('settings').hidden = true;
  $('scanStatus').textContent = 'กำลังนำเข้าจากชีตเดิม… (อาจใช้เวลา 1–3 นาทีถ้าเพลงเยอะ)';
  try {
    const r = await be.post('importSheet', { src: String(src).trim() });
    await loadLibrary(true);
    toast(`นำเข้าแล้ว: ใช้ข้อมูลเดิม ${r.matched.toLocaleString()} เพลง · เพิ่มใหม่ ${r.added.toLocaleString()} เพลง (จาก ${r.total.toLocaleString()} แถว) · ยังรออ่านข้อมูล ${r.pending.toLocaleString()}` + (r.added ? ' · กด "อัปเดตรายชื่อเพลง" 1 ครั้งเพื่อตรวจว่าไฟล์ยังอยู่ครบ' : ''), { ms: 14000 });
  } catch (e) {
    toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.7 ก่อน' : 'นำเข้าไม่สำเร็จ: ' + e.message, { err: true, ms: 12000 });
  } finally { $('scanStatus').textContent = ''; }
}

const KIND_ORDER = { midi: 0, audio: 1, video: 2 };
const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });
function sortLibrary(list) {
  return list.sort((a, b) => (KIND_ORDER[a.kind] ?? 3) - (KIND_ORDER[b.kind] ?? 3) || collator.compare(String(a.code || ''), String(b.code || '')) || collator.compare(String(a.title || ''), String(b.title || '')));
}
async function loadLibrary(quiet) {
  if (!quiet) $('scanStatus').textContent = 'กำลังโหลดรายชื่อเพลง…';
  try {
    const lib = await be.library();
    let all = lib.songs;
    for (const b of extraBe) {
      try {
        const x = await b.library();
        for (const sg of x.songs) { sg.src = b.key; sg.srcName = b.name; }
        all = all.concat(x.songs);
        if (x.offline) toast(`คลัง "${b.name}" ออฟไลน์ – ใช้รายชื่อที่เก็บไว้`, { ms: 5000 });
      } catch (e) { toast(`โหลดคลัง "${b.name}" ไม่ได้: ${e.message}`, { err: true, ms: 7000 }); }
    }
    { const seen = new Set(); all = all.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true))); } // the same Drive file listed twice
    { const have = new Set(all.map((x) => x.id)); all = all.concat(liveMp3.filter((x) => !have.has(x.id)).map((x) => ({ ...x }))); } // MP3 folder read straight from Drive
    library = sortLibrary(all.map(indexSong));
    renderLibSel();
    loadFavs(); loadYtIndex();
    if (!quiet) $('scanStatus').innerHTML = '';
    if (lib.offline) { $('scanStatus').innerHTML = '<span class="offline">ออฟไลน์ – ใช้รายชื่อเพลงที่เก็บไว้</span>'; }
    if (!library.length && lib.stamp === '0') rescan(); // first time: scan automatically
    syncMp3();
  } catch (e) {
    $('scanStatus').textContent = '';
    toast('โหลดรายชื่อเพลงไม่ได้: ' + e.message, { err: true, ms: 7000 });
  }
  applyFilter();
}
/* ---------- songs in the Drive "MP3" folder show up without waiting for a full rescan ---------- */
let liveMp3 = LS.get('liveMp3', []);
let organizer = null;
async function syncMp3(force) {
  if (!be || !be.mp3Tree) return 0;
  if (!force && Date.now() - (syncMp3.t || 0) < 5 * 60 * 1000) return 0;
  syncMp3.t = Date.now();
  let tree;
  try { tree = await be.mp3Tree(); } catch (e) { console.warn('MP3 folder', e); return 0; }
  if (!tree) return 0;
  const audioExt = (n) => n.split('.').pop().toLowerCase();
  liveMp3 = tree.map((f) => {
    const base = f.name.replace(/\.[^.]+$/, ''), m = base.match(/^(.*?)\s+-\s+(.*)$/);
    return { id: f.id, ext: audioExt(f.name), kind: 'audio', code: '', title: m ? m[2].trim() : base, artist: m ? m[1].trim() : '', key: '', size: f.size, modified: f.modified, folder: f.folder, live: 1 };
  });
  LS.set('liveMp3', liveMp3);
  const have = new Set(library.map((x) => x.id)), add = liveMp3.filter((x) => !have.has(x.id));
  const gone = new Set(liveMp3.map((x) => x.id));
  const before = library.length;
  library = library.filter((x) => !x.live || gone.has(x.id));
  if (add.length || library.length !== before) {
    library = sortLibrary(library.concat(add.map((x) => indexSong({ ...x }))));
    applyFilter();
    if (hifi) { hifi.ml.scan(); if (hifi.isOpen()) hifi.renderList(); }
  }
  return add.length;
}
async function rescan() {
  if (!be) return;
  $('scanStatus').textContent = 'กำลังสแกน Google Drive…';
  $('btnEmptyScan').disabled = true;
  const n0 = library.length;
  const job = jobStart('อัปเดตรายชื่อเพลง', ['ตรวจโฟลเดอร์ใน Drive', 'อ่านชื่อเพลงใหม่', 'โหลดรายชื่อเพลง']);
  try {
    let r;
    const libs = allBe();
    for (const [li, b] of libs.entries()) {
    const tag = libs.length > 1 ? `[${b.extra ? b.name : 'คลังหลัก'}] ` : '';
    job.step(0);
    r = await b.scan((p) => {
      $('scanStatus').textContent = tag + (p.busy ? 'มีเครื่องอื่นกำลังสแกนอยู่ รอสักครู่…'
        : p.reading ? `กำลังอ่านข้อมูลเพลง… เหลือ ${(p.pending || 0).toLocaleString()} จาก ${(p.total || 0).toLocaleString()} ไฟล์ (เปิดหน้านี้ไว้จนเสร็จ)`
        : `กำลังตรวจโฟลเดอร์… ${(p.visited || 0).toLocaleString()} โฟลเดอร์ · ข้ามที่ไม่เปลี่ยน ${(p.skipped || 0).toLocaleString()} · มีเปลี่ยน ${(p.changed || 0).toLocaleString()}`);
      if (p.busy) job.set({ pct: null, text: tag + 'มีเครื่องอื่นกำลังสแกนอยู่ รอสักครู่…' });
      else if (p.reading) {
        job.step(1);
        const tot = p.total || 0, left = p.pending || 0;
        job.set({ pct: tot ? (tot - left) / tot : null, text: `${tag}อ่านชื่อเพลงแล้ว ${(tot - left).toLocaleString()} จาก ${tot.toLocaleString()} ไฟล์`, sub: 'เปิดหน้านี้ไว้จนเสร็จ' + eta(job, tot ? (tot - left) / tot : 0) });
      } else job.set({ pct: null, text: `${tag}ตรวจแล้ว ${(p.visited || 0).toLocaleString()} โฟลเดอร์`, sub: `ข้ามที่ไม่เปลี่ยน ${(p.skipped || 0).toLocaleString()} · มีเปลี่ยน ${(p.changed || 0).toLocaleString()}` + (libs.length > 1 ? ` · คลัง ${li + 1}/${libs.length}` : '') });
    }, async () => { await loadLibrary(true); }); // new songs show up (by file name) before their details are read
    }
    job.step(2); job.set({ pct: null, text: 'กำลังโหลดรายชื่อเพลงล่าสุด…', sub: '' });
    await loadLibrary(true);
    const diff = library.length - n0;
    job.done(`เสร็จแล้ว · มีเพลง ${library.length.toLocaleString()} เพลง` + (diff > 0 ? ` (เพิ่มขึ้น ${diff.toLocaleString()})` : ''), `ตรวจ ${r.visited.toLocaleString()} โฟลเดอร์ · ข้าม ${r.skipped.toLocaleString()} ที่ไม่เปลี่ยน`);
    return r;
  } catch (e) {
    job.fail('สแกนไม่สำเร็จ', e.message);
  } finally {
    $('scanStatus').textContent = ''; $('btnEmptyScan').disabled = false;
  }
}

async function pcImport() {
  if (!be) return;
  $('settings').hidden = true;
  const btn = $('btnPcImport'); btn.disabled = true;
  const say = (t) => ($('scanStatus').textContent = t);
  try {
    say('เลือกโฟลเดอร์เพลงในเครื่อง…');
    const { index, count } = await pickAndIndex((n) => say(`กำลังรวบรวมไฟล์ในเครื่อง… ${n.toLocaleString()} ไฟล์`));
    if (!count) throw new Error('ไม่พบไฟล์ EMK / MIDI / KAR ในโฟลเดอร์ที่เลือก');
    const t0 = Date.now();
    const r = { total: 0, saved: 0, notfound: 0, size: 0 };
    for (const b of allBe()) {
    const tag = extraBe.length ? `[${b.extra ? b.name : 'คลังหลัก'}] ` : '';
    const one = await importFromPc(b, index, (p) => say(tag + (
      p.phase === 'list' ? `กำลังดึงรายการเพลงที่ยังไม่มีชื่อ… ${p.got.toLocaleString()} / ${p.total.toLocaleString()}`
        : `${p.phase === 'save' ? 'กำลังบันทึกลงชีต…' : 'กำลังอ่านไฟล์ในเครื่อง…'} ${p.read.toLocaleString()} / ${p.total.toLocaleString()} · บันทึกแล้ว ${p.saved.toLocaleString()}${p.notfound + p.size ? ` · ไม่พบในเครื่อง ${(p.notfound + p.size).toLocaleString()}` : ''}`)));
    for (const k of Object.keys(r)) r[k] += one[k] || 0;
    }
    await loadLibrary(true);
    const min = Math.max(1, Math.round((Date.now() - t0) / 60000));
    toast(r.total ? `อ่านจาก PC เสร็จใน ~${min} นาที: บันทึก ${r.saved.toLocaleString()} เพลง` + (r.notfound + r.size ? ` · ไม่พบในเครื่อง/ขนาดไม่ตรง ${(r.notfound + r.size).toLocaleString()} (จะอ่านจาก Drive เมื่อกดอัปเดตรายชื่อเพลง)` : '') : 'ไม่มีเพลงที่ต้องอ่านข้อมูลแล้ว', { ms: 12000 });
  } catch (e) {
    if (e && e.name === 'AbortError') toast('ยกเลิกการเลือกโฟลเดอร์');
    else toast('อ่านจาก PC ไม่สำเร็จ: ' + e.message, { err: true, ms: 9000 });
  } finally { say(''); btn.disabled = false; }
}

/* ---------------- guitar chords ---------------- */
let gtSong = null, gtSaved = new Map();
const NAMES_ROOT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
function songChords(song) {
  if (!song._chordAuto) { const r = detectChords(song); song._chordAuto = r.chords; song._chordKey = r.key; }
  return song._chordEdit || song._chordAuto;
}
async function fetchSavedChords(song) {
  if (!be || !song.id || gtSaved.has(song.id)) { if (gtSaved.has(song.id)) applySaved(song, gtSaved.get(song.id)); return; }
  try { const j = await be.call('chords', { id: song.id }); gtSaved.set(song.id, j); applySaved(song, j); }
  catch (e) { gtSaved.set(song.id, { chords: '' }); }
}
function applySaved(song, j) {
  song._chordEdit = j && j.chords ? chordsFromText(j.chords) : null; song._chordBy = j && j.chords ? j.by : '';
  if (gtSong === song) { gtSong = null; } // rebuild on next frame
}
function guitarTick() {
  const song = stage.song;
  if (!settings.guitarOn || !song || song.kind !== 'midi' || !song.beats) { stage.guitar = null; gtSong = null; return; }
  if (gtSong !== song) {
    gtSong = song;
    const chords = songChords(song);
    if (!song._chordFetched) { song._chordFetched = true; fetchSavedChords(song); }
    const B = song.beats;
    stage.guitar = {
      chords, times: chords.map((c) => (B[c.b] ? B[c.b].t : 1e9)), shift: null, capo: 0, simple: settings.guitarSimple, diagrams: settings.guitarDiagram, names: null,
      beatsTo: (time, ni) => { const c = chords[ni]; if (!c) return null; let k = 0; for (let b = c.b - 1; b >= 0 && B[b].t > time; b--) k++; return k + 1; },
    };
    if (!$('guitarModal').hidden) renderGuitarInfo();
  }
  const G = stage.guitar, shift = shownKey;
  if (G.shift !== shift || G.capoSel !== settings.guitarCapo) {
    G.shift = shift; G.capoSel = settings.guitarCapo;
    G.autoCapo = bestCapo(G.chords, shift);
    G.capo = settings.guitarCapo === 'auto' ? G.autoCapo : +settings.guitarCapo;
    const k = song._chordKey; // spelling follows the key the guitarist fingers
    G.names = k ? namesFor(NAMES_ROOT[(((k.r + shift - G.capo) % 12) + 12) % 12] + (k.minor ? 'm' : '')) : undefined;
    if (!$('guitarModal').hidden) renderGuitarInfo();
  }
}
function guitarNote() {
  const song = stage.song;
  if (!settings.guitarOn) stage.showOsd('ปิดคอร์ดกีตาร์');
  else if (song && song.kind !== 'midi') stage.showOsd('เพลงนี้ไม่ใช่ MIDI จึงยังไม่มีคอร์ด', 3500);
  else stage.showOsd('แสดงคอร์ดกีตาร์');
}
function refreshGuitar() { gtSong = null; $('btnGuitar').classList.toggle('on', settings.guitarOn); }
function renderGuitarInfo() {
  const sel = $('gtCapo'); const G = stage.guitar;
  const auto = G ? G.autoCapo : null;
  sel.innerHTML = `<option value="auto">อัตโนมัติ${auto != null ? ' (แนะนำ ' + auto + ')' : ''}</option>` + Array.from({ length: 8 }, (_, i) => `<option value="${i}">${i ? 'คาโป้ ' + i : 'ไม่ใส่คาโป้'}</option>`).join('');
  sel.value = String(settings.guitarCapo);
  $('gtOn').checked = settings.guitarOn; $('gtSimple').checked = settings.guitarSimple; $('gtDiagram').checked = settings.guitarDiagram;
  const song = stage.song;
  let info = 'ยังไม่ได้เล่นเพลง MIDI';
  if (song && song.kind === 'midi' && song.beats) {
    songChords(song);
    const k = song._chordKey, shift = shownKey;
    const real = k ? NAMES_ROOT[(((k.r + shift) % 12) + 12) % 12] + (k.minor ? 'm' : '') : '?';
    info = `คีย์ที่ได้ยิน ${real}` + (G && G.capo ? ` · ใส่คาโป้ ${G.capo} จับแบบคีย์ ${chordName(shown({ r: k.r, q: k.minor ? 'm' : '' }, shift, G.capo, false), G.names)}` : '') +
      ` · คอร์ดจาก: ${song._chordEdit ? 'แก้โดย ' + (song._chordBy || 'ผู้ใช้') : 'วิเคราะห์อัตโนมัติ'}`;
  } else if (song) info = 'เพลงนี้ไม่ใช่ MIDI จึงยังไม่มีคอร์ด';
  $('gtInfo').textContent = info;
  $('gtEdit').disabled = !(song && song.kind === 'midi' && song.beats);
}
function wireGuitar() {
  $('btnGuitar').onclick = () => {
    if (!settings.guitarOn) { save('guitarOn', true); refreshGuitar(); guitarNote(); } // the button itself turns chords on
    renderGuitarInfo(); $('guitarModal').hidden = false;
  };
  $('btnGuitar').classList.toggle('on', settings.guitarOn);
  $('gtOn').onchange = (e) => { save('guitarOn', e.target.checked); refreshGuitar(); guitarNote(); };
  $('gtCapo').onchange = (e) => { save('guitarCapo', e.target.value === 'auto' ? 'auto' : +e.target.value); };
  $('gtSimple').onchange = (e) => { save('guitarSimple', e.target.checked); refreshGuitar(); };
  $('gtDiagram').onchange = (e) => { save('guitarDiagram', e.target.checked); refreshGuitar(); };
  $('gtEdit').onclick = () => { $('guitarModal').hidden = true; openChordEditor(); };
  $('gtTuner').onclick = () => { $('guitarModal').hidden = true; openTuner(); };
  $('btnTuner').onclick = () => openTuner();
  $('btnDrums').onclick = () => openDrums();
  $('btnHifi').onclick = () => openHifi();
  $('hifiChip').onclick = () => openHifi();
  $('btnDj').onclick = () => openDj();
  djInitUi();
  $('btnAddSongs').onclick = () => openAdd();
  $('addPickFiles').onclick = () => $('addFiles').click();
  $('addPickDir').onclick = () => $('addDir').click();
  $('addFiles').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPicked(f); };
  $('addDir').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPicked(f); };
  $('addOther').onchange = (e) => { if (!addState) return; for (const s of addState.songs) if (s.status === 'other' && !s.bad) s.on = e.target.checked; renderAdd(); };
  $('addGo').onclick = () => addUpload();
  $('drumVol').oninput = (e) => { settings.drumVol = +e.target.value; LS.set('drumVol', settings.drumVol); kit.setVolume(settings.drumVol); };
  $('drumToMaster').onchange = (e) => { settings.drumToMaster = e.target.checked; LS.set('drumToMaster', settings.drumToMaster); };
  $('drumMuteSong').onchange = (e) => { if (!!curMix().mute[9] !== e.target.checked) mixMute(9); };
  $('ceSave').onclick = () => saveChordEdit(false);
  $('ceAuto').onclick = () => saveChordEdit(true);
}

/* chord editor: one box per beat; a box holds a chord only where the chord changes (original key of the file) */
let ceSong = null, ceTimer = 0;
function openChordEditor() {
  const song = stage.song; if (!song || !song.beats) return;
  ceSong = song;
  const chords = songChords(song), B = song.beats;
  const k = song._chordKey; const names = k ? namesFor(NAMES_ROOT[k.r] + (k.minor ? 'm' : '')) : undefined;
  const at = new Map(chords.map((c) => [c.b, c]));
  $('ceTitle').textContent = song.title || '';
  $('ceHint').textContent = `พิมพ์คอร์ดในช่องจังหวะที่เปลี่ยนคอร์ด (เช่น Am, G7, F#m, Bbmaj7, - = ไม่มีคอร์ด) ช่องว่างคือใช้คอร์ดเดิมต่อ · คอร์ดตามคีย์ต้นฉบับของไฟล์ (${k ? NAMES_ROOT[k.r] + (k.minor ? 'm' : '') : '?'}) เมื่อปรับ KEY จอจะเลื่อนให้เอง · กด ▶ เพื่อไปฟังห้องนั้น`;
  const box = $('ceBars'); box.innerHTML = '';
  let cur = null, bar = null, row = null;
  B.forEach((bt, i) => {
    if (bt.bar !== bar) {
      bar = bt.bar; row = document.createElement('div'); row.className = 'ce-bar'; row.dataset.t = bt.t;
      const go = document.createElement('button'); go.textContent = '▶'; go.title = 'ไปที่ห้องนี้'; go.onclick = () => act('seek', { t: Math.max(0, bt.t - 0.05) });
      const lb = document.createElement('b'); lb.textContent = bar;
      row.append(go, lb); box.append(row);
    }
    const inp = document.createElement('input'); inp.dataset.b = i;
    const c = at.get(i);
    if (c) { inp.value = c.r < 0 ? '-' : chordName(c, names); cur = c; } else inp.placeholder = cur && cur.r >= 0 ? chordName(cur, names) : '·';
    inp.oninput = () => inp.classList.toggle('bad', !!inp.value.trim() && !parseChord(inp.value));
    row.append(inp);
  });
  $('chordEdit').hidden = false;
  clearInterval(ceTimer);
  ceTimer = setInterval(() => {
    if ($('chordEdit').hidden) { clearInterval(ceTimer); return; }
    const t = isCopy() ? followTime() : engine.time; let now = null;
    for (const r of box.children) { if (+r.dataset.t <= t) now = r; else break; }
    for (const r of box.querySelectorAll('.ce-bar.now')) if (r !== now) r.classList.remove('now');
    if (now && !now.classList.contains('now')) { now.classList.add('now'); if (!box.matches(':focus-within')) now.scrollIntoView({ block: 'nearest' }); }
  }, 300);
  const nowRow = [...box.children].reverse().find((r) => +r.dataset.t <= (isCopy() ? followTime() : engine.time));
  if (nowRow) nowRow.scrollIntoView({ block: 'center' });
}
async function saveChordEdit(useAuto) {
  const song = ceSong; if (!song || !be) return;
  let list = [];
  if (!useAuto) {
    const bad = $('ceBars').querySelector('input.bad');
    if (bad) { bad.focus(); toast('มีชื่อคอร์ดที่อ่านไม่ออก (ช่องสีแดง)', { err: true }); return; }
    for (const inp of $('ceBars').querySelectorAll('input')) if (inp.value.trim()) list.push({ b: +inp.dataset.b, ...parseChord(inp.value) });
    if (!list.length) { toast('ยังไม่มีคอร์ด', { err: true }); return; }
  }
  const btns = [$('ceSave'), $('ceAuto')]; btns.forEach((b) => (b.disabled = true));
  try {
    await be.post('chordSet', { id: song.id, chords: useAuto ? '' : chordsToText(list), title: song.title || '', by: LS.get('deviceName', '') || 'ผู้ใช้' });
    const j = { chords: useAuto ? '' : chordsToText(list), by: LS.get('deviceName', '') };
    gtSaved.set(song.id, j); applySaved(song, j); refreshGuitar();
    $('chordEdit').hidden = true;
    toast(useAuto ? 'กลับไปใช้คอร์ดอัตโนมัติแล้ว' : 'บันทึกคอร์ดแล้ว เครื่องอื่นจะเห็นเมื่อเปิดเพลงนี้');
  } catch (e) {
    toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดตโค้ด Apps Script เป็นเวอร์ชัน 1.5 ก่อน จึงจะบันทึกคอร์ดได้' : 'บันทึกคอร์ดไม่สำเร็จ: ' + e.message, { err: true, ms: 8000 });
  } finally { btns.forEach((b) => (b.disabled = false)); }
}

/* tuner */
let tn = null;
function tuningNotes() { return (TUNINGS[settings.tuning] || TUNINGS.std).notes; }
function renderTunerStrings() {
  const el = $('tnStrings'); el.innerHTML = '';
  tuningNotes().forEach((m, i) => {
    const b = document.createElement('button'); b.textContent = noteName(m).replace(/\d+$/, '') + (6 - i); b.dataset.i = i;
    b.title = 'สาย ' + (6 - i) + ' · ' + noteName(m) + ' · ' + midiToHz(m, settings.a4).toFixed(1) + ' Hz';
    b.onclick = () => { if (tn) tn.pick = i; if (!$('tnAuto').checked) [...el.children].forEach((x) => x.classList.toggle('hit', x === b)); refTone(m); };
    el.append(b);
  });
}
function refTone(m) {
  if (!tn || !tn.ctx) return;
  const c = tn.ctx, t = c.currentTime, f = midiToHz(m, settings.a4);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
  const lp = c.createBiquadFilter(); lp.frequency.value = 2500;
  for (const [mul, v] of [[1, 1], [2, 0.5], [3, 0.25]]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f * mul; const og = c.createGain(); og.gain.value = v; o.connect(og).connect(lp); o.start(t); o.stop(t + 2.3); }
  lp.connect(g).connect(c.destination);
}
async function openTuner() {
  $('tunerModal').hidden = false;
  const sel = $('tnTuning');
  sel.innerHTML = Object.entries(TUNINGS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  sel.value = settings.tuning; $('tnA4').value = settings.a4;
  renderTunerStrings();
  if (tn) return;
  tn = { ctx: null, stream: null, raf: 0, pick: -1, hist: [], monitorWas: settings.monitorMic };
  if (settings.monitorMic) engine.setMonitor(false); // keep the singing mic quiet while tuning
  try {
    tn.ctx = new AudioContext();
    tn.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: settings.micDevice ? { ideal: settings.micDevice } : undefined } });
    if (!tn) return;
    const src = tn.ctx.createMediaStreamSource(tn.stream), an = tn.ctx.createAnalyser(); an.fftSize = 4096; src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let last = 0;
    const step = (now) => {
      if (!tn) return;
      tn.raf = requestAnimationFrame(step);
      if (now - last < 70) return; last = now;
      an.getFloatTimeDomainData(buf);
      showPitch(detectPitch(buf, tn.ctx.sampleRate));
    };
    tn.raf = requestAnimationFrame(step);
    $('tnMsg').textContent = 'ดีดทีละสายใกล้ ๆ ไมโครโฟน · กดปุ่มสายเพื่อฟังเสียงอ้างอิง';
  } catch (e) {
    $('tnMsg').textContent = 'เปิดไมโครโฟนไม่ได้: ' + (e.message || e) + ' (อนุญาตไมโครโฟนให้เว็บนี้ก่อน)';
  }
}
function showPitch(r) {
  const needle = $('tnNeedle');
  if (!r) { tn.hist = []; return; }
  tn.hist.push(r.hz); if (tn.hist.length > 5) tn.hist.shift();
  const hz = [...tn.hist].sort((a, b) => a - b)[tn.hist.length >> 1];
  const notes = tuningNotes();
  let i, cents;
  if ($('tnAuto').checked || tn.pick < 0) ({ i, cents } = nearestString(hz, notes, settings.a4));
  else { i = tn.pick; cents = (hzToMidi(hz, settings.a4) - notes[i]) * 100; }
  const target = notes[i];
  const show = Math.abs(cents) > 300 ? Math.round(hzToMidi(hz, settings.a4)) : target; // far off: name the note actually heard
  const c = Math.abs(cents) > 300 ? (hzToMidi(hz, settings.a4) - show) * 100 : cents;
  const ok = Math.abs(c) <= 4;
  needle.style.transform = `rotate(${Math.max(-50, Math.min(50, c)) * 1.3}deg)`; needle.classList.toggle('ok', ok);
  $('tnNote').textContent = noteName(show);
  $('tnCents').textContent = ok ? '✓ ตรงแล้ว' : (c > 0 ? 'สูงไป +' : 'ต่ำไป ') + Math.round(c);
  $('tnHz').textContent = hz.toFixed(1) + ' Hz';
  [...$('tnStrings').children].forEach((b, k) => { b.classList.toggle('hit', k === i && !ok); b.classList.toggle('ok', k === i && ok); });
}
function closeTuner() {
  if (!tn) return;
  cancelAnimationFrame(tn.raf);
  if (tn.stream) tn.stream.getTracks().forEach((t) => t.stop());
  if (tn.ctx) tn.ctx.close().catch(() => { });
  if (tn.monitorWas) engine.setMonitor(settings.monitorMic);
  tn = null;
}
function wireTuner() {
  $('tnTuning').onchange = (e) => { save('tuning', e.target.value); renderTunerStrings(); };
  $('tnA4').onchange = (e) => { const v = Math.max(415, Math.min(466, +e.target.value || 440)); save('a4', v); e.target.value = v; renderTunerStrings(); };
  new MutationObserver(() => { if ($('tunerModal').hidden) closeTuner(); }).observe($('tunerModal'), { attributes: true, attributeFilter: ['hidden'] });
}

/* ---------------- lyrics sheet for a YouTube clip (from a MIDI song with the same name) ---------------- */
const lyNorm = (t) => String(t || '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]|【.*?】|「.*?」/g, ' ')
  .replace(/คาราโอเกะ|karaoke|official|music\s*video|\bmv\b|lyrics?|เนื้อเพลง|cover|version|\bver\b|\bhd\b|\b4k\b|คอร์ด|ต้นฉบับ/gi, ' ')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
function lyricCandidates(yt) {
  const target = lyNorm(yt.title + ' ' + (yt.artist || ''));
  if (target.length < 3) return [];
  const out = [];
  for (const s of library) {
    if (s.kind !== 'midi') continue;
    const n = lyNorm(s.title);
    if (n.length < 3 || !target.includes(n)) continue;
    const a = lyNorm(s.artist);
    out.push({ s, score: n.length + (a.length >= 2 && target.includes(a) ? 6 : 0) });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 6).map((x) => x.s);
}
async function showLyricsFor(s) {
  [...$('lyPick').children].forEach((b) => b.classList.toggle('on', b.dataset.id === s.id));
  $('lyText').textContent = 'กำลังโหลดเนื้อเพลง…';
  try {
    const song = await loadSongData(s);
    const box = $('lyText'); box.innerHTML = '';
    let lastEnd = null;
    for (const ln of song.lyrics || []) {
      if (lastEnd != null && ln.start - lastEnd > 6) { const g = document.createElement('div'); g.className = 'gap'; box.append(g); } // a pause in the song: new verse
      const p = document.createElement('p'); p.textContent = ln.text; box.append(p);
      lastEnd = ln.end;
    }
    if (!box.children.length) box.textContent = 'เพลงนี้ไม่มีเนื้อร้องในไฟล์';
  } catch (e) { $('lyText').textContent = 'โหลดเนื้อเพลงไม่ได้: ' + e.message; }
}
function openLyrics() {
  const cur = stage.song; if (!cur || cur.kind !== 'yt') return;
  const c = lyricCandidates(cur);
  $('lyTitle').textContent = cur.title;
  const pick = $('lyPick'); pick.innerHTML = '';
  if (!c.length) { $('lyText').textContent = 'ไม่พบเพลง MIDI ชื่อตรงกับคลิปนี้ในคลัง'; $('lyricsModal').hidden = false; return; }
  for (const s of c) { const b = document.createElement('button'); b.dataset.id = s.id; b.textContent = s.title + (s.artist ? ' – ' + s.artist : '') + ' · ' + String(s.ext || '').toUpperCase() + (s.code ? ' ' + s.code : ''); b.onclick = () => showLyricsFor(s); pick.append(b); }
  $('lyricsModal').hidden = false;
  showLyricsFor(c[0]);
}

/* ---------------- wallpapers ---------------- */
function renderWallpapers() {
  renderMyWallpapers();
  const box = $('wpGrid'); if (box.children.length) { [...box.children].forEach((b) => b.classList.toggle('on', b.dataset.id === settings.wallpaper)); return; }
  for (const w of WALLPAPERS) {
    const b = document.createElement('button'); b.dataset.id = w.id; b.title = w.name;
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
    const ctx = cv.getContext('2d'); ctx.scale(320 / 1920, 180 / 1080); drawWallpaper(ctx, w.id, 6, 1920, 1080);
    const sp = document.createElement('span'); sp.textContent = w.name;
    b.append(cv, sp); b.classList.toggle('on', w.id === settings.wallpaper);
    b.onclick = () => { save('wallpaper', w.id); stage.setWallpaper(w.id); renderWallpapers(); stage.showOsd('พื้นหลัง: ' + w.name); };
    box.append(b);
  }
}
/* the small preview canvas follows its on-screen size (sharp in big-screen / full-screen mode) */
let fitAt = 0;
function fitPreview() {
  const now = performance.now(); if (now - fitAt < 1000) return; fitAt = now;
  const cv = pvCtx.canvas, r = cv.getBoundingClientRect(); if (!r.width) return;
  const w = Math.min(1920, Math.round(r.width * (window.devicePixelRatio || 1) / 16) * 16), h = Math.round(w * 9 / 16);
  if (Math.abs(cv.width - w) > 32) { cv.width = w; cv.height = h; }
}

/* ---------------- quit ---------------- */
async function quitApp() {
  const copy = isCopy();
  const others = room && room.members ? room.members.filter((m) => m.id !== room.id).length : 0;
  const text = copy ? 'เครื่องนี้จะออกจากห้อง เครื่อง Master ยังเล่นเพลงต่อตามปกติ'
    : (engine.kind ? 'เพลงที่กำลังเล่นจะหยุด' : 'ปิดเสียงและไมโครโฟน') + (others ? ` · เครื่อง Copy อีก ${others} เครื่องจะหยุดรอจนมีเครื่องกดรับสิทธิ์ Master` : '') + ' · คิวเพลงยังเก็บไว้ เปิดใหม่ได้ต่อ';
  if (!(await ask('ปิดโปรแกรม?', text, { ok: 'ปิดโปรแกรม', danger: true }))) return;
  try {
    if (engine.recording) await finishRecording();
    closeTuner();
    if (!copy) { saveQueue(); stopAll(); } else stopFollow();
    if (tv && !tv.closed) { tv.close(); tv = null; tvCtx = null; }
    loopId++; // stop drawing
    if (room) await Promise.race([room.close(), new Promise((r) => setTimeout(r, 1500))]);
    engine.setMonitor(false);
    try { await engine.ctx.suspend(); } catch { }
  } catch (e) { console.warn('quit', e); }
  window.close(); // works for the installed app window / a window opened by script
  setTimeout(() => {
    $('quitScreen').hidden = false;
    $('qsHint').textContent = coarse ? 'ปัดแอปนี้ออกจากหน้าจอแอปที่เปิดอยู่ได้เลย' : 'ปิดแท็บนี้ได้เลย (กด Ctrl+W)';
  }, 300);
}

/* ---------------- search + list ---------------- */
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function indexSong(s) {
  // "07 - Song.mp3" (songs cut from a long clip): the number is the track, not the artist
  if (s.kind === 'audio' && /^\d{1,3}$/.test(String(s.artist || '').trim())) { s.track = +s.artist; s.artist = ''; }
  else if (s.kind === 'audio') { // "01. Artist - Title" / "01. Title" (the music library's own file-name format)
    let m = String(s.artist || '').match(/^(\d{1,3})\.\s+(.+)$/);
    if (m) { s.track = +m[1]; s.artist = m[2].trim(); }
    else if (!s.artist && (m = String(s.title || '').match(/^(\d{1,3})\.\s+(.+)$/))) { s.track = +m[1]; s.title = m[2].trim(); }
  }
  s._q = norm(`${s.code} ${s.title} ${s.artist} ${s.folder}`);
  const t = norm(s.title).replace(/\s+/g, ''), a = norm(s.artist).replace(/\s+/g, '');
  s._dk = s.kind !== 'yt' && t.length >= 2 && !/^(track|แทร็ก|เพลงที่)\d+$/.test(t) ? t + '|' + a : ''; // same title + artist = same song (another version)
  return s;
}
/* which version stands for a group of same-name songs: EMK, then other MIDI, MP3, video; with a key; newest */
const VER_RANK = { emk: 0, mid: 1, midi: 1, kar: 1 };
function verRank(s) { return (s.kind === 'midi' ? VER_RANK[s.ext] ?? 1 : s.kind === 'audio' ? 3 : 4) * 10 + (s.key ? 0 : 1); }
function betterVer(a, b) { const d = verRank(a) - verRank(b); return d ? d < 0 : String(a.modified || '') > String(b.modified || ''); }
function versionsOf(s) { return s._dk ? library.filter((x) => x._dk === s._dk && x.id !== s.id) : []; }
let dupCount = new Map(), dupLib = null;

function applyFilter() {
  const q = norm($('q').value);
  const toks = q ? q.split(' ') : [];
  let src = library;
  if (filter === 'fav') src = library.filter((s) => favs.has(s.id)).concat(favYtSongs());
  else if (filter === 'yt') src = ytMode === 'search' ? ytResults : favYtSongs();
  else if (filter === 'hist') { const m = new Map(library.map((s) => [s.id, s])); src = history.map((p) => m.get(p)).filter(Boolean); }
  else if (filter === 'pl') src = playlistSongs();
  else if (filter !== 'all') src = library.filter((s) => s.kind === filter);
  if (extraBe.length && libFilter !== 'all') src = src.filter((s) => (s.src || '') === libFilter);
  view = toks.length ? src.filter((s) => toks.every((t) => s._q.includes(t))) : src;
  // same song in several versions (different producer / format): one row with a ×N badge
  if (dupLib !== library) { dupLib = library; dupCount = new Map(); for (const x of library) if (x._dk) dupCount.set(x._dk, (dupCount.get(x._dk) || 0) + 1); }
  if (settings.groupDup && filter !== 'pl' && filter !== 'hist') {
    const best = new Map();
    for (const s of view) { if (!s._dk) continue; const b = best.get(s._dk); if (!b || betterVer(s, b)) best.set(s._dk, s); }
    if (best.size < view.length) view = view.filter((s) => !s._dk || best.get(s._dk) === s);
  }
  // searching in "all": clips from the YouTube index that are not already a song in the library, after the songs
  if (filter === 'all' && toks.length && settings.ytInAll && ytIdx.length) {
    const yt = ytIdx.filter((s) => !s.songId && toks.every((t) => s._q.includes(t))).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 300);
    if (yt.length) view = view.concat(yt);
  }
  $('plBar').hidden = filter !== 'pl';
  $('ytBar').hidden = filter !== 'yt';
  $('ytGrid').hidden = filter !== 'yt'; $('vlist').hidden = filter === 'yt'; document.querySelector('.thead').hidden = filter === 'yt';
  if (toks.length) {
    const ex = view.findIndex((s) => norm(s.code) === q);
    if (ex > 0) { const [x] = view.splice(ex, 1); view.unshift(x); }
  }
  sel = 0;
  $('vspacer').style.height = view.length * ROW + 'px';
  $('vlist').scrollTop = 0;
  { const ny = filter === 'all' ? view.filter((x) => x.kind === 'yt').length : 0, ns = view.length - ny;
    $('libCount').textContent = `${ns.toLocaleString()} เพลง` + (ns !== library.length ? ` จาก ${library.length.toLocaleString()}` : '') + (ny ? ` + คลิป YouTube ${ny.toLocaleString()} คลิป` : ''); }
  $('emptyLib').hidden = library.length > 0;
  if (filter === 'yt') renderYtGrid();
  if (filter === 'yt') $('libCount').textContent = ytMode === 'search' ? (ytSource === 'index' ? `พบในสารบัญ ${view.length} คลิป (ไม่ใช้โควตา) – ไม่ใช่ที่ต้องการ กด 🔎 ค้นบน YouTube` : `ผลค้นหา YouTube ${view.length} คลิป`) : (view.length ? `คลิปโปรด ${view.length} คลิป` : 'ค้นหาชื่อเพลง หรือวางลิงก์ YouTube แล้วกด ค้นหา');
  if (filter === 'pl' && library.length && !view.length && !toks.length) $('libCount').textContent = curPl() ? 'Playlist นี้ยังไม่มีเพลง – เปิดเมนูของเพลงแล้วกด "เพิ่มลง Playlist"' : 'ยังไม่มี Playlist – กด ＋ สร้าง';
  renderList();
}

let rowPool = [];
function renderList() {
  const vl = $('vlist');
  const top = vl.scrollTop, h = vl.clientHeight || 600;
  const a = Math.max(0, Math.floor(top / ROW) - 5), b = Math.min(view.length, Math.ceil((top + h) / ROW) + 5);
  while (rowPool.length < b - a) {
    const r = document.createElement('div');
    r.className = 'vrow';
    r.innerHTML = '<span class="c-code"></span><span class="c-title"></span><span class="c-artist"></span><span class="c-key"></span><span class="c-type"><span></span></span><span class="c-fav">★</span>';
    $('vspacer').append(r); rowPool.push(r);
  }
  rowPool.forEach((r, i) => {
    const idx = a + i;
    if (idx >= b) { r.style.display = 'none'; return; }
    const s = view[idx];
    r.style.display = ''; r.style.top = idx * ROW + 'px'; r.style.height = ROW + 'px'; r.dataset.i = idx;
    const c = r.children;
    if (s.kind === 'yt') { // a YouTube clip: small cover instead of a code, length instead of a key
      const src0 = s.thumb || ytThumb(s.ytId);
      if (!c[0].firstChild || c[0].firstChild.tagName !== 'IMG') c[0].innerHTML = '<img class="rth" alt="" loading="lazy">';
      if (c[0].firstChild.getAttribute('src') !== src0) c[0].firstChild.setAttribute('src', src0);
      c[3].textContent = fmtDur(s.duration);
    } else { c[0].textContent = /^0*$|^0+[^\x00-\x7f]/.test(s.code || '') ? '' : s.code; c[3].textContent = s.key || ''; }
    c[1].textContent = s.title || ''; c[2].textContent = s.artist || '';
    r.classList.toggle('ytrow', s.kind === 'yt');
    c[4].firstChild.textContent = (s.ext || '').toUpperCase(); c[4].firstChild.className = 't-' + s.kind;
    const nd = s._dk ? dupCount.get(s._dk) || 0 : 0;
    c[4].firstChild.textContent = (s.ext || '').toUpperCase() + (nd > 1 ? ' ×' + nd : '');
    const hasYt = s.kind === 'midi' && ytBySong.has(s.id);
    if (hasYt !== !!c[4].children[1]) { if (hasYt) { const y = document.createElement('span'); y.className = 'ytb'; y.textContent = '▶'; y.title = 'มีคลิปคาราโอเกะบน YouTube'; c[4].append(y); } else c[4].children[1].remove(); }
    c[5].classList.toggle('on', favs.has(s.id));
    r.classList.toggle('sel', idx === sel && !coarse);
    r.classList.toggle('playing', !!current && current.id === s.id);
  });
}
function setSel(i, scroll = true) {
  sel = Math.max(0, Math.min(view.length - 1, i));
  if (scroll) {
    const vl = $('vlist');
    if (sel * ROW < vl.scrollTop) vl.scrollTop = sel * ROW;
    else if ((sel + 1) * ROW > vl.scrollTop + vl.clientHeight) vl.scrollTop = (sel + 1) * ROW - vl.clientHeight;
  }
  renderList();
}
/* favourites: shared by every device through the sheet (also kept here for offline use) */
let favItems = new Map(LS.get('favItems', [])); // id -> {id,title,artist,kind,extra} (details of YouTube favourites)
let favsLoadedAt = 0;
function favPayload(s, on) { return { id: s.id, on, title: s.title || '', artist: s.artist || '', kind: s.kind || '', extra: s.kind === 'yt' ? JSON.stringify({ v: s.ytId, thumb: s.thumb || '', dur: s.duration || 0, views: s.views || 0, published: s.published || '' }) : '' }; }
function saveFavsLocal() { LS.set('favorites', [...favs]); LS.set('favItems', [...favItems]); }
async function toggleFav(s) {
  const on = !favs.has(s.id);
  on ? favs.add(s.id) : favs.delete(s.id);
  if (on && s.kind === 'yt') favItems.set(s.id, favPayload(s, true)); else if (!on) favItems.delete(s.id);
  saveFavsLocal(); renderList();
  if (filter === 'fav' || filter === 'yt') applyFilter();
  if (!be) return;

  try { await be.post('favSet', { items: [favPayload(s, on)], by: LS.get('deviceName', '') }); room && room.send('fav', {}); }
  catch (e) { toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ดาวเก็บไว้ในเครื่องนี้เท่านั้น – อัปเดต Apps Script เป็นเวอร์ชัน 1.8 เพื่อให้ทุกเครื่องเห็น' : 'บันทึกดาวลงชีตไม่สำเร็จ: ' + e.message, { err: true, ms: 6000 }); }
}
async function loadFavs(force) {
  if (!be || (!force && Date.now() - favsLoadedAt < 20000)) return;
  favsLoadedAt = Date.now();
  let j;
  try { j = await be.call('favs'); } catch { return; } // older Apps Script: stars stay on this device
  const remote = new Set(j.items.map((x) => x.id));
  // first time: send the stars this device already had
  if (!LS.get('favsSynced', false)) {
    const up = [...favs].filter((id) => !remote.has(id)).map((id) => { const s = library.find((x) => x.id === id) || favItems.get(id) || { id }; return favPayload(s, true); });
    if (up.length) { try { await be.post('favSet', { items: up, by: LS.get('deviceName', '') }); up.forEach((x) => remote.add(x.id)); j.items.push(...up); } catch { return; } }
    LS.set('favsSynced', true);
  }
  favs = remote;
  favItems = new Map(j.items.filter((x) => x.kind === 'yt').map((x) => [x.id, x]));
  saveFavsLocal(); renderList();
  if (filter === 'fav' || filter === 'yt') applyFilter();
}
function favYtSongs() { return [...favItems.values()].filter((x) => favs.has(x.id)).map((x) => { let e = {}; try { e = JSON.parse(x.extra || '{}'); } catch { } return indexSong(ytSong({ v: e.v || x.id.slice(3), title: x.title, channel: x.artist, thumb: e.thumb, dur: e.dur, views: e.views, published: e.published })); }); }

/* ---------------- YouTube tab ---------------- */
let ytResults = [], ytMode = 'fav', ytQuery = '';
/* YouTube index: clips of the chosen karaoke channels (+ earlier search results), searched here for free */
let ytIdx = [], ytBySong = new Map(), ytIdxAt = 0;
async function loadYtIndex(force) {
  if (!be || (!force && Date.now() - ytIdxAt < 60000)) return;
  ytIdxAt = Date.now();
  let j; try { j = await be.ytIndex(); } catch { return; } // older Apps Script: no index
  ytIdx = j.rows.map((r) => indexSong(ytSong({ v: r[0], title: r[1], channel: r[2], dur: r[3], views: r[4], published: r[5] })));
  ytBySong = new Map();
  j.rows.forEach((r, i) => { ytIdx[i].songId = r[6] || ''; if (r[6]) { const a = ytBySong.get(r[6]) || []; a.push(ytIdx[i]); ytBySong.set(r[6], a); } });
  for (const a of ytBySong.values()) a.sort((x, y) => (y.views || 0) - (x.views || 0));
  renderList();
}
function searchYtIndex(text) {
  const toks = norm(text).split(' ').filter(Boolean);
  if (!toks.length) return [];
  return ytIdx.filter((s) => toks.every((t) => s._q.includes(t))).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 200);
}
let ytSource = '';
async function ytGo(opts = {}) {
  const text = $('ytQ').value.trim();
  if (!text) { ytMode = 'fav'; applyFilter(); return; }
  if (!be) return;
  const btn = $('ytGo'); btn.disabled = true;
  try {
    if (isYouTubeLink(text) || /^[\w-]{11}$/.test(text)) {
      const v = parseYouTube(text); if (!v) throw new Error('ลิงก์ YouTube ไม่ถูกต้อง');
      const j = await be.call('ytInfo', { v });
      ytResults = [indexSong(ytSong(j.item))];
    } else if (!opts.web && ytIdx.length && (ytResults = searchYtIndex(text)).length) {
      ytMode = 'search'; ytQuery = text; $('ytWeb').hidden = false; ytSource = 'index'; applyFilter(); return;
    } else {
      $('libCount').textContent = 'กำลังค้นหาบน YouTube…'; ytSource = 'web'; $('ytWeb').hidden = true;
      const q = /คาราโอเกะ|karaoke/i.test(text) ? text : text + ' คาราโอเกะ';
      const j = await be.call('ytSearch', { q });
      ytResults = j.items.map((x) => indexSong(ytSong(x)));
      loadYtIndex(true); // the results were added to the index
      if (j.left != null && j.left < 15) toast(`ค้นหา YouTube ได้อีก ${j.left} ครั้งวันนี้`, { ms: 4000 });
    }
    ytMode = 'search'; applyFilter();
  } catch (e) {
    toast(/ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็นเวอร์ชัน 1.8 ก่อน จึงจะใช้ YouTube ได้' : e.message, { err: true, ms: 9000 });
    applyFilter();
  } finally { btn.disabled = false; }
}

const AVATAR_COLORS = ['#e53935', '#8e24aa', '#3949ab', '#039be5', '#00897b', '#7cb342', '#fb8c00', '#6d4c41'];
function renderYtGrid() {
  const g = $('ytGrid'); g.innerHTML = '';
  if (!view.length) { g.innerHTML = `<div class="ytempty">${ytMode === 'search' ? 'ไม่พบคลิป' : 'พิมพ์ชื่อเพลงแล้วกด ค้นหา หรือวางลิงก์คลิป YouTube<br>คลิปที่กดดาวไว้จะแสดงที่นี่'}</div>`; return; }
  for (const s of view) {
    const c = document.createElement('div'); c.className = 'ytitem';
    const ch = s.artist || 'YouTube';
    const col = AVATAR_COLORS[[...ch].reduce((a, x) => a + x.charCodeAt(0), 0) % AVATAR_COLORS.length];
    const meta = [fmtViews(s.views), fmtAgo(s.published)].filter(Boolean).join(' • ');
    const inQ = queue.some((x) => x.id === s.id);
    c.innerHTML = `<div class="th" title="ต่อคิว"><img loading="lazy" alt="">${s.duration ? `<span class="dur">${fmtDur(s.duration)}</span>` : ''}<span class="addq">＋ ต่อคิว</span></div>
      <div class="info">
        <div class="ti" title="ต่อคิว"></div>
        <div class="meta"></div>
        <div class="chan"><span class="av" style="background:${col}"></span><span class="cn"></span></div>
        <div class="desc"></div>
        <div class="bt"><button class="q primary">＋ ต่อคิว</button><button class="n" title="ให้เป็นเพลงถัดไป">⤴ แทรกคิว</button><button class="fav" title="คลิปโปรด">★</button>${inQ ? '<span class="inq">✓ อยู่ในคิวแล้ว</span>' : ''}</div>
      </div>`;
    c.querySelector('img').src = s.thumb || ytThumb(s.ytId);
    c.querySelector('.ti').textContent = s.title;
    c.querySelector('.meta').textContent = meta;
    c.querySelector('.av').textContent = [...ch][0] || '▶';
    c.querySelector('.cn').textContent = ch;
    c.querySelector('.desc').textContent = s.desc || '';
    const fav = c.querySelector('.fav'); fav.classList.toggle('on', favs.has(s.id));
    const addEnd = () => { act('add', { song: slim(s) }); toast('ต่อคิวแล้ว: ' + s.title, { ms: 1800 }); setTimeout(renderYtGrid, 400); };
    c.querySelector('.q').onclick = addEnd; c.querySelector('.th').onclick = addEnd; c.querySelector('.ti').onclick = addEnd;
    c.querySelector('.n').onclick = () => { act('add', { song: slim(s), next: true }); toast('แทรกเป็นเพลงถัดไป: ' + s.title, { ms: 1800 }); setTimeout(renderYtGrid, 400); };
    fav.onclick = () => toggleFav(s);
    g.append(c);
  }
}

/* YouTube player (Master only; Copy devices show the title) */
let ytGateTimer = 0;
function ytHandlers() {
  return {
    onState: (st) => {
      if (isCopy()) return; // a Copy only mirrors the Master
      if (st === 0) engine.ytEnded();
      if (st === 1 || st === 3) { clearTimeout(ytGateTimer); if (!$('audioGate').hidden && $('audioGate').dataset.yt) { $('audioGate').hidden = true; delete $('audioGate').dataset.yt; } }
    },
    onError: (code) => {
      if (isCopy()) { toast('เครื่องนี้แสดงคลิปไม่ได้: ' + (YT_ERRORS[code] || 'รหัส ' + code), { err: true, ms: 5000 }); return; }
      if (engine.kind !== 'yt') return;
      toast('เล่นคลิปนี้ไม่ได้: ' + (YT_ERRORS[code] || 'รหัส ' + code), { err: true, ms: 7000 });
      engine.ytEnded(); // move on like an ended song
    },
  };
}
async function playYt(song, startAt) {
  const player = await getPlayer('ytBox', ytHandlers());
  await engine.playYouTube(player, song.ytId, startAt);
  clearTimeout(ytGateTimer);
  ytGateTimer = setTimeout(() => { // Safari may block a clip that starts without a tap
    if (engine.kind !== 'yt') return;
    let st = -1; try { st = player.getPlayerState(); } catch { }
    if (st !== 1 && st !== 3 && st !== 2) { $('audioGate').textContent = '▶ แตะเพื่อเริ่มคลิป YouTube'; $('audioGate').dataset.yt = '1'; $('audioGate').hidden = false; }
  }, 3500);
}

/* ---------------- song menu (touch) ---------------- */
let menuSong = null;
function openSongMenu(s) {
  menuSong = s;
  $('smTitle').textContent = s.title;
  $('smSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
  $('smFav').textContent = favs.has(s.id) ? '☆ เอาออกจากเพลงโปรด' : '★ เพิ่มเป็นเพลงโปรด';
  $('smPlRemove').hidden = !(filter === 'pl' && curPl());
  const vers = versionsOf(s), vb = $('smVers'); vb.innerHTML = '';
  if (vers.length) {
    const h = document.createElement('div'); h.className = 'sm-vh'; h.textContent = `เวอร์ชันอื่นของเพลงนี้ (${vers.length})`; vb.append(h);
    for (const v of vers.sort((a, b) => verRank(a) - verRank(b)).slice(0, 12)) {
      const b = document.createElement('button'); b.className = 'wide ver';
      b.innerHTML = `<b></b><small></small>`;
      b.querySelector('b').textContent = (v.ext || '').toUpperCase() + (v.code ? ' ' + v.code : '') + (v.key ? ' · คีย์ ' + v.key : '');
      b.querySelector('small').textContent = (v.folder || '') + (v.srcName ? ' · ' + v.srcName : '');
      b.onclick = () => { $('songMenu').hidden = true; act('add', { song: slim(v) }); toast('ต่อคิว: ' + v.title + ' (' + (v.ext || '').toUpperCase() + ')', { ms: 1800 }); };
      vb.append(b);
    }
  }
  const yts = s.kind === 'midi' ? ytBySong.get(s.id) : null;
  $('smYt').hidden = !yts; if (yts) $('smYt').textContent = `▶ ต่อคิวแบบ YouTube (${yts[0].artist})`;
  $('songMenu').hidden = false;
}

/* ---------------- room routing ---------------- */
// Every action goes through act(): on a Copy it is sent to the Master; on the Master it runs here.
let room = null;
const isCopy = () => !!(room && room.isCopy);
function act(a, args = {}) {
  if (isCopy()) {
    room.cmd(a, args);
    if (a === 'add') toast(`ส่งเข้าคิวแล้ว: ${args.song.title}`, { ms: 1600 });
    return;
  }
  exec(a, args);
}
function exec(a, args = {}, from = null) {
  switch (a) {
    case 'add': addToQueue(args.song, args.now, from, args.next); break;
    case 'addMany': for (const x of args.songs || []) queue.push(slim({ ...x, uid: null })); renderQueue(); toast(`${from ? from + ' ' : ''}ใส่ ${args.songs.length} เพลงเข้าคิว`, { ms: 2000 }); if (!current && !busy) playNext(); break;
    case 'toFront': { const i = queue.findIndex((x) => x.uid === args.uid); if (i > 0) moveQ(i, 0); break; }
    case 'fx': applyFx(args, true); break;
    case 'mix': engine.setMix(args.mix); renderMixer(); break;
    case 'vol': setMaster(args.v, true); break;
    case 'medley': setMedley(args, true); break;
    case 'jump': if (engine.kind) engine.time = Math.max(0, Math.min((engine.duration || 0) - 1, engine.time + args.d)); break;
    case 'sf': selectSoundfont(args.sel, { remote: !!from }); break;
    case 'remove': { const i = queue.findIndex((x) => x.uid === args.uid); if (i >= 0) { queue.splice(i, 1); renderQueue(); } break; }
    case 'move': { const i = queue.findIndex((x) => x.uid === args.uid); if (i >= 0) moveQ(i, args.to); break; }
    case 'playNow': { const i = queue.findIndex((x) => x.uid === args.uid); if (i >= 0) { const [x] = queue.splice(i, 1); queue.unshift(x); playNext(); } break; }
    case 'clear': queue = []; renderQueue(); break;
    case 'next': playNext(); break;
    case 'stop': stopAll(); break;
    case 'pause': if (engine.kind) engine.togglePause(); else if (queue.length) playNext(); break;
    case 'seek': engine.time = args.t; break;
    case 'key': changeKey(args.d); break;
    case 'rate': changeRate(args.d); break;
    case 'melody': toggleMelody(); break;
    case 'rec': toggleRecord(); break;
  }
  room && room.stateChanged();
}

/* ---------------- queue ---------------- */
const uid = () => Math.random().toString(36).slice(2, 10);
const slim = (s) => ({ uid: s.uid || uid(), src: s.src || '', srcName: s.srcName || '', id: s.id, ext: s.ext, kind: s.kind, code: s.code, title: s.title, artist: s.artist, key: s.key, modified: s.modified, lyrId: s.lyrId, curId: s.curId, lrcId: s.lrcId, size: s.size, folder: s.folder, ytId: s.ytId, thumb: s.thumb, duration: s.kind === 'yt' ? s.duration : s.duration, views: s.views, published: s.published });
function saveQueue() { if (!isCopy()) LS.set('queue', queue.map(slim)); }
function addToQueue(s, playNow = false, from = null, next = false) {
  if (isCopy()) { act('add', { song: slim(s), now: !!playNow, next: !!next }); return; } // a Copy never keeps its own queue: send to the Master
  if (!s) return;
  const item = slim({ ...s, uid: null });
  if (playNow) { queue.unshift(item); renderQueue(); playNext(); return; }
  if (next) queue.unshift(item); else queue.push(item);
  renderQueue();
  toast((from ? `${from} ` : '') + (next ? `แทรกคิวด่วน: ${s.title}` : `เข้าคิว: ${s.title}`), { ms: 1800 });
  if (!current && !busy) playNext();
  else prefetchNext();
}
function moveQ(from, to) { if (to < 0 || to >= queue.length) return; const [x] = queue.splice(from, 1); queue.splice(to, 0, x); renderQueue(); }
function renderQueue() {
  const ol = $('queue'); ol.innerHTML = '';
  queue.forEach((s, i) => {
    const li = document.createElement('li');
    li.draggable = !coarse; li.dataset.i = i; li.dataset.sid = s.id || '';
    if (i === qSel) li.className = 'sel';
    if (s.kind === 'yt') li.classList.add('qyt');
    li.innerHTML = (s.kind === 'yt' ? `<img class="qth" loading="lazy" alt="" src="${esc(s.thumb || ytThumb(s.ytId))}">` : '') + `<div class="qt"><b></b><small></small><span class="qst-box">${qBadge(s)}</span></div><span class="qbtns">${coarse ? '<button class="link qup" title="เลื่อนขึ้น">▲</button>' : ''}<button class="qx link" title="ลบออกจากคิว">✕</button></span>`;
    li.querySelector('b').textContent = s.title;
    li.querySelector('small').textContent = [s.artist, KIND_LABEL[s.kind], s.code].filter(Boolean).join(' • ');
    li.querySelector('.qx').onclick = (e) => { e.stopPropagation(); act('remove', { uid: s.uid }); };
    const up = li.querySelector('.qup'); if (up) up.onclick = (e) => { e.stopPropagation(); act('move', { uid: s.uid, to: i - 1 }); };
    li.onclick = () => { qSel = i; openQueueMenu(s, i); };
    li.ondragstart = (e) => { e.dataTransfer.setData('text/plain', s.uid); li.classList.add('drag'); };
    li.ondragend = () => li.classList.remove('drag');
    li.ondragover = (e) => e.preventDefault();
    li.ondrop = (e) => { e.preventDefault(); act('move', { uid: e.dataTransfer.getData('text/plain'), to: i }); };
    ol.append(li);
  });
  $('qCount').textContent = queue.length; $('mqCount').textContent = queue.length;
  $('qEmpty').hidden = queue.length > 0;
  stage.next = queue[0] ? `${queue[0].title}${queue[0].artist ? ' – ' + queue[0].artist : ''}` : null;
  saveQueue();
  if (room && !isCopy()) room.stateChanged();
  if (!isCopy()) schedulePreload();
}
/* ---------------- queue preloading: every song waiting in the queue is downloaded to this device in order,
   so a song starts only from complete data and never stalls on the network ---------------- */
const readyIds = new Set(), qLoad = new Map(); // song id -> 0..1 while downloading, 'big' | 'fail'
const PRELOAD_MAX = coarse ? 25 : 60, PRELOAD_BIG = (coarse ? 150 : 600) * 1048576;
let preloading = false, preloadT = 0, persistAsked = false;
function prefetchNext() { schedulePreload(); }
function schedulePreload() { clearTimeout(preloadT); preloadT = setTimeout(preloadQueue, 400); }
async function songCached(s, b) { for (const id of [s.id, s.lyrId, s.curId, s.lrcId].filter(Boolean)) if (!(await b.isCached(id, s.modified))) return false; return true; }
function qBadge(s) {
  if (s.kind === 'yt') return '';
  if (readyIds.has(s.id)) return '<i class="qst ok" title="โหลดครบแล้ว เล่นได้ทันที">✓ พร้อม</i>';
  const v = qLoad.get(s.id);
  if (v === 'big') return '<i class="qst" title="ไฟล์ใหญ่ จะโหลดตอนถึงคิว">โหลดตอนเล่น</i>';
  if (v === 'fail') return '<i class="qst bad" title="โหลดล่วงหน้าไม่สำเร็จ จะลองใหม่ตอนเล่น">⚠ ยังโหลดไม่ได้</i>';
  if (typeof v === 'number') return `<i class="qst ld" title="กำลังโหลดล่วงหน้า">⇣ ${Math.round(v * 100)}%</i>`;
  return settings.preload === false ? '' : '<i class="qst" title="รอโหลดล่วงหน้า">รอโหลด</i>';
}
function markQ(s, v) {
  if (v === undefined) qLoad.delete(s.id); else qLoad.set(s.id, v);
  document.querySelectorAll(`#queue li[data-sid="${CSS.escape(s.id)}"] .qst-box`).forEach((el) => (el.innerHTML = qBadge(s)));
}
async function preloadQueue() {
  if (preloading || !be || isCopy() || settings.preload === false) return;
  preloading = true;
  try {
    if (!persistAsked) { persistAsked = true; try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { } }
    let est = null; try { est = await navigator.storage.estimate(); } catch { }
    for (let i = 0; i < Math.min(queue.length, PRELOAD_MAX); i++) {
      const s = queue[i];
      if (!s || s.kind === 'yt' || WEB_UNPLAYABLE.includes(s.ext) || readyIds.has(s.id) || qLoad.has(s.id)) continue;
      let b; try { b = beOf(s); } catch { continue; }
      if (await songCached(s, b)) { readyIds.add(s.id); markQ(s); continue; }
      if ((s.size || 0) > PRELOAD_BIG) { markQ(s, 'big'); continue; }
      if (est && est.quota && est.usage + (s.size || 0) > est.quota * 0.85) break; // keep room on the device
      markQ(s, 0);
      let last = 0;
      try {
        await Promise.all([
          b.file(s.id, s.modified, (g, t) => { const now = performance.now(); if (t && now - last > 250) { last = now; markQ(s, g / t); } }),
          ...[s.lyrId, s.curId, s.lrcId].filter(Boolean).map((id) => b.file(id, s.modified).catch(() => null)),
        ]);
        readyIds.add(s.id); markQ(s);
        if (est) est.usage += s.size || 0;
      } catch { markQ(s, 'fail'); }
    }
  } finally { preloading = false; }
  if (!isCopy() && queue.slice(0, PRELOAD_MAX).some((s) => s.kind !== 'yt' && !readyIds.has(s.id) && !qLoad.has(s.id) && !WEB_UNPLAYABLE.includes(s.ext))) schedulePreload();
}

/* ---------------- playback ---------------- */
let playToken = 0, busy = false, mediaUrl = null, failStreak = 0, songStartPos = 0, xfInfo = null, xfTried = null, xfStarting = false;
async function playNext() {
  if (engine.recording) await finishRecording();
  const s = queue.shift(); renderQueue();
  if (!s) { stopAll(); return; }
  await playSong(s, { shortStart: medley.mode === 'short' });
}
async function loadSongData(s, prog) {
  if (s.kind === 'yt') return { kind: 'yt', ytId: s.ytId, title: s.title, artist: s.artist, code: '', lyrics: [], duration: 0 };
  if (!be) throw new Error('ยังไม่ได้เชื่อมต่อคลังเพลง');
  if (WEB_UNPLAYABLE.includes(s.ext)) throw new Error(`ไฟล์ ${s.ext.toUpperCase()} เล่นบนเว็บไม่ได้ ต้องแปลงเป็น MP4 ก่อน (ใช้โปรแกรมบน Windows)`);
  const lb = beOf(s); // the library (Google account) this song belongs to
  if (s.kind === 'midi') {
    const [main, lyr, cur] = await Promise.all([
      lb.file(s.id, s.modified, prog),
      s.lyrId ? lb.file(s.lyrId, s.modified) : null,
      s.curId ? lb.file(s.curId, s.modified) : null,
    ]);
    const song = loadMidiSong({ ext: s.ext, main, lyr, cur, meta: { title: s.title, artist: s.artist, key: s.key, code: s.code } });
    song.id = s.id;
    return song;
  }
  const [bytes, lrc] = await Promise.all([lb.file(s.id, s.modified, prog), s.lrcId ? lb.file(s.lrcId, s.modified).catch(() => null) : null]);
  if (mediaUrl) { const old = mediaUrl; setTimeout(() => URL.revokeObjectURL(old), 30000); } // the old deck may still be fading out
  mediaUrl = URL.createObjectURL(new Blob([bytes], { type: MIME[s.ext] || '' }));
  return { kind: s.kind, id: s.id, title: s.title, artist: s.artist, code: s.code, key: s.key, url: mediaUrl, lyrics: lrc ? parseLrc(lrc) : [] };
}
/** opts: {startAt, paused, key, rate} (taking over as Master mid-song), {crossfade: sec, shortStart} (medley) */
async function playSong(s, opts = {}) {
  const token = ++playToken;
  busy = true;
  if (hifi && hifi.yieldToKaraoke()) toast('หยุดโหมดฟังเพลงชั่วคราว เพื่อเล่นคาราโอเกะ', { ms: 2000 });
  if (settings.hifiKaraoke) ensureOutChain();
  if (settings.wpShuffle && !opts.resume) { // a different wallpaper for every song
    const src = settings.wpPool === 'img' ? myWallpapers() : settings.wpPool === 'anim' ? WALLPAPERS : WALLPAPERS.concat(myWallpapers());
    const pool = (src.length ? src : WALLPAPERS).filter((w) => w.id !== settings.wallpaper), w = pool[Math.floor(Math.random() * pool.length)];
    if (w) { save('wallpaper', w.id); stage.setWallpaper(w.id); }
  }
  const xf = opts.crossfade && engine.kind ? opts.crossfade : 0;
  if (!xf) { engine.cancel(); stopFollow(); current = null; stage.setSong(null); loadingMsg = 'กำลังโหลด… ' + s.title; updateNowPlaying(s); }
  try {
    await engineReady;
    await ensureEngine(s.kind);
    if (token !== playToken) return;
    const prog = (got, total) => { if (token === playToken && !xf) loadingMsg = total ? `กำลังโหลดจาก Drive… ${Math.round((got / total) * 100)}%` : `กำลังโหลดจาก Drive… ${fmtMB(got)}`; };
    const song = await loadSongData(s, prog);
    if (token !== playToken) return;
    const startAt = opts.startAt != null ? opts.startAt : (opts.shortStart ? shortStartOf(song) : 0);
    const prevMix = engine.mix;
    engine.resetMix();
    engine.key = opts.key || 0; engine.rate = opts.rate || 1; updateKeyRate();
    engine.setMusicVol(settings.musicVol);
    let faded = false;
    if (xf) {
      xfInfo = { from: current ? current.title : '', to: s.title, until: performance.now() + xf * 1000 };
      try { faded = await engine.crossfade(song.kind === 'midi' ? { kind: 'midi', song } : { kind: song.kind, url: song.url }, xf, startAt); }
      catch (e) { if (e.message === 'superseded') throw e; faded = false; }
      if (!faded) { await engine.fadeOut(Math.min(3, xf)); if (token !== playToken) return; engine.cancel(); }
      if (token !== playToken) return;
    }
    if (!faded) {
      if (song.kind === 'midi') await engine.playMidi(song);
      else if (song.kind === 'yt') await playYt(song, startAt);
      else {
        try { await engine.playMedia(song.url, s.kind); }
        catch (err) {
          if (err.message === 'superseded') throw err;
          if (err.name === 'NotAllowedError') { engine.kind = s.kind; showAudioGate(); }
          else throw new Error(s.kind === 'video' ? 'เครื่องนี้เล่นวิดีโอไฟล์นี้ไม่ได้ ลองแปลงเป็น MP4 (H.264)' : 'เครื่องนี้เล่นไฟล์เสียงนี้ไม่ได้');
        }
      }
      if (startAt && song.kind !== 'yt') engine.time = startAt;
    }
    if (opts.mix) engine.setMix(opts.mix); else if (opts.keepMix) engine.setMix(prevMix);
    stopFollow();
    stage.setSong(song, song.kind === 'midi' ? null : engine.media);
    current = { ...s, ...song };
    songStartPos = startAt || 0; xfTried = null;
    updateKeyRate();
    if (opts.paused && !engine.paused) engine.togglePause();
    if (opts.key) engine.setKey(opts.key);
    if (opts.rate && opts.rate !== 1) engine.setRate(opts.rate);
    if (song.kind !== 'yt' && engine.ctx && engine.ctx.state !== 'running') showAudioGate();
    pickBackground();
    history = [s.id, ...history.filter((p) => p !== s.id)].slice(0, 200);
    LS.set('history', history);
    keepAwake(true);
    prefetchNext();
  } catch (err) {
    if (token !== playToken || err.message === 'superseded') return;
    console.error(err);
    toast('เล่นไม่ได้: ' + (err.message || err), { err: true, ms: 7000 });
    if (!xf) current = null;
    loadingMsg = null; busy = false;
    room && room.stateChanged();
    if (xf) return; // the old song keeps playing; normal end will continue the queue
    failStreak++;
    // skip a broken file, but never run through the whole queue on repeated errors
    if (be && queue.length && settings.autoNext && failStreak < 3) return playNext();
    if (queue.length) toast('หยุดรอไว้ก่อน เพลงที่เหลือยังอยู่ในคิว – กด ⏭ เพื่อเล่นต่อ', { ms: 6000 });
    return;
  }
  failStreak = 0;
  if (token === playToken) { loadingMsg = null; busy = false; }
  updateNowPlaying(current);
  renderList();
  renderMixer();
  room && room.stateChanged();
}
function stopAll() {
  playToken++; busy = false;
  engine.cancel(); stopFollow(); current = null; loadingMsg = null; stage.setSong(null);
  if (engine.recording) finishRecording();
  if (!wantAwake()) keepAwake(false);
  updateNowPlaying(null); renderList();
  room && room.stateChanged();
}
async function onEnded() {
  if (isCopy()) return;
  if (engine.recording) await finishRecording();
  if (settings.autoNext && queue.length) playNext();
  else stopAll();
}
function updateNowPlaying(s) {
  $('kpTitle').textContent = s ? s.title : 'ยังไม่ได้เล่นเพลง';
  $('kpArtist').textContent = s ? s.artist || '' : '';
  $('kpInfo').textContent = s ? [s.code && 'รหัส ' + s.code, 'ชื่อเพลง: ' + s.title, s.artist && 'ศิลปิน: ' + s.artist, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join('  •  ') : '';
  $('npTitle').textContent = s ? s.title : 'ยังไม่ได้เล่นเพลง';
  $('npSub').innerHTML = '&nbsp;';
  if (s) $('npSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
}
let shownKey = 0, shownRate = 1;
function updateKeyRate(k = engine.key, r = engine.rate) {
  shownKey = k; shownRate = r;
  $('keyVal').textContent = (k > 0 ? '+' : '') + k;
  $('ratePct').textContent = Math.round(r * 100) + '%';
  $('keyName').textContent = keyName((current && current.key) || '', k) || '\u00a0';
}
function changeKey(d) { if (engine.kind === 'yt') { stage.showOsd('คลิป YouTube ปรับคีย์ไม่ได้'); return; } engine.setKey(engine.key + d); updateKeyRate(); stage.showOsd('คีย์ ' + (engine.key > 0 ? '+' : '') + engine.key); }
function changeRate(d) { engine.setRate(engine.rate + d); updateKeyRate(); stage.showOsd('ความเร็ว ' + Math.round(engine.rate * 100) + '%'); }
function toggleMelody() {
  save('melodyOn', !settings.melodyOn); engine.setMelody(settings.melodyOn);
  $('btnMelody').classList.toggle('on', settings.melodyOn);
  stage.showOsd(settings.melodyOn ? 'เปิดเสียงนำร้อง' : 'ปิดเสียงนำร้อง');
}

/* ---------------- Master side: snapshot for copies ---------------- */
function snapshot() {
  return {
    queue: queue.map(slim),
    current: current ? slim(current) : null,
    pos: engine.kind ? engine.time : 0,
    playing: !!(engine.kind && !engine.paused),
    rate: engine.rate, key: engine.key, melodyOn: settings.melodyOn,
    duration: current ? (current.duration || engine.duration || 0) : 0,
    loading: loadingMsg && busy ? loadingMsg : null,
    fx: fx, sf: sfSel, mix: engine.mix, vol: settings.musicVol, medley,
    xf: xfInfo && performance.now() < xfInfo.until ? xfInfo : null,
  };
}

/* ---------------- Copy side: follow the Master ---------------- */
let follow = { uid: null, song: null, base: { pos: 0, at: 0, playing: false, rate: 1 }, duration: 0, token: 0 };
/** when the Master sampled a position, in this device's performance.now() (clock difference and network delay removed) */
function masterAt(at) {
  const t = room && room.localPerf ? room.localPerf(at) : null;
  const now = performance.now();
  if (t == null || t > now + 50 || now - t > 5000) return now - (room && room.bestRtt ? room.bestRtt / 2 : 0); // not measured yet: assume half a round trip
  return t;
}
function followTime() {
  const b = follow.base;
  return b.playing ? b.pos + ((performance.now() - b.at) / 1000) * b.rate : b.pos;
}
function stopFollow() {
  follow.token++;
  if (follow.song && follow.song.kind === 'yt' && follow.yt) { try { follow.yt.stopVideo(); } catch { } if (!engine.kind || engine.kind !== 'yt') $('ytBox').hidden = true; }
  if (follow.uid) { const m = $('media'); if (!engine.kind) { m.pause(); m.removeAttribute('src'); m.load(); } }
  follow.uid = null; follow.song = null;
}
async function followSong(s) {
  stopFollow();
  const tok = follow.token;
  follow.uid = s.uid;
  stage.setSong(null);
  loadingMsg = 'กำลังโหลดเนื้อร้อง… ' + s.title;
  updateNowPlaying(s);
  try {
    const song = await loadSongData(s, (got, total) => { if (tok === follow.token) loadingMsg = total ? `กำลังโหลดจาก Drive… ${Math.round((got / total) * 100)}%` : 'กำลังโหลดจาก Drive…'; });
    if (tok !== follow.token) return;
    follow.song = song;
    if (song.kind === 'yt') {
      // the same clip, muted, kept in step with the Master (its lyrics are in the video)
      stage.setSong(song, null);
      const p = await getPlayer('ytBox', ytHandlers());
      if (tok !== follow.token) return;
      follow.yt = p; p.mute();
      $('ytBox').hidden = false;
      p.loadVideoById({ videoId: song.ytId, startSeconds: followTime() });
      if (!follow.base.playing) setTimeout(() => { try { if (tok === follow.token && !follow.base.playing) p.pauseVideo(); } catch { } }, 800);
      follow.ytSync = 0;
    } else if (song.kind === 'video') {
      const m = $('media');
      m.muted = true; m.src = song.url; m.playbackRate = follow.base.rate || 1;
      m.currentTime = followTime();
      if (follow.base.playing) m.play().catch(() => { });
      stage.setSong(song, m);
    } else stage.setSong(song, null);
    loadingMsg = null;
  } catch (e) {
    if (tok !== follow.token) return;
    loadingMsg = null;
    stage.setSong({ kind: 'audio', title: s.title, artist: s.artist, lyrics: [] }, null);
    toast('โหลดเพลงมาแสดงไม่ได้: ' + e.message, { err: true });
  }
}
function syncFollowYt() {
  const p = follow.yt, now = performance.now();
  if (!p || now - (follow.ytSync || 0) < 1000) return;
  follow.ytSync = now;
  try {
    const st = p.getPlayerState(), t = followTime();
    if (!p.isMuted()) p.mute();
    if (follow.base.playing && (st === 2 || st === 5 || st === -1)) p.playVideo();
    if (!follow.base.playing && st === 1) p.pauseVideo();
    follow.drift = st === 1 ? p.getCurrentTime() - t : 0;
    if (st === 1 && Math.abs(follow.drift) > 1.0) p.seekTo(t, true); // ad, slow network or a seek on the Master (YouTube cannot nudge its speed finely)
    const r = follow.base.rate || 1; if (Math.abs((p.getPlaybackRate ? p.getPlaybackRate() : 1) - r) > 0.01) p.setPlaybackRate(r);
  } catch { }
}
function syncFollowMedia() {
  if (follow.song && follow.song.kind === 'yt') { syncFollowYt(); return; }
  if (!follow.song || follow.song.kind !== 'video') return;
  const m = $('media');
  if (!m.src) return;
  const t = followTime();
  if (follow.base.playing && m.paused) m.play().catch(() => { });
  if (!follow.base.playing && !m.paused) m.pause();
  const drift = m.currentTime - t; // + = video ahead of the Master
  follow.drift = drift;
  if (Math.abs(drift) > 1.5 || m.paused) { if (Math.abs(drift) > 0.35) m.currentTime = t; m.playbackRate = follow.base.rate; }
  else if (Math.abs(drift) > 0.06) m.playbackRate = follow.base.rate * (1 - Math.max(-0.06, Math.min(0.06, drift * 0.25))); // catch up gently, no jump
  else if (Math.abs(m.playbackRate - follow.base.rate) > 0.001) m.playbackRate = follow.base.rate;
}
function applySnapshot(snap, { becomeMaster, fresh, at } = {}) {
  if (becomeMaster) {
    // this device now plays the audio
    stopFollow();
    engine.setMusicVol(settings.musicVol); $('media').muted = false;
    if (fresh || !snap) { queue = LS.get('queue', []); renderQueue(); stopAll(); return; }
    queue = snap.queue || []; renderQueue();
    if (snap.fx) applyFx(snap.fx, true);
    if (snap.medley) setMedley(snap.medley, true);
    if (snap.vol != null) setMaster(snap.vol, true);
    if (snap.sf && snap.sf !== sfSel) selectSoundfont(snap.sf, { remote: true });
    if (snap.current) {
      const startAt = snap.playing ? snap.pos + 0.3 * (snap.rate || 1) : snap.pos;
      playSong(snap.current, { startAt, paused: !snap.playing, key: snap.key, rate: snap.rate, mix: snap.mix });
    } else stopAll();
    return;
  }
  if (!snap) return;
  // follower
  if (engine.kind) engine.cancel();
  engine.setMusicVol(0);
  queue = snap.queue || []; renderQueue();
  follow.base = { pos: snap.pos || 0, at: masterAt(at), playing: !!snap.playing, rate: snap.rate || 1 };
  follow.duration = snap.duration || 0;
  updateKeyRate(snap.key || 0, snap.rate || 1);
  if (snap.melodyOn !== undefined) $('btnMelody').classList.toggle('on', snap.melodyOn);
  if (snap.fx) { fx = snap.fx; if (!$('eqModal').hidden) renderEq(); }
  if (snap.sf) remoteSf = snap.sf;
  if (snap.mix) { remoteMix = snap.mix; renderMixer(); }
  if (snap.vol != null) { remoteVol = snap.vol; drawKnob(snap.vol); }
  if (snap.medley) { medleyView = snap.medley; renderMedleyBtn(); }
  remoteXf = snap.xf || null;
  const cur = snap.current;
  if (!cur) { if (follow.uid) { stopFollow(); stage.setSong(null); } current = null; loadingMsg = snap.loading || null; updateNowPlaying(null); return; }
  if (cur.uid !== follow.uid) followSong(cur);
  current = cur;
}
function onTick(d) {
  if (!follow.uid || d.uid !== follow.uid) return;
  const prevKey = shownKey;
  follow.base = { pos: d.pos, at: masterAt(d.at), playing: !!d.playing, rate: d.rate || 1 };
  if (d.key !== prevKey || d.rate !== shownRate) updateKeyRate(d.key || 0, d.rate || 1);
}
function demote() {
  // stop making sound; this device becomes a follower
  playToken++; busy = false;
  if (engine.recording) finishRecording();
  engine.cancel(); current = null; loadingMsg = null; stage.setSong(null);
  follow.uid = null;
}

/* sync light on a Copy: green = in step, yellow = catching up / just re-synced, red = nothing from the Master for 3 s */
function syncState() {
  if (!room || !room.isCopy) return null;
  const i = room.syncInfo(), drift = follow.drift || 0;
  let lvl = 'ok', txt = 'ตรงกับ Master';
  if (i.tickAge == null || i.tickAge > 3000) { lvl = 'bad'; txt = 'ไม่ได้รับข้อมูลจาก Master ' + (i.tickAge == null ? '' : Math.round(i.tickAge / 1000) + ' วินาที'); }
  else if (Date.now() - i.lastResync < 4000 || Math.abs(drift) > 0.15) { lvl = 'warn'; txt = Date.now() - i.lastResync < 4000 ? 'คิวไม่ตรง – กำลังขอข้อมูลใหม่' : 'กำลังตามให้ทัน'; }
  return { lvl, txt, drift, ...i };
}
setInterval(() => {
  const st = syncState(), dot = document.getElementById('syncDot');
  if (st && dot) { dot.className = 'sync ' + st.lvl; dot.title = st.txt; }
  const el = document.getElementById('syncInfo');
  if (st && el) el.innerHTML = `<b class="sync-${st.lvl}">● ${esc(st.txt)}</b><br>ภาพ/เนื้อร้องคลาด ${Math.round(st.drift * 1000)} ms · เน็ตไป-กลับ ${st.rtt != null ? Math.round(st.rtt) + ' ms' : 'กำลังวัด…'} · นาฬิกาต่างจาก Master ${st.offset != null ? Math.round(st.offset) + ' ms' : 'กำลังวัด…'} · ขอข้อมูลใหม่แล้ว ${st.resyncs} ครั้ง`;
}, 1000);

/* ---------------- audio permission gate (Master started remotely before anyone tapped) ---------------- */
function showAudioGate() { $('audioGate').textContent = '🔊 แตะเพื่อเปิดเสียง'; $('audioGate').hidden = false; }
async function openAudioGate() {
  $('audioGate').hidden = true; audioGateShownAt = 0;
  if (engine.kind === 'yt') { delete $('audioGate').dataset.yt; try { engine.d.yt.playVideo(); } catch { } return; }
  try { await engine.resume(); } catch { }
  const m = $('media');
  if ((engine.kind === 'audio' || engine.kind === 'video') && m.paused) m.play().catch(() => { });
}

/* ---------------- keep sound alive (iPad) ----------------
   Safari stops the page's audio by itself (notification, Bluetooth headphones reconnecting, screen lock, another app's sound)
   and does not start it again. While a song is playing: resume it at once; if Safari wants a tap, show the "tap for sound" button. */
let audioGateShownAt = 0;
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { } // play even when the iPad is set to silent
async function keepSoundAlive(why) {
  const ctx = engine.ctx;
  if (!ctx || isCopy() || !engine.kind || engine.kind === 'yt' || engine.paused) return;
  if (ctx.state === 'running') { if (!$('audioGate').hidden && audioGateShownAt) { $('audioGate').hidden = true; audioGateShownAt = 0; } return; }
  try { await ctx.resume(); } catch { }
  await new Promise((r) => setTimeout(r, 400));
  if (ctx.state !== 'running' && $('audioGate').hidden) {
    $('audioGate').textContent = '🔊 เสียงถูกระบบหยุดไว้ – แตะเพื่อเปิดเสียงต่อ';
    $('audioGate').hidden = false; audioGateShownAt = Date.now();
    console.warn('[audio] context', ctx.state, why);
  }
  const m = $('media');
  if (ctx.state === 'running' && (engine.kind === 'audio' || engine.kind === 'video') && m.paused && !engine.paused) m.play().catch(() => { });
}
setInterval(() => keepSoundAlive('watch'), 2000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepSoundAlive('visible'); });

/* ---------------- room UI ---------------- */
function renderRoom() {
  const chip = $('roomChip');
  if (!room) { chip.textContent = '…'; return; }
  const n = room.members.length;
  const off = !room.online;
  chip.className = 'roomchip' + (room.isCopy ? ' copy' : '') + (off ? ' off' : '');
  chip.innerHTML = room.isCopy
    ? `${icon('smartphone')}<span class="rc-t">Copy</span><b>${room.roomCode}</b>${n > 1 ? `<span class="cnt">${n}</span>` : ''}<i class="sync" id="syncDot"></i>`
    : `${icon('crown')}<span class="rc-t">Master</span><b>${room.roomCode}</b>${n > 1 ? `<span class="cnt">${n}</span>` : ''}`;
  chip.title = off ? 'ยังไม่ได้เชื่อมต่อระบบห้อง' : room.isCopy ? 'เครื่องนี้เป็น Copy ของห้อง ' + room.roomCode : 'รหัสเครื่องนี้ ' + room.roomCode;
  document.body.classList.toggle('is-copy', room.isCopy);
  const lostNow = room.isCopy && room.lost;
  if (lostNow && follow.base.playing) follow.base = { ...follow.base, pos: followTime(), at: performance.now(), playing: false };
  $('lostBar').hidden = !lostNow;
  if (!$('roomModal').hidden) renderRoomModal();
}
function renderRoomModal() {
  const b = $('roomBody');
  const mem = room.members.slice().sort((x, y) => (y.role === 'master') - (x.role === 'master') || (x.since || 0) - (y.since || 0));
  const list = mem.map((m) => `<li class="${m.role}">${icon(m.role === 'master' ? 'crown' : 'smartphone')} <span></span>${m.id === room.id ? ' <em>(เครื่องนี้)</em>' : ''}</li>`).join('');
  if (!room.isCopy) {
    b.innerHTML = `
      <p class="hint">เครื่องนี้เป็น <b>Master</b> เสียงเพลงออกที่เครื่องนี้ ให้เครื่องอื่นกด Copy แล้วป้อนรหัสนี้</p>
      <div class="bigcode">${room.roomCode}</div>
      <h3>เครื่องในห้อง (${mem.length})</h3><ul class="members">${list}</ul>
      <h3>เข้าห้องของเครื่องอื่น (Copy)</h3>
      <div class="row"><input id="joinCode" class="codein" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="รหัส 5 หลัก"><button id="btnJoin" class="primary">Copy</button></div>
      <p class="err" id="joinErr">${joinMsg}</p>
      <h3>ชื่อเครื่องนี้</h3>
      <div class="row"><input id="devName" class="namein" maxlength="30"><button id="btnName">บันทึก</button></div>`;
  } else {
    b.innerHTML = `
      <p class="hint">เครื่องนี้เป็น <b>Copy</b> ของห้อง <b>${room.roomCode}</b> แสดงเนื้อร้องตามเครื่อง Master (ไม่มีเสียง) และกดสั่งงานได้ทุกปุ่ม</p>
      <div class="bigcode small">${room.roomCode}</div>
      <h3>การซิงค์กับ Master</h3><p class="syncinfo" id="syncInfo">กำลังวัด…</p>
      <h3>เครื่องในห้อง (${mem.length})</h3><ul class="members">${list}</ul>
      <div class="row"><button id="btnReqMaster" class="primary"${room.pendingReq ? ' disabled' : ''}>${room.pendingReq ? 'รอ Master ตอบรับ…' : icon('crown') + ' ขอเป็น Master'}</button><button id="btnLeave">ออกจากห้อง</button></div>
      <h3>ชื่อเครื่องนี้</h3>
      <div class="row"><input id="devName" class="namein" maxlength="30"><button id="btnName">บันทึก</button></div>`;
  }
  b.querySelectorAll('.members li span').forEach((sp, i) => (sp.textContent = mem[i].name || 'อุปกรณ์'));
  $('devName').value = room.name;
  $('btnName').onclick = () => { const v = $('devName').value.trim(); if (v) { room.setName(v); toast('บันทึกชื่อเครื่องแล้ว'); } };
  if (!room.isCopy) {
    const jc = $('joinCode');
    jc.oninput = () => { jc.value = jc.value.replace(/\D/g, '').slice(0, 5); };
    jc.onkeydown = (e) => { if (e.key === 'Enter') $('btnJoin').click(); e.stopPropagation(); };
    $('btnJoin').onclick = async () => {
      const code = jc.value;
      $('btnJoin').disabled = true; joinMsg = 'กำลังค้นหาเครื่อง ' + code + '…'; $('joinErr').textContent = joinMsg;
      try { const m = await room.joinCopy(code); joinMsg = ''; toast('เข้าห้อง ' + room.roomCode + ' แล้ว (Master: ' + (m.name || '') + ')'); }
      catch (e) { joinMsg = e.message; }
      if (!$('roomModal').hidden) renderRoomModal();
    };
  } else {
    $('btnReqMaster').onclick = () => { room.requestMaster(); renderRoomModal(); };
    $('btnLeave').onclick = async () => { await room.leave(); toast('ออกจากห้องแล้ว เครื่องนี้เป็น Master รหัส ' + room.code); renderRoomModal(); };
  }
}
let reqFrom = null, joinMsg = '';
function onRequest(fromId, fromName) {
  reqFrom = fromId;
  $('reqText').textContent = `${fromName || 'อุปกรณ์'} ขอเป็นเครื่อง Master`;
  $('reqModal').hidden = false;
}
async function startRoom() {
  room = new Room({
    snapshot, applySnapshot, tick: onTick, demote,
    onCmd: (a, args, fromName) => exec(a, args, fromName),
    onChange: renderRoom, onRequest,
    onDenied: () => toast('เครื่อง Master ไม่อนุญาต', { err: true }),
    onDrum: (d) => drumLocal(d.n, d.v),
    onDj: (d) => djLocal(d),
    onOther: (e) => { if (e === 'pl') loadPlaylists(true); if (e === 'fav') loadFavs(true); },
    onCmdFailed: () => toast('ส่งคำสั่งถึงเครื่อง Master ไม่สำเร็จ กำลังเชื่อมต่อใหม่… ลองกดอีกครั้ง', { err: true, ms: 5000 }),
  });
  window.__karaoke = { kit, get hifi() { return hifi; }, get hifiDsp() { return hifiDsp; }, sampler, get djBus() { return djBus; }, get voiceFx() { return voiceFx; }, engine, stage, followTime, get library() { return library; }, get medley() { return medley; }, room, act, snapshot, get queue() { return queue; }, get follow() { return follow; }, get current() { return current; }, log: [] };
  renderRoom();
  try { await room.start(); }
  catch (e) { toast('ระบบห้องใช้ไม่ได้ตอนนี้ – ใช้งานเครื่องเดียวได้ตามปกติ (' + e.message + ')', { err: true, ms: 7000 }); }
  renderRoom();
}

let wakeLock = null, wakeBusy = false;
async function keepAwake(on) {
  if (wakeBusy) return; wakeBusy = true;
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { } finally { wakeBusy = false; }
}
/* keep the screen on while it matters: playing, following a playing Master, or in a room with other devices
   (an iPad that dims and locks stops the page, drops out of the room and the others wait for it) */
function wantAwake() {
  if (isCopy() || jobActive || hifiActive) return true;
  if (engine.kind && !engine.paused) return true;
  return !!(room && room.members && room.members.length > 1);
}
setInterval(() => keepAwake(wantAwake()), 5000);
document.addEventListener('pointerdown', () => { if (!wakeLock && wantAwake()) keepAwake(true); }, { passive: true }); // Safari may need a tap first

/* ---------------- mic + recording ---------------- */
let micOn = false;
async function toggleMic(force) {
  const want = force ?? !micOn;
  if (want) {
    try { await engine.resume(); await engine.enableMic(settings.micDevice); micOn = true; }
    catch (e) { toast('เปิดไมค์ไม่ได้: ' + e.message, { err: true }); micOn = false; }
  } else { engine.disableMic(); micOn = false; }
  $('btnMic').classList.toggle('on', micOn);
  const pw = document.getElementById('scPower'); if (pw) pw.classList.toggle('on', micOn);
}
async function toggleRecord() {
  if (engine.recording) return finishRecording();
  if (!micOn) await toggleMic(true);
  if (!micOn) return;
  engine.startRecording();
  $('btnRec').classList.add('on'); $('btnRec').textContent = '■ หยุดอัด';
  stage.showOsd('เริ่มอัดเสียง');
}
async function finishRecording() {
  const title = current ? current.title : 'อัดเสียง';
  $('btnRec').classList.remove('on'); $('btnRec').textContent = '● อัดเสียง';
  const blob = await engine.stopRecording();
  if (!blob || blob.size < 2000) return;
  const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
  const stamp = new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-').slice(0, 16);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${title.replace(/[\\/:*?"<>|]/g, ' ')} ${stamp}.${ext}`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('บันทึกเสียงร้องแล้ว (ดูในโฟลเดอร์ดาวน์โหลด)', { ms: 6000 });
}

/* ---------------- backgrounds ---------------- */
function pickBackground() { stage.bg = null; }

/* ---------------- second screen + fullscreen ---------------- */
let tvCtx = null;
function toggleTV() {
  if (tv && !tv.closed) { tv.close(); tv = null; tvCtx = null; return; }
  tv = window.open('stage.html', 'karaoke-tv', 'popup,width=960,height=540');
  if (!tv) return toast('เบราว์เซอร์บล็อกหน้าต่างใหม่ – อนุญาต pop-up ก่อน', { err: true });
  const hook = () => {
    if (!tv || tv.closed) return;
    const c = tv.document.getElementById('c');
    if (!c) return setTimeout(hook, 100);
    tvCtx = c.getContext('2d');
    tv.addEventListener('keydown', onKey);
    tv.addEventListener('pagehide', () => { tvCtx = null; tv = null; });
    loop();
  };
  setTimeout(hook, 150);
}
function toggleFull() {
  const box = $('previewBox');
  if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (box.classList.contains('pseudo-full')) { box.classList.remove('pseudo-full'); return; }
  const req = box.requestFullscreen || box.webkitRequestFullscreen;
  if (req) {
    Promise.resolve(req.call(box)).then(() => { try { screen.orientation.lock('landscape').catch(() => { }); } catch { } }).catch(() => box.classList.add('pseudo-full'));
  } else box.classList.add('pseudo-full');
}

/* ---------------- render loop ---------------- */
let pvCtx, seeking = false, loopId = 0;
/* display time: smooth, and never moves backwards unless it is a real seek (> 1.5 s) or a new song */
let sm = { key: null, out: 0, at: 0 };
function smoothTime(raw, key, playing, rate) {
  const now = performance.now();
  if (key !== sm.key || !playing || !isFinite(raw)) { sm = { key, out: raw, at: now }; return raw; }
  const pred = sm.out + ((now - sm.at) / 1000) * (rate || 1);
  let out;
  if (raw < sm.out - 1.5 || raw > pred + 1.5) out = raw; // seek / jump
  else out = Math.max(sm.out, Math.min(pred + (raw - pred) * 0.15, raw + 0.12)); // follow the audio, never step back, never run far ahead
  sm.out = out; sm.at = now;
  return out;
}
function loop() {
  const id = ++loopId;
  const tick = () => {
    if (id !== loopId) return;
    const copy = isCopy();
    const t = copy ? smoothTime(followTime(), 'f' + follow.uid, follow.base.playing, follow.base.rate)
      : smoothTime(engine.time, engine.kind ? 'm' + playToken + (engine.d && engine.d.name) : null, engine.kind && !engine.paused, engine.rate);
    if (copy) syncFollowMedia();
    guitarTick();
    { const yt = !!(stage.song && stage.song.kind === 'yt'); if ($('btnLyr').hidden === yt) $('btnLyr').hidden = !yt; }
    { const yt = settings.showTitle && stage.song && stage.song.kind === 'yt'; const pill = $('ytPill'); if (pill.hidden === !!yt) pill.hidden = !yt; if (yt && pill.dataset.id !== stage.song.id) { pill.dataset.id = stage.song.id; pill.innerHTML = `<b>♪</b><span></span><em></em>`; pill.querySelector('span').textContent = stage.song.title || ''; pill.querySelector('em').textContent = stage.song.artist || ''; } }
    fitPreview();
    // smooth mode: draw the stage at 30 fps while a song plays, leaving the phone's CPU to the sound
    const nowF = performance.now(), capF = smoothOn && engine.kind && !engine.paused;
    if (capF && nowF - (loop.lastDraw || 0) < 31) { const raf2 = tv && !tv.closed ? tv.requestAnimationFrame.bind(tv) : requestAnimationFrame; raf2(tick); return; }
    loop.lastDraw = nowF;
    stage.draw(t, { showTitle: settings.showTitle, loading: loadingMsg, recording: engine.recording, idleHint: be ? (coarse ? 'แตะเพลงเพื่อเข้าคิว' : 'เลือกเพลงแล้วกด Enter เพื่อเข้าคิว') : 'ยังไม่ได้เชื่อมต่อคลังเพลง' });
    pvCtx.drawImage(stage.canvas, 0, 0, pvCtx.canvas.width, pvCtx.canvas.height);
    if (tvCtx) tvCtx.drawImage(stage.canvas, 0, 0, W, H);
    if (!seeking) {
      const d = copy ? (follow.song?.duration || follow.duration || 0) : (engine.duration || current?.duration || 0);
      $('seek').value = d ? Math.round((t / d) * 1000) : 0;
      $('tCur').textContent = fmt(t); $('tDur').textContent = fmt(d);
    }
    { const playing = !!(copy ? follow.base.playing && follow.uid : engine.kind && !engine.paused); const b = $('btnPlay'); if (b.dataset.st !== String(playing)) { b.dataset.st = String(playing); b.innerHTML = icon(playing ? 'pause' : 'play'); } }
    panelTick(t, copy);
    if (!copy) medleyCheck(t);
    const raf = tv && !tv.closed ? tv.requestAnimationFrame.bind(tv) : requestAnimationFrame;
    raf(tick);
  };
  tick();
}
function sizePreview() {
  // render the preview at device resolution (sharper on phones/retina)
  const c = $('preview'); const r = c.getBoundingClientRect();
  if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(480, Math.min(1920, Math.round(r.width * dpr)));
  if (Math.abs(c.width - w) > 8) { c.width = w; c.height = Math.round((w * 9) / 16); }
}

/* ---------------- keyboard ---------------- */
function onKey(e) {
  const inSearch = document.activeElement === $('q');
  if (['settings', 'connect', 'songMenu', 'roomModal', 'reqModal', 'qMenu', 'askModal', 'plPick', 'eqModal', 'mixerModal', 'medleyModal', 'addModal', 'djEdit'].some((id) => !$(id).hidden)) { if (e.key === 'Escape') closeModals(); return; }
  if (!$('djModal').hidden) { djKey(e); return; }
  if (!$('drumModal').hidden) { drumKey(e); return; }
  const k = e.key;
  const fn = { F2: () => act('next'), F4: () => act('key', { d: -1 }), F5: () => act('key', { d: 1 }), F6: () => act('rate', { d: -0.05 }), F7: () => act('rate', { d: 0.05 }), F8: () => act('melody'), F9: () => act('rec'), F10: () => toggleTV(), F11: () => toggleFull() }[k];
  if (fn) { e.preventDefault(); fn(); return; }
  if (k === 'Escape') { e.preventDefault(); if (inSearch && $('q').value) { $('q').value = ''; applyFilter(); } else act('stop'); return; }
  if (k === 'ArrowDown') { e.preventDefault(); setSel(sel + 1); return; }
  if (k === 'ArrowUp') { e.preventDefault(); setSel(sel - 1); return; }
  if (k === 'PageDown') { e.preventDefault(); setSel(sel + 15); return; }
  if (k === 'PageUp') { e.preventDefault(); setSel(sel - 15); return; }
  if (k === 'Enter') { e.preventDefault(); if (coarse && inSearch) { $('q').blur(); return; } if (view[sel]) act('add', { song: slim(view[sel]), now: e.ctrlKey, next: e.shiftKey }); return; }
  if (k === ' ' && !inSearch) { e.preventDefault(); act('pause'); return; }
  if (k === 'Delete' && !inSearch && qSel >= 0 && queue[qSel]) { act('remove', { uid: queue[qSel].uid }); qSel = Math.min(qSel, queue.length - 2); return; }
  if (!inSearch && k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) $('q').focus();
}

/* ---------------- settings ---------------- */
function closeModals() { for (const id of ['settings', 'songMenu', 'roomModal', 'qMenu', 'plPick', 'eqModal', 'mixerModal', 'medleyModal', 'drumModal', 'addModal', 'djModal', 'djEdit']) $(id).hidden = true; if (!$('askModal').hidden) $('askCancel').click(); if (be) $('connect').hidden = true; }
async function openSettings() {
  $('selTheme').value = settings.theme; $('chkAutoNext').checked = settings.autoNext; $('chkYtInAll').checked = settings.ytInAll; $('chkMonitor').checked = settings.monitorMic;
  renderSfSelect();
  $('appVer').textContent = APP_VERSION;
  renderWallpapers(); $('chkShowTitle').checked = settings.showTitle; $('chkWpShuffle').checked = settings.wpShuffle; $('wpPool').value = settings.wpPool; $('wpFx').value = settings.imgFx; $('wpDrive').checked = settings.wpDrive; syncWpDrive(false); $('chkGroupDup').checked = settings.groupDup; $('chkPreload').checked = settings.preload; $('selSmooth').value = smoothPref; $('smoothInfo').textContent = smoothOn ? 'ตอนนี้: เปิด (บัฟเฟอร์เสียงใหญ่ขึ้น ภาพ 30 เฟรม/วินาที ขณะเล่น)' : 'ตอนนี้: ปิด';
  { let groups = 0, extra = 0; for (const n of dupCount.values()) if (n > 1) { groups++; extra += n - 1; }
    $('dupInfo').textContent = groups ? `พบเพลงชื่อและศิลปินซ้ำกัน ${groups.toLocaleString()} เพลง (เวอร์ชันเพิ่ม ${extra.toLocaleString()} ไฟล์ เช่น ต่างค่าย ต่างชนิดไฟล์ หรืออัปโหลดซ้ำ)` : 'ไม่พบเพลงซ้ำ'; }
  renderLibs(); renderYtChannels();
  const st = await storageInfo();
  $('cacheInfo').textContent = st ? `ใช้ไปแล้ว ${fmtMB(st.used)}${st.quota ? ' จาก ' + fmtMB(st.quota) : ''}` : '';
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    $('selMic').innerHTML = '<option value="">ไมค์เริ่มต้นของเครื่อง</option>' + devs.map((d, i) => `<option value="${d.deviceId}">${d.label || 'ไมค์ ' + (i + 1)}</option>`).join('');
    $('selMic').value = settings.micDevice || '';
  } catch { }
  $('settings').hidden = false;
}

let engineError = null, sfPromise = null;
async function loadDefaultSf() {
  if (!engine.decks || !engine.midiReady) return false;
  for (let k = 0; k < 3; k++) {
    try {
      const buf = await fetchSoundfont();
      await engine.loadSoundfont(buf);
      sfLoaded = 'default';
      if (/เสียงดนตรี/.test(loadingMsg || '')) loadingMsg = null; // background download finished
      return true;
    } catch (e) {
      console.error('soundfont', e);
      if (/เสียงดนตรี/.test(loadingMsg || '')) loadingMsg = null;
      if (k === 2) { toast('โหลดชุดเสียง MIDI ไม่สำเร็จ: ' + e.message + ' (จะลองใหม่เมื่อเล่นเพลง MIDI)', { err: true, ms: 8000 }); return false; }
      await new Promise((r) => setTimeout(r, 3000 * (k + 1)));
    }
  }
  return false;
}
/** before playing: make sure the engine (and for MIDI, the soundfont) is ready; retries what failed */
async function ensureEngine(kind) {
  if (!engine.decks) throw new Error('เครื่องเสียงยังไม่พร้อม: ' + (engineError || 'ไม่ทราบสาเหตุ') + ' – ลองรีเฟรชหน้าเว็บ');
  if (kind !== 'midi' || engine.sfReady) return;
  if (!engine.midiReady) throw new Error('เครื่องนี้เล่นเพลง MIDI ไม่ได้ (' + (engine.midiError || 'ไม่รองรับ') + ')');
  loadingMsg = 'กำลังโหลดเสียงดนตรี…';
  let ok = await sfPromise;
  if (!ok && !engine.sfReady) { sfPromise = loadDefaultSf(); ok = await sfPromise; }
  if (!engine.sfReady) throw new Error('ชุดเสียง MIDI ยังโหลดไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
}
async function fetchSoundfont() {
  const r = await fetch('GeneralUser-GS.sf2');
  if (!r.ok) throw new Error('โหลดชุดเสียงไม่ได้ (' + r.status + ')');
  const total = +r.headers.get('content-length') || 32319396;
  if (!r.body || !r.body.getReader) return r.arrayBuffer();
  const rd = r.body.getReader(); const chunks = []; let got = 0;
  for (; ;) {
    const { done, value } = await rd.read(); if (done) break;
    chunks.push(value); got += value.length;
    loadingMsg = `กำลังโหลดเสียงดนตรี… ${Math.min(100, Math.round((got / total) * 100))}%`;
  }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  return buf.buffer;
}

/* ---------------- MIDI self test: plays a short chord through this device's synth and listens to the output ---------------- */
async function midiSelfTest() {
  const out = $('midiTestOut'); out.hidden = false;
  const L = [], ok = (b) => (b ? '✅' : '❌');
  out.textContent = 'กำลังตรวจ…';
  try { await engine.resume(); } catch { }
  const ctx = engine.ctx;
  L.push(`เวอร์ชันโปรแกรม ${APP_VERSION} · ${/Android/i.test(navigator.userAgent) ? 'Android' : /iPad|iPhone|Mac/i.test(navigator.userAgent) ? 'Apple' : 'คอมพิวเตอร์'} · ${(navigator.userAgent.match(/(Chrome|Firefox|Version)\/[\d.]+/) || [''])[0]}`);
  L.push(`${ok(ctx && ctx.state === 'running')} ระบบเสียง: ${ctx ? ctx.state + ' · ' + ctx.sampleRate + ' Hz' : 'ยังไม่พร้อม (' + (engineError || '-') + ')'}`);
  L.push(`${ok(engine.midiReady)} ตัวสังเคราะห์เสียง MIDI: ${engine.midiReady ? 'พร้อม' : 'โหลดไม่ได้ – ' + (engine.midiError || '')}`);
  L.push(`${ok(engine.sfReady)} ชุดเสียง: ${engine.sfReady ? sfLabel(sfLoaded || 'default') : 'ยังไม่ได้โหลด'}${sfSel !== (sfLoaded || 'default') ? ' (ที่เลือกไว้: ' + sfLabel(sfSel) + ')' : ''}`);
  L.push(`${ok(!isCopy())} บทบาทเครื่อง: ${isCopy() ? 'Copy – เสียงดนตรีออกที่เครื่อง Master เท่านั้น ถ้าต้องการให้เสียงออกเครื่องนี้ ให้ออกจากห้องหรือขอเป็น Master' : 'Master / ใช้เครื่องเดียว'}`);
  L.push(`${ok(settings.musicVol > 0.05)} ระดับเสียงดนตรี: ${Math.round(settings.musicVol * 100)}%`);
  const muted = engine.mix ? engine.mix.mute.filter(Boolean).length : 0;
  L.push(`${ok(muted < 16)} ช่องเสียงที่ปิดอยู่ (มิกเซอร์): ${muted}/16`);
  let peak = 0;
  if (engine.sfReady && ctx) {
    const syn = engine.decks[0].synth, an = ctx.createAnalyser(); an.fftSize = 2048; engine.musicGain.connect(an);
    const busy = engine.kind === 'midi' && engine.d && engine.d.seq && !engine.d.seq.paused;
    const d = new Float32Array(2048);
    try {
      if (!busy) { syn.programChange(0, 0); syn.noteOn(0, 60, 110); syn.noteOn(0, 64, 110); syn.noteOn(0, 67, 110); }
      for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 80)); an.getFloatTimeDomainData(d); for (const v of d) peak = Math.max(peak, Math.abs(v)); }
    } finally { if (!busy) { try { syn.noteOff(0, 60); syn.noteOff(0, 64); syn.noteOff(0, 67); } catch { } } try { engine.musicGain.disconnect(an); } catch { } }
    L.push(`${ok(peak > 0.005)} ทดลองเล่นคอร์ด C: ${peak > 0.005 ? 'มีสัญญาณเสียงออก (ระดับ ' + peak.toFixed(2) + ')' : 'ไม่มีสัญญาณเสียงออกจากตัวสังเคราะห์'}${busy ? ' (วัดจากเพลงที่กำลังเล่น)' : ''}`);
  }
  const bad = L.filter((l) => l.startsWith('❌')).length;
  L.push('');
  L.push(bad ? 'พบปัญหา: ลองกด “รีเซ็ตเสียง MIDI” แล้วตรวจอีกครั้ง ถ้ายังไม่หาย ถ่ายภาพหน้านี้ส่งให้ผู้ดูแล' : peak > 0.005 ? 'ฝั่งโปรแกรมปกติ ถ้ายังไม่ได้ยิน: ตรวจเสียงมือถือ (ปุ่มเพิ่มเสียง โหมดเงียบ บลูทูธที่ต่ออยู่)' : 'ตรวจครบแล้ว');
  out.textContent = L.join('\n');
  return { peak, bad };
}

/* ---------------- iOS media unlock ---------------- */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let unlocked = false;
function unlockMedia() {
  if (engine.ctx) engine.resume();
  if (unlocked) return; unlocked = true;
  if (engine.decks) engine.unlockMedia(SILENT);
  else { const m = $('media'); if (!m.src) { m.src = SILENT; m.play().then(() => { if (!engine.kind) { m.pause(); m.removeAttribute('src'); m.load(); } }).catch(() => { }); } }
}


/* ---------------- ask / confirm dialog ---------------- */
function ask(title, text, { input = null, ok = 'ตกลง', danger = false } = {}) {
  return new Promise((res) => {
    $('askTitle').textContent = title; $('askText').textContent = text || '';
    const inp = $('askInput');
    inp.hidden = input === null; inp.value = input || '';
    $('askOk').textContent = ok; $('askOk').classList.toggle('danger', danger);
    $('askModal').hidden = false;
    if (input !== null) setTimeout(() => inp.focus(), 50);
    const done = (v) => { $('askModal').hidden = true; $('askOk').onclick = $('askCancel').onclick = null; inp.onkeydown = null; res(v); };
    $('askOk').onclick = () => done(input === null ? true : inp.value.trim() || null);
    $('askCancel').onclick = () => done(input === null ? false : null);
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('askOk').click(); if (e.key === 'Escape') $('askCancel').click(); };
  });
}

/* ---------------- queue item menu ---------------- */
let qMenuItem = null;
function openQueueMenu(s, i) {
  qMenuItem = s;
  $('qmTitle').textContent = `${i + 1}. ${s.title}`;
  $('qmSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
  $('qmNext').disabled = i === 0;
  $('qMenu').hidden = false;
}

/* ---------------- EQ / mic effects ---------------- */
const EQ_PRESETS = {
  flat: ['ปกติ', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  bass: ['เบสหนัก', [7, 6, 4, 2, 0, 0, 0, 0, 1, 1]],
  bright: ['เสียงใส', [-1, -1, 0, 0, 0, 1, 3, 4, 5, 5]],
  luktung: ['ลูกทุ่ง / หมอลำ', [5, 4, 2, 0, -1, 1, 3, 3, 2, 1]],
  room: ['ห้องคาราโอเกะ', [4, 3, 1, -1, -2, 0, 2, 3, 3, 2]],
  small: ['ลำโพงเล็ก / มือถือ', [-6, -3, 1, 3, 3, 2, 1, 1, 2, 2]],
  vocal: ['เน้นเสียงร้อง', [-2, -2, -1, 1, 3, 4, 3, 2, 0, -1]],
};
const FX_DEFAULT = { bands: EQ_PRESETS.flat[1].slice(), preset: 'flat', micLow: 0, micMid: 0, micHigh: 0, reverb: 0.15 };
let fx = { ...FX_DEFAULT, ...LS.get('fx', {}) };
let userPresets = LS.get('eqPresets', {});
function applyFx(f, local) {
  fx = { ...fx, ...f, bands: (f.bands || fx.bands).slice(0, 10) };
  if (local) {
    LS.set('fx', fx);
    engine.setEq(fx.bands);
    engine.setMicEq({ low: fx.micLow, mid: fx.micMid, high: fx.micHigh });
    engine.setReverb(fx.reverb);
  }
  if (!$('eqModal').hidden) renderEq();
}
let fxTimer = null, fxPending = null;
function changeFx(patch) {
  fx = { ...fx, ...patch };
  if (!isCopy()) { applyFx(fx, true); room && room.stateChanged(); return; }
  // throttle remote updates while dragging sliders
  fxPending = { ...fx };
  if (!fxTimer) fxTimer = setTimeout(() => { fxTimer = null; act('fx', fxPending); }, 150);
}
function renderEq() {
  $('eqWhere').textContent = isCopy() ? 'กำลังปรับเสียงของเครื่อง Master (เสียงออกที่เครื่องนั้น)' : 'ปรับเสียงที่ออกจากเครื่องนี้ และเครื่อง Copy ในห้องปรับให้ได้';
  const opts = Object.entries(EQ_PRESETS).map(([k, [n]]) => `<option value="${k}">${n}</option>`)
    .concat(Object.keys(userPresets).map((n) => `<option value="u:${encodeURIComponent(n)}">★ ${n.replace(/</g, '&lt;')}</option>`));
  if (fx.preset === 'custom') opts.push('<option value="custom">ปรับเอง</option>');
  $('eqPreset').innerHTML = opts.join('');
  $('eqPreset').value = fx.preset;
  $('eqDelPreset').hidden = !String(fx.preset).startsWith('u:');
  const box = $('eqBands');
  if (!box.children.length) {
    box.innerHTML = EQ_FREQS.map((f, i) => `<div class="eqband"><output id="eqv${i}"></output><input type="range" min="-12" max="12" step="1" id="eq${i}" aria-label="${f} Hz"><span>${f >= 1000 ? f / 1000 + 'k' : f}</span></div>`).join('');
    EQ_FREQS.forEach((f, i) => {
      $('eq' + i).addEventListener('input', (e) => {
        const bands = fx.bands.slice(); bands[i] = +e.target.value;
        $('eqv' + i).textContent = (bands[i] > 0 ? '+' : '') + bands[i];
        changeFx({ bands, preset: 'custom' });
        if ($('eqPreset').value !== 'custom') renderEq();
      });
    });
  }
  fx.bands.forEach((v, i) => { $('eq' + i).value = v; $('eqv' + i).textContent = (v > 0 ? '+' : '') + v; });
  const setR = (id, v, fmtv) => { $(id).value = v; $(id + 'V').textContent = fmtv(v); };
  const db = (v) => (v > 0 ? '+' : '') + v + ' dB';
  setR('micLow', fx.micLow, db); setR('micMid', fx.micMid, db); setR('micHigh', fx.micHigh, db);
  setR('reverb', Math.round(fx.reverb * 100), (v) => v + '%');
  setR('echo2', Math.round(settings.echo * 100), (v) => v + '%');
  setR('micVol', Math.round(settings.micVol * 100), (v) => v + '%');
  $('echo2').disabled = isCopy();
}
function wireEq() {
  $('btnEq').onclick = () => { renderEq(); $('eqModal').hidden = false; };
  $('eqPreset').onchange = (e) => {
    const v = e.target.value;
    if (v === 'custom') return;
    const bands = v.startsWith('u:') ? userPresets[decodeURIComponent(v.slice(2))] : EQ_PRESETS[v][1];
    changeFx({ bands: bands.slice(), preset: v }); renderEq();
  };
  $('eqReset').onclick = () => { changeFx({ ...FX_DEFAULT, bands: FX_DEFAULT.bands.slice() }); renderEq(); };
  $('eqSave').onclick = async () => {
    const name = await ask('บันทึกค่า EQ', 'ตั้งชื่อค่าที่ปรับไว้ (เก็บไว้ในเครื่องนี้)', { input: '', ok: 'บันทึก' });
    if (!name) return;
    userPresets[name] = fx.bands.slice(); LS.set('eqPresets', userPresets);
    changeFx({ preset: 'u:' + encodeURIComponent(name) }); renderEq(); toast('บันทึกค่า EQ "' + name + '" แล้ว');
  };
  $('eqDelPreset').onclick = async () => {
    const name = decodeURIComponent(String(fx.preset).slice(2));
    if (!(await ask('ลบค่า EQ', `ลบค่า "${name}" ?`, { ok: 'ลบ', danger: true }))) return;
    delete userPresets[name]; LS.set('eqPresets', userPresets); changeFx({ preset: 'custom' }); renderEq();
  };
  const mic = (id, key, scale = 1) => $(id).addEventListener('input', (e) => { changeFx({ [key]: +e.target.value / scale }); renderEq(); });
  mic('micLow', 'micLow'); mic('micMid', 'micMid'); mic('micHigh', 'micHigh'); mic('reverb', 'reverb', 100);
  $('echo2').addEventListener('input', (e) => { const v = +e.target.value / 100; save('echo', v); engine.setEcho(v); $('echo').value = v * 100; renderEq(); });
}

/* ---------------- playlists ---------------- */
let playlists = LS.get('playlists', []), plName = LS.get('plName', '');
const curPl = () => playlists.find((p) => p.name === plName) || null;
function playlistSongs() {
  const pl = curPl(); if (!pl) return [];
  const m = new Map(library.map((s) => [s.id, s]));
  return pl.items.map((x) => m.get(x.id) || (String(x.id).startsWith('yt:') ? indexSong(ytSong({ v: x.id.slice(3), title: x.title, channel: x.artist })) : null)).filter(Boolean);
}
function renderPlBar() {
  if (!curPl() && playlists.length) { plName = playlists[0].name; LS.set('plName', plName); }
  $('plSel').innerHTML = playlists.length
    ? playlists.map((p) => `<option>${p.name.replace(/</g, '&lt;')}</option>`).join('')
    : '<option value="">ยังไม่มี Playlist</option>';
  $('plSel').value = plName;
  $('plSel').querySelectorAll('option').forEach((o, i) => { if (playlists[i]) o.textContent = `${playlists[i].name} (${playlists[i].items.length})`; });
  for (const id of ['plQueue', 'plShuffle', 'plRename', 'plDelete']) $(id).disabled = !curPl();
}
async function loadPlaylists(quiet) {
  if (!be) return;
  try { playlists = await be.playlists(); }
  catch (e) { if (!quiet) toast(e.message, { err: true, ms: 7000 }); }
  renderPlBar();
  if (filter === 'pl') applyFilter();
}
async function savePlaylist(name, items) {
  await be.post('plSet', { name, items: items.map((x) => ({ id: x.id, title: x.title, artist: x.artist, code: x.code })), by: room ? room.name : '' });
  const p = playlists.find((x) => x.name === name);
  if (p) p.items = items; else playlists.push({ name, items, by: room ? room.name : '' });
  LS.set('playlists', playlists);
  renderPlBar(); if (filter === 'pl') applyFilter();
  room && room.send('pl', {});
}
async function openPlPicker(song) {
  menuSong = song;
  $('ppSong').textContent = song.title + (song.artist ? ' – ' + song.artist : '');
  const draw = () => {
    $('ppList').innerHTML = '';
    playlists.forEach((p) => {
      const b = document.createElement('button');
      const has = p.items.some((x) => x.id === song.id);
      b.innerHTML = `<span></span><small>${has ? '✓ มีแล้ว' : p.items.length + ' เพลง'}</small>`;
      b.querySelector('span').textContent = p.name;
      b.disabled = has;
      b.onclick = async () => {
        b.disabled = true;
        try { await savePlaylist(p.name, [...p.items, song]); toast(`เพิ่ม "${song.title}" ลง ${p.name} แล้ว`); $('plPick').hidden = true; }
        catch (e) { toast('บันทึกไม่ได้: ' + e.message, { err: true, ms: 7000 }); b.disabled = false; }
      };
      $('ppList').append(b);
    });
  };
  draw();
  $('ppNew').value = '';
  $('plPick').hidden = false;
  loadPlaylists(true).then(draw);
}
function wirePlaylists() {
  $('plSel').onchange = (e) => { plName = e.target.value; LS.set('plName', plName); applyFilter(); };
  const queueAll = (shuffle) => {
    const songs = playlistSongs().map(slim);
    if (!songs.length) return toast('Playlist นี้ยังไม่มีเพลง', { err: true });
    if (shuffle) for (let i = songs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [songs[i], songs[j]] = [songs[j], songs[i]]; }
    act('addMany', { songs });
    if (isCopy()) toast(`ส่ง ${songs.length} เพลงเข้าคิวแล้ว`);
  };
  $('plQueue').onclick = () => queueAll(false);
  $('plShuffle').onclick = () => queueAll(true);
  $('plNew').onclick = async () => {
    const name = await ask('สร้าง Playlist', 'ตั้งชื่อ เช่น สงกรานต์, ปีใหม่, งานเลี้ยงครู', { input: '', ok: 'สร้าง' });
    if (!name) return;
    if (playlists.some((p) => p.name === name)) return toast('มี Playlist ชื่อนี้แล้ว', { err: true });
    try { await savePlaylist(name, []); plName = name; LS.set('plName', name); renderPlBar(); applyFilter(); toast('สร้าง Playlist "' + name + '" แล้ว'); }
    catch (e) { toast('สร้างไม่ได้: ' + e.message, { err: true, ms: 7000 }); }
  };
  $('plRename').onclick = async () => {
    const pl = curPl(); if (!pl) return;
    const to = await ask('เปลี่ยนชื่อ Playlist', '', { input: pl.name, ok: 'บันทึก' });
    if (!to || to === pl.name) return;
    try { await be.post('plRename', { from: pl.name, to }); pl.name = to; plName = to; LS.set('plName', to); LS.set('playlists', playlists); renderPlBar(); room && room.send('pl', {}); }
    catch (e) { toast(e.message, { err: true, ms: 7000 }); }
  };
  $('plDelete').onclick = async () => {
    const pl = curPl(); if (!pl) return;
    if (!(await ask('ลบ Playlist', `ลบ "${pl.name}" (${pl.items.length} เพลง) ? ทุกเครื่องจะไม่เห็น Playlist นี้อีก`, { ok: 'ลบ', danger: true }))) return;
    try { await be.post('plDelete', { name: pl.name }); playlists = playlists.filter((p) => p !== pl); plName = ''; LS.set('playlists', playlists); renderPlBar(); applyFilter(); room && room.send('pl', {}); }
    catch (e) { toast(e.message, { err: true, ms: 7000 }); }
  };
  $('ppCreate').onclick = async () => {
    const name = $('ppNew').value.trim(); if (!name) return;
    if (playlists.some((p) => p.name === name)) return toast('มี Playlist ชื่อนี้แล้ว', { err: true });
    try { await savePlaylist(name, [menuSong]); toast(`สร้าง "${name}" และเพิ่มเพลงแล้ว`); $('plPick').hidden = true; }
    catch (e) { toast('บันทึกไม่ได้: ' + e.message, { err: true, ms: 7000 }); }
  };
  $('ppNew').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('ppCreate').click(); };
}

/* ---------------- SoundFonts (default / Google Drive / this device) ---------------- */
let sfSel = LS.get('sfSel', LS.get('sf', '') === 'custom' ? 'custom' : 'default');
let sfLoaded = null, remoteSf = null, sfBusy = null;
const driveSoundfonts = () => LS.get('sfList', []) || [];
function sfLabel(sel) {
  if (sel === 'default') return 'มาตรฐาน – GeneralUser GS (32 MB)';
  if (sel === 'custom') return 'ไฟล์ที่เลือกเองในเครื่องนี้';
  const f = driveSoundfonts().find((x) => 'drive:' + x.id === sel);
  return f ? `${f.name} (${fmtMB(f.size)}) – Google Drive` : 'SoundFont จาก Drive';
}
function renderSfSelect() {
  const cur = isCopy() ? (remoteSf || 'default') : sfSel;
  const opts = [['default', sfLabel('default')], ...driveSoundfonts().map((f) => ['drive:' + f.id, sfLabel('drive:' + f.id)])];
  if (cur === 'custom' || LS.get('sf', '') === 'custom') opts.push(['custom', sfLabel('custom')]);
  $('selSf').innerHTML = opts.map(([v, n]) => `<option value="${v}"></option>`).join('');
  $('selSf').querySelectorAll('option').forEach((o, i) => (o.textContent = opts[i][1]));
  $('selSf').value = cur;
  $('sfInfo').textContent = isCopy() ? 'แสดงชุดเสียงของเครื่อง Master – เลือกเพื่อเปลี่ยนที่เครื่อง Master' : (sfLoaded === cur ? 'กำลังใช้: ' + sfLabel(cur) : 'กำลังเตรียม…');
}
async function selectSoundfont(sel, { remote = false } = {}) {
  if (isCopy()) { act('sf', { sel }); remoteSf = sel; renderSfSelect(); return; }
  if (sel === sfLoaded) { sfSel = sel; LS.set('sfSel', sel); return; }
  let buf;
  const prev = loadingMsg;
  try {
    if (sel === 'default') buf = await fetchSoundfont();
    else if (sel === 'custom') {
      const c = await caches.open('karaoke-app-user'); const r = await c.match('/custom-soundfont');
      if (!r) throw new Error('ไม่มีไฟล์ที่เลือกไว้ในเครื่องนี้');
      buf = await r.arrayBuffer();
    } else {
      const f = driveSoundfonts().find((x) => 'drive:' + x.id === sel);
      if (!f) throw new Error('ไม่พบไฟล์ SoundFont นี้ใน Drive (ลองกดอัปเดตรายชื่อเพลง)');
      if (coarse && f.size > 150 * 1048576) {
        if (remote) throw new Error(`${f.name} ใหญ่เกินไปสำหรับเครื่องนี้ (${fmtMB(f.size)})`);
        const ok = await ask('ไฟล์ชุดเสียงใหญ่มาก', `${f.name} ขนาด ${fmtMB(f.size)} อาจทำให้ iPad / มือถือค้างหรือปิดตัวเอง ต้องการลองโหลดไหม?`, { ok: 'ลองโหลด' });
        if (!ok) { renderSfSelect(); return; }
      }
      if (!be) throw new Error('ยังไม่ได้เชื่อมต่อคลังเพลง');
      const u8 = await be.file(f.id, f.modified, (got, total) => { loadingMsg = `กำลังโหลดชุดเสียง… ${Math.round((got / (total || f.size || 1)) * 100)}%`; });
      buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    }
    loadingMsg = 'กำลังเตรียมชุดเสียง…';
    await engine.loadSoundfont(buf);
    sfLoaded = sel; sfSel = sel; LS.set('sfSel', sel);
    if (sfLoaded !== 'default' || remote) toast('เปลี่ยนชุดเสียงแล้ว: ' + sfLabel(sel));
  } catch (e) {
    toast('ใช้ชุดเสียงนี้ไม่ได้: ' + e.message + ' – ใช้เสียงมาตรฐานแทน', { err: true, ms: 8000 });
    try { await engine.loadSoundfont(await fetchSoundfont()); sfLoaded = 'default'; } catch { }
    sfSel = sfLoaded || 'default'; LS.set('sfSel', sfSel);
  } finally {
    loadingMsg = prev && !/ชุดเสียง|เสียงดนตรี/.test(prev) ? prev : null;
    if (!$('settings').hidden) renderSfSelect();
    room && room.stateChanged();
  }
}


/* ---------------- control panel: clock, bar/beat, tempo, meters ---------------- */
const NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_IDX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function keyName(k, shift) {
  const m = String(k || '').trim().match(/^([A-G](?:#|b)?)(.*)$/);
  if (!m || NOTE_IDX[m[1]] == null) return '';
  return NOTE[(((NOTE_IDX[m[1]] + shift) % 12) + 12) % 12] + m[2];
}
const GM_FAMILY = ['เปียโน', 'เครื่องเคาะทำนอง', 'ออร์แกน', 'กีตาร์', 'เบส', 'เครื่องสาย', 'วงเครื่องสาย', 'ทองเหลือง', 'แซก / ปี่', 'ขลุ่ย / แคน', 'ซินธ์ลีด', 'ซินธ์แพด', 'ซินธ์เอฟเฟกต์', 'พื้นเมือง', 'เครื่องกระทบ', 'เสียงประกอบ'];
function channelName(song, ch) {
  if (ch === 9) return 'กลอง';
  const p = song && song.programs ? song.programs[ch] : undefined;
  return p == null ? '' : GM_FAMILY[Math.floor(p / 8)] + ' #' + (p + 1);
}
const meterEls = [];
const level = new Float32Array(16);
let meterPtr = new Int32Array(16), meterSong = null, meterT = 0, lastClock = 0;
function buildMeters() {
  const box = $('meters'); box.innerHTML = '';
  for (let i = 0; i < 16; i++) {
    const m = document.createElement('div');
    m.className = 'meter'; m.dataset.ch = i;
    m.innerHTML = `<div class="well"><div class="lvl"></div></div><span>${i + 1}</span>`;
    box.append(m); meterEls.push({ el: m, lvl: m.firstChild.firstChild });
  }
  let tapT = 0, tapCh = -1;
  box.addEventListener('click', (e) => {
    const m = e.target.closest('.meter'); if (!m) return;
    const ch = +m.dataset.ch, now = Date.now();
    if (tapCh === ch && now - tapT < 350) { clearTimeout(box._t); mixSolo(ch); tapCh = -1; return; }
    tapCh = ch; tapT = now;
    box._t = setTimeout(() => mixMute(ch), 360);
  });
}
function activeSong() { return isCopy() ? follow.song : current; }
function panelTick(t, copy) {
  if (meterEls.length < 16) return;
  const now = performance.now();
  // clock + status once a second-ish
  if (now - lastClock > 500) {
    lastClock = now;
    $('kpClock').textContent = new Date().toLocaleTimeString('th-TH', { hour12: false });
    renderStatus();
  }
  const song = activeSong();
  const midi = song && song.kind === 'midi' && song.barBeatAt;
  const d = copy ? (follow.song?.duration || follow.duration || 0) : (engine.duration || current?.duration || 0);
  $('kpPct').textContent = d ? Math.min(100, Math.round((t / d) * 100)) + '%' : '0%';
  if (midi) {
    const bb = song.barBeatAt(t);
    $('kpBB').textContent = `${bb.bar}:${bb.beat}`;
    const rate = copy ? shownRate : engine.rate;
    $('rateVal').textContent = Math.round(song.tempoAt(t) * rate);
  } else { $('kpBB').textContent = '–'; $('rateVal').textContent = (copy ? shownRate : engine.rate) === 1 ? '–' : Math.round((copy ? shownRate : engine.rate) * 100); }
  // meters
  const mix = copy ? (remoteMix || engine.mix) : engine.mix;
  const anySolo = mix.solo.some(Boolean);
  let fft = null;
  if (midi && song.notes) {
    if (meterSong !== song || t < meterT - 0.05 || t - meterT > 2) {
      // (re)seek pointers
      meterSong = song;
      for (let c = 0; c < 16; c++) { const n = song.notes[c]; let lo = 0; if (n) { let hi = n.t.length; while (lo < hi) { const md = (lo + hi) >> 1; if (n.t[md] < t) lo = md + 1; else hi = md; } } meterPtr[c] = lo; }
    }
    for (let c = 0; c < 16; c++) {
      level[c] *= 0.9;
      const n = song.notes[c]; if (!n) continue;
      let p = meterPtr[c];
      while (p < n.t.length && n.t[p] <= t) { level[c] = Math.max(level[c], 0.35 + (n.v[p] / 127) * 0.65); p++; }
      meterPtr[c] = p;
    }
    meterT = t;
  } else {
    meterSong = null;
    fft = !copy && engine.kind ? engine.bands16() : null;
    for (let c = 0; c < 16; c++) level[c] = fft ? Math.max(level[c] * 0.85, fft[c]) : level[c] * 0.85;
  }
  const playing = copy ? follow.base.playing : engine.kind && !engine.paused;
  $('meters').classList.toggle('fft', !midi);
  $('metersTitle').textContent = midi ? 'MIDI · 16 CHANNELS' : 'SPECTRUM';
  const vocal = midi ? song.vocalChannel : null;
  for (let c = 0; c < 16; c++) {
    const muted = midi && (mix.mute[c] || (anySolo && !mix.solo[c]) || (c === vocal && !settings.melodyOn));
    const v = playing && !muted ? level[c] : level[c] * 0.3;
    const m = meterEls[c];
    m.lvl.style.height = Math.round(Math.min(1, v) * 100) + '%';
    m.el.classList.toggle('muted', !!muted);
    m.el.classList.toggle('solo', !!(midi && mix.solo[c]));
    m.el.classList.toggle('vocal', c === vocal);
  }
}
function renderStatus() {
  const xf = isCopy() ? remoteXf : (xfInfo && performance.now() < xfInfo.until ? xfInfo : null);
  const md = isCopy() ? medleyView : medley;
  let text, dot = '';
  if (xf) { text = `เฟดต่อเพลง ${xf.from || 'A'} → ${xf.to || 'B'}`; dot = 'fade'; }
  else if (loadingMsg) text = loadingMsg;
  else {
    const parts = [];
    if (md.mode === 'fade') parts.push(`เมดเลย์: เฟดต่อเพลง ${md.fade} วิ`);
    if (md.mode === 'short') parts.push(`เมดเลย์ท่อนสั้น ${md.short} วิ/เพลง`);
    if (room) parts.push((room.isCopy ? 'Copy ห้อง ' : 'ห้อง ') + room.roomCode + (room.members.length > 1 ? ` · ${room.members.length} เครื่อง` : ''));
    if (queue.length) parts.push(`คิว ${queue.length} เพลง`);
    text = parts.join(' · ') || 'พร้อม';
    if (room && !room.online) dot = 'off';
  }
  $('kpStatus').textContent = text;
  $('kpDot').className = 'dot ' + dot;
}

/* ---------------- master volume knob ---------------- */
let remoteVol = null;
function drawKnob(v) {
  const k = $('knob'), deg = -135 + 270 * Math.max(0, Math.min(1, v));
  k.style.setProperty('--a', deg + 'deg'); k.style.setProperty('--p', 270 * v + 'deg');
  k.setAttribute('aria-valuenow', Math.round(v * 100));
  $('masterVal').textContent = Math.round(v * 100) + '%';
}
function setMaster(v, local) {
  v = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
  if (local) { save('musicVol', v); engine.setMusicVol(isCopy() ? 0 : v); $('musicVol').value = v * 100; drawKnob(v); room && room.stateChanged(); return; }
  if (isCopy()) { remoteVol = v; drawKnob(v); clearTimeout(setMaster._t); setMaster._t = setTimeout(() => act('vol', { v }), 120); return; }
  setMaster(v, true);
}
function wireKnob() {
  const k = $('knob');
  const cur = () => (isCopy() ? (remoteVol ?? settings.musicVol) : settings.musicVol);
  let y0 = 0, v0 = 0, drag = false;
  k.addEventListener('pointerdown', (e) => { drag = true; y0 = e.clientY; v0 = cur(); k.setPointerCapture(e.pointerId); e.preventDefault(); });
  k.addEventListener('pointermove', (e) => { if (drag) setMaster(v0 + (y0 - e.clientY) / 160); });
  k.addEventListener('pointerup', () => (drag = false));
  k.addEventListener('pointercancel', () => (drag = false));
  k.addEventListener('wheel', (e) => { e.preventDefault(); setMaster(cur() + (e.deltaY < 0 ? 0.03 : -0.03)); }, { passive: false });
  k.addEventListener('dblclick', () => setMaster(0.85));
  k.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setMaster(cur() + 0.05); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setMaster(cur() - 0.05); }
  });
  drawKnob(settings.musicVol);
}

/* ---------------- channel mixer ---------------- */
let remoteMix = null;
const curMix = () => (isCopy() ? remoteMix || engine.mix : engine.mix);
function sendMix(mix) {
  if (isCopy()) { remoteMix = mix; renderMixer(); act('mix', { mix }); }
  else { engine.setMix(mix); renderMixer(); room && room.stateChanged(); }
}
const cloneMix = (m) => ({ mute: m.mute.slice(), solo: m.solo.slice(), gain: m.gain.slice() });
function mixMute(ch) { const m = cloneMix(curMix()); m.mute[ch] = !m.mute[ch]; sendMix(m); stage.showOsd(`ช่อง ${ch + 1} ${m.mute[ch] ? 'ปิดเสียง' : 'เปิดเสียง'}`); }
function mixSolo(ch) { const m = cloneMix(curMix()); const was = m.solo[ch]; m.solo.fill(false); m.solo[ch] = !was; sendMix(m); stage.showOsd(was ? 'เลิกฟังเฉพาะช่อง' : `ฟังเฉพาะช่อง ${ch + 1}`); }
function renderMixer() {
  if (!$('mixerModal') || $('mixerModal').hidden) return;
  const box = $('mixer'), song = activeSong(), m = curMix();
  const midi = song && song.kind === 'midi';
  $('mixHint').style.color = midi ? '' : 'var(--gold)';
  if (!midi) { box.innerHTML = '<p class="hint">MIXER ใช้ได้กับเพลง MIDI / EMK เท่านั้น</p>'; return; }
  if (!box.querySelector('.mixrow')) {
    box.innerHTML = '';
    for (let c = 0; c < 16; c++) {
      const r = document.createElement('div'); r.className = 'mixrow'; r.dataset.ch = c;
      r.innerHTML = `<b>${c + 1}</b><span class="nm"></span><button class="m" title="ปิดเสียง">M</button><button class="s" title="ฟังเฉพาะช่องนี้">S</button><input type="range" min="0" max="150" step="5" aria-label="ระดับเสียงช่อง ${c + 1}"><div class="mv"><i></i></div>`;
      r.querySelector('.m').onclick = () => mixMute(c);
      r.querySelector('.s').onclick = () => mixSolo(c);
      r.querySelector('input').oninput = (e) => { const mm = cloneMix(curMix()); mm.gain[c] = +e.target.value / 100; clearTimeout(r._t); r._t = setTimeout(() => sendMix(mm), 80); };
      box.append(r);
    }
  }
  box.querySelectorAll('.mixrow').forEach((r) => {
    const c = +r.dataset.ch;
    const used = c === 9 ? !!(song.notes && song.notes[9]) : !!(song.notes && song.notes[c]);
    const nm = r.querySelector('.nm');
    nm.innerHTML = '';
    nm.append(document.createTextNode(channelName(song, c) || (used ? 'เครื่องดนตรี' : 'ไม่ได้ใช้')));
    if (c === song.vocalChannel) { const sm = document.createElement('small'); sm.textContent = 'เสียงนำร้อง (เมโลดี้)'; nm.append(sm); }
    r.classList.toggle('unused', !used);
    r.querySelector('.m').classList.toggle('on', !!m.mute[c]);
    r.querySelector('.s').classList.toggle('on', !!m.solo[c]);
    const inp = r.querySelector('input'); if (document.activeElement !== inp) inp.value = Math.round((m.gain[c] ?? 1) * 100);
  });
}
setInterval(() => {
  if ($('mixerModal').hidden) return;
  document.querySelectorAll('.mixrow .mv i').forEach((i, c) => (i.style.width = Math.round(level[c] * 100) + '%'));
}, 80);

/* ---------------- medley ---------------- */
let medley = { mode: 'off', fade: 8, short: 75, ...LS.get('medley', {}) };
let medleyView = medley, remoteXf = null;
function setMedley(m, local) {
  const v = { mode: m.mode || 'off', fade: Math.max(3, Math.min(15, +m.fade || 8)), short: Math.max(45, Math.min(150, +m.short || 75)) };
  if (local || !isCopy()) { medley = v; medleyView = v; LS.set('medley', v); xfTried = null; room && room.stateChanged(); }
  else { medleyView = v; act('medley', v); }
  renderMedleyBtn();
}
function renderMedleyBtn() {
  const v = isCopy() ? medleyView : medley;
  $('btnMedley').classList.toggle('on', v.mode !== 'off');
  $('medleyLbl').textContent = v.mode === 'fade' ? 'เฟดต่อเพลง' : v.mode === 'short' ? 'เมดเลย์สั้น' : 'เมดเลย์';
  if (!$('medleyModal').hidden) {
    document.querySelectorAll('input[name=medMode]').forEach((r) => (r.checked = r.value === v.mode));
    $('medFade').value = v.fade; $('medFadeV').textContent = v.fade + ' วิ';
    $('medShort').value = v.short; $('medShortV').textContent = v.short + ' วิ';
  }
}
function shortStartOf(song) {
  const first = song.lyrics && song.lyrics.length ? song.lyrics[0].start : 0;
  return Math.max(0, first - 4);
}
async function nextReady(s) {
  if (!be || !s || WEB_UNPLAYABLE.includes(s.ext)) return false;
  const ids = [s.id, s.lyrId, s.curId].filter(Boolean);
  for (const id of ids) if (!(await be.isCached(id, s.modified))) return false;
  return true;
}
function medleyCheck(t) {
  if (medley.mode === 'off' || !engine.kind || engine.paused || busy || xfStarting || engine.fading || !queue.length || !current) return;
  const d = engine.duration; if (!d || t < 3) return;
  const left = d - t;
  let fade = medley.fade, go = false;
  if (medley.mode === 'fade') go = left <= fade + 0.2;
  else { go = t - songStartPos >= medley.short || left <= fade + 0.2; }
  if (!go || left < 1.5) return;
  const s = queue[0];
  if (xfTried === s.uid + '@' + current.uid) return; // already found it not ready for this song
  xfStarting = true;
  nextReady(s).then(async (ok) => {
    if (!ok || queue[0] !== s || !engine.kind) { xfTried = s.uid + '@' + current.uid; if (!ok) prefetchNext(); return; }
    queue.shift(); renderQueue();
    await playSong(s, { crossfade: Math.min(fade, Math.max(2, left - 0.5)), shortStart: medley.mode === 'short' });
  }).finally(() => { xfStarting = false; });
}
function wireMedley() {
  $('btnMedley').onclick = () => { $('medleyModal').hidden = false; renderMedleyBtn(); };
  document.querySelectorAll('input[name=medMode]').forEach((r) => (r.onchange = () => setMedley({ ...(isCopy() ? medleyView : medley), mode: r.value })));
  $('medFade').oninput = (e) => { $('medFadeV').textContent = e.target.value + ' วิ'; };
  $('medFade').onchange = (e) => setMedley({ ...(isCopy() ? medleyView : medley), fade: +e.target.value });
  $('medShort').oninput = (e) => { $('medShortV').textContent = e.target.value + ' วิ'; };
  $('medShort').onchange = (e) => setMedley({ ...(isCopy() ? medleyView : medley), short: +e.target.value });
}

function applyEngineSettings() {
  engine.setMusicVol(settings.musicVol); engine.setMicVol(settings.micVol); engine.setEcho(settings.echo);
  engine.setMelody(settings.melodyOn, settings.melodyVol); engine.setMonitor(settings.monitorMic);
  applyFx(fx, true);
}
/* ---------------- init ---------------- */
async function init() {
  hydrateIcons();
  document.body.dataset.pane = 'lib';
  ROW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 40;
  engine = new Engine($('media'));
  engine.onYtShow = () => { $('ytBox').hidden = false; };
  engine.onYtHide = () => { $('ytBox').hidden = true; };
  stage = new Stage(); stage.setTheme(settings.theme); stage.setWallpaper(settings.wallpaper);
  pvCtx = $('preview').getContext('2d');
  sizePreview();
  try { await document.fonts.load('600 40px Kanit', 'ก'); } catch { }
  loop();
  renderQueue();
  wire();

  startRoom();
  const url = LS.get('url', '') || DEFAULT_URL, pin = LS.get('pin', '');
  if (url && pin) {
    connect(url, pin).then(loadLibrary).catch(async (e) => {
      // offline? still allow cached library
      const lib = await getLibCache();
      be = new Backend(url, pin);
      if (lib) { library = sortLibrary(lib.songs.map(indexSong)); applyFilter(); $('scanStatus').innerHTML = '<span class="offline">ติดต่อ Drive ไม่ได้ – ' + e.message + '</span>'; }
      else showConnect(e.message);
    });
  } else showConnect();

  // 1) audio engine first (MP3/MP4 can play right away), 2) the MIDI soundfont in the background, with retries
  try { await engine.init(null, { latencyHint: smoothOn ? 'playback' : 'interactive' }); }
  catch (e) { console.error(e); engineError = String(e.message || e); toast('เตรียมเครื่องเสียงไม่สำเร็จ: ' + engineError + ' (แตะจอแล้วลองเล่นใหม่)', { err: true, ms: 9000 }); }
  loadingMsg = null;
  sfPromise = loadDefaultSf();
  engine.onEnded = onEnded;
  if (engine.ctx) engine.ctx.addEventListener('statechange', () => keepSoundAlive('statechange'));
  if (engine.decks) applyEngineSettings();
  engineReadyResolve();
  if (sfSel !== 'default') {
    const wanted = sfSel;
    const waitBe = async () => { for (let i = 0; i < 60 && !be && wanted.startsWith('drive:'); i++) await new Promise((r) => setTimeout(r, 500)); };
    waitBe().then(() => { if (!isCopy()) selectSoundfont(wanted); });
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}

function wire() {
  $('musicVol').value = settings.musicVol * 100; $('micVol').value = settings.micVol * 100; $('echo').value = settings.echo * 100;
  $('btnMelody').classList.toggle('on', settings.melodyOn);
  // browsers' password managers sometimes autofill the saved URL into the search box: clear it
  const looksAutofilled = (v) => /^https?:\/\//i.test(v) || v === LS.get('pin', '\u0000');
  const scrubSearch = () => { const q = $('q'); if (q.value && looksAutofilled(q.value) && document.activeElement !== q) { q.value = ''; applyFilter(); } };
  [300, 1200, 3000].forEach((ms) => setTimeout(scrubSearch, ms));
  $('q').addEventListener('change', scrubSearch);
  $('q').addEventListener('animationstart', (e) => { if (e.animationName === 'k-autofill') setTimeout(scrubSearch, 50); });
  $('pinForm').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('btnConnect').click(); } });
  $('q').addEventListener('input', applyFilter);
  document.addEventListener('keydown', onKey);
  $('vlist').addEventListener('scroll', renderList, { passive: true });
  window.addEventListener('resize', () => { ROW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 40; $('vspacer').style.height = view.length * ROW + 'px'; renderList(); sizePreview(); });
  $('vlist').addEventListener('click', (e) => {
    const r = e.target.closest('.vrow'); if (!r) return;
    const i = +r.dataset.i, s = view[i];
    if (e.target.classList.contains('c-fav')) { toggleFav(s); return; }
    if (coarse) openSongMenu(s); else setSel(i, false);
  });
  $('vlist').addEventListener('contextmenu', (e) => { const r = e.target.closest('.vrow'); if (!r) return; e.preventDefault(); setSel(+r.dataset.i, false); openSongMenu(view[+r.dataset.i]); });
  $('vlist').addEventListener('dblclick', (e) => { if (coarse) return; const r = e.target.closest('.vrow'); if (r) act('add', { song: slim(view[+r.dataset.i]), now: e.ctrlKey }); });
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.f; [...$('tabs').children].forEach((x) => x.classList.toggle('on', x === b));
    if (filter === 'pl') { renderPlBar(); loadPlaylists(); }
    applyFilter();
  });
  $('mtabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const p = document.body.dataset.pane === b.dataset.p && b.dataset.p === 'ctl' ? 'lib' : b.dataset.p;
    document.body.dataset.pane = p;
    [...$('mtabs').children].forEach((x) => x.classList.toggle('on', x.dataset.p === p));
    if (p === 'lib') setTimeout(renderList, 0);
    setTimeout(sizePreview, 0);
  });
  document.querySelector('.nowplaying').addEventListener('click', () => { if (coarse && current) $('mtabs').querySelector('[data-p=stage]').click(); });
  $('smQueue').onclick = () => { act('add', { song: slim(menuSong) }); $('songMenu').hidden = true; };
  $('smPlay').onclick = () => { act('add', { song: slim(menuSong), now: true }); $('songMenu').hidden = true; };
  $('smFav').onclick = () => { toggleFav(menuSong); $('songMenu').hidden = true; };
  $('smYt').onclick = () => { const y = ytBySong.get(menuSong.id); $('songMenu').hidden = true; if (y) { act('add', { song: slim(y[0]) }); toast('ต่อคิวคลิป YouTube: ' + y[0].title, { ms: 2500 }); } };
  $('btnPlay').onclick = () => { if (!isCopy() && !engine.kind && !queue.length && view[sel] && !coarse) act('add', { song: slim(view[sel]) }); else act('pause'); };
  $('btnStop').onclick = () => act('stop');
  $('btnNext').onclick = () => act('next');
  $('keyDn').onclick = () => act('key', { d: -1 }); $('keyUp').onclick = () => act('key', { d: 1 });
  $('rateDn').onclick = () => act('rate', { d: -0.05 }); $('rateUp').onclick = () => act('rate', { d: 0.05 });
  $('btnMelody').onclick = () => act('melody');
  $('btnMic').onclick = () => { if (isCopy()) return toast('ไมค์ใช้ได้ที่เครื่อง Master', { ms: 2500 }); toggleMic(); };
  $('btnRec').onclick = () => act('rec');
  $('roomChip').onclick = () => { if (!room) return; renderRoomModal(); $('roomModal').hidden = false; };
  $('btnClaim').onclick = () => { if (room) { unlockMedia(); room.claimMaster(); toast('เครื่องนี้เป็น Master แล้ว'); } };
  $('reqYes').onclick = () => { $('reqModal').hidden = true; if (room && reqFrom) room.respond(reqFrom, true); toast('โอนสิทธิ์ Master แล้ว เครื่องนี้เป็น Copy'); };
  $('reqNo').onclick = () => { $('reqModal').hidden = true; if (room && reqFrom) room.respond(reqFrom, false); };
  $('audioGate').onclick = openAudioGate;
  $('btnTV').onclick = toggleTV;
  $('btnFull').onclick = toggleFull;
  $('previewBox').addEventListener('dblclick', toggleFull);
  $('btnClearQ').onclick = async () => {
    if (!queue.length) return;
    if (await ask('ล้างคิวเพลง', `ลบเพลงทั้งหมด ${queue.length} เพลงออกจากคิว?`, { ok: 'ล้างคิว', danger: true })) act('clear');
  };
  $('qmNext').onclick = () => { $('qMenu').hidden = true; if (qMenuItem) act('toFront', { uid: qMenuItem.uid }); };
  $('qmPlay').onclick = () => { $('qMenu').hidden = true; if (qMenuItem) act('playNow', { uid: qMenuItem.uid }); };
  $('qmRemove').onclick = () => { $('qMenu').hidden = true; if (qMenuItem) act('remove', { uid: qMenuItem.uid }); };
  $('smNext').onclick = () => { act('add', { song: slim(menuSong), next: true }); $('songMenu').hidden = true; };
  $('smPl').onclick = () => { $('songMenu').hidden = true; openPlPicker(menuSong); };
  $('smPlRemove').onclick = async () => {
    $('songMenu').hidden = true;
    const pl = curPl(); if (!pl) return;
    try { await savePlaylist(pl.name, pl.items.filter((x) => x.id !== menuSong.id)); toast('ลบออกจาก ' + pl.name + ' แล้ว'); }
    catch (e) { toast(e.message, { err: true }); }
  };
  wirePlaylists(); wireEq(); wireKnob(); wireMedley(); buildMeters(); renderMedleyBtn();
  $('btnSearch').onclick = () => { if (coarse) $('mtabs').querySelector('[data-p=lib]').click(); $('q').focus(); $('q').select(); };
  $('btnMixer').onclick = () => { $('mixerModal').hidden = false; $('mixer').innerHTML = ''; renderMixer(); };
  $('mixReset').onclick = () => sendMix({ mute: new Array(16).fill(false), solo: new Array(16).fill(false), gain: new Array(16).fill(1) });
  $('btnRew').onclick = () => act('jump', { d: -10 });
  $('btnFwd').onclick = () => act('jump', { d: 10 });
  const seek = $('seek');
  seek.addEventListener('input', () => { seeking = true; const d = isCopy() ? (follow.song?.duration || follow.duration || 0) : engine.duration; $('tCur').textContent = fmt((seek.value / 1000) * d); });
  seek.addEventListener('change', () => {
    const d = isCopy() ? (follow.song?.duration || follow.duration || 0) : engine.duration;
    act('seek', { t: (seek.value / 1000) * d }); seeking = false;
  });
  const vol = (id, key, fn) => $(id).addEventListener('input', () => { const v = $(id).value / 100; save(key, v); fn(v); });
  vol('musicVol', 'musicVol', (v) => engine.setMusicVol(v));
  vol('micVol', 'micVol', (v) => { engine.setMicVol(v); $('micVolV').textContent = Math.round(v * 100) + '%'; });
  vol('echo', 'echo', (v) => engine.setEcho(v));
  $('btnSettings').onclick = openSettings;
  for (const id of ['settings', 'songMenu', 'roomModal', 'qMenu', 'plPick', 'eqModal', 'mixerModal', 'medleyModal', 'guitarModal', 'chordEdit', 'tunerModal', 'lyricsModal', 'drumModal', 'addModal', 'djModal', 'djEdit']) $(id).addEventListener('click', (e) => { if (e.target.id === id || e.target.closest('[data-close]')) $(id).hidden = true; });
  $('btnEmptyScan').onclick = () => rescan();
  $('btnRescan').onclick = () => { $('settings').hidden = true; rescan(); };
  $('btnPcImport').onclick = () => pcImport();
  wireGuitar(); wireTuner();
  $('btnQuit').onclick = () => quitApp();
  $('libAdd').onclick = () => addLib();
  $('ytGo').onclick = () => ytGo();
  $('ytWeb').onclick = () => ytGo({ web: true });
  $('ytChAdd').onclick = async () => { const u = $('ytChUrl').value.trim(); if (!u) return; try { const r = await be.post('ytChannelAdd', { url: u }); $('ytChUrl').value = ''; toast(r.exists ? 'มีช่องนี้แล้ว' : `เพิ่มช่อง ${r.title} แล้ว – กำลังดึงรายชื่อคลิป`); renderYtChannels(); if (!r.exists) ytIndexRun(); } catch (e) { toast(e.message, { err: true, ms: 8000 }); } };
  $('ytIdxRun').onclick = () => ytIndexRun();
  $('btnLyr').onclick = () => openLyrics();
  document.body.classList.toggle('bigstage', LS.get('bigStage', false));
  $('btnBig').onclick = () => { const on = !document.body.classList.contains('bigstage'); document.body.classList.toggle('bigstage', on); LS.set('bigStage', on); };
  $('ytQ').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); ytGo(); } };
  $('ytFavBtn').onclick = () => { $('ytQ').value = ''; ytMode = 'fav'; loadFavs(true); applyFilter(); };
  $('btnImportSheet').onclick = () => importOldSheet();
  $('libSel').onchange = (e) => { libFilter = e.target.value; LS.set('libFilter', libFilter); applyFilter(); };
  $('qsReopen').onclick = () => location.reload();
  $('btnReconnect').onclick = () => { $('settings').hidden = true; showConnect(); };
  $('btnConnect').onclick = async () => {
    const url = $('cUrl').value.trim() || DEFAULT_URL, pin = $('cPin').value.trim();
    if (!pin) { $('cErr').textContent = 'กรุณาใส่ PIN'; return; }
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) && !LS.get('devAllowAnyUrl', false)) { $('cErr').textContent = 'URL ต้องขึ้นต้นด้วย https://script.google.com/'; return; }
    $('btnConnect').disabled = true; $('cErr').textContent = 'กำลังเชื่อมต่อ…';
    try { await connect(url, pin); $('connect').hidden = true; await setLibCache(null); await loadLibrary(); }
    catch (e) { $('cErr').textContent = e.message; }
    finally { $('btnConnect').disabled = false; }
  };
  $('btnClearCache').onclick = async () => { await clearSongCache(); toast('ล้างเพลงที่เก็บไว้แล้ว'); openSettings(); };
  $('sfFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (isCopy()) { toast('ไฟล์ในเครื่องนี้ใช้ได้เฉพาะตอนเครื่องนี้เป็น Master – วางไฟล์ไว้ใน Drive เพื่อใช้ทุกเครื่อง', { err: true, ms: 7000 }); return; }
    try {
      const buf = await f.arrayBuffer();
      const c = await caches.open('karaoke-app-user'); await c.put('/custom-soundfont', new Response(buf.slice(0)));
      LS.set('sf', 'custom'); sfLoaded = null;
      await selectSoundfont('custom');
    } catch (err) { toast('ใช้ไฟล์นี้ไม่ได้: ' + err.message, { err: true }); }
    renderSfSelect();
  };
  $('selSf').onchange = (e) => selectSoundfont(e.target.value);
  $('btnMidiTest').onclick = () => midiSelfTest();
  $('btnMidiFix').onclick = async () => {
    const out = $('midiTestOut'); out.hidden = false; out.textContent = 'กำลังรีเซ็ต: โหลดชุดเสียงมาตรฐานใหม่ ตั้งเสียงดนตรี 80% และเปิดทุกช่องเสียง…';
    try {
      engine.resume();
      sfSel = 'default'; LS.set('sfSel', 'default');
      await engine.loadSoundfont(await fetchSoundfont()); sfLoaded = 'default';
      if (settings.musicVol < 0.05) { save('musicVol', 0.8); $('musicVol').value = 80; engine.setMusicVol(0.8); }
      engine.resetMix && engine.resetMix();
      renderSfSelect();
      await midiSelfTest();
    } catch (e) { out.textContent = 'รีเซ็ตไม่สำเร็จ: ' + e.message; }
  };
  $('selTheme').onchange = (e) => { save('theme', e.target.value); stage.setTheme(settings.theme); };
  $('selMic').onchange = async (e) => { save('micDevice', e.target.value); if (micOn) toggleMic(true); };
  $('chkAutoNext').onchange = (e) => save('autoNext', e.target.checked);
  $('chkYtInAll').onchange = (e) => { save('ytInAll', e.target.checked); applyFilter(); };
  $('chkShowTitle').onchange = (e) => save('showTitle', e.target.checked);
  $('chkWpShuffle').onchange = (e) => save('wpShuffle', e.target.checked);
  $('wpPool').onchange = (e) => save('wpPool', e.target.value);
  $('wpFx').innerHTML = IMAGE_FX.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  $('wpFx').onchange = (e) => { save('imgFx', e.target.value); setImageFx(e.target.value); };
  $('wpDrive').onchange = (e) => { save('wpDrive', e.target.checked); if (e.target.checked) syncWpDrive(true); };
  $('wpAdd').onclick = () => $('wpFiles').click();
  $('wpAddDir').onclick = () => $('wpDir').click();
  for (const id of ['wpFiles', 'wpDir']) $(id).onchange = (e) => { const f = [...e.target.files].filter((x) => /^image\//.test(x.type) || /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(x.name)); e.target.value = ''; if (f.length) addWpImages(f); };
  setImageFx(settings.imgFx);
  refreshMyImgs().then(() => { if (settings.wallpaper.startsWith('img:') && !myImgs.some((i) => 'img:' + i.key === settings.wallpaper)) { save('wallpaper', 'nebula'); stage.setWallpaper('nebula'); } });
  setTimeout(() => syncWpDrive(false), 4000);
  $('chkGroupDup').onchange = (e) => { save('groupDup', e.target.checked); applyFilter(); };
  $('chkPreload').onchange = (e) => { save('preload', e.target.checked); renderQueue(); };
  $('selSmooth').onchange = (e) => { LS.set('smooth', e.target.value); toast('เปลี่ยนโหมดลื่นแล้ว · ปิดแล้วเปิดแอปใหม่ (หรือรีเฟรช) เพื่อให้มีผล', { ms: 4500 }); };
  $('chkMonitor').onchange = (e) => { save('monitorMic', e.target.checked); engine.setMonitor(settings.monitorMic); };
  document.addEventListener('pointerdown', unlockMedia, { capture: true });
  document.addEventListener('keydown', unlockMedia, { capture: true, once: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantAwake()) keepAwake(true); });
}

init();


/* ---------------- electronic drums ---------------- */
function drumLocal(id, v) {
  // play through the karaoke engine when it exists, so the drums are also in recordings
  if (engine && engine.ctx && kit.ctx !== engine.ctx) kit.attach(engine.ctx, [engine.ctx.destination, engine.recordDest].filter(Boolean));
  kit.hit(id, v);
}
function drumHit(id, v) {
  if (isCopy() && settings.drumToMaster && room) room.send('drum', { n: id, v: Math.round(v * 100) / 100 });
  else drumLocal(id, v);
}
let drumEls = null, kitView = null;
function flashPad(id) {
  if (settings.drumView === 'kit') { if (kitView) kitView.flash(id); return; }
  const el = drumEls && drumEls[id]; if (!el) return; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
}
function setDrumView(v) {
  settings.drumView = v; LS.set('drumView', v);
  for (const b of $('drumView').children) b.classList.toggle('on', b.dataset.v === v);
  $('drumKitWrap').hidden = v !== 'kit'; $('drumPads').hidden = v === 'kit';
  $('drumModal').querySelector('.sheet').classList.toggle('kitmode', v === 'kit');
  if (v === 'kit') fitKit();
}
function fitKit() {
  // biggest 1000:560 stage that fits the space left in the window
  const wrap = $('drumKitWrap'), st = $('drumKit'); if (wrap.hidden) return;
  const r = wrap.getBoundingClientRect(), rot = wrap.querySelector('.kit-rotate'), availH = Math.max(120, r.height - (rot && rot.offsetHeight ? rot.offsetHeight + 8 : 0));
  const w = Math.min(r.width, availH * (1000 / 560));
  st.style.width = w + 'px';
}
window.addEventListener('resize', () => { if (!$('drumModal').hidden) fitKit(); });
function openDrums() {
  const box = $('drumPads');
  if (!drumEls) {
    drumEls = {};
    for (const [id, th, en, key, col] of PADS) {
      const b = document.createElement('button'); b.className = 'pad pad-' + id; b.style.setProperty('--pc', col);
      b.innerHTML = '<b></b><small></small><kbd></kbd>';
      b.querySelector('b').textContent = th; b.querySelector('small').textContent = en; b.querySelector('kbd').textContent = key === 'z' ? 'Z / Space' : key.toUpperCase();
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const r = b.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - 0.5, dy = (e.clientY - r.top) / r.height - 0.5;
        const v = 1 - Math.min(0.55, Math.hypot(dx, dy) * 0.9); // centre = loud, edge = soft
        drumHit(id, v); flashPad(id);
      });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      drumEls[id] = b; box.append(b);
    }
  }
  kit.setVolume(settings.drumVol); $('drumVol').value = settings.drumVol;
  if (!kitView) {
    kitView = buildKit($('drumKit'), (id, v) => drumHit(id, v));
    for (const b of $('drumView').children) b.onclick = () => setDrumView(b.dataset.v);
  }
  $('drumToMaster').checked = settings.drumToMaster;
  $('drumSendRow').hidden = !isCopy();
  $('drumMuteSong').checked = !!curMix().mute[9];
  $('drumModal').hidden = false;
  setDrumView(settings.drumView);
  kit.ensure();
}
function drumKey(e) {
  if (e.key === 'Escape') { $('drumModal').hidden = true; return; }
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  const id = KEYMAP[e.key.toLowerCase()];
  if (!id) return;
  e.preventDefault();
  if (e.repeat) return;
  drumHit(id, e.shiftKey ? 0.55 : 0.95); flashPad(id);
}

/* ---------------- add new songs (with duplicate check) ---------------- */
let addState = null;
const ADD_ALL = $('addFiles') ? $('addFiles').accept : '', ADD_AUDIO = '.mp3,.m4a,.flac,.wav,.ogg,.aac,.wma,.opus,.zip,.rar,audio/*';
let addMusic = false; // opened from the Hi-Fi player: listening songs, stored under MP3/
function openAdd(music = false) {
  if (!be) { toast('ยังไม่ได้เชื่อมต่อ Google Drive', { err: true }); return; }
  if (addMusic !== !!music) { addState = null; }
  addMusic = !!music;
  $('addModal').classList.toggle('music', addMusic);
  $('addModal').querySelector('.sheet-head h2').innerHTML = icon('folder-plus') + (addMusic ? ' เพิ่มเพลงฟัง (MP3 / FLAC)' : ' เพิ่มเพลงใหม่');
  $('addModal').querySelector('.sheet-body > .hint').textContent = addMusic
    ? 'เลือกไฟล์ MP3 / FLAC / M4A / WAV ได้ทีละหลายไฟล์ ทั้งโฟลเดอร์ หรือไฟล์ .zip / .rar · ระบบตรวจเพลงซ้ำกับคลังก่อน แล้วอัปโหลดไว้ใน Drive โฟลเดอร์ MP3 (ชื่อโฟลเดอร์ย่อย = ชื่ออัลบั้ม) ทุกเครื่องเห็นทันที'
    : 'เลือกไฟล์ชุดเพลง (.rar / .zip) ไฟล์เพลงหลายไฟล์ (EMK, MID+LYR+CUR, KAR, MP3, MP4) หรือทั้งโฟลเดอร์ ระบบอ่านไฟล์ในเครื่องนี้ ตรวจเพลงซ้ำกับคลังเพลงทุกคลัง แล้วอัปโหลดเฉพาะเพลงที่เลือก';
  $('addFiles').accept = addMusic ? ADD_AUDIO : ADD_ALL;
  $('settings').hidden = true; $('addModal').hidden = false;
  if (!addState) { $('addResult').hidden = true; $('addStatus').textContent = ''; }
}
async function addPicked(files) {
  const say = (t) => ($('addStatus').textContent = t);
  $('addResult').hidden = true; addState = null;
  const job = jobStart('เปิดชุดเพลงใหม่', ['เปิด / แตกไฟล์', 'อ่านชื่อเพลง', 'ตรวจเพลงซ้ำกับคลัง']);
  try {
    say('กำลังเปิดไฟล์…');
    job.step(0); job.set({ pct: null, text: 'กำลังเปิดไฟล์…' });
    const { entries, packName } = await readPicked(files, (p) => { say(`กำลังแตกไฟล์ ${p.name}…`); job.set({ pct: null, text: `กำลังแตกไฟล์ ${p.name}`, sub: mb(p.size) + ' · ไฟล์ใหญ่อาจใช้เวลาสักครู่' }); });
    if (!entries.length) throw new Error('ไม่พบไฟล์เพลงที่รองรับ (EMK, MID+LYR, KAR, MP3, MP4 …)');
    job.step(1);
    const songs = await buildSongs(entries, (p) => { say(`กำลังอ่านข้อมูลเพลง ${p.i} / ${p.n}`); job.set({ pct: p.i / p.n, text: `อ่านชื่อเพลง ${p.i.toLocaleString()} / ${p.n.toLocaleString()}`, sub: p.title }); });
    if (!songs.length) throw new Error('ไม่พบไฟล์เพลงหลัก (มีแต่ไฟล์เนื้อร้อง/เคอร์เซอร์)');
    job.step(2); job.set({ pct: null, text: `เทียบกับคลัง ${library.length.toLocaleString()} เพลง…`, sub: '' }); await new Promise((r) => setTimeout(r, 30));
    checkDuplicates(songs, library);
    const nNew = songs.filter((x) => x.on).length;
    job.done(`พบ ${songs.length.toLocaleString()} เพลง · ใหม่ ${nNew.toLocaleString()} เพลง`, 'ตรวจรายการ แล้วกด "เพิ่มเพลงลง Drive"', 2500);
    addState = { songs, filter: '' };
    $('addDest').value = (addMusic ? 'MP3/' : 'เพลงใหม่/') + (packName || (addMusic ? 'เพลงใหม่ ' : '') + new Date().toISOString().slice(0, 7));
    $('addOther').checked = false;
    say(`อ่านแล้ว ${songs.length.toLocaleString()} เพลง จาก ${entries.length.toLocaleString()} ไฟล์ · เทียบกับคลัง ${library.length.toLocaleString()} เพลง`);
    renderAdd(); $('addResult').hidden = false;
  } catch (e) { say(''); job.fail('เปิดไฟล์ไม่ได้', e.message); }
}
function renderAdd() {
  const st = addState; if (!st) return;
  const cnt = {}; for (const s of st.songs) cnt[s.status] = (cnt[s.status] || 0) + 1;
  const sum = $('addSum'); sum.innerHTML = '';
  const chip = (k, label, n) => { const b = document.createElement('button'); b.className = 'achip st-' + (k || 'all') + (st.filter === k ? ' on' : ''); b.textContent = `${label} ${n.toLocaleString()}`; b.onclick = () => { st.filter = st.filter === k ? '' : k; renderAdd(); }; sum.append(b); };
  chip('', 'ทั้งหมด', st.songs.length);
  for (const k of Object.keys(STATUS)) if (cnt[k]) chip(k, STATUS[k][0], cnt[k]);
  const list = $('addList'); list.innerHTML = '';
  const head = document.createElement('div'); head.className = 'arow ahead'; head.innerHTML = '<span></span><span>สถานะ</span><span>ชนิด</span><span>รหัส</span><span>ชื่อเพลง</span><span>ศิลปิน</span><span>คีย์</span>'; list.append(head);
  for (const [k, s] of st.songs.entries()) {
    if (st.filter && s.status !== st.filter) continue;
    const r = document.createElement('label'); r.className = 'arow' + (s.on ? ' on' : ''); r.dataset.k = k;
    r.innerHTML = '<span><input type="checkbox"></span><span class="ast"></span><span class="aft"></span><span class="acd"></span><span class="atl"><b></b><small></small></span><span class="aar"></span><span class="akey"></span>';
    const cb = r.querySelector('input'); cb.checked = s.on; cb.disabled = !!s.bad;
    cb.onchange = () => { s.on = cb.checked; r.classList.toggle('on', s.on); updateAddGo(); };
    const stEl = r.querySelector('.ast'); stEl.textContent = STATUS[s.status][0]; stEl.className = 'ast st-' + s.status; stEl.title = STATUS[s.status][1];
    r.querySelector('.aft').textContent = s.fmt; r.querySelector('.acd').textContent = s.code || '';
    r.querySelector('.atl b').textContent = s.title;
    const m = s.match;
    r.querySelector('.atl small').textContent = s.bad || (m ? (s.status === 'pack' ? 'ใช้แบบ ' + m.fmt + ' ' + (m.code || '') : 'มีแล้ว: ' + (m.ext || '').toUpperCase() + (m.code ? ' ' + m.code : '') + (m.folder ? ' · ' + m.folder : '') + (m.srcName ? ' · ' + m.srcName : '')) : s.note || '');
    r.querySelector('.aar').textContent = s.artist; r.querySelector('.akey').textContent = s.key;
    list.append(r);
  }
  updateAddGo();
}
function markAddRows() {
  for (const r of document.querySelectorAll('#addList .arow[data-k]')) {
    const s = addState && addState.songs[+r.dataset.k]; if (!s) continue;
    r.classList.toggle('sending', s.up === 'sending'); r.classList.toggle('sent', s.up === 'done');
    const st = r.querySelector('.ast'); if (s.up === 'done') st.textContent = '✓ เพิ่มแล้ว'; else if (s.up === 'sending') st.textContent = 'กำลังส่ง…';
  }
}
function updateAddGo() {
  const n = addState ? addState.songs.filter((s) => s.on).length : 0;
  $('addGoLbl').textContent = n ? `เพิ่ม ${n.toLocaleString()} เพลงลง Drive` : 'ยังไม่ได้เลือกเพลง';
  $('addGo').disabled = !n;
}
async function addUpload() {
  const st = addState; if (!st || !be) return;
  const pick = st.songs.filter((s) => s.on);
  if (!pick.length) return;
  const dest = $('addDest').value.trim().replace(/^\/+|\/+$/g, '');
  const say = (t) => ($('addStatus').textContent = t);
  $('addGo').disabled = true;
  let stopNow = false;
  const job = jobStart(`เพิ่มเพลงใหม่ ${pick.length.toLocaleString()} เพลง`, ['อัปโหลดขึ้น Drive และบันทึกรายชื่อ', 'โหลดรายชื่อเพลงใหม่', 'ตรวจผล'], { cancel: () => { stopNow = true; job.set({ text: 'จะหยุดหลังชุดที่กำลังส่งเสร็จ…' }); } });
  for (const x of pick) x.up = '';
  renderAdd();
  try {
    job.step(0);
    // check first that Apps Script may write into the music folder: fail in a second with the fix, not after reading the whole pack
    job.set({ pct: null, text: 'ตรวจสิทธิ์เขียนไฟล์ใน Drive…', sub: '' });
    const cw = await be.post('canWrite').catch((e) => (/ไม่รู้จักคำสั่ง/.test(e.message) ? { ok: true, old: true } : { ok: false, error: e.message }));
    if (!cw.ok) throw new Error('Apps Script ยังเขียนไฟล์ลงโฟลเดอร์เพลงใน Drive ไม่ได้\n' + WRITE_STEPS + '\nข้อความจาก Google: ' + cw.error);
    const r = await uploadSongs(be, pick, dest, (p) => {
      const frac = p.bytesTotal ? p.bytesDone / p.bytesTotal : p.done / p.total;
      if (p.phase === 'upload') for (const x of p.sending) x.up = 'sending';
      if (p.phase === 'saved') for (const x of p.saved) x.up = 'done';
      markAddRows();
      say(`กำลังอัปโหลด… ${p.done.toLocaleString()} / ${p.total.toLocaleString()} เพลง`);
      job.set({ pct: frac, text: p.phase === 'upload' ? `กำลังส่ง: ${p.current.slice(0, 3).join(', ')}${p.current.length > 3 ? ` และอีก ${p.current.length - 3} เพลง` : ''}` : `เพิ่มแล้ว ${p.done.toLocaleString()} / ${p.total.toLocaleString()} เพลง`,
        sub: `${p.done.toLocaleString()} / ${p.total.toLocaleString()} เพลง · ${mb(p.bytesDone)} / ${mb(p.bytesTotal)}` + eta(job, frac) });
    }, () => stopNow);
    job.step(1); job.set({ pct: null, text: 'กำลังโหลดรายชื่อเพลงล่าสุด…', sub: '' });
    await loadLibrary(true);
    job.step(2);
    checkDuplicates(st.songs, library); renderAdd();
    say(`เพิ่มเพลงใหม่แล้ว ${r.added.toLocaleString()} เพลง → ${dest}`);
    if (r.cancelled) job.fail(`หยุดแล้ว · เพิ่มไปแล้ว ${r.added.toLocaleString()} จาก ${pick.length.toLocaleString()} เพลง`, 'เปิดชุดเดิมอีกครั้งเพื่อเพิ่มเพลงที่เหลือ (ระบบข้ามเพลงที่เพิ่มแล้ว)');
    else job.done(`เพิ่มเพลงใหม่ ${r.added.toLocaleString()} เพลงแล้ว`, `เก็บที่ ${dest} · ทุกเครื่องจะเห็นเพลงใหม่`);
    $('addGo').disabled = false;
    if (hifi) { hifi.ml.scan(); if (hifi.isOpen()) hifi.renderList(); }
  } catch (e) {
    say(''); job.fail('เพิ่มเพลงไม่สำเร็จ', e.message); $('addGo').disabled = false;
  }
}


/* ---------------- DJ sound card: knobs, voice effects, sound-effect buttons ---------------- */
const SC_KEYS = ['1', '2', '3', '4', '5', '6', 'q', 'w', 'e', 'r', 't', 'y', 'a', 's', 'd', 'f', 'g', 'h', 'z', 'x', 'c', 'v', 'b', 'n'];
let voiceFx = null, voiceMode = '', djEchoOn = false, djFilterV = 0;
function djAttach() {
  if (!engine || !engine.ctx) return;
  if (sampler.ctx !== engine.ctx) sampler.attach(engine.ctx, [engine.ctx.destination, engine.recordDest].filter(Boolean));
  if (!djBus && engine.eqOut) { try { djBus = new DjBus(engine); } catch (e) { console.error('dj bus', e); } }
  if (!voiceFx && engine.micIn) { try { voiceFx = new VoiceFx(engine); } catch (e) { console.error('voice fx', e); } }
}
function echoBeat() {
  // dotted-eighth echo that follows the song's tempo (MIDI); 0.375 s otherwise
  const s = stage && stage.song;
  try { if (s && s.tempoAt) { const bpm = s.tempoAt(engine.time || 0) * (engine.rate || 1); if (bpm > 40 && bpm < 240) return Math.min(1.5, (60 / bpm) * 0.75); } } catch { }
  return 0.375;
}
function stopAllSfx() { for (const id of [...sampler.voices.keys()]) sampler.stop(id, 0.25); }
function djLocal(a) {
  djAttach();
  if (a.p) {
    if (a.p === 'stopall') { stopAllSfx(); djPadState(); return; }
    const r = sampler.press(a.p); if (r === 'empty') toast('ปุ่มนี้ยังไม่มีเสียง กดค้างเพื่ออัดเสียงหรือเลือกไฟล์', { ms: 2500 }); djPadState(); return;
  }
  if (a.f === 'voice') {
    voiceMode = a.id || '';
    const ok = voiceFx ? voiceFx.set(voiceMode) : false;
    if (djBus) djBus.setTalk(voiceMode === 'duck');
    if (voiceMode && !ok) toast('เครื่องนี้ใช้เอฟเฟกต์เสียงนี้ไม่ได้', { ms: 2500 });
    if (voiceMode && !micOn && !isCopy()) toast('เปิดไมค์ก่อนจึงจะได้ยินเอฟเฟกต์เสียง (ปุ่ม MIC POWER)', { ms: 3000 });
    djVoiceState(); return;
  }
  if (a.f === 'k') { const k = SC_KNOBS[a.k]; if (k && k.apply) k.apply(+a.v); scKnobRefresh(a.k); return; }
  if (!djBus) return;
  if (a.f === 'filter') { djFilterV = +a.v || 0; djBus.setFilter(djFilterV); }
  else if (a.f === 'echo') { djEchoOn = !!a.on; djBus.setEcho(djEchoOn, echoBeat()); }
  else if (a.f === 'talk') djBus.setTalk(!!a.on);
  djFxState();
}
function djDo(a) {
  const custom = a.p && a.p.startsWith('my');
  if (isCopy() && settings.djToMaster && room && !custom) {
    room.send('dj', a);
    if (a.f === 'voice') { voiceMode = a.id || ''; djVoiceState(); }
    if (a.f === 'filter') djFilterV = +a.v || 0;
    if (a.f === 'echo') { djEchoOn = !!a.on; djFxState(); }
  } else djLocal(a);
}
/* knobs: each one drives an existing setting, so the other screens stay in step */
const pct = (v) => Math.round(v * 100) + '%';
const db = (v) => (v > 0.4 ? '+' : '') + Math.round(v) + ' dB';
const SC_KNOBS = {
  mic: { th: 'ไมค์', en: 'MIC', min: 0, max: 1.5, def: 0.8, get: () => settings.micVol, apply: (v) => { $('micVol').value = Math.round(v * 100); $('micVol').dispatchEvent(new Event('input')); }, fmt: pct, remote: true },
  echo: { th: 'เอคโค่ไมค์', en: 'ECHO', min: 0, max: 1, def: 0.3, get: () => settings.echo, apply: (v) => { $('echo2').value = Math.round(v * 100); $('echo2').dispatchEvent(new Event('input')); }, fmt: pct, remote: true },
  treble: { th: 'เสียงแหลม', en: 'TREBLE', min: -12, max: 12, def: 0, bi: true, get: () => fx.micHigh || 0, apply: (v) => changeFx({ micHigh: Math.round(v * 2) / 2 }), fmt: db },
  bass: { th: 'เสียงทุ้ม', en: 'BASS', min: -12, max: 12, def: 0, bi: true, get: () => fx.micLow || 0, apply: (v) => changeFx({ micLow: Math.round(v * 2) / 2 }), fmt: db },
  filter: { th: 'ฟิลเตอร์เพลง', en: 'FILTER', min: -1, max: 1, def: 0, bi: true, get: () => djFilterV, set: (v) => djDo({ f: 'filter', v: Math.abs(v) < 0.05 ? 0 : v }), fmt: (v) => (Math.abs(v) < 0.05 ? 'ปกติ' : v < 0 ? 'ทึบ' : 'บาง') },
  music: { th: 'เพลง', en: 'MUSIC', min: 0, max: 1, def: 0.8, get: () => (isCopy() && remoteVol != null ? remoteVol : settings.musicVol), set: (v) => setMaster(v), fmt: pct },
  sfx: { th: 'เอฟเฟกต์', en: 'SFX', min: 0, max: 1.5, def: 0.8, get: () => settings.djVol, set: (v) => { settings.djVol = v; LS.set('djVol', v); sampler.setVolume(v); }, fmt: pct },
};
function scSet(k, v) {
  const K = SC_KNOBS[k];
  if (K.set) K.set(v);
  else if (K.remote || k === 'treble' || k === 'bass') djDo({ f: 'k', k, v });
}
const knobEls = {};
function buildKnob(el) {
  const k = el.dataset.k, K = SC_KNOBS[k], N = 31;
  el.innerHTML = `<div class="kwrap"><svg viewBox="0 0 100 100" class="kring">${Array.from({ length: N }, (_, i) => { const a = (-135 + (270 * i) / (N - 1)) * Math.PI / 180; return `<circle cx="${50 + 46 * Math.sin(a)}" cy="${50 - 46 * Math.cos(a)}" r="2.1"/>`; }).join('')}</svg><div class="kcap"><i></i></div></div><div class="kname"><b>${K.en}</b><small>${K.th}</small></div><div class="kval"></div>`;
  const dots = [...el.querySelectorAll('circle')];
  knobEls[k] = { el, dots, cap: el.querySelector('.kcap'), val: el.querySelector('.kval'), v: K.get() };
  let start = null, raf = 0, pending = null;
  const push = (v) => { pending = v; if (!raf) raf = requestAnimationFrame(() => { raf = 0; scSet(k, pending); }); };
  const setNorm = (n) => { n = Math.max(0, Math.min(1, n)); let v = K.min + (K.max - K.min) * n; if (K.bi && Math.abs(n - 0.5) < 0.025) v = (K.min + K.max) / 2; knobEls[k].v = v; drawKnobSc(k); push(v); };
  const norm = () => (knobEls[k].v - K.min) / (K.max - K.min);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); start = { y: e.clientY, x: e.clientX, n: norm() }; el.classList.add('turning'); });
  el.addEventListener('pointermove', (e) => { if (!start) return; const d = (start.y - e.clientY + (e.clientX - start.x) * 0.5) / (el.classList.contains('big') ? 220 : 170); setNorm(start.n + d); });
  const end = () => { start = null; el.classList.remove('turning'); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('dblclick', () => setNorm((K.def - K.min) / (K.max - K.min)));
  el.addEventListener('wheel', (e) => { e.preventDefault(); setNorm(norm() - Math.sign(e.deltaY) * 0.04); }, { passive: false });
  drawKnobSc(k);
}
function drawKnobSc(k) {
  const K = SC_KNOBS[k], o = knobEls[k]; if (!o) return;
  const n = Math.max(0, Math.min(1, (o.v - K.min) / (K.max - K.min))), N = o.dots.length;
  o.cap.style.transform = `rotate(${-135 + 270 * n}deg)`;
  const lit = Math.round(n * (N - 1)), mid = (N - 1) / 2;
  o.dots.forEach((d, i) => d.classList.toggle('on', K.bi ? (lit >= mid ? i >= mid && i <= lit : i <= mid && i >= lit) : i <= lit && n > 0.005));
  o.val.textContent = K.fmt(o.v);
}
function scKnobRefresh(k) { for (const key of k ? [k] : Object.keys(knobEls)) { if (!knobEls[key]) continue; knobEls[key].v = SC_KNOBS[key].get(); drawKnobSc(key); } }

let djEls = null, djPadTimer = null;
function djPadState() {
  if (!djEls) return;
  for (const [id, el] of Object.entries(djEls)) if (id !== 'echo' && id !== 'stopall') el.classList.toggle('playing', sampler.isPlaying(id));
  clearTimeout(djPadTimer);
  if ([...sampler.voices.keys()].length) djPadTimer = setTimeout(djPadState, 150);
}
function djFxState() {
  if (djEls && djEls.echo) djEls.echo.classList.toggle('playing', djEchoOn);
  $('btnDj').classList.toggle('on', !!(voiceMode || djEchoOn || Math.abs(djFilterV) > 0.03));
}
function djVoiceState() {
  for (const b of $('scVoice').children) b.classList.toggle('playing', b.dataset.id === voiceMode);
  $('scPower').classList.toggle('on', micOn); djFxState();
}
function customLabel(i) { const c = sampler.custom[i]; return c && c.name ? c.name : 'เสียงฉัน ' + (i + 1); }
function scKey(label, sub, col, kb) {
  const b = document.createElement('button'); b.className = 'sckey'; if (col) b.style.setProperty('--pc', col);
  b.innerHTML = '<span class="cap"><i class="led"></i><kbd></kbd></span><b></b><small></small>';
  b.querySelector('b').textContent = label; b.querySelector('small').textContent = sub || ''; b.querySelector('kbd').textContent = (kb || '').toUpperCase();
  return b;
}
function renderDjPads() {
  // red row: voice effects
  const vbox = $('scVoice'); vbox.innerHTML = '';
  VOICE_FX.forEach(([id, th, en], k) => {
    const b = scKey(th, en, '#ff3b3b', SC_KEYS[k]); b.classList.add('red'); b.dataset.id = id;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); djDo({ f: 'voice', id: voiceMode === id ? '' : id }); djFlash(b); });
    vbox.append(b);
  });
  // black rows: sound effects, own sounds, music echo, stop all
  const box = $('djPads'); box.innerHTML = ''; djEls = {};
  const all = FX_PADS.map(([id, th, en, col]) => ({ id, th, en, col }))
    .concat(Array.from({ length: CUSTOM_SLOTS }, (_, i) => ({ id: 'my' + i, th: customLabel(i), en: sampler.custom[i] && sampler.custom[i].bytes ? 'MY SOUND' : '＋ เพิ่มเสียง', col: '#9aa3c7', custom: true, empty: !(sampler.custom[i] && sampler.custom[i].bytes) })))
    .concat([{ id: 'echo', th: 'เอคโค่เพลง', en: 'MUSIC ECHO', col: '#22e3ff', hold: true }, { id: 'stopall', th: 'หยุดเสียง', en: 'STOP ALL', col: '#ffffff' }]);
  all.forEach((p, k) => {
    const b = scKey(p.th, p.en, p.col, SC_KEYS[k + 6]); if (p.empty) b.classList.add('blank');
    if (p.hold) {
      let on = false;
      const set = (v) => { on = v; djDo({ f: 'echo', on: v }); };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); set(settings.djLatch ? !on : true); djFlash(b); });
      const rel = () => { if (!settings.djLatch && on) set(false); };
      b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel); b.addEventListener('pointerleave', rel);
    } else {
      let holdT = null, held = false;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); held = false;
        if (p.custom) holdT = setTimeout(() => { held = true; openDjEdit(+p.id.slice(2)); }, 550);
        if (!p.custom || !p.empty) { b.dataset.fired = '1'; djDo({ p: p.id }); djFlash(b); } else b.dataset.fired = '';
      });
      b.addEventListener('pointerup', () => { clearTimeout(holdT); if (p.custom && p.empty && !held && b.dataset.fired === '') openDjEdit(+p.id.slice(2)); });
      b.addEventListener('pointerleave', () => clearTimeout(holdT));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (p.custom) { clearTimeout(holdT); openDjEdit(+p.id.slice(2)); } });
    }
    djEls[p.id] = b; box.append(b);
  });
  djVoiceState(); djFxState();
}
function djFlash(b) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); setTimeout(djPadState, 30); }
function openDj() {
  djAttach(); sampler.ensure(); sampler.setVolume(settings.djVol);
  $('djToMaster').checked = settings.djToMaster; $('djLatch').checked = settings.djLatch;
  $('djSendRow').hidden = !isCopy();
  if (!djEls) { renderDjPads(); for (const el of document.querySelectorAll('#djModal .scknob')) buildKnob(el); }
  scKnobRefresh(); djVoiceState(); djPadState();
  $('djModal').hidden = false;
}
function djKey(e) {
  if (e.key === 'Escape') { $('djModal').hidden = true; return; }
  if (e.ctrlKey || e.metaKey || e.altKey || (/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'range')) return;
  const k = SC_KEYS.indexOf(e.key.toLowerCase());
  if (k < 0 || e.repeat) return;
  e.preventDefault();
  const b = k < 6 ? $('scVoice').children[k] : $('djPads').children[k - 6];
  if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), setTimeout(() => b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), 120);
}
function djInitUi() {
  $('scPower').onclick = async () => { if (isCopy()) return toast('ไมค์ใช้ได้ที่เครื่อง Master', { ms: 2500 }); await toggleMic(); djVoiceState(); };
  $('djToMaster').onchange = (e) => { settings.djToMaster = e.target.checked; LS.set('djToMaster', settings.djToMaster); };
  $('djLatch').onchange = (e) => { settings.djLatch = e.target.checked; LS.set('djLatch', settings.djLatch); if (!e.target.checked && djEchoOn) djDo({ f: 'echo', on: false }); };
  // own sounds editor
  $('djRec').onclick = () => djRecToggle();
  $('djFileBtn').onclick = () => $('djFile').click();
  $('djFile').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('ไฟล์ใหญ่เกิน 5 MB', { err: true }); return; }
    djDraft.bytes = await f.arrayBuffer(); djDraft.type = f.type;
    if (!$('djEditName').value) $('djEditName').value = f.name.replace(/\.[^.]+$/, '').slice(0, 14);
    await djDraftCheck();
  };
  $('djTry').onclick = async () => { if (!djDraft.bytes) return; const c = { bytes: djDraft.bytes }; sampler.ensure(); await sampler.setCustom(99, c); sampler.stop('my99'); sampler.press('my99'); };
  $('djClear').onclick = () => { djDraft.bytes = null; djDraft.dur = 0; $('djEditInfo').textContent = 'ลบเสียงแล้ว กด "บันทึก" เพื่อยืนยัน'; };
  $('djSave').onclick = async () => {
    const i = djDraft.i, name = $('djEditName').value.trim();
    const c = djDraft.bytes ? { name, bytes: djDraft.bytes, type: djDraft.type || '' } : null;
    await sampler.setCustom(i, c);
    try { await djStore(i, c); } catch (e) { toast('บันทึกเสียงในเครื่องไม่ได้: ' + e.message, { err: true }); }
    $('djEdit').hidden = true; renderDjPads(); djPadState();
  };
  djLoadCustom();
}
/* own sounds: kept in this device's IndexedDB */
function djDb() {
  return new Promise((res, rej) => { const r = indexedDB.open('karaoke-dj', 1); r.onupgradeneeded = () => r.result.createObjectStore('pads'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function djStore(i, c) {
  const db = await djDb();
  await new Promise((res, rej) => { const tx = db.transaction('pads', 'readwrite'); if (c) tx.objectStore('pads').put({ name: c.name || '', bytes: c.bytes, type: c.type || '' }, i); else tx.objectStore('pads').delete(i); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function djLoadCustom() {
  try {
    const db = await djDb();
    const all = await new Promise((res) => { const out = []; const tx = db.transaction('pads'); const st = tx.objectStore('pads'); const rq = st.openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; rq.onerror = () => res(out); });
    for (const [i, c] of all) if (i < CUSTOM_SLOTS) sampler.setCustom(i, c);
    if (djEls) renderDjPads();
  } catch { }
}
const djDraft = { i: 0, bytes: null, type: '', dur: 0 };
let djRecorder = null, djRecTimer = null;
function openDjEdit(i) {
  const c = sampler.custom[i];
  Object.assign(djDraft, { i, bytes: c && c.bytes ? c.bytes : null, type: c ? c.type : '', dur: 0 });
  $('djEditTitle').textContent = 'ปุ่ม ' + customLabel(i);
  $('djEditName').value = c && c.name ? c.name : '';
  $('djEditInfo').textContent = djDraft.bytes ? 'มีเสียงอยู่แล้ว อัดใหม่ หรือเลือกไฟล์ใหม่เพื่อเปลี่ยน' : 'อัดได้ยาวสุด 15 วินาที หรือเลือกไฟล์ MP3 / WAV / M4A (ไม่เกิน 5 MB) เสียงเก็บไว้ในเครื่องนี้';
  $('djRecLbl').textContent = 'อัดเสียงจากไมค์';
  $('djEdit').hidden = false;
}
async function djDraftCheck() {
  try {
    sampler.ensure();
    const buf = await sampler.ctx.decodeAudioData(djDraft.bytes.slice(0));
    djDraft.dur = buf.duration;
    $('djEditInfo').textContent = `พร้อมใช้: ยาว ${buf.duration.toFixed(1)} วินาที` + (buf.duration > 20 ? ' (ยาวไปหน่อย แต่ใช้ได้)' : '');
  } catch { djDraft.bytes = null; $('djEditInfo').textContent = 'เปิดไฟล์เสียงนี้ไม่ได้ ลองไฟล์ MP3 หรือ WAV'; }
}
async function djRecToggle() {
  if (djRecorder) { djRecorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    const chunks = [];
    const mr = new MediaRecorder(stream);
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      clearInterval(djRecTimer); djRecorder = null; stream.getTracks().forEach((t) => t.stop());
      $('djRecLbl').textContent = 'อัดเสียงใหม่'; $('djRec').classList.remove('rec');
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      djDraft.bytes = await blob.arrayBuffer(); djDraft.type = blob.type;
      if (!$('djEditName').value) $('djEditName').value = 'เสียงอัด';
      await djDraftCheck();
    };
    mr.start(); djRecorder = mr; $('djRec').classList.add('rec');
    const t0 = Date.now();
    djRecTimer = setInterval(() => { const s = (Date.now() - t0) / 1000; $('djRecLbl').textContent = `กำลังอัด ${s.toFixed(0)} วิ · กดเพื่อหยุด`; if (s >= 15) mr.stop(); }, 250);
  } catch (e) { toast('เปิดไมค์ไม่ได้: ' + e.message, { err: true, ms: 5000 }); }
}


/* ---------------- progress card for long jobs (add songs, rescan) ---------------- */
let jobActive = false, jobHideT = null;
const mb = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB');
function eta(job, frac) {
  // time left from the speed so far (needs a few seconds of data)
  const el = (Date.now() - job.t0) / 1000;
  if (!(frac > 0.02) || el < 3) return '';
  const left = Math.max(0, el / frac - el);
  return ' · เหลืออีกประมาณ ' + (left < 60 ? Math.ceil(left / 5) * 5 + ' วินาที' : Math.round(left / 60) + ' นาที');
}
function jobStart(title, steps, opt = {}) {
  clearTimeout(jobHideT);
  const box = $('job'); box.hidden = false; box.className = 'job';
  $('jobTitle').textContent = title; $('jobPct').textContent = ''; $('jobText').textContent = ''; $('jobSub').textContent = '';
  $('jobSteps').innerHTML = steps.map((t) => `<li><i></i><span></span></li>`).join('');
  [...$('jobSteps').children].forEach((li, i) => (li.querySelector('span').textContent = steps[i]));
  $('jobCancel').hidden = !opt.cancel; $('jobCancel').disabled = false; $('jobClose').hidden = true;
  $('jobCancel').onclick = () => { $('jobCancel').disabled = true; opt.cancel && opt.cancel(); };
  $('jobClose').onclick = () => { box.hidden = true; };
  $('jobMin').onclick = () => box.classList.toggle('mini');
  jobActive = true; keepAwake(true);
  const job = {
    t0: Date.now(), cur: -1, n: steps.length,
    step(i) {
      if (i === job.cur) return; job.cur = i; job.t0 = Date.now();
      [...$('jobSteps').children].forEach((li, k) => { li.className = k < i ? 'done' : k === i ? 'now' : ''; });
      job.set({ pct: null });
    },
    set({ pct, text, sub } = {}) {
      if (pct !== undefined) {
        const ind = pct == null; box.classList.toggle('ind', ind);
        $('jobFill').style.width = ind ? '' : Math.round(Math.min(1, pct) * 100) + '%';
        $('jobPct').textContent = ind ? '' : Math.round(Math.min(1, pct) * 100) + '%';
      }
      if (text !== undefined) $('jobText').textContent = text;
      if (sub !== undefined) $('jobSub').textContent = sub;
    },
    finish(cls, text, sub, ms) {
      jobActive = false;
      box.classList.remove('ind'); box.classList.add(cls);
      if (cls === 'ok') { [...$('jobSteps').children].forEach((li) => (li.className = 'done')); $('jobFill').style.width = '100%'; $('jobPct').textContent = '100%'; }
      $('jobText').textContent = text || ''; $('jobSub').textContent = sub || '';
      $('jobCancel').hidden = true; $('jobClose').hidden = false;
      if (ms) jobHideT = setTimeout(() => { box.hidden = true; }, ms);
    },
    done(text, sub, ms = 8000) { job.finish('ok', text, sub, ms); },
    fail(text, sub) { job.finish('err', text, sub, 0); },
  };
  return job;
}


/* ---------------- my own wallpaper pictures ---------------- */
async function refreshMyImgs() { try { myImgs = await listImages(); } catch { myImgs = []; } return myImgs; }
function myWallpapers() { return myImgs.map((i) => ({ id: 'img:' + i.key, name: i.name, img: true })); }
function pickWallpaper(id, name) { save('wallpaper', id); stage.setWallpaper(id); renderWallpapers(); stage.showOsd('พื้นหลัง: ' + name); }
async function renderMyWallpapers() {
  const box = $('wpMine'); if (!box) return;
  box.innerHTML = '';
  for (const w of myImgs) {
    const id = 'img:' + w.key;
    const b = document.createElement('button'); b.dataset.id = id; b.title = w.name; b.className = 'mine' + (id === settings.wallpaper ? ' on' : '');
    const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy';
    if (thumbUrls.has(w.key)) im.src = thumbUrls.get(w.key);
    else import('./wpimages.js').then((m) => m.getImage(w.key)).then((o) => { if (o && o.blob) { const u = URL.createObjectURL(o.blob); thumbUrls.set(w.key, u); im.src = u; } });
    const sp = document.createElement('span'); sp.textContent = w.name + (w.driveId ? ' ☁' : '');
    const del = document.createElement('i'); del.className = 'wp-del'; del.textContent = '✕'; del.title = 'ลบรูปนี้';
    del.onclick = (e) => {
      e.stopPropagation();
      if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = 'แตะอีกครั้งเพื่อลบ'; setTimeout(() => { del.classList.remove('sure'); del.textContent = '✕'; }, 3000); return; }
      deleteWpImage(w);
    };
    b.append(im, sp, del);
    b.onclick = () => pickWallpaper(id, w.name);
    box.append(b);
  }
  const n = myImgs.length, cloud = myImgs.filter((i) => i.driveId).length;
  $('wpInfo').textContent = n ? `มีรูปของฉัน ${n} รูป` + (cloud ? ` (อยู่ใน Drive ${cloud} รูป ☁)` : '') + ' · แตะรูปเพื่อใช้ · ✕ เพื่อลบ' : 'ยังไม่มีรูป · เพิ่มรูปวิว เวที ทะเล ทุ่งนา ฯลฯ แล้วระบบจะใส่การเคลื่อนไหว (ซูมช้า + เอฟเฟกต์) ให้เอง';
}
async function deleteWpImage(w) {
  try {
    if (w.driveId && be && settings.wpDrive) await be.post('wpDelete', { id: w.driveId }).catch(() => { });
    await removeImage(w.key);
    const u = thumbUrls.get(w.key); if (u) { URL.revokeObjectURL(u); thumbUrls.delete(w.key); }
    if (settings.wallpaper === 'img:' + w.key) { save('wallpaper', 'nebula'); stage.setWallpaper('nebula'); }
    await refreshMyImgs(); renderWallpapers();
  } catch (e) { toast('ลบรูปไม่ได้: ' + e.message, { err: true }); }
}
const wpFileName = (name) => name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + '.jpg';
async function addWpImages(files) {
  const job = jobStart(`เพิ่มรูปพื้นหลัง ${files.length.toLocaleString()} รูป`, ['ย่อรูปให้พอดีจอ (1920×1080)', settings.wpDrive && be ? 'เก็บขึ้น Google Drive' : 'บันทึกในเครื่องนี้']);
  let cloudOk = !!(settings.wpDrive && be), cloudErr = '';
  const done = [];
  try {
    job.step(0);
    for (const [i, f] of files.entries()) {
      job.set({ pct: i / files.length, text: `กำลังย่อรูป ${i + 1} / ${files.length}`, sub: f.name + eta(job, i / files.length) });
      try {
        const jpg = await resizeToJpeg(f);
        const name = niceName(f.name);
        const key = await addImage(name, jpg);
        done.push({ key, name, jpg });
      } catch { /* not a picture the browser can open */ }
    }
    if (cloudOk && done.length) {
      job.step(1);
      for (let i = 0; i < done.length; i += 4) {
        const part = done.slice(i, i + 4);
        job.set({ pct: i / done.length, text: `เก็บขึ้น Drive ${Math.min(done.length, i + 4)} / ${done.length}`, sub: part.map((x) => x.name).join(', ') + eta(job, i / done.length) });
        const files2 = [];
        for (const x of part) files2.push({ rel: wpFileName(x.name), b64: await blobB64(x.jpg) });
        try {
          const up = await be.post('upload', { dest: 'Wallpapers', files: files2 });
          for (const [k, x] of part.entries()) { const r = up.files[files2[k].rel]; if (r) await setDriveId(x.key, r.id); }
        } catch (e) { cloudOk = false; cloudErr = /ไม่รู้จักคำสั่ง/.test(e.message) ? 'ต้องอัปเดต Apps Script เป็น 2.2' : /insufficient|permission|scope/i.test(e.message) ? 'Apps Script ยังไม่มีสิทธิ์เขียน Drive (อัปเดตเป็น 2.2 แล้วอนุญาตสิทธิ์)' : e.message; break; }
      }
    }
    await refreshMyImgs(); renderWallpapers();
    if (done.length && !settings.wallpaper.startsWith('img:')) pickWallpaper('img:' + done[0].key, done[0].name);
    if (cloudErr) job.fail(`เพิ่มรูปในเครื่องนี้แล้ว ${done.length} รูป แต่เก็บขึ้น Drive ไม่ได้`, cloudErr);
    else job.done(`เพิ่มรูปพื้นหลังแล้ว ${done.length.toLocaleString()} รูป`, done.length < files.length ? `ข้าม ${files.length - done.length} ไฟล์ที่เปิดไม่ได้` : (cloudOk ? 'ทุกเครื่องจะได้รูปชุดนี้เมื่อเปิดแอป' : 'เก็บไว้ในเครื่องนี้'));
  } catch (e) { job.fail('เพิ่มรูปไม่สำเร็จ', e.message); }
}
function blobB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
/** bring pictures other devices put in Drive to this device (and drop ones deleted there) */
async function syncWpDrive(force) {
  if (!be || !settings.wpDrive || wpSyncing) return;
  if (!force && Date.now() - wpSyncAt < 60000) return;
  wpSyncing = true; wpSyncAt = Date.now();
  let job = null;
  try {
    const r = await be.call('wpList');
    const items = r.items || [], local = await refreshMyImgs();
    const have = new Map(local.filter((i) => i.driveId).map((i) => [i.driveId, i]));
    const ids = new Set(items.map((x) => x.id));
    const missing = items.filter((x) => !have.has(x.id));
    let changed = false;
    for (const i of local) if (i.driveId && !ids.has(i.driveId)) { await removeImage(i.key); changed = true; }
    if (missing.length) {
      job = jobStart(`รับรูปพื้นหลังจาก Drive ${missing.length} รูป`, ['ดาวน์โหลดรูป']);
      job.step(0);
      for (const [k, x] of missing.entries()) {
        job.set({ pct: k / missing.length, text: `ดาวน์โหลด ${k + 1} / ${missing.length}`, sub: x.name + eta(job, k / missing.length) });
        const bytes = await be.file(x.id, x.modified);
        let blob = new Blob([bytes], { type: /png$/i.test(x.name) ? 'image/png' : 'image/jpeg' });
        if (x.size > 900 * 1024) blob = await resizeToJpeg(blob); // a big picture someone dropped straight into Drive
        await addImage(niceName(x.name), blob, x.id);
      }
      changed = true;
      job.done(`ได้รูปพื้นหลังจาก Drive ${missing.length} รูป`, '', 4000);
    }
    if (changed) { await refreshMyImgs(); renderWallpapers(); }
  } catch (e) {
    if (job) job.fail('รับรูปจาก Drive ไม่สำเร็จ', e.message);
    // an older Apps Script (no wpList): stay local, say it once in settings
    else if (/ไม่รู้จักคำสั่ง/.test(e.message)) { const el = $('wpInfo'); if (el) el.textContent += ' · การเก็บรูปใน Drive ต้องอัปเดต Apps Script เป็น 2.2'; }
  } finally { wpSyncing = false; }
}


/* ---------------- Hi-Fi music player + sound processor ---------------- */
function getHifiDsp() {
  const ctx = engine && engine.ctx; if (!ctx) return null;
  if (!hifiDsp || hifiDsp.ctx !== ctx) {
    hifiDsp = new HiFiDSP(ctx);
    hifiDsp.set(LS.get('hifiDsp', {}));
    hifiDsp.out.connect(ctx.destination); if (engine.recordDest) hifiDsp.out.connect(engine.recordDest);
  }
  return hifiDsp;
}
/** karaoke music -> kOut -> (Hi-Fi DSP or straight to the speakers) */
function ensureOutChain() {
  if (!engine || !engine.ctx || !engine.eqOut) return;
  if (!engine.kOut) {
    const kOut = engine.ctx.createGain();
    const src = djBus ? djBus.duck : engine.eqOut;
    src.disconnect(); src.connect(kOut);
    engine.kOut = kOut;
  }
  engine.kOut.disconnect();
  if (settings.hifiKaraoke) { const d = getHifiDsp(); engine.kOut.connect(d.input); }
  else { engine.kOut.connect(engine.ctx.destination); if (engine.recordDest) engine.kOut.connect(engine.recordDest); }
}
function setKaraokeDsp(on) { save('hifiKaraoke', on); ensureOutChain(); toast(on ? 'คาราโอเกะใช้เสียงไฮไฟแล้ว (EQ / Sound Field / Enhancer)' : 'คาราโอเกะกลับเป็นเสียงปกติ', { ms: 2200 }); }
function hifiChip() {
  const c = $('hifiChip'); if (!c || !hifi) return;
  const show = !!(hifi.cur && !hifi.isOpen());
  c.hidden = !show; if (!show) return;
  c.querySelector('span').textContent = hifi.cur.title || '';
  c.querySelector('b').textContent = hifi.playing ? '▶' : '❚❚';
  c.classList.toggle('playing', hifi.playing);
}
function openHifi() {
  if (!hifi) {
    hifi = new HiFi({
      getCtx: () => { if (!engine || !engine.ctx) return null; if (engine.ctx.state !== 'running') engine.ctx.resume().catch(() => { }); return engine.ctx; },
      getDsp: getHifiDsp,
      getBe: (it) => { const s = library.find((x) => x.id === it.id); return s ? beOf(s) : be; },
      getLibrary: () => library,
      getPlaylists: () => { const m = new Map(library.map((s) => [s.id, s])); return playlists.map((p) => ({ name: p.name, songs: p.items.map((x) => m.get(x.id) || (String(x.id).startsWith('yt:') ? ytSong({ v: x.id.slice(3), title: x.title, channel: x.artist }) : null)).filter(Boolean) })); },
      ytSearch: (q) => searchYtIndex(q).map((s) => ({ src: 'yt', v: s.ytId, title: s.title, artist: s.artist, cover: s.thumb })),
      toast, LS, icon,
      // music mode does not hold the screen on (lock the phone and keep listening) – only YouTube needs the screen
      onActive: (on) => { hifiActive = on; keepAwake(on && !!hifi && !!hifi.cur && hifi.cur.src === 'yt'); hifiChip(); },
      mainBe: () => be,
      addMusic: (files) => { openAdd(true); if (files && files.length) addPicked(files); },
      syncMp3: (force) => syncMp3(force),
      organize: () => {
        if (!organizer) organizer = new Organizer({ be: () => be, icon, toast, ml: hifi.ml, library: () => library,
          refresh: async () => { await loadLibrary(true); await syncMp3(true); hifi.ml.scan(); if (hifi.isOpen()) hifi.renderList(); } });
        organizer.open();
      },
      beforePlay: () => { if (!isCopy() && engine.kind && !engine.paused) act('pause'); },
      setKaraokeDsp, getKaraokeDsp: () => settings.hifiKaraoke,
    });
    const origClose = hifi.close.bind(hifi);
    hifi.close = () => { origClose(); hifiChip(); };
    const origRender = hifi.renderDisplay.bind(hifi);
    hifi.renderDisplay = () => { origRender(); hifiChip(); };
  }
  closeModals();
  hifi.open(); hifiChip(); syncMp3();
}
