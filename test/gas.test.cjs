'use strict';
const assert = require('assert');
const zlib = require('zlib');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { makeDrive, makeGas } = require('./mock.cjs');

const ROOT = process.argv[2];
const CODE = path.join(__dirname, '../gas/Code.gs');

// 1) inflate vs zlib on random-ish data (fixed, dynamic, stored blocks)
{
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(CODE, 'utf8') + ';this.inf=inflateZlib_;', ctx);
  const samples = [];
  const thai = Buffer.from('ใจสั่งมาว่าฮักเจ้า '.repeat(200));
  samples.push(thai, crypto_rand(5000), Buffer.alloc(0), Buffer.from('a'), crypto_rand(70000));
  for (const s of samples) for (const level of [0, 1, 6, 9]) {
    const z = zlib.deflateSync(s, { level });
    const out = Buffer.from(ctx.inf(new Uint8Array(z)));
    assert.ok(out.equals(s), `inflate mismatch len=${s.length} level=${level}`);
  }
  const fixed = zlib.deflateSync(Buffer.from('hello hello hello'), { strategy: zlib.constants.Z_FIXED });
  assert.strictEqual(Buffer.from(ctx.inf(new Uint8Array(fixed))).toString(), 'hello hello hello');
  console.log('inflate OK');
}
function crypto_rand(n) { const b = Buffer.alloc(n); let x = 12345; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = (x >>> 16) % 7 === 0 ? (x >>> 8) & 255 : 65 + (i % 13); } return b; }

// 2) full scan via doGet
for (const full of [700000, 1000]) {
  const drive = makeDrive(ROOT);
  const gas = makeGas(CODE, drive, null);
  gas.set('EMK_FULL_MAX', full);
  assert.match(gas.doGet({ pin: 'x', a: 'ping' }), /รหัสผ่านไม่ถูกต้อง/);
  const ping = JSON.parse(gas.doGet({ pin: '1234', a: 'ping' }));
  assert.ok(ping.ok);
  let r, guard = 0;
  do { r = JSON.parse(gas.doGet({ pin: '1234', a: 'scan' })); } while (!r.done && guard++ < 10);
  assert.ok(r.done, JSON.stringify(r));
  const list = JSON.parse(gas.doGet({ pin: '1234', a: 'list' }));
  const songs = list.songs.map((s) => Object.fromEntries(list.cols.map((c, i) => [c, s[i]])));
  console.log(`scan (EMK_FULL_MAX=${full}):`, songs.map((s) => `${s.kind}|${s.code}|${s.title}|${s.artist}|${s.key}|lyr:${!!s.lyrId}|cur:${!!s.curId}|lrc:${!!s.lrcId}|${s.folder}`).join('\n  '));
  const emk = songs.find((s) => s.ext === 'emk');
  assert.strictEqual(emk.code, 'PM30222'); assert.strictEqual(emk.title, 'ใจสั่งมาว่าฮักเจ้า'); assert.strictEqual(emk.key, 'Ebm');
  const ncn = songs.find((s) => s.ext === 'mid');
  assert.ok(ncn.lyrId && ncn.curId); assert.strictEqual(ncn.title, 'ใจสั่งมาว่าฮักเจ้า');
  const mp3 = songs.find((s) => s.ext === 'mp3');
  assert.ok(mp3.lrcId); assert.strictEqual(mp3.artist, 'ทดสอบ');
  assert.strictEqual(songs.length, 5);
  assert.strictEqual(list.soundfonts.length, 1, 'soundfont listed'); assert.ok(/\.sf2$/.test(list.soundfonts[0].name));
  // playlists
  const post = (b) => JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', ...b })));
  assert.match(gas.doPost(JSON.stringify({ pin: 'x', a: 'plSet', name: 'a' })), /รหัสผ่าน/);
  assert.ok(post({ a: 'plSet', name: 'สงกรานต์', items: [{ id: emk.id, title: emk.title, artist: emk.artist, code: emk.code }, { id: mp3.id, title: mp3.title }], by: 'คอม' }).ok);
  assert.ok(post({ a: 'plSet', name: 'ปีใหม่', items: [], by: 'iPad' }).ok);
  let pls = JSON.parse(gas.doGet({ pin: '1234', a: 'playlists' }));
  assert.deepStrictEqual(pls.lists.map((l) => [l.name, l.items.length]), [['สงกรานต์', 2], ['ปีใหม่', 0]]);
  assert.strictEqual(pls.lists[0].items[0].code, 'PM30222');
  assert.ok(post({ a: 'plSet', name: 'สงกรานต์', items: [{ id: mp3.id, title: mp3.title }], by: 'มือถือ' }).ok);
  assert.ok(post({ a: 'plRename', from: 'ปีใหม่', to: 'ปีใหม่ 2570' }).ok);
  assert.match(gas.doPost(JSON.stringify({ pin: '1234', a: 'plRename', from: 'สงกรานต์', to: 'ปีใหม่ 2570' })), /มี Playlist ชื่อนี้แล้ว/);
  pls = JSON.parse(gas.doGet({ pin: '1234', a: 'playlists' }));
  assert.deepStrictEqual(pls.lists.map((l) => [l.name, l.items.length, l.by]), [['ปีใหม่ 2570', 0, 'iPad'], ['สงกรานต์', 1, 'มือถือ']]);
  assert.ok(post({ a: 'plDelete', name: 'ปีใหม่ 2570' }).ok);
  pls = JSON.parse(gas.doGet({ pin: '1234', a: 'playlists' }));
  assert.deepStrictEqual(pls.lists.map((l) => l.name), ['สงกรานต์']);
  // cached list
  assert.ok(JSON.parse(gas.doGet({ pin: '1234', a: 'list', since: list.stamp })).same);
  // user edit preserved on rescan
  const sh = gas.state().sheets.Songs;
  const row = sh.find((x) => x[0] === emk.id); row[8] = 'ชื่อที่แก้เอง';
  JSON.parse(gas.doGet({ pin: '1234', a: 'scan', restart: '1' }));
  const l2 = JSON.parse(gas.doGet({ pin: '1234', a: 'list' }));
  assert.ok(l2.songs.some((s) => s[4] === 'ชื่อที่แก้เอง'), 'user edit kept');
  const tok = JSON.parse(gas.doGet({ pin: '1234', a: 'token' }));
  assert.strictEqual(tok.token, 'tok-123');
}
console.log('ALL GAS TESTS PASSED');
