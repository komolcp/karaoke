import { Engine, EQ_FREQS } from './engine.js';
import { Stage, W, H } from './stage.js';
import { Backend, LS, clearSongCache, storageInfo } from './drive.js';
import { loadMidiSong, parseLrc } from './formats.js';
import { Room } from './room.js';

const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbw-jtYLPiLm7IkV1sxe_-nnYck-DBZ9Omb_pKQP_WibhWhbNMopftfRVl2RfHB6J8l59Q/exec';

const APP_VERSION = '2.2.2';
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
  else if (filter === 'pl') src = playlistSongs();
  else if (filter !== 'all') src = library.filter((s) => s.kind === filter);
  view = toks.length ? src.filter((s) => toks.every((t) => s._q.includes(t))) : src;
  $('plBar').hidden = filter !== 'pl';
  if (toks.length) {
    const ex = view.findIndex((s) => norm(s.code) === q);
    if (ex > 0) { const [x] = view.splice(ex, 1); view.unshift(x); }
  }
  sel = 0;
  $('vspacer').style.height = view.length * ROW + 'px';
  $('vlist').scrollTop = 0;
  $('libCount').textContent = `${view.length.toLocaleString()} เพลง` + (view.length !== library.length ? ` จาก ${library.length.toLocaleString()}` : '');
  $('emptyLib').hidden = library.length > 0;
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
  $('smPlRemove').hidden = !(filter === 'pl' && curPl());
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
const slim = (s) => ({ uid: s.uid || uid(), id: s.id, ext: s.ext, kind: s.kind, code: s.code, title: s.title, artist: s.artist, key: s.key, modified: s.modified, lyrId: s.lyrId, curId: s.curId, lrcId: s.lrcId, size: s.size });
function saveQueue() { if (!isCopy()) LS.set('queue', queue.map(slim)); }
function addToQueue(s, playNow = false, from = null, next = false) {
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
    li.draggable = !coarse; li.dataset.i = i;
    if (i === qSel) li.className = 'sel';
    li.innerHTML = `<div class="qt"><b></b><small></small></div><span class="qbtns">${coarse ? '<button class="link qup" title="เลื่อนขึ้น">▲</button>' : ''}<button class="qx link" title="ลบออกจากคิว">✕</button></span>`;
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
let playToken = 0, busy = false, mediaUrl = null, failStreak = 0;
async function playNext() {
  if (engine.recording) await finishRecording();
  const s = queue.shift(); renderQueue();
  if (!s) { stopAll(); return; }
  await playSong(s);
}
async function loadSongData(s, prog) {
  if (!be) throw new Error('ยังไม่ได้เชื่อมต่อคลังเพลง');
  if (WEB_UNPLAYABLE.includes(s.ext)) throw new Error(`ไฟล์ ${s.ext.toUpperCase()} เล่นบนเว็บไม่ได้ ต้องแปลงเป็น MP4 ก่อน (ใช้โปรแกรมบน Windows)`);
  if (s.kind === 'midi') {
    const [main, lyr, cur] = await Promise.all([
      be.file(s.id, s.modified, prog),
      s.lyrId ? be.file(s.lyrId, s.modified) : null,
      s.curId ? be.file(s.curId, s.modified) : null,
    ]);
    const song = loadMidiSong({ ext: s.ext, main, lyr, cur, meta: { title: s.title, artist: s.artist, key: s.key, code: s.code } });
    song.id = s.id;
    return song;
  }
  const [bytes, lrc] = await Promise.all([be.file(s.id, s.modified, prog), s.lrcId ? be.file(s.lrcId, s.modified).catch(() => null) : null]);
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = URL.createObjectURL(new Blob([bytes], { type: MIME[s.ext] || '' }));
  return { kind: s.kind, id: s.id, title: s.title, artist: s.artist, code: s.code, key: s.key, url: mediaUrl, lyrics: lrc ? parseLrc(lrc) : [] };
}
/** opts: {startAt, paused, key, rate} (used when this device takes over as Master mid-song) */
async function playSong(s, opts = {}) {
  const token = ++playToken;
  busy = true;
  engine.cancel(); stopFollow(); current = null; stage.setSong(null);
  loadingMsg = 'กำลังโหลด… ' + s.title;
  updateNowPlaying(s);
  try {
    await engineReady;
    if (token !== playToken) return;
    const prog = (got, total) => { if (token === playToken) loadingMsg = total ? `กำลังโหลดจาก Drive… ${Math.round((got / total) * 100)}%` : `กำลังโหลดจาก Drive… ${fmtMB(got)}`; };
    engine.key = opts.key || 0; engine.rate = opts.rate || 1; updateKeyRate();
    engine.setMusicVol(settings.musicVol);
    const song = await loadSongData(s, prog);
    if (token !== playToken) return;
    if (song.kind === 'midi') {
      stage.setSong(song, null);
      await engine.playMidi(song);
      current = { ...s, ...song };
    } else {
      stage.setSong(song, $('media'));
      $('media').muted = false;
      try { await engine.playMedia(song.url, s.kind); }
      catch (err) {
        if (err.message === 'superseded') throw err;
        if (err.name === 'NotAllowedError') { engine.kind = s.kind; showAudioGate(); }
        else throw new Error(s.kind === 'video' ? 'เครื่องนี้เล่นวิดีโอไฟล์นี้ไม่ได้ ลองแปลงเป็น MP4 (H.264)' : 'เครื่องนี้เล่นไฟล์เสียงนี้ไม่ได้');
      }
      current = { ...s, ...song };
    }
    if (opts.startAt) engine.time = opts.startAt;
    if (opts.paused && !engine.paused) engine.togglePause();
    if (opts.key) engine.setKey(opts.key);
    if (opts.rate && opts.rate !== 1) engine.setRate(opts.rate);
    if (engine.ctx && engine.ctx.state !== 'running') showAudioGate();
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
    room && room.stateChanged();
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
  room && room.stateChanged();
}
function stopAll() {
  playToken++; busy = false;
  engine.cancel(); stopFollow(); current = null; loadingMsg = null; stage.setSong(null);
  if (engine.recording) finishRecording();
  keepAwake(false);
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
  $('npTitle').textContent = s ? s.title : 'ยังไม่ได้เล่นเพลง';
  $('npSub').innerHTML = '&nbsp;';
  if (s) $('npSub').textContent = [s.artist, s.code && 'รหัส ' + s.code, s.key && 'คีย์ ' + s.key, KIND_LABEL[s.kind]].filter(Boolean).join(' • ');
}
let shownKey = 0, shownRate = 1;
function updateKeyRate(k = engine.key, r = engine.rate) {
  shownKey = k; shownRate = r;
  $('keyVal').textContent = (k > 0 ? '+' : '') + k;
  $('rateVal').textContent = Math.round(r * 100) + '%';
}
function changeKey(d) { engine.setKey(engine.key + d); updateKeyRate(); stage.showOsd('คีย์ ' + (engine.key > 0 ? '+' : '') + engine.key); }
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
    fx: fx, sf: sfSel,
  };
}

