// The "คลังเพลง" page of the Hi-Fi player, laid out like a music app: home, songs, artists, albums, genres, years, favourites.
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coll = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });
const fmt = (s) => { if (!s || !isFinite(s)) return ''; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} ชม. ${m} นาที` : `${m}:${String(s % 60).padStart(2, '0')}`; };
const mins = (s) => { s = Math.round(s || 0); if (s < 60) return s + ' วินาที'; const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} ชม. ${m} นาที` : `${m} นาที`; };
const NO_ARTIST = 'ไม่ทราบศิลปิน', NO_ALBUM = 'ไม่ระบุอัลบั้ม';
const VIEWS = [['home', 'หน้าแรก', 'home'], ['songs', 'เพลง', 'music'], ['artists', 'ศิลปิน', 'mic'], ['albums', 'อัลบั้ม', 'disc-3'], ['genres', 'แนวเพลง', 'tag'], ['years', 'ปี', 'calendar'], ['favs', 'โปรด', 'heart']];

export class LibView {
  constructor(hf, ml) { this.hf = hf; this.ml = ml; this.view = { v: 'home' }; this.stack = []; this.nav = []; this.showAdd = false; this.io = null; }
  go(v, arg, push = true) { if (push) this.stack.push(this.view); this.view = { v, arg }; this.hf.renderList(); const l = this.hf.$('.hf-list'); if (l) l.scrollTop = 0; }
  back() { this.view = this.stack.pop() || { v: 'home' }; this.hf.renderList(); }
  toItem(t) { return t.src === 'yt' ? { src: 'yt', v: t.v, title: t.title, artist: t.artist, cover: t.cover, album: t.album } : { src: 'drive', id: t.id, title: t.title, artist: t.artist, ext: t.ext, modified: t.modified, lib: t.lib, album: t.album, dur: t.dur || undefined }; }

  groups(tracks) {
    const albums = new Map(), artists = new Map(), genres = new Map(), years = new Map();
    for (const t of tracks) {
      const ar = t.artist || NO_ARTIST, alb = t.album || NO_ALBUM, aa = t.albumArtist || ar;
      const ak = alb + '\u0001' + (t.album ? (t.src === 'yt' ? 'yt' : aa) : ar);
      let A = albums.get(ak); if (!A) albums.set(ak, (A = { name: alb, artist: aa, year: t.year, tracks: [], yt: t.src === 'yt' }));
      A.tracks.push(t); if (!A.year && t.year) A.year = t.year; if (A.artist !== aa && A.yt) A.artist = 'หลายศิลปิน';
      for (const one of ar.split(/\s*(?:,|&|feat\.?|ft\.?| x |\/)\s*/i).filter(Boolean).slice(0, 3)) { let R = artists.get(one); if (!R) artists.set(one, (R = { name: one, tracks: [] })); R.tracks.push(t); }
      if (t.genre) { let G = genres.get(t.genre); if (!G) genres.set(t.genre, (G = { name: t.genre, tracks: [] })); G.tracks.push(t); }
      if (t.year) { let Y = years.get(t.year); if (!Y) years.set(t.year, (Y = { name: t.year, tracks: [] })); Y.tracks.push(t); }
    }
    return { albums, artists, genres, years };
  }
  sortAlbum(ts) { return [...ts].sort((a, b) => (a.disc || 0) - (b.disc || 0) || (a.track || 999) - (b.track || 999) || coll.compare(a.title, b.title)); }

