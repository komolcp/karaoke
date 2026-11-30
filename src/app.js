import { Engine } from './engine.js';
import { Stage, W, H } from './stage.js';
import { Backend, LS, clearSongCache, storageInfo } from './drive.js';
import { loadMidiSong, parseLrc } from './formats.js';

const APP_VERSION = '2.0.0';
const $ = (id) => document.getElementById(id);
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtMB = (b) => (b / 1048576).toFixed(b > 1e8 ? 0 : 1) + ' MB';
const KIND_LABEL = { midi: 'MIDI', audio: 'MP3', video: 'วิดีโอ' };
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime' };
const WEB_UNPLAYABLE = ['avi', 'mpg', 'mpeg', 'dat', 'vob', 'wmv', 'flv', 'wma', '3gp', 'ts'];
const coarse = matchMedia('(pointer: coarse)').matches;

const settings = {
  theme: LS.get('theme', 'blue'), autoNext: LS.get('autoNext', true), melodyOn: LS.get('melodyOn', true), melodyVol: 0.6,
  musicVol: LS.get('musicVol', 0.85), micVol: LS.get('micVol', 0.8), echo: LS.get('echo', 0.3), monitorMic: LS.get('monitorMic', false),
  micDevice: LS.get('micDevice', ''),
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
  $('cUrl').value = LS.get('url', ''); $('cPin').value = LS.get('pin', '');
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
async function loadLibrary() {
  $('scanStatus').textContent = 'กำลังโหลดรายชื่อเพลง…';
  try {
    const lib = await be.library();
    library = lib.songs.map(indexSong);
    $('scanStatus').innerHTML = '';
    if (lib.offline) { $('scanStatus').innerHTML = '<span class="offline">ออฟไลน์ – ใช้รายชื่อเพลงที่เก็บไว้</span>'; }
    if (!library.length && lib.stamp === '0') rescan(); // first time: scan automatically
  } catch (e) {
    $('scanStatus').textContent = '';
    toast('โหลดรายชื่อเพลงไม่ได้: ' + e.message, { err: true, ms: 7000 });
  }
  applyFilter();
}
async function rescan() {
  if (!be) return;
  $('scanStatus').textContent = 'กำลังสแกน Google Drive…';
  $('btnEmptyScan').disabled = true;
  try {
    const r = await be.scan((p) => {
      $('scanStatus').textContent = p.busy ? 'มีเครื่องอื่นกำลังสแกนอยู่ รอสักครู่…' : `กำลังอ่านข้อมูลเพลง… เหลือ ${(p.pending || 0).toLocaleString()} ไฟล์`;
    });
    LS.set('lib', null);
    await loadLibrary();
    toast(`อัปเดตแล้ว พบเพลง ${library.length.toLocaleString()} เพลง`);
    return r;
  } catch (e) {
    toast('สแกนไม่สำเร็จ: ' + e.message, { err: true, ms: 7000 });
  } finally {
    $('scanStatus').textContent = ''; $('btnEmptyScan').disabled = false;
  }
}

/* ---------------- search + list ---------------- */
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function indexSong(s) { s._q = norm(`${s.code} ${s.title} ${s.artist} ${s.folder}`); return s; }

function applyFilter() {
  const q = norm($('q').value);
  const toks = q ? q.split(' ') : [];
  let src = library;
  if (filter === 'fav') src = library.filter((s) => favs.has(s.id));
  else if (filter === 'hist') { const m = new Map(library.map((s) => [s.id, s])); src = history.map((p) => m.get(p)).filter(Boolean); }
  else if (filter !== 'all') src = library.filter((s) => s.kind === filter);
  view = toks.length ? src.filter((s) => toks.every((t) => s._q.includes(t))) : src;
  if (toks.length) {
    const ex = view.findIndex((s) => norm(s.code) === q);
    if (ex > 0) { const [x] = view.splice(ex, 1); view.unshift(x); }
  }
  sel = 0;
  $('vspacer').style.height = view.length * ROW + 'px';
  $('vlist').scrollTop = 0;
  $('libCount').textContent = `${view.length.toLocaleString()} เพลง` + (view.length !== library.length ? ` จาก ${library.length.toLocaleString()}` : '');
  $('emptyLib').hidden = library.length > 0;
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
    c[0].textContent = s.code || ''; c[1].textContent = s.title || ''; c[2].textContent = s.artist || ''; c[3].textContent = s.key || '';
    c[4].firstChild.textContent = (s.ext || '').toUpperCase(); c[4].firstChild.className = 't-' + s.kind;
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
function toggleFav(s) {
  favs.has(s.id) ? favs.delete(s.id) : favs.add(s.id);
  LS.set('favorites', [...favs]); renderList();
}

/* ---------------- song menu (touch) ---------------- */
let menuSong = null;
function openSongMenu(s) {
  menuSong = s;
  $('smTitle').textContent = s.title;
  $('smSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
  $('smFav').textContent = favs.has(s.id) ? '☆ เอาออกจากเพลงโปรด' : '★ เพิ่มเป็นเพลงโปรด';
  $('songMenu').hidden = false;
}

/* ---------------- queue ---------------- */
const slim = (s) => ({ id: s.id, ext: s.ext, kind: s.kind, code: s.code, title: s.title, artist: s.artist, key: s.key, modified: s.modified, lyrId: s.lyrId, curId: s.curId, lrcId: s.lrcId, size: s.size });
function saveQueue() { LS.set('queue', queue.map(slim)); }
function addToQueue(s, playNow = false) {
  if (!s) return;
  if (playNow) { queue.unshift(slim(s)); renderQueue(); playNext(); return; }
  queue.push(slim(s)); renderQueue();
  toast(`เข้าคิว: ${s.title}`, { ms: 1600 });
  if (!current && !busy) playNext();
  else prefetchNext();
}
function moveQ(from, to) { if (to < 0 || to >= queue.length) return; const [x] = queue.splice(from, 1); queue.splice(to, 0, x); renderQueue(); }
function renderQueue() {
  const ol = $('queue'); ol.innerHTML = '';
  queue.forEach((s, i) => {
    const li = document.createElement('li');
    li.draggable = !coarse; li.dataset.i = i;
    if (i === qSel) li.className = 'sel';
    li.innerHTML = `<div class="qt"><b></b><small></small></div><span class="qbtns">${coarse ? '<button class="link qup" title="เลื่อนขึ้น">▲</button>' : ''}<button class="qx link" title="ลบออกจากคิว">✕</button></span>`;
    li.querySelector('b').textContent = s.title;
    li.querySelector('small').textContent = [s.artist, KIND_LABEL[s.kind], s.code].filter(Boolean).join(' • ');
    li.querySelector('.qx').onclick = (e) => { e.stopPropagation(); queue.splice(i, 1); renderQueue(); };
    const up = li.querySelector('.qup'); if (up) up.onclick = (e) => { e.stopPropagation(); moveQ(i, i - 1); };
    li.onclick = () => { qSel = i; renderQueue(); };
    li.ondblclick = () => { const [x] = queue.splice(i, 1); queue.unshift(x); playNext(); };
    li.ondragstart = (e) => { e.dataTransfer.setData('text/plain', i); li.classList.add('drag'); };
    li.ondragend = () => li.classList.remove('drag');
    li.ondragover = (e) => e.preventDefault();
    li.ondrop = (e) => { e.preventDefault(); moveQ(+e.dataTransfer.getData('text/plain'), i); };
    ol.append(li);
  });
  $('qCount').textContent = queue.length; $('mqCount').textContent = queue.length;
  $('qEmpty').hidden = queue.length > 0;
  stage.next = queue[0] ? `${queue[0].title}${queue[0].artist ? ' – ' + queue[0].artist : ''}` : null;
  saveQueue();
}
let prefetching = null;
function prefetchNext() {
  const s = queue[0];
  if (!s || !be || prefetching === s.id) return;
  if (s.kind === 'video' && s.size > 150 * 1048576) return; // large videos: load on demand
  prefetching = s.id;
  const jobs = [be.file(s.id, s.modified)];
  if (s.lyrId) jobs.push(be.file(s.lyrId, s.modified)); if (s.curId) jobs.push(be.file(s.curId, s.modified)); if (s.lrcId) jobs.push(be.file(s.lrcId, s.modified));
  Promise.all(jobs).catch(() => { }).finally(() => { if (prefetching === s.id) prefetching = null; });
}

/* ---------------- playback ---------------- */
let playToken = 0, busy = false, mediaUrl = null;
async function playNext() {
  if (engine.recording) await finishRecording();
  const s = queue.shift(); renderQueue();
  if (!s) { stopAll(); return; }
  await playSong(s);
}
async function playSong(s) {
  const token = ++playToken;
  busy = true;
  engine.cancel(); current = null; stage.setSong(null);
  loadingMsg = 'กำลังโหลด… ' + s.title;
  updateNowPlaying(s);
  try {
    await engineReady;
    if (token !== playToken) return;
    if (!be) throw new Error('ยังไม่ได้เชื่อมต่อคลังเพลง');
    if (WEB_UNPLAYABLE.includes(s.ext)) throw new Error(`ไฟล์ ${s.ext.toUpperCase()} เล่นบนเว็บไม่ได้ ต้องแปลงเป็น MP4 ก่อน (ใช้โปรแกรมบน Windows)`);
    const prog = (got, total) => { if (token === playToken) loadingMsg = total ? `กำลังโหลดจาก Drive… ${Math.round((got / total) * 100)}%` : `กำลังโหลดจาก Drive… ${fmtMB(got)}`; };
    engine.key = 0; engine.rate = 1; updateKeyRate();
    if (s.kind === 'midi') {
      const [main, lyr, cur] = await Promise.all([
        be.file(s.id, s.modified, prog),
        s.lyrId ? be.file(s.lyrId, s.modified) : null,
        s.curId ? be.file(s.curId, s.modified) : null,
      ]);
      if (token !== playToken) return;
      const song = loadMidiSong({ ext: s.ext, main, lyr, cur, meta: { title: s.title, artist: s.artist, key: s.key, code: s.code } });
      song.id = s.id;
      stage.setSong(song, null);
      await engine.playMidi(song);
      current = { ...s, ...song };
    } else {
      const [bytes, lrc] = await Promise.all([be.file(s.id, s.modified, prog), s.lrcId ? be.file(s.lrcId, s.modified).catch(() => null) : null]);
      if (token !== playToken) return;
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      mediaUrl = URL.createObjectURL(new Blob([bytes], { type: MIME[s.ext] || '' }));
      const song = { kind: s.kind, id: s.id, title: s.title, artist: s.artist, code: s.code, lyrics: lrc ? parseLrc(lrc) : [] };
      stage.setSong(song, $('media'));
      try { await engine.playMedia(mediaUrl, s.kind); }
      catch (err) {
        if (err.message === 'superseded') throw err;
        throw new Error(s.kind === 'video' ? 'เครื่องนี้เล่นวิดีโอไฟล์นี้ไม่ได้ ลองแปลงเป็น MP4 (H.264)' : 'เครื่องนี้เล่นไฟล์เสียงนี้ไม่ได้');
      }
      current = { ...s, ...song, duration: engine.duration };
    }
    pickBackground();
    history = [s.id, ...history.filter((p) => p !== s.id)].slice(0, 200);
    LS.set('history', history);
    keepAwake(true);
    prefetchNext();
  } catch (err) {
    if (token !== playToken || err.message === 'superseded') return;
    console.error(err);
    toast('เล่นไม่ได้: ' + (err.message || err), { err: true, ms: 7000 });
    current = null;
    loadingMsg = null; busy = false;
    if (queue.length && settings.autoNext) return playNext();
  }
  if (token === playToken) { loadingMsg = null; busy = false; }
  updateNowPlaying(current);
  renderList();
}
function stopAll() {
  playToken++; busy = false;
  engine.cancel(); current = null; loadingMsg = null; stage.setSong(null);
  if (engine.recording) finishRecording();
  keepAwake(false);
  updateNowPlaying(null); renderList();
}
async function onEnded() {
  if (engine.recording) await finishRecording();
  if (settings.autoNext && queue.length) playNext();
  else stopAll();
}
function updateNowPlaying(s) {
  $('npTitle').textContent = s ? s.title : 'ยังไม่ได้เล่นเพลง';
  $('npSub').innerHTML = '&nbsp;';
  if (s) $('npSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
}
function updateKeyRate() {
  $('keyVal').textContent = (engine.key > 0 ? '+' : '') + engine.key;
  $('rateVal').textContent = Math.round(engine.rate * 100) + '%';
}
function changeKey(d) { engine.setKey(engine.key + d); updateKeyRate(); stage.showOsd('คีย์ ' + (engine.key > 0 ? '+' : '') + engine.key); }
function changeRate(d) { engine.setRate(engine.rate + d); updateKeyRate(); stage.showOsd('ความเร็ว ' + Math.round(engine.rate * 100) + '%'); }
function toggleMelody() {
  save('melodyOn', !settings.melodyOn); engine.setMelody(settings.melodyOn);
  $('btnMelody').classList.toggle('on', settings.melodyOn);
  stage.showOsd(settings.melodyOn ? 'เปิดเสียงนำร้อง' : 'ปิดเสียงนำร้อง');
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { }
}

/* ---------------- mic + recording ---------------- */
let micOn = false;
async function toggleMic(force) {
  const want = force ?? !micOn;
  if (want) {
    try { await engine.resume(); await engine.enableMic(settings.micDevice); micOn = true; }
    catch (e) { toast('เปิดไมค์ไม่ได้: ' + e.message, { err: true }); micOn = false; }
  } else { engine.disableMic(); micOn = false; }
  $('btnMic').classList.toggle('on', micOn);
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
function loop() {
  const id = ++loopId;
  const tick = () => {
    if (id !== loopId) return;
    const t = engine.time;
    stage.draw(t, { loading: loadingMsg, recording: engine.recording, idleHint: be ? (coarse ? 'แตะเพลงเพื่อเข้าคิว' : 'เลือกเพลงแล้วกด Enter เพื่อเข้าคิว') : 'ยังไม่ได้เชื่อมต่อคลังเพลง' });
    pvCtx.drawImage(stage.canvas, 0, 0, pvCtx.canvas.width, pvCtx.canvas.height);
    if (tvCtx) tvCtx.drawImage(stage.canvas, 0, 0, W, H);
    if (!seeking) {
      const d = engine.duration || current?.duration || 0;
      $('seek').value = d ? Math.round((t / d) * 1000) : 0;
      $('tCur').textContent = fmt(t); $('tDur').textContent = fmt(d);
    }
    $('btnPlay').textContent = engine.kind && !engine.paused ? '❚❚' : '▶';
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
  if (!$('settings').hidden || !$('connect').hidden || !$('songMenu').hidden) { if (e.key === 'Escape') closeModals(); return; }
  const k = e.key;
  const fn = { F2: () => playNext(), F4: () => changeKey(-1), F5: () => changeKey(1), F6: () => changeRate(-0.05), F7: () => changeRate(0.05), F8: () => toggleMelody(), F9: () => toggleRecord(), F10: () => toggleTV(), F11: () => toggleFull() }[k];
  if (fn) { e.preventDefault(); fn(); return; }
  if (k === 'Escape') { e.preventDefault(); if (inSearch && $('q').value) { $('q').value = ''; applyFilter(); } else stopAll(); return; }
  if (k === 'ArrowDown') { e.preventDefault(); setSel(sel + 1); return; }
  if (k === 'ArrowUp') { e.preventDefault(); setSel(sel - 1); return; }
  if (k === 'PageDown') { e.preventDefault(); setSel(sel + 15); return; }
  if (k === 'PageUp') { e.preventDefault(); setSel(sel - 15); return; }
  if (k === 'Enter') { e.preventDefault(); if (coarse && inSearch) { $('q').blur(); return; } addToQueue(view[sel], e.ctrlKey); return; }
  if (k === ' ' && !inSearch) { e.preventDefault(); engine.togglePause(); return; }
  if (k === 'Delete' && !inSearch && qSel >= 0) { queue.splice(qSel, 1); qSel = Math.min(qSel, queue.length - 1); renderQueue(); return; }
  if (!inSearch && k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) $('q').focus();
}

/* ---------------- settings ---------------- */
function closeModals() { $('settings').hidden = true; $('songMenu').hidden = true; if (be) $('connect').hidden = true; }
async function openSettings() {
  $('selTheme').value = settings.theme; $('chkAutoNext').checked = settings.autoNext; $('chkMonitor').checked = settings.monitorMic;
  $('sfInfo').textContent = LS.get('sf', '') === 'custom' ? 'ใช้ไฟล์ SoundFont ที่เลือกเองในเครื่องนี้' : 'เสียงมาตรฐาน GeneralUser GS';
  $('appVer').textContent = APP_VERSION;
  const st = await storageInfo();
  $('cacheInfo').textContent = st ? `ใช้ไปแล้ว ${fmtMB(st.used)}${st.quota ? ' จาก ' + fmtMB(st.quota) : ''}` : '';
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    $('selMic').innerHTML = '<option value="">ไมค์เริ่มต้นของเครื่อง</option>' + devs.map((d, i) => `<option value="${d.deviceId}">${d.label || 'ไมค์ ' + (i + 1)}</option>`).join('');
    $('selMic').value = settings.micDevice || '';
  } catch { }
  $('settings').hidden = false;
}

async function fetchSoundfont() {
  if (LS.get('sf', '') === 'custom') {
    try { const c = await caches.open('karaoke-app-user'); const r = await c.match('/custom-soundfont'); if (r) return r.arrayBuffer(); } catch { }
  }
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

/* ---------------- iOS media unlock ---------------- */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let unlocked = false;
function unlockMedia() {
  if (engine.ctx) engine.resume();
  if (unlocked) return; unlocked = true;
  const m = $('media');
  if (!m.src) { m.src = SILENT; m.play().then(() => { if (!engine.kind) { m.pause(); m.removeAttribute('src'); m.load(); } }).catch(() => { }); }
}

/* ---------------- init ---------------- */
async function init() {
  document.body.dataset.pane = 'lib';
  ROW = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 40;
  engine = new Engine($('media'));
  stage = new Stage(); stage.setTheme(settings.theme);
  pvCtx = $('preview').getContext('2d');
  sizePreview();
  try { await document.fonts.load('600 40px Kanit', 'ก'); } catch { }
  loop();
  renderQueue();
  wire();

  const url = LS.get('url', ''), pin = LS.get('pin', '');
  if (url && pin) {
    connect(url, pin).then(loadLibrary).catch((e) => {
      // offline? still allow cached library
      const lib = LS.get('lib', null);
      be = new Backend(url, pin);
      if (lib) { library = lib.songs.map(indexSong); applyFilter(); $('scanStatus').innerHTML = '<span class="offline">ติดต่อ Drive ไม่ได้ – ' + e.message + '</span>'; }
      else showConnect(e.message);
    });
  } else showConnect();

  loadingMsg = 'กำลังโหลดเสียงดนตรี…';
  try {
    await engine.init(await fetchSoundfont());
  } catch (e) {
    console.error(e);
    toast('เตรียมเสียงไม่สำเร็จ: ' + e.message, { err: true, ms: 9000 });
  }
  loadingMsg = null;
  engine.onEnded = onEnded;
  engine.setMusicVol(settings.musicVol); engine.setMicVol(settings.micVol); engine.setEcho(settings.echo);
  engine.setMelody(settings.melodyOn, settings.melodyVol); engine.setMonitor(settings.monitorMic);
  engineReadyResolve();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}

function wire() {
  $('musicVol').value = settings.musicVol * 100; $('micVol').value = settings.micVol * 100; $('echo').value = settings.echo * 100;
  $('btnMelody').classList.toggle('on', settings.melodyOn);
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
  $('vlist').addEventListener('dblclick', (e) => { if (coarse) return; const r = e.target.closest('.vrow'); if (r) addToQueue(view[+r.dataset.i], e.ctrlKey); });
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.f; [...$('tabs').children].forEach((x) => x.classList.toggle('on', x === b)); applyFilter();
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
  $('smQueue').onclick = () => { addToQueue(menuSong); $('songMenu').hidden = true; };
  $('smPlay').onclick = () => { addToQueue(menuSong, true); $('songMenu').hidden = true; };
  $('smFav').onclick = () => { toggleFav(menuSong); $('songMenu').hidden = true; };
  $('btnPlay').onclick = () => { if (!engine.kind) { if (queue.length) playNext(); else if (view[sel] && !coarse) addToQueue(view[sel]); } else engine.togglePause(); };
  $('btnStop').onclick = stopAll;
  $('btnNext').onclick = playNext;
  $('keyDn').onclick = () => changeKey(-1); $('keyUp').onclick = () => changeKey(1);
  $('rateDn').onclick = () => changeRate(-0.05); $('rateUp').onclick = () => changeRate(0.05);
  $('btnMelody').onclick = toggleMelody;
  $('btnMic').onclick = () => toggleMic();
  $('btnRec').onclick = toggleRecord;
  $('btnTV').onclick = toggleTV;
  $('btnFull').onclick = toggleFull;
  $('previewBox').addEventListener('dblclick', toggleFull);
  $('btnClearQ').onclick = () => { queue = []; renderQueue(); };
  const seek = $('seek');
  seek.addEventListener('input', () => { seeking = true; $('tCur').textContent = fmt((seek.value / 1000) * engine.duration); });
  seek.addEventListener('change', () => { engine.time = (seek.value / 1000) * engine.duration; seeking = false; });
  const vol = (id, key, fn) => $(id).addEventListener('input', () => { const v = $(id).value / 100; save(key, v); fn(v); });
  vol('musicVol', 'musicVol', (v) => engine.setMusicVol(v));
  vol('micVol', 'micVol', (v) => engine.setMicVol(v));
  vol('echo', 'echo', (v) => engine.setEcho(v));
  $('btnSettings').onclick = openSettings;
  for (const id of ['settings', 'songMenu']) $(id).addEventListener('click', (e) => { if (e.target.id === id || e.target.dataset.close != null) $(id).hidden = true; });
  $('btnEmptyScan').onclick = () => rescan();
  $('btnRescan').onclick = () => { $('settings').hidden = true; rescan(); };
  $('btnReconnect').onclick = () => { $('settings').hidden = true; showConnect(); };
  $('btnConnect').onclick = async () => {
    const url = $('cUrl').value.trim(), pin = $('cPin').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) && !LS.get('devAllowAnyUrl', false)) { $('cErr').textContent = 'URL ต้องขึ้นต้นด้วย https://script.google.com/'; return; }
    $('btnConnect').disabled = true; $('cErr').textContent = 'กำลังเชื่อมต่อ…';
    try { await connect(url, pin); $('connect').hidden = true; LS.set('lib', null); await loadLibrary(); }
    catch (e) { $('cErr').textContent = e.message; }
    finally { $('btnConnect').disabled = false; }
  };
  $('btnClearCache').onclick = async () => { await clearSongCache(); toast('ล้างเพลงที่เก็บไว้แล้ว'); openSettings(); };
  $('sfFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    loadingMsg = 'กำลังโหลดเสียงดนตรี…';
    try {
      const buf = await f.arrayBuffer();
      await engine.loadSoundfont(buf);
      const c = await caches.open('karaoke-app-user'); await c.put('/custom-soundfont', new Response(buf));
      LS.set('sf', 'custom'); toast('เปลี่ยนชุดเสียงแล้ว');
    } catch (err) { toast('ใช้ไฟล์นี้ไม่ได้: ' + err.message, { err: true }); }
    loadingMsg = null; openSettings();
  };
  $('btnSfDefault').onclick = async () => {
    LS.set('sf', ''); loadingMsg = 'กำลังโหลดเสียงดนตรี…';
    try { await engine.loadSoundfont(await fetchSoundfont()); } catch (err) { toast(err.message, { err: true }); }
    loadingMsg = null; openSettings();
  };
  $('selTheme').onchange = (e) => { save('theme', e.target.value); stage.setTheme(settings.theme); };
  $('selMic').onchange = async (e) => { save('micDevice', e.target.value); if (micOn) toggleMic(true); };
  $('chkAutoNext').onchange = (e) => save('autoNext', e.target.checked);
  $('chkMonitor').onchange = (e) => { save('monitorMic', e.target.checked); engine.setMonitor(settings.monitorMic); };
  document.addEventListener('pointerdown', unlockMedia, { capture: true });
  document.addEventListener('keydown', unlockMedia, { capture: true, once: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && engine.kind) keepAwake(true); });
}

init();
