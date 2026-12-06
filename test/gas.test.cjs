'use strict';
const assert = require('assert');
const zlib = require('zlib');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { makeDrive, makeGas } = require('./mock.cjs');

const SRC_ROOT = process.argv[2];
const CODE = path.join(__dirname, '../gas/Code.gs');
const TMP = path.join(SRC_ROOT, '..', 'drive-inc');

(async () => {
  const F = await import('../src/formats.js');
  // 1) inflate vs zlib
  {
    const ctx = {}; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(CODE, 'utf8') + ';this.inf=inflateZlib_;', ctx);
    const rnd = (n) => { const b = Buffer.alloc(n); let x = 12345; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = (x >>> 16) % 7 === 0 ? (x >>> 8) & 255 : 65 + (i % 13); } return b; };
    for (const s of [Buffer.from('ใจสั่งมาว่าฮักเจ้า '.repeat(200)), rnd(5000), Buffer.alloc(0), Buffer.from('a'), rnd(70000)])
      for (const level of [0, 1, 6, 9]) assert.ok(Buffer.from(ctx.inf(new Uint8Array(zlib.deflateSync(s, { level })))).equals(s));
    console.log('inflate OK');
  }
  // fresh copy of the test drive so we can change it
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.cpSync(SRC_ROOT, TMP, { recursive: true });

  const browserMeta = async (gas, drive) => {
    // what the web app does: pending -> partial reads -> parse -> post meta
    const rd = (id, a, b) => { const r = drive.handle('GET', `/drive/v3/files/${id}?alt=media`, { Authorization: 'Bearer tok-1', Range: `bytes=${a}-${b}` }); return new Uint8Array(r.body); };
    const pend = JSON.parse(gas.doGet({ pin: '1234', a: 'pending', limit: '500' }));
    const items = pend.items.map(([id, ext, size, lyrId]) => {
      if (ext === 'emk') {
        let info = F.emkInfoFromPrefix(rd(id, 0, Math.min(size, 8192) - 1));
        if (info._tbl) { const [a, b] = info._tbl; const rg = F.emkInfoRange(rd(id, a, b - 1), a); info = F.emkInfoFromBlock(rd(id, rg[0], rg[1] - 1), rg[0]); }
        return { id, code: info.CODE, title: info.TITLE, artist: info.ARTIST, key: info.KEY, status: 'ok' };
      }
      if (lyrId) return { id, ...F.lyrHeader(rd(lyrId, 0, 1023)), status: 'ok' };
      return { id, ...F.karHeader(rd(id, 0, 65535)), status: 'ok' };
    });
    const sv = JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'meta', items })));
    return { asked: pend.total, ...sv };
  };
  const scanWeb = (gas, restart = true) => {
    let r = JSON.parse(gas.doGet({ pin: '1234', a: 'scan', restart: restart ? '1' : '0' }));
    let tot = { visited: r.visited, skipped: r.skippedFolders, changed: r.changedFolders }, g = 0;
    while (r.walking && g++ < 50) { r = JSON.parse(gas.doGet({ pin: '1234', a: 'scan' })); tot.visited += r.visited; tot.skipped += r.skippedFolders; tot.changed += r.changedFolders; }
    return { ...r, ...tot };
  };
  const post0 = (b) => JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', ...b })));
  const songsOf = (gas) => { const l = JSON.parse(gas.doGet({ pin: '1234', a: 'list' })); return { l, songs: l.songs.map((s) => Object.fromEntries(l.cols.map((c, i) => [c, s[i]]))) }; };

  let drive = makeDrive(TMP);
  const gas = makeGas(CODE, drive, null);
  assert.match(gas.doGet({ pin: 'x', a: 'ping' }), /รหัสผ่านไม่ถูกต้อง/);
  // first scan: walk all folders, metadata read by the "browser"
  let r = scanWeb(gas);
  console.log('scan#1', JSON.stringify({ visited: r.visited, changed: r.changed, skipped: r.skipped, pending: r.pending, folders: r.folders }));
  assert.ok(r.pending >= 2, 'midi files wait for metadata');
  const fetchesBefore = gas.stats.fetches;
  const m = await browserMeta(gas, drive);
  assert.strictEqual(gas.stats.fetches, fetchesBefore, 'server made no UrlFetch downloads');
  assert.strictEqual(m.pending, 0);
  let { l, songs } = songsOf(gas);
  const emk = songs.find((s) => s.ext === 'emk');
  assert.strictEqual(emk.code, 'PM30222'); assert.strictEqual(emk.title, 'ใจสั่งมาว่าฮักเจ้า'); assert.strictEqual(emk.key, 'Ebm'); assert.strictEqual(emk.artist, 'เบียร์ พร้อมพงษ์');
  const ncn = songs.find((s) => s.ext === 'mid');
  assert.ok(ncn.lyrId && ncn.curId); assert.strictEqual(ncn.title, 'ใจสั่งมาว่าฮักเจ้า');
  const mp3 = songs.find((s) => s.ext === 'mp3'); assert.ok(mp3.lrcId); assert.strictEqual(mp3.artist, 'ทดสอบ');
  assert.strictEqual(songs.length, 5); assert.strictEqual(l.soundfonts.length, 1);
  // EMK exact-path parser (table at the end) also works
  { const buf = new Uint8Array(fs.readFileSync(path.join(TMP, 'Karaoke/EMK/ลูกทุ่ง/PM30222.emk')));
    const pre = F.emkInfoFromPrefix(buf.subarray(0, 100)); assert.ok(pre._tbl, 'falls back to table');
    const rg = F.emkInfoRange(buf.subarray(pre._tbl[0], pre._tbl[1]), pre._tbl[0]);
    assert.strictEqual(F.emkInfoFromBlock(buf.subarray(rg[0], rg[1]), rg[0]).CODE, 'PM30222'); }
  // user edit kept
  gas.state().sheets.Songs.find((x) => x[0] === emk.id)[8] = 'ชื่อที่แก้เอง';
  // 2) rescan with nothing changed: every folder skipped
  r = scanWeb(gas);
  console.log('scan#2', JSON.stringify({ visited: r.visited, changed: r.changed, skipped: r.skipped, pending: r.pending }));
  assert.strictEqual(r.changed, 0); assert.strictEqual(r.skipped, r.visited); assert.strictEqual(r.pending, 0);
  assert.ok(songsOf(gas).songs.some((s) => s.title === 'ชื่อที่แก้เอง'), 'edit kept');
  // 3) add a song in one folder + remove one in another: only those folders re-read
  fs.copyFileSync(path.join(TMP, 'Karaoke/EMK/ลูกทุ่ง/PM30222.emk'), path.join(TMP, 'Karaoke/EMK/ลูกทุ่ง/PM99999.emk'));
  fs.rmSync(path.join(TMP, 'Karaoke/Video/ศิลปิน - วิดีโอทดสอบ.avi'));
  fs.mkdirSync(path.join(TMP, 'Karaoke/ใหม่/ซ้อน'), { recursive: true });
  fs.copyFileSync(path.join(TMP, 'Karaoke/MP3/ทดสอบ - เพลงเอ็มพีสาม.mp3'), path.join(TMP, 'Karaoke/ใหม่/ซ้อน/ศิลปินใหม่ - เพลงใหม่.mp3'));
  drive = makeDrive(TMP); gas.setDrive && gas.setDrive(drive);
  r = scanWeb(gas);
  console.log('scan#3', JSON.stringify({ visited: r.visited, changed: r.changed, skipped: r.skipped, pending: r.pending }));
  assert.strictEqual(r.changed, 4, 'ลูกทุ่ง + Video + ใหม่ + ใหม่/ซ้อน changed'); assert.strictEqual(r.pending, 1);
  await browserMeta(gas, drive);
  ({ songs } = songsOf(gas));
  assert.ok(!songs.some((s) => s.ext === 'avi'), 'deleted file removed');
  assert.ok(songs.some((s) => s.title === 'เพลงใหม่' && s.artist === 'ศิลปินใหม่' && s.folder === 'ใหม่/ซ้อน'), 'nested new folder found');
  assert.strictEqual(songs.filter((s) => s.code === 'PM30222').length, 2, 'copied EMK read (code inside file)');
  assert.ok(songs.some((s) => s.title === 'ชื่อที่แก้เอง'), 'edit still kept');
  // 3b) a song saved with only its file name (failed read) is queued again on the next update
  { const row = gas.state().sheets.Songs.find((x) => x[3] === 'emk' && x[8] !== 'ชื่อที่แก้เอง');
    row[8] = row[1].replace(/\.emk$/i, ''); row[9] = ''; row[14] = 'ok';
    r = scanWeb(gas); assert.strictEqual(r.pending, 1, 'filename-only EMK re-queued');
    await browserMeta(gas, drive); assert.strictEqual(row[8], 'ใจสั่งมาว่าฮักเจ้า'); console.log('re-read OK'); }
  // 3c) CODE=0 / TITLE=000 from a file -> file name is used (and old rows are repaired on the next update)
  { const row = gas.state().sheets.Songs.find((x) => x[3] === 'emk');
    row[7] = '000'; row[8] = '0'; row[9] = 'ศิลปิน'; row[14] = 'ok';
    r = scanWeb(gas); const base = row[1].replace(/\.emk$/i, '');
    assert.strictEqual(row[7], base); assert.strictEqual(row[8], base); console.log('junk code repaired');
    row[14] = 'pending'; post0({ a: 'meta', items: [{ id: row[0], code: '0', title: '00', artist: 'ก', status: 'ok' }] });
    assert.strictEqual(row[7], base); assert.strictEqual(row[8], base); }
  // 4) delete a whole folder
  fs.rmSync(path.join(TMP, 'Karaoke/ใหม่'), { recursive: true });
  drive = makeDrive(TMP); gas.setDrive(drive);
  r = scanWeb(gas);
  ({ songs } = songsOf(gas));
  assert.ok(!songs.some((s) => s.title === 'เพลงใหม่'), 'removed folder dropped');
  console.log('scan#4 songs', songs.length, 'folders', r.folders);
  // 5) editor run (server-side metadata) still works
  const gas2 = makeGas(CODE, makeDrive(TMP), null);
  gas2.scanAll();
  assert.strictEqual(songsOf(gas2).songs.find((s) => s.ext === 'emk').code, 'PM30222');
  // 6) import from an old sheet: other account (ids differ) -> matched by folder + file; same account -> rows added
  { const g3 = makeGas(CODE, makeDrive(TMP), null);
    let rr = JSON.parse(g3.doGet({ pin: '1234', a: 'scan', restart: '1' })); while (rr.walking) rr = JSON.parse(g3.doGet({ pin: '1234', a: 'scan' }));
    const before = JSON.parse(g3.doGet({ pin: '1234', a: 'pending' })).total;
    const songsRows = gas.state().sheets.Songs; // the first sheet (has real details)
    const head = songsRows[0];
    const other = [head.slice(0, 15)].concat(songsRows.slice(1).map((r) => ['X' + r[0]].concat(r.slice(1, 15)))); // old 15-column layout, other ids
    g3.others['OLD1234567890123456789012345'] = { Songs: other };
    const res = JSON.parse(g3.doPost(JSON.stringify({ pin: '1234', a: 'importSheet', src: 'https://docs.google.com/spreadsheets/d/OLD1234567890123456789012345/edit' })));
    console.log('import other account', JSON.stringify(res), 'pending before', before);
    assert.ok(res.matched >= 3 && res.pending < before);
    const g4 = makeGas(CODE, makeDrive(TMP), null);
    g4.state().sheets['นำเข้า'] = songsRows.map((r) => r.slice());
    const res2 = JSON.parse(g4.doPost(JSON.stringify({ pin: '1234', a: 'importSheet', src: '' })));
    console.log('import same account into an empty sheet', JSON.stringify(res2));
    assert.ok(res2.added >= 4);
    let r4 = JSON.parse(g4.doGet({ pin: '1234', a: 'scan', restart: '1' })); while (r4.walking) r4 = JSON.parse(g4.doGet({ pin: '1234', a: 'scan' }));
    assert.ok(r4.pending <= 1, 'only the row that had no details is read again');
    assert.ok(songsOf(g4).songs.some((x) => x.title === 'ใจสั่งมาว่าฮักเจ้า' && x.ext === 'emk'));
  }
  // 7) several song folders
  { fs.mkdirSync(path.join(TMP, 'แชร์มา/ชุด1'), { recursive: true });
    fs.copyFileSync(path.join(TMP, 'Karaoke/MP3/ทดสอบ - เพลงเอ็มพีสาม.mp3'), path.join(TMP, 'แชร์มา/ชุด1/คนอื่น - เพลงแชร์.mp3'));
    const CODE2 = path.join(TMP, '..', 'Code-multi.gs');
    fs.writeFileSync(CODE2, fs.readFileSync(CODE, 'utf8').replace("const MUSIC_FOLDER = 'Karaoke';", "const MUSIC_FOLDER = 'Karaoke, แชร์มา';"));
    const g5 = makeGas(CODE2, makeDrive(TMP), null);
    let r5 = JSON.parse(g5.doGet({ pin: '1234', a: 'scan', restart: '1' })); while (r5.walking) r5 = JSON.parse(g5.doGet({ pin: '1234', a: 'scan' }));
    const ss5 = songsOf(g5).songs;
    const sh = ss5.find((x) => x.title === 'เพลงแชร์');
    console.log('multi-folder songs', ss5.length, sh && sh.folder);
    assert.ok(sh && sh.folder === 'แชร์มา/ชุด1'); assert.ok(ss5.some((x) => x.folder === 'MP3'));
    fs.rmSync(path.join(TMP, 'แชร์มา'), { recursive: true }); }
  // playlists
  const post = (b) => JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', ...b })));
  assert.ok(post({ a: 'plSet', name: 'สงกรานต์', items: [{ id: emk.id, title: emk.title }], by: 'คอม' }).ok);
  assert.deepStrictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'playlists' })).lists.map((x) => x.name), ['สงกรานต์']);
  assert.ok(JSON.parse(gas.doGet({ pin: '1234', a: 'list', since: songsOf(gas).l.stamp })).same);
  // chords
  assert.ok(post({ a: 'chordSet', id: emk.id, chords: '4:Ebm 8:Abm', title: 'x', by: 'คอม' }).ok);
  assert.strictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'chords', id: emk.id })).chords, '4:Ebm 8:Abm');
  post({ a: 'chordSet', id: emk.id, chords: '4:Ebm 8:Bbm', title: 'x', by: 'คอม' });
  assert.strictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'chords', id: emk.id })).chords, '4:Ebm 8:Bbm');
  post({ a: 'chordSet', id: emk.id, chords: '', by: 'คอม' });
  assert.strictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'chords', id: emk.id })).chords, '');
  // favourites + YouTube
  assert.ok(post({ a: 'favSet', by: 'คอม', items: [{ id: emk.id, on: true, title: emk.title, kind: 'midi' }, { id: 'yt:aaaaaaaaaa1', on: true, title: 'คลิป', artist: 'ช่อง', kind: 'yt', extra: '{"v":"aaaaaaaaaa1"}' }] }).ok);
  let fv = JSON.parse(gas.doGet({ pin: '1234', a: 'favs' })).items; assert.deepStrictEqual(fv.map((x) => x.id), [emk.id, 'yt:aaaaaaaaaa1']);
  post({ a: 'favSet', by: 'ไอแพด', items: [{ id: emk.id, on: false }] });
  fv = JSON.parse(gas.doGet({ pin: '1234', a: 'favs' })).items; assert.deepStrictEqual(fv.map((x) => x.id), ['yt:aaaaaaaaaa1']);
  const ys = JSON.parse(gas.doGet({ pin: '1234', a: 'ytSearch', q: 'ลำเพลิน' }));
  assert.strictEqual(ys.items.length, 3); assert.ok(ys.items[0].title.includes('& 1'), 'html entities decoded');
  assert.strictEqual(ys.items[0].dur, 250); assert.strictEqual(ys.items[1].views, 246912); assert.ok(ys.items[0].published && ys.items[0].desc);
  assert.strictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'ytInfo', v: 'dQw4w9WgXcQ' })).item.title, 'คลิปลิงก์ dQw4w9WgXcQ');
  assert.match(gas.doGet({ pin: '1234', a: 'ytInfo', v: 'BADBADBADBA' }), /เปิดคลิปนี้ไม่ได้/);
  console.log('favourites + youtube OK');
  // YouTube index from the three channels (seeded automatically)
  { const u0 = gas.stats.ytUnits || 0;
    let st = JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndexStep' })), n = 0;
    while (!st.done && n++ < 20) st = JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndexStep' }));
    const ch = JSON.parse(gas.doGet({ pin: '1234', a: 'ytChannels' }));
    console.log('index:', JSON.stringify({ total: ch.total, matched: ch.matched, channels: ch.channels.map((c) => c.title + ':' + c.count), units: (gas.stats.ytUnits || 0) - u0 }));
    assert.strictEqual(ch.channels.length, 3); assert.strictEqual(ch.total, 119 + 10 + 3 + 3, '132 channel clips (one not embeddable) + 3 cached search results');
    const idx = JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndex' }));
    const emkRow = gas.state().sheets.Songs.find((r) => r[3] === 'emk' && r[8] === 'ใจสั่งมาว่าฮักเจ้า');
    const m = idx.rows.filter((r) => r[6]); console.log('matched clips:', m.map((r) => r[1] + ' -> ' + r[6]).join(' | '));
    assert.ok(m.length >= 2 && m.some((r) => /^gmm/.test(r[0])) && m.some((r) => /^rsk/.test(r[0])), 'clips matched to MIDI songs');
    assert.ok((gas.stats.ytUnits || 0) - u0 < 20, 'cheap: ' + ((gas.stats.ytUnits || 0) - u0) + ' units');
    assert.ok(JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndex', since: idx.stamp })).same);
    // next run: nothing new, nothing to refresh
    const st2 = JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndexStep' })); assert.strictEqual(st2.added, 0);
    // a removed clip is dropped when its details are older than 25 days
    const sh = gas.state().sheets.YouTubeIndex; sh.forEach((r, i) => { if (i) r[9] = '2020-01-01T00:00:00Z'; });
    const goneV = sh.find((r) => /^bbbbbbbbbb2/.test(r[0]))[0]; gas.stats.ytGone = [goneV];
    let st3 = JSON.parse(gas.doGet({ pin: '1234', a: 'ytIndexStep' }));
    console.log('refresh:', JSON.stringify({ refreshed: st3.refreshed, dropped: st3.dropped, total: st3.total }));
    assert.strictEqual(st3.dropped, 1);
    // add / remove a channel
    assert.ok(JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'ytChannelRemove', id: 'UCart0000000000000000000' }))).ok);
    assert.strictEqual(JSON.parse(gas.doGet({ pin: '1234', a: 'ytChannels' })).total, 119 + 3 + 2);
    assert.strictEqual(JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'ytChannelAdd', url: 'https://www.youtube.com/@artfloor101' }))).title, 'Art Floor');
  }
  console.log('ALL GAS TESTS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