/* ---------------- Copy side: follow the Master ---------------- */
let follow = { uid: null, song: null, base: { pos: 0, at: 0, playing: false, rate: 1 }, duration: 0, token: 0 };
function followTime() {
  const b = follow.base;
  return b.playing ? b.pos + ((performance.now() - b.at) / 1000) * b.rate : b.pos;
}
function stopFollow() {
  follow.token++;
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
    if (song.kind === 'video') {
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
function syncFollowMedia() {
  if (!follow.song || follow.song.kind !== 'video') return;
  const m = $('media');
  if (!m.src) return;
  const t = followTime();
  if (follow.base.playing && m.paused) m.play().catch(() => { });
  if (!follow.base.playing && !m.paused) m.pause();
  if (Math.abs(m.playbackRate - follow.base.rate) > 0.01) m.playbackRate = follow.base.rate;
  if (Math.abs(m.currentTime - t) > 0.35) m.currentTime = t;
}
function applySnapshot(snap, { becomeMaster, fresh } = {}) {
  if (becomeMaster) {
    // this device now plays the audio
    stopFollow();
    engine.setMusicVol(settings.musicVol); $('media').muted = false;
    if (fresh || !snap) { queue = LS.get('queue', []); renderQueue(); stopAll(); return; }
    queue = snap.queue || []; renderQueue();
    if (snap.fx) applyFx(snap.fx, true);
    if (snap.sf && snap.sf !== sfSel) selectSoundfont(snap.sf, { remote: true });
    if (snap.current) {
      const startAt = snap.playing ? snap.pos + 0.3 * (snap.rate || 1) : snap.pos;
      playSong(snap.current, { startAt, paused: !snap.playing, key: snap.key, rate: snap.rate });
    } else stopAll();
    return;
  }
  if (!snap) return;
  // follower
  if (engine.kind) engine.cancel();
  engine.setMusicVol(0);
  queue = snap.queue || []; renderQueue();
  follow.base = { pos: snap.pos || 0, at: performance.now(), playing: !!snap.playing, rate: snap.rate || 1 };
  follow.duration = snap.duration || 0;
  updateKeyRate(snap.key || 0, snap.rate || 1);
  if (snap.melodyOn !== undefined) $('btnMelody').classList.toggle('on', snap.melodyOn);
  if (snap.fx) { fx = snap.fx; if (!$('eqModal').hidden) renderEq(); }
  if (snap.sf) remoteSf = snap.sf;
  const cur = snap.current;
  if (!cur) { if (follow.uid) { stopFollow(); stage.setSong(null); } current = null; loadingMsg = snap.loading || null; updateNowPlaying(null); return; }
  if (cur.uid !== follow.uid) followSong(cur);
  current = cur;
}
function onTick(d) {
  if (!follow.uid || d.uid !== follow.uid) return;
  const prevKey = shownKey;
  follow.base = { pos: d.pos, at: performance.now(), playing: !!d.playing, rate: d.rate || 1 };
  if (d.key !== prevKey || d.rate !== shownRate) updateKeyRate(d.key || 0, d.rate || 1);
}
function demote() {
  // stop making sound; this device becomes a follower
  playToken++; busy = false;
  if (engine.recording) finishRecording();
  engine.cancel(); current = null; loadingMsg = null; stage.setSong(null);
  follow.uid = null;
}

/* ---------------- audio permission gate (Master started remotely before anyone tapped) ---------------- */
function showAudioGate() { $('audioGate').hidden = false; }
async function openAudioGate() {
  $('audioGate').hidden = true;
  try { await engine.resume(); } catch { }
  const m = $('media');
  if (engine.kind && engine.kind !== 'midi' && m.paused) m.play().catch(() => { });
}

/* ---------------- room UI ---------------- */
function renderRoom() {
  const chip = $('roomChip');
  if (!room) { chip.textContent = '…'; return; }
  const n = room.members.length;
  const off = !room.online;
  chip.className = 'roomchip' + (room.isCopy ? ' copy' : '') + (off ? ' off' : '');
  chip.innerHTML = room.isCopy
    ? `<span class="ico">📱</span><span class="rc-t">Copy</span><b>${room.roomCode}</b>${n > 1 ? `<span class="cnt">${n}</span>` : ''}`
    : `<span class="ico">👑</span><span class="rc-t">Master</span><b>${room.roomCode}</b>${n > 1 ? `<span class="cnt">${n}</span>` : ''}`;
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
  const list = mem.map((m) => `<li class="${m.role}">${m.role === 'master' ? '👑' : '📱'} <span></span>${m.id === room.id ? ' <em>(เครื่องนี้)</em>' : ''}</li>`).join('');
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
      <h3>เครื่องในห้อง (${mem.length})</h3><ul class="members">${list}</ul>
      <div class="row"><button id="btnReqMaster" class="primary"${room.pendingReq ? ' disabled' : ''}>${room.pendingReq ? 'รอ Master ตอบรับ…' : '👑 ขอเป็น Master'}</button><button id="btnLeave">ออกจากห้อง</button></div>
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
    onOther: (e) => { if (e === 'pl') loadPlaylists(true); },
    onCmdFailed: () => toast('ส่งคำสั่งถึงเครื่อง Master ไม่สำเร็จ กำลังเชื่อมต่อใหม่… ลองกดอีกครั้ง', { err: true, ms: 5000 }),
  });
  window.__karaoke = { room, act, snapshot, get queue() { return queue; }, get follow() { return follow; }, get current() { return current; }, log: [] };
  renderRoom();
  try { await room.start(); }
  catch (e) { toast('ระบบห้องใช้ไม่ได้ตอนนี้ – ใช้งานเครื่องเดียวได้ตามปกติ (' + e.message + ')', { err: true, ms: 7000 }); }
  renderRoom();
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
    const copy = isCopy();
    const t = copy ? followTime() : engine.time;
    if (copy) syncFollowMedia();
    stage.draw(t, { loading: loadingMsg, recording: engine.recording, idleHint: be ? (coarse ? 'แตะเพลงเพื่อเข้าคิว' : 'เลือกเพลงแล้วกด Enter เพื่อเข้าคิว') : 'ยังไม่ได้เชื่อมต่อคลังเพลง' });
    pvCtx.drawImage(stage.canvas, 0, 0, pvCtx.canvas.width, pvCtx.canvas.height);
    if (tvCtx) tvCtx.drawImage(stage.canvas, 0, 0, W, H);
    if (!seeking) {
      const d = copy ? (follow.song?.duration || follow.duration || 0) : (engine.duration || current?.duration || 0);
      $('seek').value = d ? Math.round((t / d) * 1000) : 0;
      $('tCur').textContent = fmt(t); $('tDur').textContent = fmt(d);
    }
    $('btnPlay').textContent = (copy ? follow.base.playing && follow.uid : engine.kind && !engine.paused) ? '❚❚' : '▶';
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
  if (['settings', 'connect', 'songMenu', 'roomModal', 'reqModal', 'qMenu', 'askModal', 'plPick', 'eqModal'].some((id) => !$(id).hidden)) { if (e.key === 'Escape') closeModals(); return; }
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
function closeModals() { for (const id of ['settings', 'songMenu', 'roomModal', 'qMenu', 'plPick', 'eqModal']) $(id).hidden = true; if (!$('askModal').hidden) $('askCancel').click(); if (be) $('connect').hidden = true; }
async function openSettings() {
  $('selTheme').value = settings.theme; $('chkAutoNext').checked = settings.autoNext; $('chkMonitor').checked = settings.monitorMic;
  renderSfSelect();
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
  return pl.items.map((x) => m.get(x.id)).filter(Boolean);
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
const driveSoundfonts = () => (LS.get('lib', null) || {}).soundfonts || [];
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
        const ok = remote ? true : await ask('ไฟล์ชุดเสียงใหญ่มาก', `${f.name} ขนาด ${fmtMB(f.size)} อาจทำให้ iPad / มือถือค้างหรือปิดตัวเอง ต้องการลองโหลดไหม?`, { ok: 'ลองโหลด' });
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
    if (sfLoaded !== 'default') { try { await engine.loadSoundfont(await fetchSoundfont()); sfLoaded = 'default'; } catch { } }
    sfSel = sfLoaded || 'default'; LS.set('sfSel', sfSel);
  } finally {
    loadingMsg = prev && !/ชุดเสียง|เสียงดนตรี/.test(prev) ? prev : null;
    if (!$('settings').hidden) renderSfSelect();
    room && room.stateChanged();
  }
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

  startRoom();
  const url = LS.get('url', '') || DEFAULT_URL, pin = LS.get('pin', '');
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
    sfLoaded = 'default';
  } catch (e) {
    console.error(e);
    toast('เตรียมเสียงไม่สำเร็จ: ' + e.message, { err: true, ms: 9000 });
  }
  loadingMsg = null;
  engine.onEnded = onEnded;
  engine.setMusicVol(settings.musicVol); engine.setMicVol(settings.micVol); engine.setEcho(settings.echo);
  engine.setMelody(settings.melodyOn, settings.melodyVol); engine.setMonitor(settings.monitorMic);
  applyFx(fx, true);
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
  $('vlist').addEventListener('dblclick', (e) => { if (coarse) return; const r = e.target.closest('.vrow'); if (r) addToQueue(view[+r.dataset.i], e.ctrlKey); });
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
  wirePlaylists(); wireEq();
  const seek = $('seek');
  seek.addEventListener('input', () => { seeking = true; const d = isCopy() ? (follow.song?.duration || follow.duration || 0) : engine.duration; $('tCur').textContent = fmt((seek.value / 1000) * d); });
  seek.addEventListener('change', () => {
    const d = isCopy() ? (follow.song?.duration || follow.duration || 0) : engine.duration;
    act('seek', { t: (seek.value / 1000) * d }); seeking = false;
  });
  const vol = (id, key, fn) => $(id).addEventListener('input', () => { const v = $(id).value / 100; save(key, v); fn(v); });
  vol('musicVol', 'musicVol', (v) => engine.setMusicVol(v));
  vol('micVol', 'micVol', (v) => engine.setMicVol(v));
  vol('echo', 'echo', (v) => engine.setEcho(v));
  $('micVol').closest('.vol').title = 'ระดับเสียงไมค์';
  $('btnSettings').onclick = openSettings;
  for (const id of ['settings', 'songMenu', 'roomModal', 'qMenu', 'plPick', 'eqModal']) $(id).addEventListener('click', (e) => { if (e.target.id === id || e.target.dataset.close != null) $(id).hidden = true; });
  $('btnEmptyScan').onclick = () => rescan();
  $('btnRescan').onclick = () => { $('settings').hidden = true; rescan(); };
  $('btnReconnect').onclick = () => { $('settings').hidden = true; showConnect(); };
  $('btnConnect').onclick = async () => {
    const url = $('cUrl').value.trim() || DEFAULT_URL, pin = $('cPin').value.trim();
    if (!pin) { $('cErr').textContent = 'กรุณาใส่ PIN'; return; }
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) && !LS.get('devAllowAnyUrl', false)) { $('cErr').textContent = 'URL ต้องขึ้นต้นด้วย https://script.google.com/'; return; }
    $('btnConnect').disabled = true; $('cErr').textContent = 'กำลังเชื่อมต่อ…';
    try { await connect(url, pin); $('connect').hidden = true; LS.set('lib', null); await loadLibrary(); }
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
  $('selTheme').onchange = (e) => { save('theme', e.target.value); stage.setTheme(settings.theme); };
  $('selMic').onchange = async (e) => { save('micDevice', e.target.value); if (micOn) toggleMic(true); };
  $('chkAutoNext').onchange = (e) => save('autoNext', e.target.checked);
  $('chkMonitor').onchange = (e) => { save('monitorMic', e.target.checked); engine.setMonitor(settings.monitorMic); };
  document.addEventListener('pointerdown', unlockMedia, { capture: true });
  document.addEventListener('keydown', unlockMedia, { capture: true, once: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && engine.kind) keepAwake(true); });
}

init();