  render(box, q) {
    const I = this.hf.d.icon, ml = this.ml, tracks = ml.tracks();
    this.nav = []; this.trMap = new Map(tracks.map((t) => [t.key, t]));
    const navId = (fn) => (this.nav.push(fn), this.nav.length - 1);
    const scan = ml.scanning && ml.todo ? `<span class="ml-scan">${I('loader')} อ่านข้อมูลเพลง ${ml.done}/${ml.todo}</span>` : '';
    const v = this.view.v, drill = !['home', 'songs', 'artists', 'albums', 'genres', 'years', 'favs'].includes(v);
    let h = `<div class="ml-top">${drill ? `<button class="ml-back" data-ml="back">${I('chevron-left')} กลับ</button>` : ''}<div class="ml-nav">${VIEWS.map(([k, t, ic]) => `<button data-ml="v:${k}" class="${k === v || (drill && this.stack.length && this.stack[0].v === k) ? 'on' : ''}">${I(ic)}${t}</button>`).join('')}</div>
      <button class="ml-addmp3" data-ml="addmp3">${I('folder-plus')} เพิ่ม MP3</button><button class="ml-refresh" data-ml="organize" title="ตั้งชื่ออัลบั้มและชื่อเพลงในโฟลเดอร์ MP3 ให้เป็นระเบียบ">${I('wand-sparkles')} จัดระเบียบ</button><button class="ml-refresh" data-ml="refresh" title="อ่านโฟลเดอร์ MP3 ใน Google Drive ใหม่">${I('refresh-cw')} โหลดจาก Drive</button><button class="ml-addyt" data-ml="addyt">${I('youtube')} เพิ่มลิงก์ YouTube</button>${scan}</div>`;
    if (this.showAdd) h += `<div class="ml-form"><b>บันทึกคลิป / เพลย์ลิสต์ YouTube เข้าคลังเพลง</b><small>วางลิงก์ได้หลายบรรทัด (คลิปเดี่ยว หรือเพลย์ลิสต์ที่มี list=…) · เก็บแค่รายชื่อใน Google Sheet ไม่ดาวน์โหลดไฟล์ จึงไม่กินพื้นที่ Drive</small>
      <textarea rows="3" placeholder="https://www.youtube.com/watch?v=…&#10;https://www.youtube.com/playlist?list=…"></textarea>
      <div class="ml-frow"><input type="text" placeholder="ชื่ออัลบั้ม (เว้นว่าง = ใช้ชื่อเพลย์ลิสต์)"><button data-ml="addgo" class="primary">บันทึกเข้าคลัง</button><button data-ml="addyt">ปิด</button></div><p class="ml-msg"></p></div>`;
    if (!tracks.length) { box.innerHTML = h + '<p class="hf-empty">ยังไม่มีเพลงในคลัง · กด “เพิ่ม MP3” เพื่ออัปโหลดไฟล์เพลงจากเครื่องนี้ (หรือลากไฟล์มาวางที่หน้านี้) หรือกด “เพิ่มลิงก์ YouTube”</p>'; this.hf.rowItems = []; this.hf.lastItems = []; return; }
    const G = this.groups(tracks);
    let songs = null; // a song list at the bottom of the page (rows with the usual add / next buttons)
    const head = (title, sub, cov, list, round) => `<div class="ml-head">${this.cov(cov, round ? 'round big' : 'big')}<div><small>${sub[0]}</small><h2>${esc(title)}</h2><p>${sub[1]}</p>
      <div class="ml-acts"><button class="primary" data-ml="play:${navId(() => list)}">${I('play')} เล่นทั้งหมด</button><button data-ml="shuf:${navId(() => list)}">${I('shuffle')} สุ่ม</button><button data-ml="queue:${navId(() => list)}">${I('list-plus')} เข้าคิว</button></div></div></div>`;
    const albumCards = (arr) => `<div class="ml-grid">${arr.map((A) => `<button class="ml-card" data-ml="nav:${navId(() => this.go('album', A))}">${this.cov(A.tracks.find((t) => t.cover || t.pic) || A.tracks[0])}<b>${esc(A.name)}</b><small>${esc(A.artist)}${A.year ? ' · ' + A.year : ''}</small></button>`).join('')}</div>`;
    const artistCards = (arr) => `<div class="ml-grid">${arr.map((R) => `<button class="ml-card ar" data-ml="nav:${navId(() => this.go('artist', R))}">${this.cov(R.tracks.find((t) => t.cover || t.pic) || R.tracks[0], 'round')}<b>${esc(R.name)}</b><small>${R.tracks.length} เพลง</small></button>`).join('')}</div>`;
    const shelf = (title, arr, kind) => (arr.length ? `<section><h3>${title}</h3><div class="ml-shelf">${arr.map((x) => kind === 'track'
      ? `<button class="ml-card" data-ml="playone:${navId(() => x)}">${this.cov(x)}<b>${esc(x.title)}</b><small>${esc(x.artist || '')}</small></button>`
      : `<button class="ml-card" data-ml="nav:${navId(() => this.go('album', x))}">${this.cov(x.tracks.find((t) => t.cover || t.pic) || x.tracks[0])}<b>${esc(x.name)}</b><small>${esc(x.artist)}</small></button>`).join('')}</div></section>` : '');
    const chips = (map, kind) => `<div class="ml-chips">${[...map.values()].sort((a, b) => (kind === 'year' ? b.name - a.name : b.tracks.length - a.tracks.length || coll.compare(a.name, b.name))).map((x) => `<button data-ml="nav:${navId(() => this.go(kind, x))}">${esc(x.name)}<small>${x.tracks.length}</small></button>`).join('')}</div>`;

    if (q) {
      const ql = q.toLowerCase(), m = (s) => String(s || '').toLowerCase().includes(ql);
      const ars = [...G.artists.values()].filter((R) => m(R.name)).slice(0, 12), als = [...G.albums.values()].filter((A) => m(A.name)).slice(0, 12);
      songs = tracks.filter((t) => m(t.title) || m(t.artist) || m(t.album)).sort((a, b) => coll.compare(a.title, b.title)).slice(0, 400);
      if (ars.length) h += `<section><h3>ศิลปิน</h3>${artistCards(ars)}</section>`;
      if (als.length) h += `<section><h3>อัลบั้ม</h3>${albumCards(als)}</section>`;
      h += `<h3 class="ml-h3">เพลง (${songs.length})</h3>`;
    } else if (v === 'home') {
      const st = (t) => ml.st(t) || {};
      const recent = tracks.filter((t) => st(t).l).sort((a, b) => st(b).l - st(a).l).slice(0, 15);
      const most = tracks.filter((t) => ml.plays(t) > 1).sort((a, b) => ml.plays(b) - ml.plays(a)).slice(0, 15);
      const added = [...tracks].sort((a, b) => b.added - a.added).slice(0, 15);
      const favN = tracks.filter((t) => ml.isFav(t)).length;
      const albs = [...G.albums.values()].filter((A) => A.tracks.length > 1 || A.name !== NO_ALBUM).sort((a, b) => Math.max(...b.tracks.map((t) => ml.plays(t))) - Math.max(...a.tracks.map((t) => ml.plays(t))) || b.tracks.length - a.tracks.length).slice(0, 15);
      h += `<div class="ml-stats"><button data-ml="v:songs"><b>${tracks.length}</b>เพลง</button><button data-ml="v:artists"><b>${G.artists.size}</b>ศิลปิน</button><button data-ml="v:albums"><b>${G.albums.size}</b>อัลบั้ม</button><button data-ml="v:favs"><b>${favN}</b>เพลงโปรด</button><span><b>${mins(tracks.reduce((s, t) => s + (t.dur || 0), 0))}</b>ความยาวรวม</span></div>`;
      h += `<div class="ml-mixes"><button data-ml="mix:all">${I('shuffle')} สุ่มทั้งคลัง</button><button data-ml="mix:favs">${I('heart')} สุ่มเพลงโปรด</button><button data-ml="mix:most">${I('flame')} เพลงฟังบ่อย</button><button data-ml="mix:new">${I('sparkles')} เพลงเพิ่มใหม่</button></div>`;
      h += shelf('ฟังล่าสุด', recent, 'track') + shelf('ฟังบ่อย', most, 'track') + shelf('เพิ่มล่าสุด', added, 'track') + shelf('อัลบั้ม', albs, 'album');
    } else if (v === 'songs') { songs = [...tracks].sort((a, b) => coll.compare(a.title, b.title)); h += `<h3 class="ml-h3">เพลงทั้งหมด (${songs.length})</h3>`; }
    else if (v === 'artists') h += artistCards([...G.artists.values()].sort((a, b) => coll.compare(a.name, b.name)));
    else if (v === 'albums') h += albumCards([...G.albums.values()].filter((A) => A.name !== NO_ALBUM).sort((a, b) => coll.compare(a.name, b.name)));
    else if (v === 'genres') h += G.genres.size ? chips(G.genres, 'genre') : '<p class="hf-empty">ยังไม่พบข้อมูลแนวเพลงในไฟล์ (แท็ก Genre)</p>';
    else if (v === 'years') h += G.years.size ? chips(G.years, 'year') : '<p class="hf-empty">ยังไม่พบข้อมูลปีในไฟล์ (แท็ก Year)</p>';
    else if (v === 'favs') { songs = tracks.filter((t) => ml.isFav(t)).sort((a, b) => (ml.st(b).fu || 0) - (ml.st(a).fu || 0)); h += songs.length ? head('เพลงโปรด', ['เพลย์ลิสต์อัตโนมัติ', `${songs.length} เพลง`], null, songs) : '<p class="hf-empty">ยังไม่มีเพลงโปรด · กด ♥ ที่เพลงเพื่อเก็บไว้ที่นี่ (ซิงก์ทุกเครื่องผ่าน Google Sheet)</p>'; }
    else if (v === 'album') { const A = this.fresh(G.albums, this.view.arg); songs = this.sortAlbum(A.tracks); h += head(A.name, [A.yt ? 'อัลบั้ม YouTube' : 'อัลบั้ม', `${esc(A.artist)}${A.year ? ' · ' + A.year : ''} · ${songs.length} เพลง${songs.some((t) => t.dur) ? ' · ' + mins(songs.reduce((s, t) => s + (t.dur || 0), 0)) : ''}`], songs.find((t) => t.cover || t.pic) || songs[0], songs); }
    else if (v === 'artist') {
      const R = this.fresh(G.artists, this.view.arg); songs = [...R.tracks].sort((a, b) => ml.plays(b) - ml.plays(a) || coll.compare(a.title, b.title));
      const als = [...G.albums.values()].filter((A) => A.tracks.some((t) => R.tracks.includes(t)) && A.name !== NO_ALBUM);
      h += head(R.name, ['ศิลปิน', `${songs.length} เพลง · ${als.length} อัลบั้ม`], songs.find((t) => t.cover || t.pic) || songs[0], songs, true) + (als.length ? `<section><h3>อัลบั้ม</h3>${albumCards(als)}</section>` : '') + '<h3 class="ml-h3">เพลง</h3>';
    } else if (v === 'genre' || v === 'year') { const R = this.fresh(v === 'genre' ? G.genres : G.years, this.view.arg); songs = [...R.tracks].sort((a, b) => coll.compare(a.artist, b.artist) || coll.compare(a.title, b.title)); h += head(R.name, [v === 'genre' ? 'แนวเพลง' : 'ปี', `${songs.length} เพลง`], songs.find((t) => t.cover || t.pic), songs); }

    const curKey = this.hf.cur ? this.hf.key(this.hf.cur) : '';
    if (songs) {
      const numbered = v === 'album' && !q;
      h += `<div class="ml-songs">${songs.map((t, i) => `<div class="hf-item${this.hf.key(t) === curKey ? ' cur' : ''}" data-i="${i}" data-play>
        ${numbered ? `<div class="ml-no">${t.track || i + 1}</div>` : this.cov(t, 'sm')}
        <div class="hf-it"><b>${esc(t.title)}</b><small>${t.src === 'yt' ? '<i class="ml-yt">YouTube</i> ' : ''}${esc(t.artist || '')}${!numbered && t.album ? ' · ' + esc(t.album) : ''}</small></div>
        <span class="ml-dur">${fmt(t.dur)}</span>
        <div class="hf-acts"><button data-act="fav" class="${ml.isFav(t) ? 'on' : ''}" title="เพลงโปรด">${I('heart')}</button><button data-act="next" title="เล่นต่อจากเพลงนี้">${I('list-ordered')}</button><button data-act="add" title="เพิ่มเข้าคิว">${I('list-plus')}</button>${t.src === 'yt' ? `<button data-act="unsave" title="เอาออกจากคลัง">${I('x')}</button>` : ''}</div></div>`).join('')}</div>`;
    }
    box.innerHTML = h;
    this.hf.rowItems = songs ? songs.map((t) => this.toItem(t)) : []; this.hf.lastItems = this.hf.rowItems;
    this.hf.$('.hf-addall').hidden = !songs || !songs.length;
    this.lazyCovers(box);
  }
  /** after a re-scan the group objects are rebuilt: look the opened one up again by name */
  fresh(map, old) { if (!old) return { name: '', tracks: [] }; for (const x of map.values()) if (x.name === old.name && (x.artist === undefined || x.artist === old.artist)) return x; return old; }
  cov(t, cls = '') {
    if (!t) return `<i class="ml-cov ${cls} none" style="--h:${(0) % 360}"></i>`;
    const hue = [...String(t.album || t.title || '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 7);
    if (t.cover) return `<i class="ml-cov ${cls}" style="background-image:url('${esc(t.cover)}')"></i>`;
    const c = this.ml.covers.get(t.key);
    if (c) return `<i class="ml-cov ${cls}" style="background-image:url('${c}')"></i>`;
    return `<i class="ml-cov ${cls} none" style="--h:${hue}" data-cov="${esc(t.key)}"><b>${esc((t.album || t.title || '♪').trim().slice(0, 1))}</b></i>`;
  }
  lazyCovers(box) {
    if (this.io) this.io.disconnect();
    const els = box.querySelectorAll('[data-cov]'); if (!els.length) return;
    this.io = new IntersectionObserver((ents) => {
      for (const e of ents) {
        if (!e.isIntersecting) continue; this.io.unobserve(e.target);
        const t = this.trMap.get(e.target.dataset.cov); if (!t || (!t.pic && !this.ml.covers.has(t.key) && t.tagged)) continue;
        this.ml.cover(t).then((u) => { if (u) { e.target.style.backgroundImage = `url('${u}')`; e.target.classList.remove('none'); e.target.innerHTML = ''; } });
      }
    }, { root: box.closest('.hf-list'), rootMargin: '200px' });
    els.forEach((el) => this.io.observe(el));
  }
  async click(b) {
    const a = b.dataset.ml, hf = this.hf;
    if (a === 'back') return this.back();
    if (a.startsWith('v:')) { this.stack = []; this.view = { v: a.slice(2) }; hf.$('.hf-search input').value = ''; return hf.renderList(); }
    if (a === 'addmp3') return hf.d.addMusic && hf.d.addMusic();
    if (a === 'organize') return hf.d.organize && hf.d.organize();
    if (a === 'refresh') {
      b.disabled = true; b.classList.add('spin');
      try { const n = hf.d.syncMp3 ? await hf.d.syncMp3(true) : 0; hf.d.toast(n ? `พบเพลงใหม่ในโฟลเดอร์ MP3 ${n} เพลง` : 'อ่านโฟลเดอร์ MP3 ใน Drive แล้ว · ไม่มีเพลงใหม่', { ms: 2500 }); }
      finally { b.disabled = false; b.classList.remove('spin'); }
      return hf.renderList();
    }
    if (a === 'addyt') { this.showAdd = !this.showAdd; await hf.renderList(); if (this.showAdd) hf.$('.ml-form textarea').focus(); return; }
    if (a === 'addgo') {
      const f = hf.$('.ml-form'), urls = f.querySelector('textarea').value.split(/[\s,]+/).filter((u) => /youtu\.?be|^[\w-]{11}$|list=/.test(u)), msg = f.querySelector('.ml-msg');
      if (!urls.length) { msg.textContent = 'ไม่พบลิงก์ YouTube'; return; }
      b.disabled = true; msg.textContent = 'กำลังบันทึก… (เพลย์ลิสต์ยาวอาจใช้เวลาครู่หนึ่ง)';
      try {
        const r = await this.ml.addYt(urls, f.querySelector('input').value.trim());
        const m2 = hf.$('.ml-msg') || msg; m2.textContent = `บันทึกแล้ว ${r.added} เพลง${r.dup ? ` · มีอยู่แล้ว ${r.dup}` : ''}${r.skipped ? ` · ข้าม ${r.skipped} (คลิปส่วนตัว/ถูกลบ/ฝังไม่ได้)` : ''}`;
        f.querySelector('textarea').value = ''; setTimeout(() => { this.showAdd = false; hf.renderList(); }, 2500);
      } catch (e) { (hf.$('.ml-msg') || msg).textContent = 'บันทึกไม่ได้: ' + e.message; } finally { b.disabled = false; }
      return;
    }
    const [k, n] = a.split(':'); const fn = this.nav[+n];
    if (k === 'nav') return fn && fn();
    if (k === 'playone') { const t = fn(); return hf.add(this.toItem(t), { playNow: true }); }
    if (k === 'play' || k === 'shuf' || k === 'queue') {
      let list = fn().map((t) => this.toItem(t)); if (!list.length) return;
      if (k === 'shuf') list = shuffle(list);
      if (k === 'queue') return hf.add(list.slice(0, 500));
      return hf.playList(list.slice(0, 500));
    }
    if (k === 'mix') {
      const ts = this.ml.tracks(); let list;
      if (n === 'all') list = shuffle(ts); else if (n === 'favs') list = shuffle(ts.filter((t) => this.ml.isFav(t)));
      else if (n === 'most') list = ts.filter((t) => this.ml.plays(t) > 0).sort((a, b) => this.ml.plays(b) - this.ml.plays(a)).slice(0, 50);
      else list = [...ts].sort((a, b) => b.added - a.added).slice(0, 50);
      if (!list.length) return hf.d.toast(n === 'favs' ? 'ยังไม่มีเพลงโปรด' : 'ยังไม่มีประวัติการฟัง', { ms: 2000 });
      return hf.playList(list.slice(0, 300).map((t) => this.toItem(t)));
    }
  }
}
function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
