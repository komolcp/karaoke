// v2.1 Apps Script: nested NCN pairing (Song/1 <-> Lyrics/1) and upload + addSongs
'use strict';
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { makeDrive, makeGas } = require('./mock.cjs');
const SRC = process.argv[2], TMP = path.join(SRC, '..', 'drive-add');
fs.rmSync(TMP, { recursive: true, force: true }); fs.cpSync(SRC, TMP, { recursive: true });
// a nested eXtreme-style NCN song already in Drive
const K = path.join(TMP, 'Karaoke');
for (const [d, e] of [['Song', 'mid'], ['Lyrics', 'lyr'], ['Cursor', 'cur']]) { fs.mkdirSync(path.join(K, 'NCN2', d, '7'), { recursive: true }); fs.copyFileSync(path.join(K, 'NCN', d, 'T00001.' + e), path.join(K, 'NCN2', d, '7', 'N7.' + e)); }
let drive = makeDrive(TMP);
const st = path.join(TMP, '..', 'st-add.json'); fs.rmSync(st, { force: true });
const gas = makeGas(path.join(__dirname, '../gas/Code.gs'), drive, st);
gas.scanAll();
const rows = () => gas.state().sheets.Songs.slice(1);
const n7 = rows().find((r) => r[1] === 'N7.mid');
console.log('nested NCN row lyrId:', !!n7[11], 'curId:', !!n7[12]); assert.ok(n7[11] && n7[12], 'nested lyrics paired');
// upload + addSongs
const b64 = (p) => fs.readFileSync(p).toString('base64');
const files = [{ rel: 'NCN/SONG/1/X1.mid', b64: b64(path.join(K, 'NCN/Song/T00001.mid')) }, { rel: 'NCN/LYRICS/1/X1.lyr', b64: b64(path.join(K, 'NCN/Lyrics/T00001.lyr')) }];
let up = JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'upload', dest: 'เพลงใหม่/2026-01', files })));
assert.ok(!up.error, up.error); const m = up.files['NCN/SONG/1/X1.mid'], l = up.files['NCN/LYRICS/1/X1.lyr'];
console.log('uploaded:', m.folder, m.name, m.size);
assert.strictEqual(m.folder, 'เพลงใหม่/2026-01/NCN/SONG/1'); assert.ok(fs.existsSync(path.join(K, 'เพลงใหม่/2026-01/NCN/SONG/1/X1.mid')));
const again = JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'upload', dest: 'เพลงใหม่/2026-01', files: files.slice(0, 1) })));
assert.ok(again.files['NCN/SONG/1/X1.mid'].existed && again.files['NCN/SONG/1/X1.mid'].id === m.id, 'retry reuses the file');
const song = { id: m.id, file: m.name, folder: m.folder, ext: 'mid', kind: 'midi', size: m.size, modified: m.modified, code: 'X1', title: 'เพลงใหม่ทดสอบ', artist: 'ศิลปินใหม่', key: 'C', lyrId: l.id, curId: '', lrcId: '', parentId: m.parentId };
const a1 = JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'addSongs', songs: [song] })));
const a2 = JSON.parse(gas.doPost(JSON.stringify({ pin: '1234', a: 'addSongs', songs: [song] })));
console.log('addSongs:', JSON.stringify(a1), JSON.stringify(a2)); assert.strictEqual(a1.added, 1); assert.strictEqual(a2.added, 0);
// a later incremental scan keeps the details
const d2 = makeDrive(TMP); gas.setDrive(d2);
JSON.parse(gas.doGet({ pin: '1234', a: 'scan', restart: '1' })); for (let i = 0; i < 5; i++) JSON.parse(gas.doGet({ pin: '1234', a: 'scan' }));
const r = rows().filter((x) => x[0] === m.id); console.log('after rescan:', r.length, r[0] && r[0][8], r[0] && r[0][14], 'lyr', !!(r[0] && r[0][11]));
assert.strictEqual(r.length, 1); assert.strictEqual(r[0][8], 'เพลงใหม่ทดสอบ'); assert.ok(r[0][11]);
console.log('ADD SONGS GAS TEST PASSED');
