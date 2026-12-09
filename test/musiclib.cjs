// v4.1 music library: tags (MP3 ID3v2/ID3v1 Thai, FLAC, M4A), music-app views, covers, favourites + stats synced to the Sheet,
// YouTube links/playlists saved as a list, screen-off (direct) playback mode
const { chromium, devices } = require('playwright'); const assert = require('assert'); const fs = require('fs');
const OUT = process.argv[2], STATE = process.argv[3];
const FAKE_YT = fs.readFileSync(__dirname + '/youtube.cjs', 'utf8').match(/const FAKE_YT = `([\s\S]*?)`;/)[1];
async function setup(ctx) {
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await ctx.route('https://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#c4302b"/></svg>' }));
  await ctx.addInitScript(() => { const set = (k, v) => localStorage.setItem('k.' + k, JSON.stringify(v)); set('driveBase', 'http://localhost:8787/drive/v3/files'); set('devAllowAnyUrl', true); set('url', 'http://localhost:8787/exec'); set('pin', '1234'); set('rtMock', 'ws://localhost:8787/rt'); });
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); await setup(ctx);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8787/'); await p.waitForFunction(() => window.__karaoke && window.__karaoke.library.filter((s) => s.kind === 'audio').length >= 8, null, { timeout: 60000 }); await p.waitForTimeout(500);
  const H = (fn, a) => p.evaluate(fn, a);
  await p.click('#btnHifi'); await p.waitForSelector('#hifi:not([hidden])');
  await p.waitForFunction(() => { const m = window.__karaoke.hifi.ml; return !m.scanning && m.tags.size >= 8; }, null, { timeout: 30000 }); await p.waitForTimeout(400);
  const tags = await H(() => Object.fromEntries(window.__karaoke.hifi.ml.tracks().filter((t) => t.src === 'drive').map((t) => [t.title, [t.artist, t.album, t.year, t.genre, t.track, Math.round(t.dur)]])));
  console.log('tags:', JSON.stringify(tags));
  assert.deepStrictEqual(tags['เพลงที่ 1 ของวง'], ['วงทดสอบ', 'อัลบั้มทดสอบ', '2019', 'Pop', 1, 12], 'mp3 with big cover: length from a second read');
  assert.strictEqual(tags['ฟลักเพลงเดียว'][3], 'Rock'); assert.strictEqual(tags['เพลงเอ็มโฟร์เอ'][1], 'อัลบั้มเอ็มโฟร์'); assert.strictEqual(tags['เพลงไอดีวีหนึ่ง'][0], 'ศิลปินเก่า', 'ID3v1 Thai (TIS-620)');
  await p.click('#hifi [data-htab="lib"]'); await p.waitForTimeout(300);
  const stats = await p.$$eval('#hifi .ml-stats > *', (x) => x.map((e) => e.textContent.trim())); console.log('home stats:', JSON.stringify(stats));
  await p.screenshot({ path: OUT + '/lib-home.png' });
  // albums → album page (tracks in order, cover read lazily from 290 KB into the file)
  await p.click('#hifi [data-ml="v:albums"]'); await p.waitForTimeout(300);
  await p.click('#hifi .ml-card:has(b:text-is("อัลบั้มทดสอบ"))'); await p.waitForTimeout(300);
  await p.waitForFunction(() => /url\(/.test(document.querySelector('#hifi .ml-head .ml-cov').style.backgroundImage), null, { timeout: 10000 });
  const alb = await p.$$eval('#hifi .ml-songs .hf-it b', (x) => x.map((e) => e.textContent)); console.log('album tracks:', JSON.stringify(alb)); assert.deepStrictEqual(alb, ['เพลงที่ 1 ของวง', 'เพลงที่ 2 ของวง', 'เพลงที่ 3 ของวง']);
  console.log('album head:', await p.textContent('#hifi .ml-head p'));
  await p.screenshot({ path: OUT + '/lib-album.png' });
  await p.click('#hifi .ml-acts .primary');
  await p.waitForFunction(() => window.__karaoke.hifi.playing && window.__karaoke.hifi.queue.length === 3, null, { timeout: 15000 });
  console.log('playing album, queue 3:', await H(() => window.__karaoke.hifi.cur.title));
  // favourite from the row + the now-playing heart
  await p.click('#hifi .ml-songs .hf-item:nth-child(2) [data-act="fav"]'); await p.click('#hifi .hf-fav');
  await H(() => { const h = window.__karaoke.hifi; h.ml.played(h.trackOf(h.cur)); h.ml.played(h.trackOf(h.cur)); });
  await p.click('#hifi [data-ml="v:favs"]'); await p.waitForTimeout(300);
  const favs = await p.$$eval('#hifi .ml-songs .hf-it b', (x) => x.map((e) => e.textContent)); console.log('favourites:', JSON.stringify(favs)); assert.strictEqual(favs.length, 2);
  // artists, genres, years
  await p.click('#hifi [data-ml="v:artists"]'); await p.waitForTimeout(300); const ars = await p.$$eval('#hifi .ml-card > b', (x) => x.map((e) => e.textContent)); console.log('artists:', JSON.stringify(ars));
  await p.screenshot({ path: OUT + '/lib-artists.png' });
  await p.click('#hifi [data-ml="v:genres"]'); await p.waitForTimeout(200); const gs = await p.$$eval('#hifi .ml-chips button', (x) => x.map((e) => e.textContent)); console.log('genres:', JSON.stringify(gs)); assert.ok(gs.some((g) => /Pop3/.test(g)));
  await p.click('#hifi [data-ml="v:years"]'); await p.waitForTimeout(200); console.log('years:', JSON.stringify(await p.$$eval('#hifi .ml-chips button', (x) => x.map((e) => e.textContent))));
  // search
  await p.fill('#hifi .hf-search input', 'ฟลัก'); await p.waitForTimeout(400); console.log('search ฟลัก:', JSON.stringify(await p.$$eval('#hifi .hf-list .ml-card > b, #hifi .ml-songs .hf-it b', (x) => x.map((e) => e.textContent)))); await p.fill('#hifi .hf-search input', ''); await p.waitForTimeout(300);
  // sync to the Sheet
  assert.ok(await H(() => window.__karaoke.hifi.ml.sync()));
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8')); const sheet = (st.sheets || st).MusicStats || Object.entries(st).find(([k]) => /MusicStats/.test(k));
  console.log('Sheet MusicStats rows:', JSON.stringify(sheet && (sheet.rows || sheet[1] || sheet).slice ? (sheet.rows || sheet).slice(0, 4) : sheet).slice(0, 400));
  const after = await H(() => { const m = window.__karaoke.hifi.ml; return Object.values(m.stats).map((s) => [s.t, s.p, s.dp, s.f]); }); console.log('stats after sync:', JSON.stringify(after)); assert.ok(after.some((s) => s[1] === 2 && s[2] === 0));
  // YouTube: one clip + a playlist
  await p.click('#hifi [data-ml="v:home"]'); await p.click('#hifi [data-ml="addyt"]');
  await p.fill('#hifi .ml-form textarea', 'https://youtu.be/abcdefghijk\nhttps://www.youtube.com/playlist?list=PLmusictest\nhttps://youtu.be/abcdefghijk');
  await p.click('#hifi [data-ml="addgo"]'); await p.waitForFunction(() => /บันทึกแล้ว/.test(document.querySelector('#hifi .ml-msg').textContent), null, { timeout: 15000 });
  console.log('add YouTube:', await p.textContent('#hifi .ml-msg'));
  await p.waitForTimeout(2800); await p.click('#hifi [data-ml="v:albums"]'); await p.waitForTimeout(300);
  await p.click('#hifi .ml-card:has(b:text-is("เพลย์ลิสต์ทดสอบ"))'); await p.waitForTimeout(300);
  const yl = await p.$$eval('#hifi .ml-songs .hf-it', (x) => x.map((e) => e.textContent.trim())); console.log('YouTube album:', JSON.stringify(yl)); assert.strictEqual(yl.length, 3); assert.ok(/นักร้องยูทูบ/.test(yl[0]) && /^เพลงลิสต์ 1/.test(yl[0]));
  await p.screenshot({ path: OUT + '/lib-ytalbum.png' });
  // screen-off mode: Drive songs play straight from the file (no Web Audio)
  await p.click('#hifi [data-ml="v:songs"]'); await p.waitForTimeout(200);
  await p.selectOption('#hifi [data-x="skin"]', 'amp').catch(() => { });
  await p.click('#hifi .hf-bg'); await p.waitForTimeout(200);
  await p.click('#hifi .ml-songs .hf-item:has-text("เพลงเอ็มโฟร์เอ")'); await p.waitForFunction(() => { const h = window.__karaoke.hifi; return h.playing && h.active && h.active.plain && h.active.a.currentTime > 0.3; }, null, { timeout: 15000 });
  console.log('screen-off mode:', await H(() => [window.__karaoke.hifi.active.plain, document.querySelector('#hifi .hf-chips').textContent]));
  await p.click('#hifi .hf-bg'); await p.waitForFunction(() => { const h = window.__karaoke.hifi; return h.playing && h.active && !h.active.plain; }, null, { timeout: 15000 }); console.log('back to DSP mode: ok');
  // a second device sees the YouTube list + favourites from the Sheet
  const c2 = await b.newContext({ ...devices['iPhone 13'] }); await setup(c2); const q = await c2.newPage(); q.on('pageerror', (e) => errs.push(e.message));
  await q.goto('http://localhost:8787/'); await q.waitForFunction(() => window.__karaoke && window.__karaoke.library.length > 0, null, { timeout: 60000 });
  await q.evaluate(() => document.getElementById('btnHifi').click()); await q.waitForFunction(() => { const m = window.__karaoke.hifi.ml; return m.yt.length === 4 && !m.scanning && m.tags.size >= 8; }, null, { timeout: 30000 });
  console.log('phone: bg mode default on iPhone =', await q.evaluate(() => window.__karaoke.hifi.opt.bg), '| favs', await q.evaluate(() => Object.values(window.__karaoke.hifi.ml.stats).filter((s) => s.f).length));
  await q.evaluate(() => { const h = window.__karaoke.hifi; h.tab = 'lib'; h.renderAll(); document.querySelector('#hifi .hf-panel').scrollIntoView(); }); await q.waitForTimeout(800);
  const ov = await q.evaluate(() => document.querySelector('#hifi').scrollWidth > document.querySelector('#hifi').clientWidth + 1); assert.ok(!ov, 'no sideways scroll on phone');
  await q.screenshot({ path: OUT + '/lib-phone.png' });
  console.log('page errors:', JSON.stringify(errs)); assert.strictEqual(errs.length, 0);
  await b.close(); console.log('MUSIC LIBRARY OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
